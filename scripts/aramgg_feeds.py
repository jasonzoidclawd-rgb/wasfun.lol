"""NormalizedAramggBatch → the two internal statistics feeds the site reads.

Provider JSON never reaches this module: it takes the validated normalized
batch, the confirmed contract (for provenance: endpoints, denominators,
population) and the identity contexts, and emits `augment-stats-feed.json` and
`champion-build-feed.json` in their existing shapes, with every statistical
field traceable to provider, endpoint, observation, patch, data version,
population and denominator.

The champion-specific gate lives here too. A feed is `champion-specific` only
when the normalizer marked every row so (with games > 0, which the batch
validator enforces) AND the rows are not, in fact, copies of the global rate.
Nesting under a champion is never evidence.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import timezone

from aramgg_adapter_contract import (
    AramggApiContract,
    DroppedRows,
    NormalizedAramggBatch,
    NormalizedChampion,
    _parse_observed_at,  # noqa: F401  (same timestamp rules as the validator)
)
from augment_stats_identity import resolve_augment
from champion_slug_aliases import canonical_champion_slug
from datetime import datetime

SCHEMA_VERSION = 1
PROVIDER = "aramgg"
TRANSPORT = "developer-api"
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
    """The feed-level status Synergy reads, checked against the data."""
    rows = [r for c in batch.champions for r in c.augments]
    labels = {r.win_rate_semantics for r in rows}
    glob = {r.source_id: r.win_rate_pct for r in batch.global_augments}
    comparable = [r for r in rows if r.source_augment_id in glob]
    equal = sum(1 for r in comparable if abs(r.win_rate_pct - glob[r.source_augment_id]) <= COPY_TOLERANCE_PCT)
    if not rows:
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
            "labelsFromProvider": sorted(labels)}


def _provenance(contract: AramggApiContract, batch: NormalizedAramggBatch, dropped: DroppedRows) -> dict:
    obs = batch.observation
    return {
        "provider": PROVIDER,
        "providerSourceClaim": contract.rights.required_attribution,
        "authorityLineage": f"ARAMGG developer API ({contract.base_url})",
        "transport": TRANSPORT,
        "endpoints": {e.capability: {"method": e.method, "path": e.path} for e in contract.endpoints},
        "population": {"region": contract.population_region, "queue": contract.population_queue},
        # set per feed below: "per-row games" only when that feed's rows carry games
        "sampleSize": None,
        "observation": {"patch": obs.patch, "dataVersion": obs.data_version, "observedAt": obs.observed_at,
                        "semantics": contract.observation_timestamp_semantics,
                        "patchSemantics": contract.patch_semantics,
                        "dataVersionSemantics": contract.data_version_semantics},
        "rights": {
            "attribution": contract.rights.required_attribution,
            "cachePolicy": contract.rights.cache_policy,
            "termsReference": contract.rights.redistribution_terms_reference,
        },
        "droppedZeroGameRows": {
            "globalAugments": list(dropped.global_augments),
            "champions": list(dropped.champions),
            "championAugments": [list(p) for p in dropped.champion_augments],
        },
        "independentCorroboration": None,
    }


def build_feeds(
    batch: NormalizedAramggBatch,
    contract: AramggApiContract,
    *,
    fetched_at: str,
    identity_ctx,
    roster: list[dict],
    dropped: DroppedRows = DroppedRows(),
) -> tuple[dict, dict]:
    """Both feeds, or FeedBuildError. Pure: writes nothing."""
    obs = batch.observation
    observed = datetime.fromisoformat(obs.observed_at.replace("Z", "+00:00")).astimezone(timezone.utc)
    data_date = observed.date().isoformat()
    provenance = _provenance(contract, batch, dropped)
    header = {
        "schemaVersion": SCHEMA_VERSION,
        "fetchedAt": fetched_at,
        "patch": obs.patch,
        "dataVersion": obs.data_version,
        "observedAt": obs.observed_at,
        "dataDate": data_date,
        "provenance": provenance,
    }

    def endpoint(capability: str) -> str:
        e = next(e for e in contract.endpoints if e.capability == capability)
        return f"{e.method} {e.path}"

    # ── global augments ────────────────────────────────────────────────────
    stats_rows = []
    names = {}
    for r in batch.global_augments:
        augment_id, method = resolve_augment(r.source_id, r.source_name, r.rarity, identity_ctx)
        names[r.source_id] = r.source_name
        row = {"sourceSlug": r.source_id, "name": r.source_name, "rarity": r.rarity, "availability": r.availability,
               "winRate": r.win_rate_pct, "pickRate": r.pick_rate_pct, "augmentId": augment_id, "identity": method}
        if r.games is not None:
            row["games"] = r.games
        stats_rows.append(row)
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
            "rows[].availability": f"{endpoint('global-augment-stats')}",
        },
        "units": {"winRate": {"status": "confirmed", "meaning": "percent 0..100",
                              "confirmation": f"converted once from the documented source scale {contract.source_rate_scale}"},
                  "pickRate": {"status": "confirmed", "meaning": contract.global_augment_pick_rate_denominator,
                               "confirmation": "ARAMGG developer documentation"}},
        "counts": {"rows": len(stats_rows), "live": len(live), "liveResolved": sum(1 for r in live if r["augmentId"])},
        "rows": stats_rows,
    }

    # ── champions ──────────────────────────────────────────────────────────
    resolve_champion = champion_resolver(roster)
    ids_by_source = {r["sourceSlug"]: (r["augmentId"], r["identity"]) for r in stats_rows}
    champions: dict[str, dict] = {}
    failures: list[dict] = []
    for champ in batch.champions:
        slug, method = resolve_champion(champ)
        if slug is None:
            failures.append({"slug": None, "sourceSlug": champ.source_champion_id, "reason": "champion not in roster"})
            continue
        if slug in champions:
            raise FeedBuildError(f"two source champions resolve to {slug}")
        rows = []
        for position, r in enumerate(champ.augments, start=1):
            augment_id, identity = ids_by_source.get(r.source_augment_id, (None, "not-in-global-list"))
            row = {"rarity": r.rarity, "sourceSlug": r.source_augment_id, "name": names.get(r.source_augment_id, r.source_augment_id),
                   "listPosition": position, "appearanceRate": r.pick_rate_pct, "winRate": r.win_rate_pct,
                   "augmentId": augment_id, "identity": identity}
            if r.games is not None:
                row["games"] = r.games
            if r.wins is not None:
                row["wins"] = r.wins
            rows.append(row)
        champions[slug] = {"sourceSlug": champ.source_champion_id, "identity": method, "winRate": champ.win_rate_pct,
                           "pickRate": champ.pick_rate_pct, "games": champ.games, "patch": obs.patch,
                           "dataDate": data_date, "augments": rows, "items": {}}
    if len(failures) > max(2, len(batch.champions) // 20):
        raise FeedBuildError(f"{len(failures)} source champions not in the roster: {[f['sourceSlug'] for f in failures][:10]}")

    all_rows = [r for c in champions.values() for r in c["augments"]]
    build_feed = {
        **header,
        "provenance": {**provenance, "sampleSize": "per-row games" if any("games" in r for r in all_rows) else None},
        "feed": "champion-build-feed",
        "patchesSeen": {obs.patch: len(champions)},
        "fieldProvenance": {
            "champions.*.winRate": f"{endpoint('champion-detail')}; denominator: {contract.champion_win_rate_denominator}",
            "champions.*.pickRate": f"{endpoint('champion-detail')}; denominator: {contract.champion_pick_rate_denominator}",
            "champions.*.games": f"{endpoint('champion-detail')}",
            "champions.*.augments[].winRate": f"{endpoint('champion-detail')}; denominator: {contract.champion_augment_win_rate_denominator}; see semantics",
            "champions.*.augments[].appearanceRate": f"{endpoint('champion-detail')}; denominator: {contract.champion_augment_pick_rate_denominator}",
            "champions.*.augments[].games": f"{endpoint('champion-detail')}; meaning: {contract.champion_augment_games_semantics}",
            "champions.*.augments[].augmentId": "CDragon augmentNameId via the global list's identity resolution",
            "champions.*.items": "not provided by the ARAMGG developer contract in use",
        },
        "units": {"appearanceRate": {"status": "confirmed", "meaning": contract.champion_augment_pick_rate_denominator,
                                     "confirmation": "ARAMGG developer documentation"},
                  "pickRate": {"status": "confirmed", "meaning": contract.champion_pick_rate_denominator,
                               "confirmation": "ARAMGG developer documentation"}},
        "semantics": {"augments[].winRate": win_rate_semantics(batch)},
        "counts": {"champions": len(champions), "failures": len(failures), "augmentRows": len(all_rows),
                   "augmentRowsResolved": sum(1 for r in all_rows if r["augmentId"]),
                   "augmentRowsWithGames": sum(1 for r in all_rows if r.get("games"))},
        "failures": failures,
        "champions": champions,
    }
    return stats_feed, build_feed
