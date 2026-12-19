"""Drop old patches' games from the Supabase match store once the BigQuery copy holds them.

Owner request 2026-12-17 (Jason, 「舊版資料就不存了」): the free Supabase plan has a 500 MB database quota and the
match store was 1,060 MB (telemetry_participants 929 MB), with temp files of big reads failing on "No space left
on device". BigQuery (scripts/bigquery_mirror.py, which merges and never truncates game tables) keeps every game.

Owner card 2026-12-17 (「Supabase 只留最近 7 天」): with --keep-days 7, games stored more than 7 days ago go too, even
of the current patch. Whole-patch statistics read the BigQuery copy instead (scripts/match_store.py).

Kept in Supabase:
- games stored in the last --keep-days days (when set), and the current patch (public/data/pipeline-status.json structural.patch), any newer label, and with
  --keep-patches 2 the release before it;
- every game with augment-screen reads (telemetry_round_choices): the offer-odds model pools the previous patch's
  screens (scripts/augment_offer_model.py), they are rare and small;
- labels that are not patches, ingested_games (the upload dedupe ledger: a pruned game is never stored again) and
  telemetry_batches.
Deleted: the other games of older patches (telemetry_matches; participants and round choices cascade), only when
BigQuery has the game with the same participant count and damage sum. A game that does not match stays and is
reported.

Deletes run in chunks with a pause, and wait while the WAL folder is over WAL_CEILING_BYTES: on a nearly full disk
a burst of WAL could stop the database. A plain VACUUM follows, so the freed space is reused by new games; the
files only shrink with --vacuum-full, which locks each table while it rewrites it and needs free disk the size of
the rows kept (never run by the workflow).

Env: SUPABASE_DB_URL (+ psql, or PSQL=path), BQ_MIRROR_PROJECT_ID, BQ_MIRROR_SA_JSON.
usage: prune_old_patches.py [--apply] [--keep-patches 1|2] [--keep-days N] [--current 26.24] [--vacuum-full]
       prune_old_patches.py --compact-only   (VACUUM FULL the match tables; owner card 2026-12-19)
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Callable, Iterable

from bigquery_mirror import DATASET, BigQuery, find_psql
from patch_version import RELEASES_PER_YEAR, parse_patch

ROOT = Path(__file__).resolve().parent.parent
CHUNK = 1000                         # matches per DELETE (about 10,000 participant rows)
PAUSE_SECONDS = 10
WAL_CEILING_BYTES = 384 * 1024 ** 2  # max_wal_size is 1 GB; the folder was 128 MB on 2026-12-17
WAL_WAITS = 30                       # minutes of waiting for the WAL to drop before giving up
MAX_UNVERIFIED = 10_000              # more than this means the copy is behind: stop instead of listing them
CHECK_FIELDS = {"fields": [{"name": "game_hash", "type": "STRING", "mode": "REQUIRED"},
                           {"name": "n", "type": "INT64", "mode": "REQUIRED"},
                           {"name": "dmg", "type": "INT64", "mode": "REQUIRED"},
                           {"name": "fill", "type": "INT64", "mode": "REQUIRED"}]}


def release(patch: str) -> tuple[int, int]:
    return parse_patch(patch)[:2]


def previous_release(patch: str) -> tuple[int, int]:
    major, minor = release(patch)
    return (major - 1, RELEASES_PER_YEAR) if minor == 1 else (major, minor - 1)


def old_labels(labels: Iterable[str], current: str, keep_patches: int) -> list[str]:
    """Labels of releases before the kept ones. Non-patch labels are never old."""
    if keep_patches not in (1, 2):
        raise ValueError("keep_patches must be 1 or 2")
    oldest_kept = release(current) if keep_patches == 1 else previous_release(current)
    out = []
    for label in labels:
        try:
            if release(label) < oldest_kept:
                out.append(label)
        except ValueError:
            continue
    return sorted(out, key=release)


def current_patch(path: Path = ROOT / "public/data/pipeline-status.json") -> str:
    patch = json.loads(path.read_text())["structural"]["patch"]
    major, minor = release(patch)
    return f"{major}.{minor}"


def quoted(labels: Iterable[str]) -> str:
    for label in labels:
        parse_patch(label)  # only patch-shaped text reaches the SQL
    return ", ".join(f"'{label}'" for label in labels)


def prune_predicate(labels: list[str], keep_days: int = 0) -> str:
    """Which games are old: a release before the kept ones, or (keep_days > 0) stored more than keep_days ago."""
    parts = []
    if labels:
        parts.append(f"m.patch in ({quoted(labels)})")
    if keep_days:
        if not isinstance(keep_days, int) or keep_days < 1:
            raise ValueError("keep_days must be a positive whole number")
        parts.append(f"m.ingested_at < now() - interval '{keep_days} days'")
    if not parts:
        raise ValueError("nothing to prune: no old patches and no keep_days")
    return "(" + " or ".join(parts) + ")"


def candidates_sql(predicate: str) -> str:
    """Old games without screen reads, with the numbers BigQuery must match: participant count, damage sum and how
    many rows carry replay stats (the replay route fills them in later, after the hourly copy)."""
    return (
        "select coalesce(json_agg(json_build_array(game_hash, n, dmg, fill)), '[]'::json)::text from ("
        "select m.game_hash, count(p.slot)::int as n, coalesce(sum(p.damage_to_champions), 0)::bigint as dmg, "
        "count(p.heals_on_teammates)::int as fill "
        "from public.telemetry_matches m left join public.telemetry_participants p using (game_hash) "
        f"where {predicate} and not exists "
        "(select 1 from public.telemetry_round_choices r where r.game_hash = m.game_hash) "
        "group by m.game_hash) t")


def check_sql(project: str) -> str:
    """Staged games whose BigQuery copy is missing or differs (participant count, damage sum, replay fills)."""
    d = f"`{project}.{DATASET}`"
    return (f"SELECT c.game_hash FROM {d}._stage_prune_check c "
            f"LEFT JOIN {d}.telemetry_matches m ON m.game_hash = c.game_hash "
            f"LEFT JOIN (SELECT game_hash, COUNT(*) AS n, COALESCE(SUM(damage_to_champions), 0) AS dmg, "
            f"COUNT(heals_on_teammates) AS fill "
            f"FROM {d}.telemetry_participants WHERE game_hash IN (SELECT game_hash FROM {d}._stage_prune_check) "
            f"GROUP BY game_hash) p ON p.game_hash = c.game_hash "
            f"WHERE m.game_hash IS NULL OR COALESCE(p.n, 0) != c.n OR COALESCE(p.dmg, 0) != c.dmg "
            f"OR COALESCE(p.fill, 0) != c.fill "
            f"LIMIT {MAX_UNVERIFIED + 1}")


def delete_sql(hashes: list[str], predicate: str) -> str:
    for h in hashes:
        if not h.isalnum():
            raise ValueError(f"unexpected game hash {h!r}")
    listed = ", ".join(f"'{h}'" for h in hashes)
    # the age and screen-read guards are checked again at delete time
    return (f"delete from public.telemetry_matches m where m.game_hash in ({listed}) "
            f"and {predicate} and not exists "
            "(select 1 from public.telemetry_round_choices r where r.game_hash = m.game_hash)")


WAL_SQL = "select coalesce(sum(size), 0)::bigint from pg_ls_waldir()"
SIZES_SQL = ("select json_object_agg(relname, pg_total_relation_size(oid))::text from pg_class "
             "where relnamespace = 'public'::regnamespace and relname in "
             "('telemetry_matches', 'telemetry_participants', 'telemetry_round_choices')")


class Psql:
    """One statement per call through psql; returns its single text cell."""

    def __init__(self, url: str, psql: str, run: Callable[[list[str]], str] | None = None,
                 settings: tuple[str, ...] = ()):
        self.url, self.psql, self.settings = url, psql, settings
        self._run = run or self._subprocess

    @staticmethod
    def _subprocess(argv: list[str]) -> str:
        proc = subprocess.run(argv, capture_output=True, text=True)
        if proc.returncode:
            # psql's stderr can echo the connection string on some errors: print only its last line
            tail = (proc.stderr.strip().splitlines() or [""])[-1]
            raise RuntimeError(f"psql exited {proc.returncode}: {tail[:300]}")
        return proc.stdout.strip()

    def __call__(self, sql: str) -> str:
        return self._run([self.psql, self.url, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1",
                          "-c", "set statement_timeout = '15min'",
                          # sorts and hashes in memory: temp files failed on a full disk (2026-12-17)
                          "-c", "set work_mem = '64MB'",
                          *[arg for setting in self.settings for arg in ("-c", setting)], "-c", sql])


def wait_for_wal(db: Callable[[str], str], sleep: Callable[[float], None]) -> None:
    for _ in range(WAL_WAITS):
        if int(db(WAL_SQL) or 0) <= WAL_CEILING_BYTES:
            return
        sleep(60)
    raise RuntimeError(f"WAL folder stayed over {WAL_CEILING_BYTES // 1024 ** 2} MB for {WAL_WAITS} minutes")


def prune(db: Callable[[str], str], bq: BigQuery, current: str, keep_patches: int, apply: bool,
          vacuum_full: bool = False, sleep: Callable[[float], None] = time.sleep, keep_days: int = 0) -> dict:
    labels = json.loads(db("select coalesce(json_agg(distinct patch), '[]'::json)::text "
                           "from public.telemetry_matches where patch is not null") or "[]")
    old = old_labels(labels, current, keep_patches)
    report: dict = {"current": current, "keepPatches": keep_patches, "keepDays": keep_days, "oldPatches": old,
                    "apply": apply}
    if not old and not keep_days:
        return {**report, "candidates": 0, "deleted": 0}
    predicate = prune_predicate(old, keep_days)
    rows = json.loads(db(candidates_sql(predicate)) or "[]")
    report["candidates"] = len(rows)
    report["participants"] = sum(row[1] for row in rows)
    if not rows:
        return {**report, "deleted": 0}
    bq.load("_stage_prune_check", [{"game_hash": h, "n": n, "dmg": d, "fill": f} for h, n, d, f in rows], truncate=True,
            fields=CHECK_FIELDS)
    unverified = {r["game_hash"] for r in bq.query(check_sql(bq.project))}
    if len(unverified) > MAX_UNVERIFIED:
        raise RuntimeError(f"over {MAX_UNVERIFIED} old games are not in BigQuery yet: run the mirror first")
    report["notInBigQuery"] = len(unverified)
    report["notInBigQuerySample"] = sorted(unverified)[:5]
    verified = [row[0] for row in rows if row[0] not in unverified]
    report["verified"] = len(verified)
    if not apply:
        return {**report, "deleted": 0}
    report["sizesBefore"] = json.loads(db(SIZES_SQL) or "{}")
    deleted = 0
    for start in range(0, len(verified), CHUNK):
        wait_for_wal(db, sleep)
        db(delete_sql(verified[start:start + CHUNK], predicate))
        deleted += len(verified[start:start + CHUNK])
        sleep(PAUSE_SECONDS)
    report["deleted"] = deleted
    for table in ("telemetry_participants", "telemetry_matches", "telemetry_round_choices"):
        wait_for_wal(db, sleep)
        db(f"vacuum ({'full, ' if vacuum_full else ''}analyze) public.{table}")
    report["sizesAfter"] = json.loads(db(SIZES_SQL) or "{}")
    return report


COMPACT_TABLES = ("telemetry_participants", "telemetry_matches", "telemetry_round_choices")
DB_SIZE_SQL = "select pg_database_size(current_database())"
LOCK_TRIES = 5


def compact(db: Callable[[str], str], sleep: Callable[[float], None] = time.sleep) -> dict:
    """Give the space of deleted games back to the disk (owner card 2026-12-19 「一次鎖表整理」): VACUUM FULL rewrites
    each table and its indexes, locking it while it runs. Uploads wait in R2 meanwhile and drain later. The caller
    sets a short lock_timeout, so a table busy with a long read is retried instead of queueing every writer behind
    the VACUUM."""
    report: dict = {"databaseBefore": int(db(DB_SIZE_SQL) or 0), "sizesBefore": json.loads(db(SIZES_SQL) or "{}"),
                    "tables": {}}
    for table in COMPACT_TABLES:
        for attempt in range(1, LOCK_TRIES + 1):
            wait_for_wal(db, sleep)
            started = time.monotonic()
            try:
                db(f"vacuum (full, analyze) public.{table}")
            except RuntimeError as error:
                if "lock timeout" not in str(error) or attempt == LOCK_TRIES:
                    raise
                sleep(60)
                continue
            report["tables"][table] = {"attempts": attempt, "seconds": round(time.monotonic() - started, 1)}
            break
    report["sizesAfter"] = json.loads(db(SIZES_SQL) or "{}")
    report["databaseAfter"] = int(db(DB_SIZE_SQL) or 0)
    return report


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--apply", action="store_true", help="delete; without it only count and check")
    ap.add_argument("--keep-patches", type=int, default=1, choices=(1, 2))
    ap.add_argument("--keep-days", type=int, default=0,
                    help="also drop games stored more than N days ago (0 = off; owner card 2026-12-17: 7)")
    ap.add_argument("--current", help="current patch (default: public/data/pipeline-status.json)")
    ap.add_argument("--vacuum-full", action="store_true",
                    help="rewrite the tables to give the space back (locks each table; needs free disk)")
    ap.add_argument("--compact-only", action="store_true",
                    help="only VACUUM FULL the match tables (no deletes, no BigQuery check)")
    args = ap.parse_args()
    project, key = os.environ.get("BQ_MIRROR_PROJECT_ID"), os.environ.get("BQ_MIRROR_SA_JSON")
    url, psql = os.environ.get("SUPABASE_DB_URL"), find_psql()
    if args.compact_only:
        if not (url and psql):
            print("compact needs SUPABASE_DB_URL and psql", file=sys.stderr)
            return 2
        # psql's error tail carries "canceling statement due to lock timeout"
        print(json.dumps(compact(Psql(url, psql, settings=("set lock_timeout = '20s'",))), indent=1))
        return 0
    if not (project and key and url and psql):
        print("prune needs BQ_MIRROR_PROJECT_ID, BQ_MIRROR_SA_JSON, SUPABASE_DB_URL and psql", file=sys.stderr)
        return 2
    current = args.current or current_patch()
    report = prune(Psql(url, psql), BigQuery.from_key(project, key), current, args.keep_patches, args.apply,
                   args.vacuum_full, keep_days=args.keep_days)
    print(json.dumps(report, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
