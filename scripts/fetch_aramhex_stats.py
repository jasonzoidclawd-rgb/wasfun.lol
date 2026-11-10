#!/usr/bin/env python3
"""The AramHex gap lane: one atomic refresh over AramHex's public files, run
only while ARAMKit has no release for Riot's current patch.

Owner decision 2026-11-06 18:21Z ("Gap filler, ship now"; an owner-accepted
licence risk: aramhex_contract.ARAMHEX_CONTRACT.rights.basis). The refresh is
the ARAMKit/ARAMGG one (fetch_aramgg_stats.run_refresh: both feeds built,
validated and promoted together, nothing promoted on any failure) with
AramHex's transport and normalizer.

update-data.sh calls this only when the ARAMKit lane exits 4 (ARAMKit is behind
Riot's structural patch). This lane then promotes only a release whose patch IS
the structural patch; anything else is a skip and the ARAMKit lane runs as usual.

The lane runs only when switched on (`WASFUN_ARAMHEX_LANE=on`, or --enable).

Exit codes: 0 promoted, or the release is unchanged · 2 skipped (lane off, no
structural patch, or AramHex has no release for it) · 3 refresh failed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from aramgg_adapter_contract import ContractError, validate_contract_for_ingest
from aramhex_contract import ARAMHEX_CONTRACT
from fetch_aramgg_stats import RefreshFailed, run_refresh, structural_patch_now
from patch_version import parse_patch

ROOT = Path(__file__).resolve().parent.parent
LANE_SWITCH = "WASFUN_ARAMHEX_LANE"
RAW_ARCHIVE_DIR = ROOT / ".aramhex-raw-archive"


def lane_enabled(flag: bool = False) -> bool:
    return flag or os.environ.get(LANE_SWITCH, "").strip().lower() == "on"


def main(argv: list[str] | None = None, *, client=None, normalizer=None, structural: str | None = None,
         **refresh_kwargs) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--force", action="store_true", help="refetch even when the promoted feeds hold this release")
    parser.add_argument("--enable", action="store_true", help=f"run although {LANE_SWITCH} is not 'on'")
    args = parser.parse_args(argv)
    if not lane_enabled(args.enable):
        print(f"AramHex lane skipped: not enabled ({LANE_SWITCH}=on, or --enable for a manual run)")
        return 2
    try:
        validate_contract_for_ingest(ARAMHEX_CONTRACT)
    except ContractError as exc:
        print(f"AramHex lane skipped: contract invalid ({str(exc)[:300]})")
        return 2
    structural = structural if structural is not None else structural_patch_now()
    if structural is None:
        print("AramHex lane skipped: no structural patch (patch-metadata.json) to fill a gap for")
        return 2
    if client is None:
        from aramhex_client import AramhexHttpClient
        client = AramhexHttpClient()
    if normalizer is None:
        from aramhex_normalize import AramhexNormalizer
        normalizer = AramhexNormalizer()
    try:
        release_patch = normalizer.release_patch(client.fetch_version_payload())
    except Exception as exc:  # noqa: BLE001 - any failure here is a failed refresh
        print(f"AramHex release check failed; nothing promoted: {exc}", file=sys.stderr)
        return 3
    try:
        same_patch = parse_patch(release_patch) == parse_patch(structural)
    except ValueError:
        same_patch = False
    if not same_patch:
        print(f"AramHex lane skipped: its newest release is {release_patch}, Riot's patch is {structural}")
        return 2
    try:
        summary = run_refresh(client, normalizer, ARAMHEX_CONTRACT, structural_patch=structural,
                              force=args.force, archive_dir=refresh_kwargs.pop("archive_dir", RAW_ARCHIVE_DIR),
                              **refresh_kwargs)
    except RefreshFailed as exc:
        print(f"AramHex refresh failed at {exc.stage}; nothing promoted, previous feeds kept: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({**summary, "requests": client.requests_made}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
