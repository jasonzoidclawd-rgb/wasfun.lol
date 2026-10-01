#!/usr/bin/env python3
"""Daily statistics snapshots (v3 phase 0).

Carry-over, set debounce and patch deltas all need yesterday's numbers, which
the feeds overwrite. This keeps an append-only copy of each statistics feed per
UTC day under `data/internal/stats-snapshots/<YYYY-MM-DD>/<feed>.json.gz`:

- keyed by the provider's data date, not our fetch date, so a provider that
  stops updating produces no duplicate "new" days;
- write-once: a day that already has a snapshot is never overwritten, so the
  history cannot be rewritten by a re-run;
- the upstream's numbers are patch-to-date (cumulative), so consumers combine
  ONE snapshot with the carried-over prior and never chain snapshots;
- only the two most recent patches are kept (by patch version, not date);
- stored slim (ids and numbers; names are derivable) and gzipped, about
  80 KB a day, because the history lives in git.

Usage:
    python3 scripts/stats_snapshots.py            # snapshot the feeds' data date, then prune
    python3 scripts/stats_snapshots.py --date 2026-09-21
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import shutil
import zlib
from pathlib import Path

from data_paths import INTERNAL_DATA_DIR
from patch_version import patch_key

SNAPSHOT_DIR = INTERNAL_DATA_DIR / "stats-snapshots"
FEEDS = ("augment-stats-feed", "champion-build-feed")
KEEP_PATCHES = 2


# The evidence behind a measured outcome, kept on any row that carries it: the counts, and what population,
# patch and date the win rate measured (and when the provider generated it). A pair row's `population` is the
# provider's ranking/appearance one and `winRatePopulation` the win rate's own; they can differ and stay apart.
# Absent fields stay absent.
OUTCOME_EVIDENCE = ("wins", "games", "population", "winRatePopulation", "winRatePatch", "winRateDate",
                    "winRateGeneratedAt", "winRateMinimumGames")


def _keep(row: dict, keys: tuple[str, ...]) -> dict:
    return {**{k: row[k] for k in keys}, **{k: row[k] for k in OUTCOME_EVIDENCE if k in row}}


def slim(feed: str, doc: dict) -> dict:
    """Drop display names; keep every id and number the model reads, and every outcome's evidence."""
    if feed == "augment-stats-feed":
        rows = [_keep(r, ("sourceSlug", "augmentId", "rarity", "availability", "winRate", "pickRate"))
                for r in doc["rows"]]
        return {**{k: v for k, v in doc.items() if k != "rows"}, "rows": rows}
    champions = {}
    for slug, champ in doc["champions"].items():
        champions[slug] = {
            **{k: v for k, v in champ.items() if k not in ("augments", "items")},
            "augments": [_keep(r, ("rarity", "sourceSlug", "augmentId", "listPosition", "appearanceRate", "winRate"))
                         for r in champ["augments"]],
            "items": {section: [{"items": [i["sourceSlug"] for i in row["items"]],
                                 "pickRate": row["pickRate"], "winRate": row["winRate"]} for row in rows]
                      for section, rows in champ["items"].items()},
        }
    return {**{k: v for k, v in doc.items() if k != "champions"}, "champions": champions}


def read_snapshot(path: Path) -> dict:
    return json.loads(gzip.decompress(path.read_bytes()).decode("utf-8"))


def readable(path: Path) -> bool:
    """False for a truncated or corrupt snapshot (e.g. a write cut short by a full disk)."""
    try:
        read_snapshot(path)
        return True
    except (gzip.BadGzipFile, zlib.error, EOFError, ValueError):
        # corrupt content only: a transient read error (EIO, EMFILE) propagates
        # rather than getting a good snapshot deleted by prune
        return False


def _counts_back(row: dict) -> bool:
    """Whole wins and positive games that can back a rate: 0 <= wins <= games."""
    wins, games = row.get("wins"), row.get("games")
    return (type(wins) is int and type(games) is int and games > 0 and 0 <= wins <= games)


def _counts_possible(row: dict) -> bool:
    """The counts a row states are possible (a provider may state games without wins)."""
    wins, games = row.get("wins"), row.get("games")
    if games is not None and not (type(games) is int and games > 0):
        return False
    return wins is None or (type(wins) is int and 0 <= wins and (games is None or wins <= games))


def _outcome_rows(feed: str, doc: dict) -> dict[tuple[str, str], dict]:
    if feed == "augment-stats-feed":
        return {("", str(r.get("sourceSlug"))): r for r in doc.get("rows") or []}
    return {(slug, str(r.get("sourceSlug"))): r
            for slug, champ in (doc.get("champions") or {}).items() for r in champ.get("augments") or []}


def validate_snapshot_outcomes(feed: str, snapshot: dict, source: dict | None = None) -> list[str]:
    """Problems with the measured outcomes a snapshot keeps, judged on their own terms and never against slim().

    Under champion-specific semantics every pair win rate needs whole wins and positive games that can back it;
    on any row, the counts it states must be possible. Given the feed the snapshot was taken from, every source
    row must be there, keeping its win rate and every outcome-evidence field it carries, unchanged.
    """
    problems: list[str] = []
    rows = _outcome_rows(feed, snapshot)
    status = ((snapshot.get("semantics") or {}).get("augments[].winRate") or {}).get("status")
    must_count = feed == "champion-build-feed" and status == "champion-specific"
    bad = [list(k) for k, r in rows.items()
           if (must_count and r.get("winRate") is not None and not _counts_back(r)) or not _counts_possible(r)]
    if bad:
        problems.append(f"{feed}: {len(bad)} rows whose wins/games cannot back their rate, e.g. {bad[:3]}")
    if source is not None:
        want = _outcome_rows(feed, source)
        missing = [list(k) for k in want if k not in rows]
        if missing:
            problems.append(f"{feed}: {len(missing)} source rows missing from the snapshot, e.g. {missing[:3]}")
        lost = [[*k, f] for k, src in want.items() if k in rows for f in ("winRate", *OUTCOME_EVIDENCE)
                if f in src and (f not in rows[k] or rows[k][f] != src[f])]
        if lost:
            problems.append(f"{feed}: {len(lost)} outcome fields dropped or changed, e.g. {lost[:3]}")
    return problems


# zlib writes its build's OS code into the gzip header (3 on Linux, 19 on macOS). It is fixed to 3 (Unix),
# what the Linux CI has always written, and mtime to 0, so one feed gives the same bytes on every machine.
GZIP_OS = 3


def snapshot_bytes(feed: str, doc: dict, date: str) -> bytes:
    """The gzip snapshot of one feed for one day, without writing it (for atomic promotion)."""
    if not doc.get("patch"):
        raise ValueError(f"{feed} has no patch; refusing to snapshot an unlabelled feed")
    body = json.dumps({"snapshotDate": date, **slim(feed, doc)}, ensure_ascii=False, separators=(",", ":"))
    data = bytearray(gzip.compress(body.encode("utf-8"), mtime=0))
    data[9] = GZIP_OS
    return bytes(data)


def take_snapshot(date: str, data_dir: Path = INTERNAL_DATA_DIR, snap_dir: Path = SNAPSHOT_DIR) -> list[str]:
    """Copy each feed into today's folder unless a readable copy is already there.
    Each file is written to a temporary name and renamed into place, so a failed
    write never leaves a truncated snapshot behind. Returns what was written."""
    written = []
    day = snap_dir / date
    for feed in FEEDS:
        src = data_dir / f"{feed}.json"
        dst = day / f"{feed}.json.gz"
        if not src.exists() or (dst.exists() and readable(dst)):
            continue
        data = snapshot_bytes(feed, json.loads(src.read_text(encoding="utf-8")), date)
        day.mkdir(parents=True, exist_ok=True)
        tmp = dst.with_name(dst.name + ".tmp")
        try:
            tmp.write_bytes(data)
            os.replace(tmp, dst)
        finally:
            tmp.unlink(missing_ok=True)
        written.append(str(dst.relative_to(snap_dir)))
    return written


def index(snap_dir: Path = SNAPSHOT_DIR) -> dict[str, dict[str, str]]:
    """{date: {feed: patch}} for every snapshot on disk."""
    out: dict[str, dict[str, str]] = {}
    if not snap_dir.exists():
        return out
    for day in sorted(p for p in snap_dir.iterdir() if p.is_dir()):
        for feed in FEEDS:
            path = day / f"{feed}.json.gz"
            # an unreadable file is skipped here; take_snapshot rewrites it on the next run
            if path.exists() and readable(path):
                out.setdefault(day.name, {})[feed] = read_snapshot(path)["patch"]
    return out


def prune(snap_dir: Path = SNAPSHOT_DIR, keep: int = KEEP_PATCHES) -> list[str]:
    """Delete days whose snapshots all belong to patches older than the newest `keep`.
    Unreadable files are deleted too: take_snapshot has already rewritten today's,
    so any left are from past days and can never be repaired."""
    removed = []
    if snap_dir.exists():
        for path in sorted(snap_dir.glob("*/*.json.gz")):
            if not readable(path):
                path.unlink()
                removed.append(str(path.relative_to(snap_dir)))
        for day in [p for p in snap_dir.iterdir() if p.is_dir() and not any(p.iterdir())]:
            day.rmdir()
    idx = index(snap_dir)
    patches = sorted({p for feeds in idx.values() for p in feeds.values()}, key=patch_key)
    kept = set(patches[-keep:])
    for day, feeds in idx.items():
        if not set(feeds.values()) & kept:
            shutil.rmtree(snap_dir / day)
            removed.append(day)
    return removed


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", help="default: the champion-build feed's dataDate")
    args = ap.parse_args()
    if not args.date:
        feed = json.loads((INTERNAL_DATA_DIR / "champion-build-feed.json").read_text(encoding="utf-8"))
        if not feed.get("dataDate"):
            raise SystemExit("champion-build-feed has no dataDate; refusing to guess a snapshot date")
        args.date = feed["dataDate"]
    written = take_snapshot(args.date)
    removed = prune()
    print(f"stats snapshots: wrote {written or 'nothing (already snapshotted)'}; pruned {removed or 'nothing'}")


if __name__ == "__main__":
    main()
