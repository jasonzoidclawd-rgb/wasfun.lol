#!/usr/bin/env python3
"""The own-data statistics lane (provider "wasfun"): one atomic refresh over our
own match store, run only while ARAMKit has no release for Riot's patch.

Owner decision 2026-12-11 (Jason: "use our own data 去重"; option A, staged
swap, own data first). Stage one: update-data.sh calls this lane when the
ARAMKit lane steps aside (exit 4), BEFORE the AramHex gap lane. It promotes
whole feeds for Riot's structural patch, deduplicated by game content
(wasfun_stats_client.py), and only when the readiness gate passes:

  READY_SHARE of this run's roster champions AND of the current augment pool
  each have at least MIN_GAMES valid games (400 = the product's "not enough
  data" bar, PICK_MIN_GAMES). A patch below the gate is a skip (2), so AramHex
  or ARAMKit fills the gap as before.

The refresh is the shared one (fetch_aramgg_stats.run_refresh: both feeds
built, validated and promoted together, nothing promoted on any failure).
Every number it publishes is ours only: unverified.

The lane runs only when switched on (`WASFUN_OWN_STATS_LANE=on`, or --enable).
`--check` prints the gate and the dedupe counts and promotes nothing.

Exit codes: 0 promoted, or the release is unchanged · 2 skipped (lane off, no
structural patch, no database access, or the gate not met) · 3 refresh failed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys

from aramgg_adapter_contract import ContractError, validate_contract_for_ingest
from data_paths import INTERNAL_DATA_DIR
from fetch_aramgg_stats import RefreshFailed, run_refresh, structural_patch_now
from mayhem_non_cards import PENTAKILL_UPGRADE_ROSTER_IDS
from wasfun_stats_contract import WASFUN_CONTRACT

LANE_SWITCH = "WASFUN_OWN_STATS_LANE"
READY_SHARE = 0.9
MIN_GAMES = 400
# champion games the roster cannot name (a champion newer than this run's catalog): above this share the
# store and the catalog disagree, and the refresh fails rather than publishing a partial table
MAX_UNMAPPED_CHAMPION_SHARE = 0.01


def lane_enabled(flag: bool = False) -> bool:
    return flag or os.environ.get(LANE_SWITCH, "").strip().lower() == "on"


def pool_roster_ids(base_catalog: dict) -> set[str]:
    """The augments Riot's current Mayhem pool offers (CDragon kiwi pool), headliner upgrades excluded."""
    out = set()
    for row in base_catalog.get("augments", []):
        cd = row.get("cdragon") or {}
        if (cd.get("kiwi") or {}).get("pool") and cd.get("rosterId") is not None:
            out.add(str(cd["rosterId"]))
    return out - set(PENTAKILL_UPGRADE_ROSTER_IDS)


def gate(payloads: dict, roster: list[dict], pool: set[str]) -> dict:
    """How far the store is from the gate. `ready` only when both shares reach READY_SHARE."""
    index = payloads["index"]
    champion_ids = {str(c["id"]) for c in roster if str(c.get("id", "")).isdigit()}
    champs_ready = sum(1 for cid in champion_ids if (index.get(cid) or {}).get("games", 0) >= MIN_GAMES)
    totals: dict[str, int] = {}
    for rows in payloads["global"]["heroAugments"].values():
        for aid, row in rows.items():
            totals[aid] = totals.get(aid, 0) + row["games"]
    augs_ready = sum(1 for aid in pool if totals.get(aid, 0) >= MIN_GAMES)
    champ_share = champs_ready / len(champion_ids) if champion_ids else 0.0
    aug_share = augs_ready / len(pool) if pool else 0.0
    return {"minGames": MIN_GAMES, "readyShare": READY_SHARE,
            "champions": [champs_ready, len(champion_ids)], "augments": [augs_ready, len(pool)],
            "ready": champ_share >= READY_SHARE and aug_share >= READY_SHARE}


def main(argv: list[str] | None = None, *, client=None, normalizer=None, structural: str | None = None,
         roster: list[dict] | None = None, base_catalog: dict | None = None, **refresh_kwargs) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--force", action="store_true", help="rebuild even when the promoted feeds hold this release")
    parser.add_argument("--enable", action="store_true", help=f"run although {LANE_SWITCH} is not 'on'")
    parser.add_argument("--check", action="store_true", help="print the gate and dedupe counts; promote nothing")
    parser.add_argument("--patch", help="the patch to count (default: Riot's structural patch)")
    args = parser.parse_args(argv)
    if args.patch and not args.check:
        parser.error("--patch only goes with --check: a promotion always counts Riot's structural patch")
    if not (lane_enabled(args.enable) or args.check):
        print(f"Own-data lane skipped: not enabled ({LANE_SWITCH}=on, or --enable for a manual run)")
        return 2
    try:
        validate_contract_for_ingest(WASFUN_CONTRACT)
    except ContractError as exc:
        print(f"Own-data lane skipped: contract invalid ({str(exc)[:300]})")
        return 2
    structural = args.patch or (structural if structural is not None else structural_patch_now())
    if structural is None:
        print("Own-data lane skipped: no structural patch (patch-metadata.json) to fill a gap for")
        return 2
    if roster is None:
        roster = json.loads((INTERNAL_DATA_DIR / "champions.json").read_text(encoding="utf-8"))["champions"]
    if base_catalog is None:
        base_catalog = json.loads((INTERNAL_DATA_DIR / "augment-base-catalog.json").read_text(encoding="utf-8"))
    if client is None:
        from wasfun_stats_client import WasfunStoreClient
        try:
            client = WasfunStoreClient(structural, roster=roster, base_catalog=base_catalog)
        except RuntimeError as exc:
            print(f"Own-data lane skipped: {exc}")
            return 2
    if normalizer is None:
        from wasfun_stats_normalize import WasfunNormalizer
        normalizer = WasfunNormalizer()
    try:
        quality = client.quality()
        readiness = gate(client.payloads, roster, pool_roster_ids(base_catalog))
    except Exception as exc:  # noqa: BLE001 - any failure reading the store is a failed refresh
        print(f"Own-data store query failed; nothing promoted: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({"patch": structural, "quality": quality, "gate": readiness}, ensure_ascii=False))
    if args.check:
        return 0
    player_games = 10 * (quality.get("matches") or 0)
    unmapped = sum(quality["unmapped"]["champions"].values())
    if player_games and unmapped > MAX_UNMAPPED_CHAMPION_SHARE * player_games:
        print(f"Own-data lane failed: {unmapped} player-games are champions this run's roster does not name: "
              f"{sorted(quality['unmapped']['champions'])[:8]}", file=sys.stderr)
        return 3
    if not readiness["ready"]:
        print(f"Own-data lane skipped: patch {structural} is below the gate "
              f"(champions {readiness['champions'][0]}/{readiness['champions'][1]}, augments "
              f"{readiness['augments'][0]}/{readiness['augments'][1]} with {MIN_GAMES}+ games; need "
              f"{READY_SHARE:.0%} of each)")
        return 2
    try:
        summary = run_refresh(client, normalizer, WASFUN_CONTRACT, structural_patch=structural,
                              force=args.force, roster=roster, **refresh_kwargs)
    except RefreshFailed as exc:
        print(f"Own-data refresh failed at {exc.stage}; nothing promoted, previous feeds kept: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({**summary, "requests": client.requests_made, "quality": quality, "gate": readiness}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
