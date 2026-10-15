#!/usr/bin/env python3
"""The ARAMKit statistics lane: one atomic refresh over ARAMKit's public files.

The same refresh as the ARAMGG lane (fetch_aramgg_stats.run_refresh: release
check against Riot's structural patch, global list checked before any
per-champion file, both feeds built, validated and promoted together, nothing
promoted on any failure), with ARAMKit's transport and normalizer:

    aramkit.com/en-US page config → newest dataPath (the release)
    → stats/all/augment-rankings.json → stats/all/champion-rankings.json
    → stats/all/champion-details/{id}.json, once per champion, paced 1/s

A release already promoted (same dataPath, same lane version) is not fetched
again: files under a dataPath never change, so a refresh reads the page and
stops. A new dataPath appears about once a day.

RIGHTS: an owner-accepted terms risk, not a permission or a licence
(aramkit_contract.ARAMKIT_CONTRACT.rights.basis, owner decision "Switch now",
2026-10-13). ARAMKit can block the lane at any time: a 403/429 fails the
refresh at once and the previous feeds stay.

The lane runs only when switched on (`WASFUN_ARAMKIT_LANE=on`, or --enable for
a manual run).

Exit codes: 0 promoted, or the release is unchanged (feeds kept, `checkedAt`
stamped) · 2 lane not enabled (skipped, nothing touched) · 3 refresh failed
(nothing promoted).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from aramgg_adapter_contract import ContractError, validate_contract_for_ingest
from aramkit_contract import ARAMKIT_CONTRACT
from fetch_aramgg_stats import RefreshFailed, run_refresh, structural_patch_now

ROOT = Path(__file__).resolve().parent.parent
LANE_SWITCH = "WASFUN_ARAMKIT_LANE"
# raw ARAMKit bytes, kept only so a failed refresh can recover without fetching
# every champion file again (--resume, --replay); never validated, promoted or committed
RAW_ARCHIVE_DIR = ROOT / ".aramkit-raw-archive"


def lane_enabled(flag: bool = False) -> bool:
    return flag or os.environ.get(LANE_SWITCH, "").strip().lower() == "on"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--force", action="store_true", help="refetch even when the promoted feeds hold the current release")
    parser.add_argument("--enable", action="store_true", help=f"run although {LANE_SWITCH} is not 'on' (a manual run)")
    parser.add_argument("--resume", action="store_true",
                        help="fetch only the champions the raw archive doesn't already have for this release")
    parser.add_argument("--replay", action="store_true",
                        help="make no requests; rerun normalize-through-promote from a complete raw archive")
    args = parser.parse_args(argv)
    if args.resume and args.replay:
        parser.error("--resume and --replay are mutually exclusive")
    if not lane_enabled(args.enable):
        print(f"ARAMKit lane skipped: not enabled ({LANE_SWITCH}=on, or --enable for a manual run)")
        return 2
    try:
        validate_contract_for_ingest(ARAMKIT_CONTRACT)
    except ContractError as exc:
        print(f"ARAMKit lane skipped: contract invalid ({str(exc)[:300]})")
        return 2
    from aramkit_client import AramkitHttpClient
    from aramkit_normalize import AramkitNormalizer
    client = AramkitHttpClient()
    structural = structural_patch_now()
    if structural is None:
        print("warning: no structural patch (patch-metadata.json): the patch cross-check is skipped", file=sys.stderr)
    try:
        summary = run_refresh(client, AramkitNormalizer(), ARAMKIT_CONTRACT,
                              structural_patch=structural, force=args.force,
                              resume=args.resume, replay=args.replay, archive_dir=RAW_ARCHIVE_DIR)
    except RefreshFailed as exc:
        print(f"ARAMKit refresh failed at {exc.stage}; nothing promoted, previous feeds kept: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({**summary, "requests": client.requests_made, "dataPath": client.data_path}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
