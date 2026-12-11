"""AramHex public statistics files → NormalizedAramggBatch. The only module that
may know AramHex's field names.

Files (one release = one `data-v<seq>` tag, see aramhex_contract.py):
  latest.json          {seq, patch, mode, path, snapshot_at, matches, ...}  → Observation
  augments.json        {augmentId: {name, rarity}}
  hero_augments.json   {championId: {augmentId: {games, wins, ...}}}       → NormalizedChampionAugment,
                                                                             summed → NormalizedGlobalAugment
  heroes.json          {championId: {games, wins, rank, ...}}              → NormalizedChampion
  hero_spells.json     {championId: {"4+32": {games, wins}}}               → summoner spell pairs

Field names were read from the 16.22 release (seq 13) on 2026-11-06. AramHex's
ids are Riot's: champion keys, and augment ids equal to CommunityDragon roster
ids (all 221 card ids of seq 13 are in our catalog with the same rarity), so
identity comes from our own CDragon catalog exactly as for ARAMKit.

AramHex publishes counts, not tiers or a global augment table. Everything this
module derives is computed from those counts and named in the contract:
global rows are sums over champions; tiers 1..5 are cut from rank at fixed
shares (TIER_SHARES, ARAMKit's 26.21 distribution) so the catalog's S+..C grades
keep their usual spread. Anything this module does not recognise fails closed
with a BatchValidationError, or is left out and listed in `report`.
"""

from __future__ import annotations

import re
from datetime import datetime

from aramgg_adapter_contract import (
    BatchValidationError,
    NormalizedAramggBatch,
    NormalizedChampion,
    NormalizedChampionAugment,
    NormalizedGlobalAugment,
    Observation,
    RateScale,
)
from aramgg_normalize import _id_order, patch_from_client_version, source_id, to_count, to_pct
from aramhex_contract import MODE
from aramkit_normalize import HEADLINER_UPGRADE_IDS, _loadout, load_catalog

PROVIDER = "aramhex"
SCALE: RateScale = "fraction-0-1"
SCHEMA_VERSION = 1
# cumulative share of the ranked list that ends each tier 1..5 (ARAMKit 26.21: champions
# 17/36/66/45/9 of 173, augments 23/54/80/57/12 of 226 — both close to these shares)
TIER_SHARES = (0.10, 0.31, 0.68, 0.94, 1.0)
# AramHex's suggested smoothing for thin pairs (AGENTS.md): only orders a champion's rows
SMOOTHING_GAMES = 300
SPELL_PAIR_RE = re.compile(r"^(\d+)\+(\d+)$")
# a release with more than this share of ranked champions missing augment rows is broken
MAX_MISSING_DETAIL_SHARE = 0.05


def release(version: object) -> dict:
    """latest.json, checked: one regular-ruleset, approved release with its tag and cut-off."""
    if not isinstance(version, dict):
        raise BatchValidationError("AramHex latest.json: not an object")
    if version.get("schema_version") != SCHEMA_VERSION:
        raise BatchValidationError(f"AramHex latest.json: schema_version {version.get('schema_version')!r} is not 1")
    if version.get("mode") != MODE:
        raise BatchValidationError(f"AramHex latest.json: mode {version.get('mode')!r} is not {MODE!r}")
    # AramHex dropped release_status from data-v14 (2026-11-08) and added a closed `window`. A field that is
    # present must still say "approved"; an absent one is accepted only with a window that ends at the cut-off.
    if "release_status" in version:
        if version["release_status"] != "approved":
            raise BatchValidationError(f"AramHex latest.json: release_status {version['release_status']!r}")
    else:
        window = version.get("window")
        if not isinstance(window, dict) or window.get("end_exclusive") != version.get("snapshot_at"):
            raise BatchValidationError("AramHex latest.json: no release_status and no window ending at snapshot_at")
    seq = version.get("seq")
    if isinstance(seq, bool) or not isinstance(seq, int) or seq < 1:
        raise BatchValidationError(f"AramHex latest.json: seq {seq!r} is not a positive integer")
    game_patch = version.get("patch")
    patch = patch_from_client_version(game_patch, "AramHex latest.json patch")
    path = version.get("path")
    if path != f"patches/{game_patch}/{MODE}":
        raise BatchValidationError(f"AramHex latest.json: path {path!r} is not patches/{game_patch}/{MODE}")
    snapshot = version.get("snapshot_at")
    try:
        cut_off = datetime.fromisoformat(str(snapshot).replace("Z", "+00:00"))
    except ValueError:
        raise BatchValidationError(f"AramHex latest.json: snapshot_at {snapshot!r} is not ISO-8601") from None
    if cut_off.tzinfo is None:
        raise BatchValidationError("AramHex latest.json: snapshot_at has no zone")
    matches = to_count(version.get("matches"), "AramHex latest.json matches")
    if not matches:
        raise BatchValidationError("AramHex latest.json: no valid matches")
    return {"gamePatch": game_patch, "patch": patch, "seq": seq, "path": path, "matches": matches,
            "dataVersion": f"aramhex/{game_patch}-{MODE}-seq{seq}", "observedAt": cut_off.isoformat(),
            "dataDate": cut_off.date().isoformat()}


def tiers_by_rank(ids_in_rank_order: list[str]) -> dict[str, int]:
    """1..5 from position in the ranked list, cut at TIER_SHARES."""
    n = len(ids_in_rank_order)
    out: dict[str, int] = {}
    for i, key in enumerate(ids_in_rank_order):
        share = (i + 1) / n
        out[key] = next(t for t, cut in enumerate(TIER_SHARES, start=1) if share <= cut + 1e-9)
    return out


def _outcome(row: object, where: str) -> tuple[int, int]:
    if not isinstance(row, dict):
        raise BatchValidationError(f"{where}: not an object")
    games = to_count(row.get("games"), f"{where} games")
    wins = to_count(row.get("wins"), f"{where} wins")
    if games is None or wins is None:
        raise BatchValidationError(f"{where}: games or wins missing")
    if wins > games:
        raise BatchValidationError(f"{where}: more wins than games")
    return games, wins


def _object(payload: object, where: str) -> dict:
    if not isinstance(payload, dict) or not payload:
        raise BatchValidationError(f"{where}: not a non-empty object")
    return payload


class AramhexNormalizer:
    """Maps AramHex's files. See the module docstring.

    `provider`, `population` and `_release` are the only provider-specific parts: the own-data lane
    (wasfun_stats_normalize.WasfunNormalizer) reuses every count-to-row rule below with its own release."""

    provider = PROVIDER
    population = "tencent/CN"

    @staticmethod
    def _release(version: object) -> dict:
        return release(version)

    def __init__(self, catalog: dict[str, dict] | None = None) -> None:
        self.catalog = catalog if catalog is not None else load_catalog()
        self.report: dict = {}

    # ── release ────────────────────────────────────────────────────────────
    def release_identity(self, version: object) -> str:
        return self._release(version)["dataVersion"]

    def release_patch(self, version: object) -> str:
        return self._release(version)["patch"]

    def check_lists(self, version: object, global_payload: object, index_payload: object) -> None:
        self._release(version)
        self._pairs(global_payload)
        self._heroes(index_payload)

    # ── heroes.json ────────────────────────────────────────────────────────
    @staticmethod
    def _heroes(index_payload: object) -> dict[str, dict]:
        heroes = _object(index_payload, "heroes.json")
        for cid, row in heroes.items():
            if not str(cid).isdigit():
                raise BatchValidationError(f"heroes.json: id {cid!r} is not a Riot numeric key")
            _outcome(row, f"heroes.json {cid}")
        return heroes

    def champion_ids(self, index_payload: object) -> list[str]:
        """Champions with games, in AramHex's rank order (rank, then id)."""
        heroes = self._heroes(index_payload)
        played = [cid for cid, row in heroes.items() if row["games"]]
        return sorted(played, key=lambda cid: (_rank_of(heroes[cid]), _id_order(cid)))

    # ── augments.json + hero_augments.json ─────────────────────────────────
    @staticmethod
    def _pairs(global_payload: object) -> tuple[dict, dict]:
        if not isinstance(global_payload, dict):
            raise BatchValidationError("AramHex global payload: not an object")
        cards = _object(global_payload.get("augments"), "augments.json")
        pairs = _object(global_payload.get("heroAugments"), "hero_augments.json")
        for aid, card in cards.items():
            if not isinstance(card, dict) or card.get("rarity") not in ("prismatic", "gold", "silver"):
                raise BatchValidationError(f"augments.json {aid}: rarity {card!r} is not prismatic/gold/silver")
        for cid, rows in pairs.items():
            if not str(cid).isdigit() or not isinstance(rows, dict):
                raise BatchValidationError(f"hero_augments.json {cid!r}: not a champion's rows")
        return cards, pairs

    def _global_augments(self, version: dict, global_payload: object) -> list[NormalizedGlobalAugment]:
        cards, pairs = self._pairs(global_payload)
        totals: dict[str, list[int]] = {}
        for cid, rows in pairs.items():
            for aid, row in rows.items():
                games, wins = _outcome(row, f"hero_augments.json {cid} {aid}")
                t = totals.setdefault(str(aid), [0, 0])
                t[0] += games
                t[1] += wins
        not_in_catalog, upgrades, rarity_differs = [], [], []
        kept: list[tuple[str, dict, int, int]] = []
        for aid, (games, wins) in totals.items():
            if aid in HEADLINER_UPGRADE_IDS:
                upgrades.append(aid)
                continue
            card = self.catalog.get(aid)
            if card is None:
                not_in_catalog.append(aid)
                continue
            theirs = (cards.get(aid) or {}).get("rarity")
            if theirs is not None and theirs != card["rarity"]:
                rarity_differs.append([aid, theirs, card["rarity"]])
            if games:
                kept.append((aid, card, games, wins))
        kept.sort(key=lambda r: (-(r[3] / r[2]), -r[2], _id_order(r[0])))
        tiers = tiers_by_rank([r[0] for r in kept])
        player_games = version["matches"] * 10
        out = [NormalizedGlobalAugment(
            source_id=aid, source_name=card["name"], rarity=card["rarity"],  # type: ignore[arg-type]
            availability="live", win_rate_pct=to_pct(wins / games, SCALE, f"augment {aid} win rate"),  # type: ignore[arg-type]
            pick_rate_pct=to_pct(games / player_games, SCALE, f"augment {aid} pick rate"),  # type: ignore[arg-type]
            games=games, wins=wins, source_key=card["augmentId"], population=self.population,
            source_rank=rank, source_tier=tiers[aid],
        ) for rank, (aid, card, games, wins) in enumerate(kept, start=1)]
        self.report["augmentsNotInCatalog"] = sorted(not_in_catalog, key=_id_order)
        self.report["headlinerUpgradesExcluded"] = sorted(upgrades, key=_id_order)
        # our catalog's rarity wins; a disagreement is reported, never silently taken
        self.report["rarityDiffersFromCatalog"] = rarity_differs
        return out

    def global_rows(self, version: object, global_augments: object) -> tuple[NormalizedGlobalAugment, ...]:
        return tuple(self._global_augments(self._release(version), global_augments))

    # ── one champion ───────────────────────────────────────────────────────
    def _champion_augments(self, cid: str, rows: object, champion_games: int, champion_wr: float,
                           found: dict) -> tuple[NormalizedChampionAugment, ...]:
        if not isinstance(rows, dict) or not rows:
            found["championAugmentsMissing"].append(cid)
            return ()
        scored = []
        for aid, row in rows.items():
            aid = source_id(aid, f"hero_augments.json {cid} augment id")
            if aid in HEADLINER_UPGRADE_IDS:
                continue
            card = self.catalog.get(aid)
            if card is None:
                found["championAugmentsNotInCatalog"].append([cid, aid])
                continue
            games, wins = _outcome(row, f"hero_augments.json {cid} {aid}")
            if not games:
                continue
            if games > champion_games:
                raise BatchValidationError(f"hero_augments.json {cid} {aid}: more games than the champion played")
            smoothed = (wins + champion_wr * SMOOTHING_GAMES) / (games + SMOOTHING_GAMES)
            scored.append((smoothed, games, aid, card, wins))
        scored.sort(key=lambda r: (-r[0], -r[1], _id_order(r[2])))
        # AramHex publishes no pair tier. Cut one from this champion's own order at TIER_SHARES, as the
        # champion and global tiers are: ARAMKit's 26.21 pair tiers fall in that order with the same shares,
        # and the champion pages' tier letters and the overlay's tiers read it.
        tiers = tiers_by_rank([r[2] for r in scored])
        return tuple(NormalizedChampionAugment(
            source_augment_id=aid, rarity=card["rarity"],
            win_rate_pct=to_pct(wins / games, SCALE, f"{cid} {aid} win rate"),
            pick_rate_pct=to_pct(games / champion_games, SCALE, f"{cid} {aid} pick rate"),
            games=games, wins=wins, win_rate_semantics="champion-specific", population=self.population,
            source_rank=rank, source_tier=tiers[aid],
        ) for rank, (_, games, aid, card, wins) in enumerate(scored, start=1))

    @staticmethod
    def _summoner_rows(cid: str, spells: object, champion_games: int, found: dict) -> list[dict] | None:
        """hero_spells.json → ARAMKit's summoner row shape, so aramkit_normalize._loadout reads it."""
        if not isinstance(spells, dict):
            return None
        rows = []
        for pair, row in spells.items():
            match = SPELL_PAIR_RE.fullmatch(str(pair))
            if match is None:
                found["loadoutNotRecognised"].append([cid, f"spell pair {pair!r}"])
                continue
            games, wins = _outcome(row, f"hero_spells.json {cid} {pair}")
            if games > champion_games:
                raise BatchValidationError(f"hero_spells.json {cid} {pair}: more games than the champion played")
            if games:
                rows.append({"spells": [{"id": int(match.group(1))}, {"id": int(match.group(2))}],
                             "sampleCount": games, "winRate": wins / games, "pickRate": games / champion_games})
        return rows

    # ── the batch ──────────────────────────────────────────────────────────
    def normalize(self, version: object, global_augments: object, index: object,
                  details: dict[str, object]) -> NormalizedAramggBatch:
        self.report = {}
        rel = self._release(version)
        glob = self._global_augments(rel, global_augments)
        heroes = self._heroes(index)
        wanted = self.champion_ids(index)
        if sorted(details) != sorted(wanted):
            raise BatchValidationError(f"champion payloads for {len(details)} champions, heroes.json lists {len(wanted)}")
        tiers = tiers_by_rank(wanted)
        found: dict[str, list] = {"championAugmentsMissing": [], "championAugmentsNotInCatalog": [],
                                  "loadoutNotRecognised": [], "augmentPairsNotInCatalog": []}
        champions: list[NormalizedChampion] = []
        for rank, cid in enumerate(wanted, start=1):
            games, wins = _outcome(heroes[cid], f"heroes.json {cid}")
            detail = details[cid] if isinstance(details[cid], dict) else {}
            summoners = self._summoner_rows(cid, detail.get("spells"), games, found)
            champions.append(NormalizedChampion(
                source_champion_id=cid,
                win_rate_pct=to_pct(wins / games, SCALE, f"heroes.json {cid} win rate"),  # type: ignore[arg-type]
                pick_rate_pct=to_pct(games / rel["matches"], SCALE, f"heroes.json {cid} pick rate"),
                games=games,
                augments=self._champion_augments(cid, detail.get("augments"), games, wins / games, found),
                population=self.population,
                source_tier=tiers[cid],
                source_rank=rank,
                loadout=_loadout(cid, {"summoners": summoners}, self.catalog, found) if summoners else None,
            ))
        if len(found["championAugmentsMissing"]) > MAX_MISSING_DETAIL_SHARE * max(1, len(wanted)):
            raise BatchValidationError(
                f"{len(found['championAugmentsMissing'])} of {len(wanted)} champions have no augment rows: "
                "the release is incomplete")
        self.report.update({
            **found,
            "championsWithoutGames": sorted((cid for cid in heroes if cid not in wanted), key=_id_order),
            "derived": {"tierShares": list(TIER_SHARES), "smoothingGames": SMOOTHING_GAMES},
            "sourceDates": {"earliest": rel["dataDate"], "latest": rel["dataDate"], "spreadDays": 0},
            "release": {"seq": rel["seq"], "matches": rel["matches"], "snapshotAt": rel["observedAt"]},
        })
        return NormalizedAramggBatch(
            observation=Observation(patch=rel["patch"], observed_at=rel["observedAt"], data_date=rel["dataDate"],
                                    data_version=rel["dataVersion"], provider=self.provider,
                                    source_patch=rel["gamePatch"], published_at=None),
            global_augments=tuple(glob),
            champions=tuple(champions),
        )


def _rank_of(row: dict) -> int:
    rank = row.get("rank")
    return rank if isinstance(rank, int) and not isinstance(rank, bool) and rank > 0 else 10**6
