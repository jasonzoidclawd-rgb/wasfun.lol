#!/usr/bin/env python3
"""A2 reproduction: does a candidate's champion snapshot keep each measured pair WR's evidence?

Reads the candidate's champion-build feed and its snapshot of the feed's data date directly (json + gzip only:
no repo code), and prints what the proof packet's reconciliation/a2.txt printed, plus the per-field counts.

    python3 a2_snapshot_check.py <candidate-dir>
"""

import gzip
import hashlib
import json
import sys
from pathlib import Path

EVIDENCE = ("wins", "games", "population", "winRatePopulation", "winRatePatch", "winRateDate",
            "winRateGeneratedAt", "winRateMinimumGames")

root = Path(sys.argv[1])
feed = json.loads((root / "champion-build-feed.json").read_text(encoding="utf-8"))
snap_path = root / "stats-snapshots" / feed["dataDate"] / "champion-build-feed.json.gz"
raw = snap_path.read_bytes()
snap = json.loads(gzip.decompress(raw))

src = {(slug, r["sourceSlug"]): r for slug, c in feed["champions"].items() for r in c["augments"]}
rows = {(slug, r["sourceSlug"]): r for slug, c in snap["champions"].items() for r in c["augments"]}
measured = {k: r for k, r in rows.items() if r.get("winRate") is not None}
counts_ok = [k for k, r in measured.items() if type(r.get("wins")) is int and type(r.get("games")) is int
             and r["games"] > 0 and 0 <= r["wins"] <= r["games"]]
src_measured = [r for r in src.values() if r.get("winRate") is not None]

print(f"snapshot: {snap_path.relative_to(root)} sha256 {hashlib.sha256(raw).hexdigest()} gzip OS byte {raw[9]}")
print(f"snapshot measured rows: {len(measured)}")
print(f"snapshot measured rows without wins or games: {sum(1 for r in measured.values() if 'wins' not in r or 'games' not in r)}")
print(f"snapshot measured rows whose wins/games cannot back the rate: {len(measured) - len(counts_ok)}")
print(f"snapshot measured rows without winRatePopulation/winRatePatch/winRateDate: "
      f"{sum(1 for r in measured.values() if not {'winRatePopulation', 'winRatePatch', 'winRateDate'} <= r.keys())}")
print(f"snapshot row keys: {sorted(set().union(*(r.keys() for r in rows.values())))}")
print(f"snapshot semantics: {json.dumps(snap.get('semantics', {}).get('augments[].winRate', {}).get('status'))}")
print(f"main feed measured rows: {len(src_measured)} with integer wins and games > 0: "
      f"{sum(1 for r in src_measured if type(r.get('wins')) is int and type(r.get('games')) is int and r['games'] > 0)}")
print(f"source rows missing from the snapshot: {sum(1 for k in src if k not in rows)}")
for f in ("winRate", *EVIDENCE):
    have = sum(1 for r in src.values() if f in r)
    lost = sum(1 for k, r in src.items() if f in r and (k not in rows or rows[k].get(f, object()) != r[f]))
    print(f"  {f}: feed rows with it {have}, dropped or changed in the snapshot {lost}")

# the all-champion feed's snapshot (runbook section 16): the same evidence, where its rows carry any
stats = json.loads((root / "augment-stats-feed.json").read_text(encoding="utf-8"))
sraw = (root / "stats-snapshots" / stats["dataDate"] / "augment-stats-feed.json.gz").read_bytes()
srows = {r["sourceSlug"]: r for r in json.loads(gzip.decompress(sraw))["rows"]}
print(f"augment-stats snapshot sha256 {hashlib.sha256(sraw).hexdigest()}: rows {len(srows)} of {len(stats['rows'])}")
for f in ("winRate", *EVIDENCE):
    have = [r for r in stats["rows"] if f in r]
    lost = sum(1 for r in have if srows.get(r["sourceSlug"], {}).get(f, object()) != r[f])
    print(f"  {f}: feed rows with it {len(have)}, dropped or changed in the snapshot {lost}")
