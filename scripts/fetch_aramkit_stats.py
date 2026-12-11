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
stops. A new dataPath appears every 1-4 days (stats_freshness.PROVIDER_SOURCE_MAX_AGE).

RIGHTS: an owner-accepted terms risk, not a permission or a licence
(aramkit_contract.ARAMKIT_CONTRACT.rights.basis, owner decision "Switch now",
2026-10-13). ARAMKit can block the lane at any time: a 403/429 fails the
refresh at once and the previous feeds stay.

The lane runs only when switched on (`WASFUN_ARAMKIT_LANE=on`, or --enable for
a manual run).

Gap rule (owner decision 2026-11-06, "Gap filler, ship now"): while a gap lane
is on (the AramHex lane `WASFUN_ARAMHEX_LANE=on`, or the own-data lane
`WASFUN_OWN_STATS_LANE=on`, owner decision 2026-12-11), this lane steps aside, touching
nothing, when ARAMKit's newest release is older than Riot's structural patch
(so AramHex may fill the gap) or older than the feeds already promoted (never
step back a patch). `WASFUN_ARAMHEX_GAP=off` drops the first check only:
update-data.sh sets it to rerun this lane after AramHex had nothing to give.

Exit codes: 0 promoted, or the release is unchanged (feeds kept, `checkedAt`
stamped) · 2 lane not enabled (skipped, nothing touched) · 3 refresh failed
(nothing promoted) · 4 stepped aside under the gap rule (nothing touched).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from aramgg_adapter_contract import ContractError, validate_contract_for_ingest
from aramkit_contract import ARAMKIT_CONTRACT
from data_paths import INTERNAL_DATA_DIR
from fetch_aramgg_stats import FEEDS, RefreshFailed, run_refresh, structural_patch_now
from patch_version import parse_patch

ROOT = Path(__file__).resolve().parent.parent
LANE_SWITCH = "WASFUN_ARAMKIT_LANE"
# raw ARAMKit bytes, kept only so a failed refresh can recover without fetching
# every champion file again (--resume, --replay); never validated, promoted or committed
RAW_ARCHIVE_DIR = ROOT / ".aramkit-raw-archive"
GAP_LANE_SWITCH = "WASFUN_ARAMHEX_LANE"
# the own-data lane (fetch_own_stats.py) fills the same gap, before AramHex
OWN_GAP_LANE_SWITCH = "WASFUN_OWN_STATS_LANE"
GAP_CHECK_SWITCH = "WASFUN_ARAMHEX_GAP"
STEPPED_ASIDE = 4


def _older(patch: str | None, than: str | None) -> bool:
    try:
        return patch is not None and than is not None and parse_patch(patch)[:2] < parse_patch(than)[:2]
    except ValueError:
        return False


def promoted_patch(data_dir: Path = INTERNAL_DATA_DIR) -> str | None:
    """The statistics patch of the promoted feeds, whoever's they are."""
    try:
        patch = json.loads((data_dir / FEEDS[0]).read_text(encoding="utf-8")).get("patch")
    except (OSError, ValueError):
        return None
    return patch if isinstance(patch, str) else None


def gap_lane_on(environ: dict | None = None) -> bool:
    """A gap lane (AramHex or own data) is switched on."""
    env = os.environ if environ is None else environ
    return any(env.get(name, "").strip().lower() == "on" for name in (GAP_LANE_SWITCH, OWN_GAP_LANE_SWITCH))


def gap_reason(release_patch: str, structural: str | None, promoted: str | None,
               environ: dict | None = None) -> str | None:
    """Why this lane steps aside for a gap lane, or None to run as usual."""
    env = os.environ if environ is None else environ
    if not gap_lane_on(env):
        return None
    if _older(release_patch, promoted):
        return f"ARAMKit's newest release is {release_patch}; the promoted feeds already hold {promoted}"
    if env.get(GAP_CHECK_SWITCH, "").strip().lower() != "off" and _older(release_patch, structural):
        return f"ARAMKit's newest release is {release_patch}; Riot's patch is {structural}"
    return None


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
    normalizer = AramkitNormalizer()
    if not args.replay and gap_lane_on():
        try:
            release_patch = normalizer.release_patch(client.fetch_version_payload())
        except Exception as exc:  # noqa: BLE001 - the refresh below reports the same failure
            release_patch = None
            print(f"warning: ARAMKit release check failed ({exc}); running the refresh as usual", file=sys.stderr)
        reason = gap_reason(release_patch, structural, promoted_patch()) if release_patch else None
        if reason:
            print(f"ARAMKit lane stepped aside for the gap lanes: {reason}")
            return STEPPED_ASIDE
    try:
        summary = run_refresh(client, normalizer, ARAMKIT_CONTRACT,
                              structural_patch=structural, force=args.force,
                              resume=args.resume, replay=args.replay, archive_dir=RAW_ARCHIVE_DIR)
    except RefreshFailed as exc:
        print(f"ARAMKit refresh failed at {exc.stage}; nothing promoted, previous feeds kept: {exc}", file=sys.stderr)
        return 3
    print(json.dumps({**summary, "requests": client.requests_made, "dataPath": client.data_path}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
