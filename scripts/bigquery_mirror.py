"""Copy the overlay match store from Supabase to BigQuery, then write /admin/vitals' store counts from the copy.

Owner decision 2026-12-08 (card "重查詢搬 BigQuery + 備份到 Drive"): /admin/vitals' counts over the match store
(1.1M participant rows) ran on Supabase on every page refresh and used up its Disk IO budget (Dec 8: sign-in 504s).
They now run on a BigQuery copy, and the page reads the small JSON this script writes.

Runs in .github/workflows/bigquery-mirror.yml on the Mac mini, hourly. Every Supabase read here uses an index:
- telemetry_batches and devices: small tables, copied whole each run (keyset on the primary key).
- new games: matches of the batches created since the last copy (minus an overlap), by telemetry_matches_batch_idx;
  then their participants, round choices and ingested_games rows by primary key (game_hash).
- --full (Sundays): every table again, keyset by primary key, so rows changed after their first copy (e.g. a
  participant's augment damage added later by the replay crawler) are refreshed at least weekly. Game tables are
  merged, never replaced: since 2026-12-17 (owner: 「舊版資料就不存了」) Supabase drops old patches'
  games (scripts/prune_old_patches.py) and this copy is where they are kept.

With SUPABASE_DB_URL (the session pooler URI the backup also uses) every read is instead one plain SELECT through
psql, streamed: a sequential scan reads a table once, where index-order paging over PostgREST touched heap pages
at random and timed out while the Disk IO budget was throttled (first run, 2026-12-08 20:23Z: 7 s per 1,000 rows).

The copy includes device ids and the last known upload country. It excludes user ids, device tokens, labels,
R2 keys, cities and coordinates. The dashboard receives aggregate counts only.

Env: BQ_MIRROR_PROJECT_ID, BQ_MIRROR_SA_JSON (service account key JSON), and SUPABASE_DB_URL (+ psql, or PSQL=path)
or else SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
Deliberately not GCP_PROJECT_ID / GOOGLE_APPLICATION_CREDENTIALS_JSON: those switch on
scripts/telemetry/load_bigquery.ts, which would compete with the upload route for `stored` batches.
"""
from __future__ import annotations

from supabase_service_auth import supabase_service_headers

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Iterable, Iterator

DATASET = "wasfun_mirror"
LOCATION = "US"
OUT = Path("/opt/wasfun/shared/vitals/overlay-store.json")
OVERLAP = timedelta(hours=6)
PAGE = 1000
HASH_CHUNK = 60   # 64-hex game hashes per in.() filter: keeps the URL under ~4.5 KB
UUID_CHUNK = 80
LOAD_CHUNK = 50_000  # rows per BigQuery load job: keeps each upload around 15 MB
TAIPEI = timezone(timedelta(hours=8))

# Participant columns /admin/vitals reports a fill count for, with how "has a value" is tested in BigQuery.
# Same list and order as PARTICIPANT_FIELDS in src/lib/vitals/overlay-data.ts.
PARTICIPANT_FIELDS = [
    ("champion_slug", "Champion", "champion_slug IS NOT NULL"),
    ("augment_slugs", "Augments", "ARRAY_LENGTH(augment_slugs) > 0"),
    ("item_ids", "Items", "ARRAY_LENGTH(item_ids) > 0"),
    ("damage_taken", "Damage taken", "damage_taken IS NOT NULL"),
    ("damage_self_mitigated", "Damage self-mitigated", "damage_self_mitigated IS NOT NULL"),
    ("time_ccing_others", "Time crowd-controlling others", "time_ccing_others IS NOT NULL"),
    ("gold_earned", "Gold earned", "gold_earned IS NOT NULL"),
    ("champ_level", "Champion level", "champ_level IS NOT NULL"),
    ("heals_on_teammates", "Healing on teammates", "heals_on_teammates IS NOT NULL"),
    ("damage_shielded_on_teammates", "Shielding on teammates", "damage_shielded_on_teammates IS NOT NULL"),
    ("augment_damage", "Damage dealt by augments", "augment_damage IS NOT NULL"),
]
BATCH_STATUSES = ["processed", "stored", "quarantined"]
# Tables whose rows Supabase may drop (old patches) while BigQuery keeps them: always merged, never truncated.
GAME_TABLES = ("telemetry_matches", "telemetry_participants", "telemetry_round_choices", "ingested_games")

S, I, B, T, F = "STRING", "INT64", "BOOL", "TIMESTAMP", "FLOAT64"
INT_PARTICIPANT = ["kills", "deaths", "assists", "damage_to_champions", "damage_taken", "damage_self_mitigated",
                   "heals_on_teammates", "damage_shielded_on_teammates", "time_ccing_others", "gold_earned",
                   "champ_level", "augment_damage", "largest_critical_strike", "double_kills", "triple_kills",
                   "quadra_kills", "penta_kills", "physical_damage_to_champions", "magic_damage_to_champions",
                   "true_damage_to_champions"]

# table -> (primary key, [(column, BigQuery type, mode)]). REPEATED columns are copied from Postgres arrays; a
# nullable Postgres array also gets <column>_is_null, since a BigQuery array cannot be NULL.
TABLES: dict[str, tuple[list[str], list[tuple[str, str, str]]]] = {
    "telemetry_batches": (["id"], [("id", S, "REQUIRED"), ("device_id", S, "NULLABLE"), ("game_count", I, "NULLABLE"),
                                   ("schema_version", I, "NULLABLE"), ("status", S, "NULLABLE"),
                                   ("created_at", T, "NULLABLE"), ("processed_at", T, "NULLABLE")]),
    "devices": (["id"], [("id", S, "REQUIRED"), ("platform", S, "NULLABLE"), ("kind", S, "NULLABLE"),
                         ("overlay_version", S, "NULLABLE"), ("linked_at", T, "NULLABLE"),
                         ("last_seen_at", T, "NULLABLE"), ("revoked", B, "NULLABLE"), ("country", S, "NULLABLE")]),
    "telemetry_matches": (["game_hash"], [("game_hash", S, "REQUIRED"), ("batch_id", S, "NULLABLE"),
                                          ("patch", S, "NULLABLE"), ("duration_seconds", I, "NULLABLE"),
                                          ("source", S, "NULLABLE"), ("collected_at", T, "NULLABLE"),
                                          ("contributor_slot", S, "NULLABLE"), ("ingested_at", T, "NULLABLE")]),
    "telemetry_participants": (["game_hash", "slot"], [
        ("game_hash", S, "REQUIRED"), ("slot", S, "REQUIRED"), ("team", I, "NULLABLE"),
        ("champion_slug", S, "NULLABLE"), ("augment_slugs", S, "REPEATED"), ("item_ids", I, "REPEATED"),
        ("won", B, "NULLABLE"), *[(c, I, "NULLABLE") for c in INT_PARTICIPANT],
        ("summoner_spell_ids", I, "REPEATED"), ("live_stats", "JSON", "NULLABLE")]),
    "telemetry_round_choices": (["game_hash", "round"], [
        ("game_hash", S, "REQUIRED"), ("round", I, "REQUIRED"), ("offered_augment_slugs", S, "REPEATED"),
        ("rerolled_from", "JSON", "NULLABLE"), ("selected_augment_slug", S, "NULLABLE"),
        ("offset_seconds", I, "NULLABLE"), ("ocr_confidence", F, "NULLABLE"), ("shown_tiers", S, "REPEATED"),
        ("shown_tiers_is_null", B, "NULLABLE"), ("tier_version", S, "NULLABLE"),
        ("live_stats", "JSON", "NULLABLE")]),
    "ingested_games": (["game_hash"], [("game_hash", S, "REQUIRED"), ("batch_id", S, "NULLABLE"),
                                       ("ingested_at", T, "NULLABLE")]),
}


def source_columns(table: str) -> list[str]:
    """The Supabase columns read for a table (derived *_is_null columns are computed, not read)."""
    return [name for name, _, _ in TABLES[table][1] if not name.endswith("_is_null")]


def to_row(table: str, raw: dict) -> dict:
    """One Supabase row as a BigQuery NDJSON row: arrays never null, a null array flagged, JSON as text."""
    row: dict = {}
    for name, kind, mode in TABLES[table][1]:
        if name.endswith("_is_null"):
            row[name] = raw.get(name[: -len("_is_null")]) is None
        elif mode == "REPEATED":
            row[name] = [v for v in (raw.get(name) or []) if v is not None]
        elif kind == "JSON":
            row[name] = None if raw.get(name) is None else json.dumps(raw[name], separators=(",", ":"))
        else:
            row[name] = raw.get(name)
    return row


def chunks(items: list, size: int) -> Iterator[list]:
    for start in range(0, len(items), size):
        yield items[start:start + size]


def in_filter(values: Iterable[str]) -> str:
    return "in.(" + ",".join(f'"{v}"' for v in values) + ")"


# --- Supabase (PostgREST) ----------------------------------------------------------------------------------------

class Supabase:
    def __init__(self, base: str, key: str, get: Callable[[str, dict], list] | None = None):
        self.base, self.key = base.rstrip("/"), key
        self._get = get or self._http_get
        self.requests = 0

    def _http_get(self, path: str, params: dict) -> list:
        import requests  # imported here so the pure helpers stay testable without it
        url = f"{self.base}/rest/v1/{path}?" + urllib.parse.urlencode(params, safe='(),."*:')
        for attempt in range(4):
            response = requests.get(url, headers=supabase_service_headers(self.key),
                                    timeout=60)
            if response.status_code < 500:
                break
            time.sleep(2 ** attempt * 3)
        response.raise_for_status()
        return response.json()

    def get(self, path: str, params: dict) -> list:
        self.requests += 1
        rows = self._get(path, params)
        if not isinstance(rows, list):
            raise ValueError(f"{path}: expected a list")
        return rows

    def keyset(self, table: str, key: str, select: str, extra: dict | None = None) -> Iterator[dict]:
        """Every row ordered by a single-column primary key, one index range scan per page."""
        last = None
        while True:
            params = {"select": select, "order": f"{key}.asc", "limit": str(PAGE), **(extra or {})}
            if last is not None:
                params[key] = f"gt.{last}"
            page = self.get(table, params)
            yield from page
            if len(page) < PAGE:
                return
            last = page[-1][key]

    def by_values(self, table: str, column: str, values: list[str], select: str, size: int) -> Iterator[dict]:
        for part in chunks(values, size):
            yield from self.get(table, {"select": select, column: in_filter(part)})


def read_new_games(db: Supabase, batches: list[dict], since: datetime | None) -> dict[str, list[dict]]:
    """Matches of the batches created at or after `since` (all batches when None), with their child rows."""
    ids = [b["id"] for b in batches if since is None or (b.get("created_at") and parse_ts(b["created_at"]) >= since)]
    matches = list(db.by_values("telemetry_matches", "batch_id", ids, ",".join(source_columns("telemetry_matches")),
                                UUID_CHUNK))
    return {"telemetry_matches": matches, **read_children(db, [m["game_hash"] for m in matches])}


def read_children(db: Supabase, hashes: list[str]) -> dict[str, list[dict]]:
    out = {}
    for table in ("telemetry_participants", "telemetry_round_choices", "ingested_games"):
        out[table] = list(db.by_values(table, "game_hash", hashes, ",".join(source_columns(table)), HASH_CHUNK))
    return out


def read_all_games(db: Supabase) -> dict[str, list[dict]]:
    matches = list(db.keyset("telemetry_matches", "game_hash", ",".join(source_columns("telemetry_matches"))))
    return {"telemetry_matches": matches, **read_children(db, [m["game_hash"] for m in matches])}


# --- Postgres (psql, streamed) ------------------------------------------------------------------------------------

def find_psql() -> str | None:
    for path in (os.environ.get("PSQL"), "/opt/homebrew/opt/libpq/bin/psql", "/usr/local/opt/libpq/bin/psql",
                 shutil.which("psql")):
        if path and os.access(path, os.X_OK):
            return path
    return None


class Postgres:
    """Plain SELECTs through psql, one JSON object per line, fetched 5,000 rows at a time (FETCH_COUNT)."""

    def __init__(self, url: str, psql: str, run: Callable[[list[str]], Iterator[str]] | None = None):
        self.url, self.psql = url, psql
        self._run = run or self._popen
        self.queries = 0

    @staticmethod
    def _popen(argv: list[str]) -> Iterator[str]:
        with subprocess.Popen(argv, stdout=subprocess.PIPE, text=True) as proc:
            assert proc.stdout is not None
            yield from proc.stdout
        if proc.returncode:
            raise RuntimeError(f"psql exited {proc.returncode}")

    def sql(self, table: str, where: str = "") -> str:
        cols = ", ".join(source_columns(table))
        return (f"select row_to_json(t)::text from (select {cols} from public.{table}"
                f"{' where ' + where if where else ''}) t")

    def stream(self, table: str, where: str = "") -> Iterator[dict]:
        self.queries += 1
        argv = [self.psql, self.url, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-v", "FETCH_COUNT=5000",
                "-c", "set statement_timeout = '15min'", "-c", self.sql(table, where)]
        for line in self._run(argv):
            if line.strip():
                yield json.loads(line)


def new_batches_where(since: datetime) -> str:
    return f"created_at >= '{since.strftime('%Y-%m-%dT%H:%M:%S')}+00'"


def new_games_where(table: str, since: datetime) -> str:
    batches = f"select id from public.telemetry_batches where {new_batches_where(since)}"
    if table == "telemetry_matches":
        return f"batch_id in ({batches})"
    return f"game_hash in (select game_hash from public.telemetry_matches where batch_id in ({batches}))"


def parse_ts(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


# --- BigQuery (REST) ---------------------------------------------------------------------------------------------

class BigQuery:
    def __init__(self, project: str, session):
        self.project, self.session = project, session
        self.api = f"https://bigquery.googleapis.com/bigquery/v2/projects/{project}"

    @classmethod
    def from_key(cls, project: str, key_json: str) -> "BigQuery":
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account
        credentials = service_account.Credentials.from_service_account_info(
            json.loads(key_json), scopes=["https://www.googleapis.com/auth/bigquery"])
        return cls(project, AuthorizedSession(credentials))

    def _ok(self, response, what: str):
        if response.status_code >= 400:
            raise RuntimeError(f"BigQuery {what}: {response.status_code} {response.text[:400]}")
        return response.json() if response.content else {}

    def ensure(self) -> None:
        r = self.session.get(f"{self.api}/datasets/{DATASET}")
        if r.status_code == 404:
            self._ok(self.session.post(f"{self.api}/datasets", json={
                "datasetReference": {"projectId": self.project, "datasetId": DATASET}, "location": LOCATION}),
                "create dataset")
        for table in TABLES:
            if self.session.get(f"{self.api}/datasets/{DATASET}/tables/{table}").status_code == 404:
                self._ok(self.session.post(f"{self.api}/datasets/{DATASET}/tables", json={
                    "tableReference": {"projectId": self.project, "datasetId": DATASET, "tableId": table},
                    "schema": schema(table)}), f"create {table}")
            else:
                self.query(add_columns_sql(self.project, table))  # columns added to TABLES after the table was made

    def load(self, table: str, rows: list[dict], truncate: bool, fields: dict | None = None) -> None:
        """A load job (free, unlike streaming inserts) of NDJSON rows into `table` (schema: `fields`, else the
        mirrored table's)."""
        config = {"configuration": {"load": {
            "destinationTable": {"projectId": self.project, "datasetId": DATASET, "tableId": table},
            "sourceFormat": "NEWLINE_DELIMITED_JSON", "schema": fields or schema(table.removeprefix("_stage_")),
            "writeDisposition": "WRITE_TRUNCATE" if truncate else "WRITE_APPEND",
            "createDisposition": "CREATE_IF_NEEDED"}}}
        body = "\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n"
        boundary = "wasfunmirror"
        payload = (f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{json.dumps(config)}\r\n"
                   f"--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n{body}\r\n--{boundary}--\r\n")
        job = self._ok(self.session.post(
            f"https://bigquery.googleapis.com/upload/bigquery/v2/projects/{self.project}/jobs?uploadType=multipart",
            data=payload.encode(), headers={"Content-Type": f"multipart/related; boundary={boundary}"}), f"load {table}")
        self.wait(job)

    def load_stream(self, table: str, rows: Iterable[dict], truncate: bool) -> int:
        """Load in LOAD_CHUNK-row jobs (the first replaces the table when `truncate`); returns the row count."""
        count, part = 0, []
        for row in rows:
            part.append(row)
            if len(part) == LOAD_CHUNK:
                self.load(table, part, truncate=truncate and count == 0)
                count, part = count + len(part), []
        if part:
            self.load(table, part, truncate=truncate and count == 0)
            count += len(part)
        elif truncate and count == 0:
            self.query(f"TRUNCATE TABLE `{self.project}.{DATASET}.{table}`")
        return count

    def query(self, sql: str) -> list[dict]:
        job = self._ok(self.session.post(f"{self.api}/jobs", json={"configuration": {"query": {
            "query": sql, "useLegacySql": False}}, "jobReference": {"projectId": self.project, "location": LOCATION}}),
            "query")
        self.wait(job)
        ref = job["jobReference"]
        result = self._ok(self.session.get(f"{self.api}/queries/{ref['jobId']}",
                                           params={"location": LOCATION, "maxResults": 10000}), "results")
        fields = [f["name"] for f in result.get("schema", {}).get("fields", [])]
        return [dict(zip(fields, [cell["v"] for cell in row["f"]])) for row in result.get("rows", [])]

    def wait(self, job: dict) -> None:
        ref = job["jobReference"]
        for _ in range(600):
            status = self._ok(self.session.get(f"{self.api}/jobs/{ref['jobId']}",
                                               params={"location": ref.get("location", LOCATION)}), "job")
            state = status.get("status", {})
            if state.get("state") == "DONE":
                if state.get("errorResult"):
                    raise RuntimeError(f"BigQuery job failed: {state['errorResult']}")
                return
            time.sleep(1)
        raise TimeoutError("BigQuery job did not finish in 10 minutes")


def add_columns_sql(project: str, table: str) -> str:
    """Adds any non-key column of TABLES[table] the copy lacks (a no-op when it has them all)."""
    def bq_type(kind: str, mode: str) -> str:
        return f"ARRAY<{kind}>" if mode == "REPEATED" else kind
    cols = [f"ADD COLUMN IF NOT EXISTS {n} {bq_type(t, mode)}" for n, t, mode in TABLES[table][1] if mode != "REQUIRED"]
    return f"ALTER TABLE `{project}.{DATASET}.{table}` " + ", ".join(cols)


def schema(table: str) -> dict:
    return {"fields": [{"name": n, "type": t, "mode": m} for n, t, m in TABLES[table][1]]}


def last_batch_sql(project: str) -> str:
    """Newest copied upload; the alias avoids AT, a BigQuery reserved keyword (run 48216866667 failed on `AS at`)."""
    return f"SELECT MAX(created_at) AS last_at FROM `{project}.{DATASET}.telemetry_batches`"


def merge_sql(project: str, table: str) -> str:
    keys, cols = TABLES[table]
    names = [n for n, _, _ in cols]
    on = " AND ".join(f"t.{k} = s.{k}" for k in keys)
    sets = ", ".join(f"{n} = s.{n}" for n in names if n not in keys)
    return (f"MERGE `{project}.{DATASET}.{table}` t USING "
            f"(SELECT * FROM `{project}.{DATASET}._stage_{table}` "
            f"WHERE TRUE QUALIFY ROW_NUMBER() OVER (PARTITION BY {', '.join(keys)}) = 1) s ON {on} "
            f"WHEN MATCHED THEN UPDATE SET {sets} "
            f"WHEN NOT MATCHED THEN INSERT ({', '.join(names)}) VALUES ({', '.join('s.' + n for n in names)})")


# --- counts for /admin/vitals ------------------------------------------------------------------------------------

def taipei_days(now: datetime, count: int = 14) -> list[dict]:
    """The last `count` Taipei calendar days, oldest first; the last is today and still filling.
    Same windows as taipeiDays() in src/lib/vitals/overlay-data.ts."""
    today = now.astimezone(TAIPEI).date()
    out = []
    for back in range(count - 1, -1, -1):
        day = today - timedelta(days=back)
        start = datetime(day.year, day.month, day.day, tzinfo=TAIPEI)
        out.append({"day": day.isoformat(), "start": start.astimezone(timezone.utc),
                    "end": (start + timedelta(days=1)).astimezone(timezone.utc), "partial": back == 0})
    return out


WINDOWS_MARKETS = ("cn", "other", "unknown")
WINDOWS_STAGES = {"registered": "TRUE", "shared": "own_games > 0", "graded": "grade_days > 0", "repeat": "grade_days >= 2"}


def summary_sql(project: str, now: datetime) -> str:
    """One query, one row: every count the page shows. Counts only; no game, device or player leaves BigQuery."""
    d = f"`{project}.{DATASET}`"
    ts = lambda t: f"TIMESTAMP '{t.strftime('%Y-%m-%d %H:%M:%S')}+00'"  # noqa: E731
    day_ago, week_ago, at = ts(now - timedelta(days=1)), ts(now - timedelta(days=7)), ts(now)
    days = ", ".join(f"(SELECT COUNT(*) FROM {d}.telemetry_matches WHERE collected_at >= {ts(w['start'])} "
                     f"AND collected_at < {ts(w['end'])}) AS day_{i}" for i, w in enumerate(taipei_days(now)))
    fields = ", ".join(f"COUNTIF({test}) AS field_{col}" for col, _, test in PARTICIPANT_FIELDS)
    statuses = ", ".join(f"COUNTIF(status = '{s}') AS batches_{s}" for s in BATCH_STATUSES)
    # Keep devices with no uploads. Country is the last known upload location and can be missing.
    # Distinct receipt dates keep many games from one history upload from counting as a return.
    first_week = ", ".join(f"COUNTIF(market = '{market}' AND {test}) AS win_{market}_{stage}"
                           for market in WINDOWS_MARKETS for stage, test in WINDOWS_STAGES.items())
    return f"""
WITH m AS (SELECT COUNT(*) AS games, COUNTIF(source = 'owned-history') AS owned_history,
                  COUNTIF(source = 'snowball') AS snowball, COUNTIF(contributor_slot IS NOT NULL) AS screen_games
           FROM {d}.telemetry_matches),
p AS (SELECT COUNT(*) AS participants, {fields} FROM {d}.telemetry_participants),
r AS (SELECT COUNT(*) AS rounds, COUNTIF(selected_augment_slug IS NOT NULL) AS rounds_selected,
             COUNTIF(NOT shown_tiers_is_null) AS rounds_graded FROM {d}.telemetry_round_choices),
b AS (SELECT {statuses}, COUNT(DISTINCT device_id) AS uploaders_all,
             COUNT(DISTINCT IF(created_at >= {week_ago} AND created_at < {at}, device_id, NULL)) AS uploaders_7d,
             COUNT(DISTINCT IF(created_at >= {day_ago} AND created_at < {at}, device_id, NULL)) AS uploaders_24h
      FROM {d}.telemetry_batches),
g AS (SELECT COUNTIF(ingested_at >= {day_ago} AND ingested_at < {at}) AS games_24h,
             COUNTIF(ingested_at >= {week_ago} AND ingested_at < {at}) AS games_7d FROM {d}.ingested_games),
with_grades AS (SELECT DISTINCT rc.game_hash FROM {d}.telemetry_round_choices rc
                WHERE NOT rc.shown_tiers_is_null
                  AND EXISTS (SELECT 1 FROM UNNEST(rc.shown_tiers) t WHERE t IS NOT NULL AND t != '')),
graded AS (SELECT b.device_id, COUNT(DISTINCT rc.game_hash) AS n
           FROM with_grades rc JOIN {d}.telemetry_matches tm USING (game_hash)
           JOIN {d}.telemetry_batches b ON b.id = tm.batch_id
           WHERE tm.ingested_at >= {week_ago} AND tm.ingested_at < {at}
           GROUP BY b.device_id),
gr AS (SELECT IFNULL(SUM(n), 0) AS graded_games, COUNT(*) AS graded_devices, COUNTIF(n > 1) AS repeat_devices
       FROM graded),
win_devices AS (
    SELECT d.id, CASE WHEN d.country = 'CN' THEN 'cn'
                      WHEN d.country IS NULL OR d.country IN ('', 'XX', 'T1') THEN 'unknown'
                      ELSE 'other' END AS market,
           COUNT(tm.game_hash) AS own_games,
           COUNT(DISTINCT IF(wg.game_hash IS NOT NULL, DATE(b.created_at, 'Asia/Taipei'), NULL)) AS grade_days
    FROM {d}.devices d
    LEFT JOIN {d}.telemetry_batches b ON b.device_id = d.id AND b.status = 'processed'
        AND b.created_at >= d.linked_at AND b.created_at < TIMESTAMP_ADD(d.linked_at, INTERVAL 7 DAY)
        AND b.created_at < {at}
    LEFT JOIN {d}.telemetry_matches tm ON tm.batch_id = b.id AND tm.source = 'owned-history'
    LEFT JOIN with_grades wg ON wg.game_hash = tm.game_hash
    WHERE d.platform = 'windows' AND d.linked_at >= {ts(now - timedelta(days=28))} AND d.linked_at < {at}
    GROUP BY d.id, market),
win AS (SELECT {first_week} FROM win_devices)
SELECT m.*, p.*, r.*, b.*, g.*, gr.*, win.*, {days}
FROM m, p, r, b, g, gr, win"""


def patch_sql(project: str) -> str:
    return f"SELECT patch, COUNT(*) AS games FROM `{project}.{DATASET}.telemetry_matches` GROUP BY patch"


def version_sql(project: str) -> str:
    return (f"SELECT IFNULL(NULLIF(TRIM(overlay_version), ''), 'not reported') AS version, COUNT(*) AS devices "
            f"FROM `{project}.{DATASET}.devices` GROUP BY version")


def patch_key(patch: str) -> tuple:
    """Newest numeric patch/version first, then any text ("not reported") by name. The first element keeps the
    two kinds apart: run 48308692094 failed comparing (-0, -3, -19) with (0, "not reported") on a device-count tie."""
    try:
        return (0, tuple(-int(p) for p in patch.split(".")))
    except ValueError:
        return (1, (patch,))


def build_summary(row: dict, patches: list[dict], versions: list[dict], now: datetime, copied_at: str) -> dict:
    """The JSON /admin/vitals reads (src/lib/vitals/overlay-store.ts). A value BigQuery did not return is null."""
    n = lambda key: None if row.get(key) is None else int(row[key])  # noqa: E731
    days = taipei_days(now)
    return {
        "version": 1, "at": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "copiedAt": copied_at, "source": "bigquery",
        "overlay": {
            "games": n("games"), "bySource": {"ownedHistory": n("owned_history"), "snowball": n("snowball")},
            "screenGames": n("screen_games"),
            "byPatch": [{"patch": p["patch"], "games": int(p["games"])}
                        for p in sorted(patches, key=lambda p: patch_key(p["patch"] or ""))],
            "days": [{"day": w["day"], "games": n(f"day_{i}"), "partial": w["partial"]} for i, w in enumerate(days)],
            "participants": n("participants"),
            "fields": [{"column": c, "label": label, "filled": n(f"field_{c}")} for c, label, _ in PARTICIPANT_FIELDS],
            "rounds": {"total": n("rounds"), "selected": n("rounds_selected"), "graded": n("rounds_graded")},
            "batches": {s: n(f"batches_{s}") for s in BATCH_STATUSES},
            "uploaders": n("uploaders_all"),
            "windowsFirstWeek": {
                market: {stage: n(f"win_{market}_{stage}") for stage in WINDOWS_STAGES}
                for market in WINDOWS_MARKETS
            },
            "versions": sorted(({"version": v["version"], "devices": int(v["devices"])} for v in versions),
                               key=lambda v: (-v["devices"], patch_key(v["version"]))),
        },
        "activity": {
            "games24h": n("games_24h"), "games7d": n("games_7d"),
            "uploaders": n("uploaders_7d"), "uploaders24h": n("uploaders_24h"),
            "gradedGames": n("graded_games"), "gradedDevices": n("graded_devices"),
            "repeatDevices": n("repeat_devices"),
        },
    }


# --- run ---------------------------------------------------------------------------------------------------------

def copy(db: Supabase, bq: BigQuery, full: bool) -> dict:
    bq.ensure()
    since = None
    if not full:
        last = bq.query(last_batch_sql(bq.project))
        value = last[0]["last_at"] if last else None
        if value is None:
            full = True
        else:
            since = datetime.fromtimestamp(float(value), tz=timezone.utc) - OVERLAP
    batches = list(db.keyset("telemetry_batches", "id", ",".join(source_columns("telemetry_batches"))))
    devices = list(db.keyset("devices", "id", ",".join(source_columns("devices"))))
    games = read_all_games(db) if full else read_new_games(db, batches, since)
    counts = {"telemetry_batches": len(batches), "devices": len(devices)}
    for table, rows in games.items():
        counts[table] = len(rows)
        converted = [to_row(table, r) for r in rows]
        if converted:  # merged in full runs too: games pruned from Supabase stay here
            bq.load(f"_stage_{table}", converted, truncate=True)
            bq.query(merge_sql(bq.project, table))
    # Batches last: their newest created_at is the next run's cursor, so it only moves once these games are in.
    bq.load("devices", [to_row("devices", r) for r in devices], truncate=True)
    bq.load("telemetry_batches", [to_row("telemetry_batches", r) for r in batches], truncate=True)
    return {"mode": "full" if full else "incremental", "since": since.isoformat() if since else None,
            "rows": counts, "supabaseRequests": db.requests}


def copy_pg(pg: Postgres, bq: BigQuery, full: bool) -> dict:
    """copy() over psql: sequential reads, streamed into BigQuery in chunks."""
    bq.ensure()
    since = None
    if not full:
        last = bq.query(last_batch_sql(bq.project))
        value = last[0]["last_at"] if last else None
        if value is None:
            full = True
        else:
            since = datetime.fromtimestamp(float(value), tz=timezone.utc) - OVERLAP
    counts = {}
    for table in GAME_TABLES:
        rows = (to_row(table, r) for r in pg.stream(table, "" if full else new_games_where(table, since)))
        # merged in full runs too: games pruned from Supabase stay here
        counts[table] = bq.load_stream(f"_stage_{table}", rows, truncate=True)
        if counts[table]:
            bq.query(merge_sql(bq.project, table))
    # Batches last: their newest created_at is the next run's cursor, so it only moves once these games are in.
    for table in ("devices", "telemetry_batches"):
        counts[table] = bq.load_stream(table, (to_row(table, r) for r in pg.stream(table)), truncate=True)
    return {"mode": "full" if full else "incremental", "since": since.isoformat() if since else None,
            "rows": counts, "postgresQueries": pg.queries}


def write_summary(bq: BigQuery, now: datetime, copied_at: str, out: Path) -> dict:
    row = bq.query(summary_sql(bq.project, now))
    summary = build_summary(row[0] if row else {}, bq.query(patch_sql(bq.project)),
                            bq.query(version_sql(bq.project)), now, copied_at)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(summary, ensure_ascii=False, indent=1))
    tmp.replace(out)
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--full", action="store_true", help="copy every table again (weekly)")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    project, key = os.environ.get("BQ_MIRROR_PROJECT_ID"), os.environ.get("BQ_MIRROR_SA_JSON")
    if not project or not key:
        print("BigQuery mirror not configured (BQ_MIRROR_PROJECT_ID / BQ_MIRROR_SA_JSON) - skipping.")
        return 0
    bq = BigQuery.from_key(project, key)
    started = datetime.now(timezone.utc)
    psql, db_url = find_psql(), os.environ.get("SUPABASE_DB_URL")
    if db_url and psql:
        report = copy_pg(Postgres(db_url, psql), bq, args.full)
    else:
        db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
        report = copy(db, bq, args.full)
    summary = write_summary(bq, datetime.now(timezone.utc), started.strftime("%Y-%m-%dT%H:%M:%SZ"), args.out)
    print(json.dumps({**report, "games": summary["overlay"]["games"], "out": str(args.out)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
