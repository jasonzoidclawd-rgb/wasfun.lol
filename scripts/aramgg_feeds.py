"""NormalizedAramggBatch → the two internal statistics feeds the site reads.

Provider JSON never reaches this module: it takes the validated normalized
batch, the confirmed contract (for provenance: endpoints, denominators,
population) and the identity contexts, and emits `augment-stats-feed.json` and
`champion-build-feed.json` in their existing shapes, with every statistical
field traceable to provider, endpoint, observation, patch, data version,
population and denominator.

The champion-specific gate lives here too. A feed is `champion-specific` only
when the normalizer marked every row that carries a rate so (with games > 0,
which the batch validator enforces) AND the rows are not, in fact, copies of
the global rate. Nesting under a champion is never evidence. Rows whose rate
the source does not publish stay `winRate: null`; a feed of only such rows is
`not-published`.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import timezone

from aramgg_adapter_contract import (
    NOT_DEFINED,
    PROFILE_UNITS,
    AramggApiContract,
    DroppedRows,
    NormalizedAramggBatch,
    NormalizedChampion,
    _parse_observed_at,  # noqa: F401  (same timestamp rules as the validator)
)
from augment_stats_identity import resolve_augment
from champion_slug_aliases import canonical_champion_slug
from aramkit_item_sections import item_sections, load_item_catalog
from datetime import datetime

SCHEMA_VERSION = 1
PROVIDER = "aramgg"
TRANSPORT = "developer-api"
# Bump when the mapping or the feed shape changes: the lane's unchanged-release
# shortcut refetches whenever the promoted feeds were built by another version.
LANE_VERSION = 4
# Claimed champion-specific rows equal to the global rate at this share or more
# are copies, whatever the label says.
COPY_SHARE_LIMIT = 0.5
COPY_TOLERANCE_PCT = 0.005


class FeedBuildError(ValueError):
    pass


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", text.lower())


def champion_resolver(roster: list[dict]):
    """source champion id/name → our canonical slug, from the public roster
    (Riot numeric id, slug, English name). Returns (slug | None, method)."""
    by_id = {str(c["id"]): c["slug"] for c in roster if c.get("id") is not None}
    by_slug = {c["slug"]: c["slug"] for c in roster}
    by_name = {_norm(c["name"]): c["slug"] for c in roster if c.get("name")}

    def resolve(champion: NormalizedChampion) -> tuple[str | None, str]:
        source = champion.source_champion_id.strip()
        if source in by_id:
            return by_id[source], "riot-id"
        slug = canonical_champion_slug(source.lower())
        if slug in by_slug:
            return slug, "slug"
        for candidate in (source, champion.source_champion_name or ""):
            key = _norm(candidate)
            if key and key in by_name:
                return by_name[key], "name"
            if key and key in by_slug:
                return key, "slug"
        return None, "unresolved"

    return resolve


def win_rate_semantics(batch: NormalizedAramggBatch) -> dict:
    """The feed-level status Synergy reads, checked against the data. Rows the
    source publishes no rate for say nothing about the rates of the others."""
    all_rows = [r for c in batch.champions for r in c.augments]
    rows = [r for r in all_rows if r.win_rate_semantics != "not-published"]
    labels = {r.win_rate_semantics for r in rows}
    glob = {r.source_id: r.win_rate_pct for r in batch.global_augments}
    comparable = [r for r in rows if r.source_augment_id in glob and r.win_rate_pct is not None]
    equal = sum(1 for r in comparable if abs(r.win_rate_pct - glob[r.source_augment_id]) <= COPY_TOLERANCE_PCT)
    if all_rows and not rows:
        status = "not-published"
    elif not rows:
        status = "unknown"
    elif labels == {"champion-specific"}:
        if comparable and equal / len(comparable) >= COPY_SHARE_LIMIT:
            raise FeedBuildError(
                f"rows are labelled champion-specific but {equal}/{len(comparable)} equal the global win rate"
            )
        status = "champion-specific"
    elif labels == {"global-copy"}:
        status = "global-copy"
    elif "unknown" in labels:
        status = "unknown"
    else:
        status = "mixed"
    return {"status": status, "rowsEqualToGlobal": equal, "rowsCompared": len(comparable),
            "rowsWithRate": len(rows), "rowsNotPublished": len(all_rows) - len(rows),
            "labelsFromProvider": sorted({r.win_rate_semantics for r in all_rows})}


def resolve_global_augment(row, identity_ctx) -> tuple[str | None, str]:
    """The provider's internal key when it is exactly one of our CDragon
    augmentNameIds of the same rarity (independent evidence: Riot's own id),
    else the display-name / alias-table resolver."""
    key = getattr(row, "source_key", None)
    if key and key in identity_ctx.known_ids and identity_ctx.rarity_of.get(key) == row.rarity:
        alias = identity_ctx.aliases.get(row.source_id)
        if alias is None:
            return key, "key"
        if alias.get("augmentId") is None:
            # reviewed as "no catalog card" before the catalog had this key: the review is out of date
            return None, "alias:stale"
    return resolve_augment(row.source_id, row.source_name, row.rarity, identity_ctx)


def global_stats_rows(global_augments, identity_ctx) -> list[dict]:
    """The augment-stats-feed rows: one per provider global row, identity resolved."""
    rows = []
    for r in global_augments:
        augment_id, method = resolve_global_augment(r, identity_ctx)
        row = {"sourceSlug": r.source_id, "name": r.source_name, "rarity": r.rarity, "availability": r.availability,
               "winRate": r.win_rate_pct, "pickRate": r.pick_rate_pct, "augmentId": augment_id, "identity": method}
        if r.source_key:
            row["sourceKey"] = r.source_key
        if r.population:
            row["population"] = r.population
        if r.win_rate_population:
            row["winRatePopulation"] = r.win_rate_population
        if r.win_rate_min_games is not None:
            row["winRateMinimumGames"] = r.win_rate_min_games
        if r.games is not None:
            row["games"] = r.games
        if r.wins is not None:
            row["wins"] = r.wins
        if r.source_rank is not None:
            row["sourceRank"] = r.source_rank
        if r.source_tier is not None:
            row["sourceTier"] = r.source_tier
        rows.append(row)
    return rows


def _populations(values) -> dict[str, int]:
    out: dict[str, int] = {}
    for value in values:
        out[value or "unstated"] = out.get(value or "unstated", 0) + 1
    return dict(sorted(out.items()))


def _provenance(contract: AramggApiContract, batch: NormalizedAramggBatch, dropped: DroppedRows,
                normalizer_report: dict | None) -> dict:
    obs = batch.observation
    return {
        "provider": contract.provider,
        "providerSourceClaim": contract.provider_source_claim,
        "authorityLineage": contract.authority_lineage or f"ARAMGG developer API ({contract.base_url})",
        "transport": contract.transport,
        "laneVersion": contract.lane_version,
        "endpoints": {e.capability: {"method": e.method, "path": e.path} for e in contract.endpoints},
        "population": {"region": contract.population_region, "queue": contract.population_queue},
        # set per feed below: "per-row games" only when that feed's rows carry games
        "sampleSize": None,
        "observation": {"patch": obs.patch, "sourcePatch": obs.source_patch, "dataVersion": obs.data_version,
                        "observedAt": obs.observed_at, "publishedAt": obs.published_at,
                        "semantics": contract.observation_timestamp_semantics,
                        "patchSemantics": contract.patch_semantics,
                        "dataVersionSemantics": contract.data_version_semantics},
        "rights": {
            "attribution": contract.rights.required_attribution,
            "cachePolicy": contract.rights.cache_policy,
            "termsReference": contract.rights.redistribution_terms_reference,
        },
        # rows the source did not publish or that could not be placed, as the normalizer reported them
        "normalizerReport": normalizer_report or {},
        "droppedZeroGameRows": {
            "globalAugments": list(dropped.global_augments),
            "champions": list(dropped.champions),
            "championAugments": [list(p) for p in dropped.champion_augments],
        },
        "independentCorroboration": None,
    }


def _units(scale: str | None, field_name: str, meaning: str | None) -> dict:
    """Rates are percent 0..100 after one conversion from the documented scale.
    A pick/appearance rate stays 'unconfirmed' while its denominator is not
    defined: the scale is known, what it is a share of is not."""
    defined = bool(meaning) and NOT_DEFINED not in meaning
    return {
        "winRate": {"status": "confirmed", "meaning": "percent 0..100",
                    "confirmation": f"converted once from the documented source scale {scale}"},
        field_name: {"status": "confirmed" if defined else "unconfirmed", "meaning": meaning,
                     **({"confirmation": "ARAMGG developer documentation"} if defined else
                        {"note": f"scale documented ({scale}, converted once to percent); denominator not defined"})},
    }


def _bracket_json(b) -> dict:
    """A narrower-population copy (ARAMKit's high bracket) as feed JSON."""
    out = {"winRate": b.win_rate_pct, "pickRate": b.pick_rate_pct, "games": b.games}
    if b.source_tier is not None:
        out["sourceTier"] = b.source_tier
    return out


def _sides_json(obj) -> dict | None:
    if obj.blue_win_rate_pct is None and obj.red_win_rate_pct is None:
        return None
    return {"blue": obj.blue_win_rate_pct, "red": obj.red_win_rate_pct}


def build_feeds(
    batch: NormalizedAramggBatch,
    contract: AramggApiContract,
    *,
    fetched_at: str,
    identity_ctx,
    roster: list[dict],
    dropped: DroppedRows = DroppedRows(),
    normalizer_report: dict | None = None,
) -> tuple[dict, dict]:
    """Both feeds, or FeedBuildError. Pure: writes nothing."""
    obs = batch.observation
    if obs.data_date is not None:
        data_date = obs.data_date
    else:
        data_date = datetime.fromisoformat(obs.observed_at.replace("Z", "+00:00")).astimezone(timezone.utc).date().isoformat()
    provenance = _provenance(contract, batch, dropped, normalizer_report)
    header = {
        "schemaVersion": SCHEMA_VERSION,
        "fetchedAt": fetched_at,
        "patch": obs.patch,
        "dataVersion": obs.data_version,
        # null when the source gives a date only: no time of day is invented
        "observedAt": obs.observed_at,
        "dataDate": data_date,
        # what makes two refreshes the same observation: the measurement, not the
        # provider's deployment counter (a redeploy of the same snapshot keeps it)
        "observationKey": f"observedAt:{obs.observed_at}" if obs.observed_at else f"dataDate:{data_date}",
        "provenance": provenance,
    }

    def endpoint(capability: str) -> str:
        e = next(e for e in contract.endpoints if e.capability == capability)
        return f"{e.method} {e.path}"

    # ── global augments ────────────────────────────────────────────────────
    stats_rows = global_stats_rows(batch.global_augments, identity_ctx)
    names = {r["sourceSlug"]: r["name"] for r in stats_rows}
    live = [r for r in stats_rows if r["availability"] == "live"]
    stats_feed = {
        **header,
        "provenance": {**provenance, "sampleSize": "per-row games" if any("games" in r for r in stats_rows) else None},
        "feed": "augment-stats-feed",
        "fieldProvenance": {
            "rows[].augmentId": "CDragon augmentNameId via scripts/augment_stats_identity.py",
            "rows[].winRate": f"{endpoint('global-augment-stats')}; denominator: {contract.global_augment_win_rate_denominator}",
            "rows[].pickRate": f"{endpoint('global-augment-stats')}; denominator: {contract.global_augment_pick_rate_denominator}",
            "rows[].games": f"{endpoint('global-augment-stats')}; suppression: {contract.global_augment_suppression_semantics}",
            "rows[].availability": f"{endpoint('global-augment-stats')} enabled (true = live, false = retired)",
            "rows[].population": f"{endpoint('global-augment-stats')} stats.source/stats.region",
            "rows[].winRatePopulation": f"{endpoint('global-augment-stats')} stats.winRateSource/winRateRegion, when set",
            "rows[].winRateMinimumGames": f"{endpoint('global-augment-stats')} stats.winRateMinimumGames, when set",
            "rows[].sourceRank": f"{endpoint('global-augment-stats')} rank (1 = first), when given",
            "rows[].sourceTier": f"{endpoint('global-augment-stats')} tier (1 = strongest, 5 = weakest), when given",
        },
        "units": _units(contract.source_rate_scale, "pickRate", contract.global_augment_pick_rate_denominator),
        "populations": {"rates": _populations(g.population for g in batch.global_augments),
                        "winRate": _populations(g.win_rate_population or g.population for g in batch.global_augments)},
        "counts": {"rows": len(stats_rows), "live": len(live), "liveResolved": sum(1 for r in live if r["augmentId"]),
                   "resolvedByKey": sum(1 for r in stats_rows if r["identity"] == "key")},
        "rows": stats_rows,
    }

    # ── champions ──────────────────────────────────────────────────────────
    resolve_champion = champion_resolver(roster)
    ids_by_source = {
        r["sourceSlug"]: (r["augmentId"], r["identity"], r.get("sourceKey"))
        for r in stats_rows
    }
    champions: dict[str, dict] = {}
    failures: list[dict] = []
    item_catalog: dict | None = None
    unknown_items: set[str] = set()  # item ids in the provider's builds that our catalog lacks; their rows are left out
    for champ in batch.champions:
        slug, method = resolve_champion(champ)
        if slug is None:
            failures.append({"slug": None, "sourceSlug": champ.source_champion_id, "reason": "champion not in roster"})
            continue
        if slug in champions:
            raise FeedBuildError(f"two source champions resolve to {slug}")
        rows = []
        for position, r in enumerate(champ.augments, start=1):
            augment_id, identity, source_key = ids_by_source.get(
                r.source_augment_id, (None, "not-in-global-list", None)
            )
            row = {"rarity": r.rarity, "sourceSlug": r.source_augment_id, "name": names.get(r.source_augment_id, r.source_augment_id),
                   "listPosition": position, "appearanceRate": r.pick_rate_pct, "winRate": r.win_rate_pct,
                   "augmentId": augment_id, "identity": identity}
            if source_key:
                row["sourceKey"] = source_key
            if r.population:
                row["population"] = r.population
            if r.source_rank is not None:
                row["sourceRank"] = r.source_rank
            if r.source_tier is not None:
                row["sourceTier"] = r.source_tier
            if r.games is not None:
                row["games"] = r.games
            if r.wins is not None:
                row["wins"] = r.wins
            if r.stages:
                row["stages"] = {str(st.stage): {"winRate": st.win_rate_pct, "pickRate": st.pick_rate_pct,
                                                 "games": st.games} for st in sorted(r.stages, key=lambda st: st.stage)}
            if (sides := _sides_json(r)) is not None:
                row["sideWinRate"] = sides
            if r.available_stages:
                row["availableStages"] = list(r.available_stages)
            if r.high is not None:
                row["high"] = _bracket_json(r.high)
            rows.append(row)
        champions[slug] = {"sourceSlug": champ.source_champion_id, "identity": method, "winRate": champ.win_rate_pct,
                           "pickRate": champ.pick_rate_pct, "games": champ.games, "patch": obs.patch,
                           "dataDate": data_date, "augments": rows, "items": {}}
        if champ.source_tier is not None:
            champions[slug]["sourceTier"] = champ.source_tier
        if champ.source_rank is not None:
            champions[slug]["sourceRank"] = champ.source_rank
        if (sides := _sides_json(champ)) is not None:
            champions[slug]["sideWinRate"] = sides
        if champ.profile:
            champions[slug]["profile"] = dict(champ.profile)
        if champ.high is not None:
            champions[slug]["high"] = _bracket_json(champ.high)
        if getattr(champ, "builds", None):
            champions[slug]["builds"] = champ.builds
            if item_catalog is None:
                item_catalog = load_item_catalog()
            champions[slug]["items"] = item_sections(champ.builds, champ.games, item_catalog, unknown_items)
        for key, rows in (getattr(champ, "loadout", None) or {}).items():
            champions[slug][key] = rows
        if champ.population:
            champions[slug]["population"] = champ.population
    if len(failures) > max(2, len(batch.champions) // 20):
        raise FeedBuildError(f"{len(failures)} source champions not in the roster: {[f['sourceSlug'] for f in failures][:10]}")

    all_rows = [r for c in champions.values() for r in c["augments"]]
    build_feed = {
        **header,
        "provenance": {**provenance, "sampleSize": "per-row games" if any("games" in r for r in all_rows) else None},
        "feed": "champion-build-feed",
        "patchesSeen": {obs.patch: len(champions)},
        "fieldProvenance": {
            "champions.*.winRate": f"{endpoint('champion-index')}; denominator: {contract.champion_win_rate_denominator}",
            "champions.*.pickRate": f"{endpoint('champion-index')}; denominator: {contract.champion_pick_rate_denominator}",
            "champions.*.games": f"{endpoint('champion-index')} stats.games",
            "champions.*.augments[].winRate": f"{endpoint('champion-detail')}; denominator: {contract.champion_augment_win_rate_denominator}; see semantics",
            "champions.*.augments[].appearanceRate": f"{endpoint('champion-detail')}; denominator: {contract.champion_augment_pick_rate_denominator}",
            "champions.*.augments[].games": f"{endpoint('champion-detail')}; meaning: {contract.champion_augment_games_semantics}",
            "champions.*.augments[].population": f"{endpoint('champion-detail')} stats.source/stats.region",
            "champions.*.augments[].sourceKey": f"{endpoint('global-augment-stats')} key, joined by provider augment id",
            "champions.*.augments[].augmentId": "CDragon augmentNameId via the global list's identity resolution",
            "champions.*.augments[].sourceRank": f"{endpoint('champion-detail')} rank: the provider's recommendation order (1 = first)",
            "champions.*.augments[].sourceTier": f"{endpoint('champion-detail')} tier (1 = strongest, 5 = weakest)",
            "champions.*.augments[].stages": f"{endpoint('champion-detail')}: the pair at each augment pick "
                                             "(1 = first pick), when the provider splits by pick order",
            "champions.*.sourceTier": f"{endpoint('champion-index')} champion tier, in order (1 = strongest, 5 = weakest)",
            "champions.*.population": f"{endpoint('champion-index')} stats.source/stats.region",
            "champions.*.sourceRank": f"{endpoint('champion-index')} rank (1 = first), when given",
            "champions.*.sideWinRate": f"{endpoint('champion-index')} win rate on the blue and red side, when given",
            "champions.*.profile": f"{endpoint('champion-detail')} champion.stats: per-game averages, "
                                   "units in profileUnits, when given",
            "champions.*.high": f"{endpoint('champion-index')} in the provider's high-rank bracket "
                                "(a narrower population), when given; never mixed into the main row",
            "champions.*.augments[].sideWinRate": f"{endpoint('champion-detail')} the pair's win rate per side, when given",
            "champions.*.augments[].availableStages": f"{endpoint('champion-detail')} the picks the augment can be "
                                                      "offered at, when given",
            "champions.*.augments[].high": f"{endpoint('champion-detail')} in the high-rank bracket, when given",
            "champions.*.items": (f"{endpoint('champion-detail')} builds (aramkit_item_sections): buy orders of "
                                  "three items, boots and starting sets; pickRate = row games / champion games"
                                  if item_catalog is not None else f"not provided by the {contract.provider} contract in use"),
            "champions.*.summoners": f"{endpoint('champion-detail')} summoner spell pairs (Riot spell keys), "
                                     "pickRate = share of the champion's games, when given",
            "champions.*.skills": f"{endpoint('champion-detail')} skill max orders (first maxed first), when given",
            "champions.*.augmentPairs": f"{endpoint('champion-detail')} the champion's best augment pairs "
                                        "(augmentNameIds), pickRate = share of the champion's games, when given",
            "champions.*.builds": f"{endpoint('champion-detail')} builds + items (the provider's filtered variant): "
                                  "build families, core sets, buy orders with starters, boots and later items, and "
                                  "items per build slot; rates in percent, each share of the row above it, when given",
        },
        "units": {**_units(contract.source_rate_scale, "appearanceRate", contract.champion_augment_pick_rate_denominator),
                  **_units(contract.source_rate_scale, "pickRate", contract.champion_pick_rate_denominator)},
        "profileUnits": {name: PROFILE_UNITS[name] for name in sorted({n for c in batch.champions for n, _ in c.profile})},
        "populations": {
            "champions": _populations(c.population for c in batch.champions),
            "championAugments": _populations(
                r.population for c in batch.champions for r in c.augments
            ),
        },
        # an empirical check of the undefined denominator, not a definition: ~1000% would fit
        # a share of games (10 players), ~100% a share of champion picks
        "observedPickRateSumPct": round(sum(c["pickRate"] or 0 for c in champions.values()), 1),
        "semantics": {"augments[].winRate": win_rate_semantics(batch)},
        "counts": {"champions": len(champions), "failures": len(failures), "augmentRows": len(all_rows),
                   "augmentRowsResolved": sum(1 for r in all_rows if r["augmentId"]),
                   "augmentRowsWithRate": sum(1 for r in all_rows if r["winRate"] is not None),
                   "augmentRowsWithGames": sum(1 for r in all_rows if r.get("games")),
                   "augmentRowsWithStages": sum(1 for r in all_rows if r.get("stages"))},
        "failures": failures,
        "champions": champions,
    }
    if unknown_items:
        build_feed["itemIdsNotInCatalog"] = sorted(unknown_items)
    return stats_feed, build_feed
