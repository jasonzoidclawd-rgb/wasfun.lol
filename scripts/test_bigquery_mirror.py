import json
import re
import unittest
from datetime import datetime, timezone

import bigquery_mirror as m


class FakeSupabase:
    """PostgREST stand-in: serves rows by table, honouring order/gt keyset, in.() filters and limit."""

    def __init__(self, tables):
        self.tables, self.calls = tables, []

    def __call__(self, path, params):
        self.calls.append((path, dict(params)))
        rows = list(self.tables[path])
        for column, value in params.items():
            if column in ("select", "order", "limit"):
                continue
            if value.startswith("in.("):
                wanted = {v.strip('"') for v in value[4:-1].split(",")}
                rows = [r for r in rows if r[column] in wanted]
            elif value.startswith("gt."):
                rows = [r for r in rows if r[column] > value[3:]]
        if "order" in params:
            key = params["order"].split(".")[0]
            rows.sort(key=lambda r: r[key])
        return rows[: int(params.get("limit", 10 ** 9))]


class RowTests(unittest.TestCase):
    def test_arrays_never_null_and_null_shown_tiers_is_flagged(self):
        row = m.to_row("telemetry_round_choices", {"game_hash": "a", "round": 1, "offered_augment_slugs": None,
                                                   "rerolled_from": {"x": [1]}, "shown_tiers": None})
        self.assertEqual(row["offered_augment_slugs"], [])
        self.assertEqual(row["shown_tiers"], [])
        self.assertTrue(row["shown_tiers_is_null"])
        self.assertEqual(row["rerolled_from"], '{"x":[1]}')
        graded = m.to_row("telemetry_round_choices", {"game_hash": "a", "round": 1, "shown_tiers": ["S", None]})
        self.assertFalse(graded["shown_tiers_is_null"])
        self.assertEqual(graded["shown_tiers"], ["S"])

    def test_only_the_listed_columns_leave_supabase(self):
        self.assertNotIn("user_id", m.source_columns("telemetry_batches"))
        self.assertNotIn("r2_key", m.source_columns("telemetry_batches"))
        for private in ("user_id", "device_token_hash", "label", "city", "lat", "lon", "region_code"):
            self.assertNotIn(private, m.source_columns("devices"))
        self.assertNotIn("contributor_id", m.source_columns("ingested_games"))
        self.assertNotIn("shown_tiers_is_null", m.source_columns("telemetry_round_choices"))

    def test_merge_matches_on_the_whole_primary_key_and_updates_the_rest(self):
        sql = m.merge_sql("p", "telemetry_participants")
        self.assertIn("ON t.game_hash = s.game_hash AND t.slot = s.slot", sql)
        self.assertIn("augment_damage = s.augment_damage", sql)
        self.assertNotIn("game_hash = s.game_hash,", sql.split("UPDATE SET")[1])


class SchemaTests(unittest.TestCase):
    def test_participants_carry_summoner_spells_for_the_own_stats_lane(self):
        # 2026-12-17: whole-patch reads moved to this copy (Supabase keeps 7 days); the own-data lane counts spells
        cols = {n: (t, mode) for n, t, mode in m.TABLES["telemetry_participants"][1]}
        self.assertEqual(cols["summoner_spell_ids"], ("INT64", "REPEATED"))

    def test_existing_tables_gain_new_columns(self):
        sql = m.add_columns_sql("p", "telemetry_participants")
        self.assertIn("ALTER TABLE `p.wasfun_mirror.telemetry_participants`", sql)
        self.assertIn("ADD COLUMN IF NOT EXISTS summoner_spell_ids ARRAY<INT64>", sql)
        self.assertIn("ADD COLUMN IF NOT EXISTS won BOOL", sql)


class ReadTests(unittest.TestCase):
    def setUp(self):
        self.fake = FakeSupabase({
            "telemetry_batches": [{"id": f"b{i}", "created_at": f"2026-12-0{i}T00:00:00Z"} for i in range(1, 4)],
            "telemetry_matches": [{"game_hash": "g1", "batch_id": "b1"}, {"game_hash": "g2", "batch_id": "b3"},
                                  {"game_hash": "g3", "batch_id": "b3"}],
            "telemetry_participants": [{"game_hash": g, "slot": str(s)} for g in ("g1", "g2", "g3") for s in range(10)],
            "telemetry_round_choices": [{"game_hash": "g2", "round": 1}],
            "ingested_games": [{"game_hash": g} for g in ("g1", "g2", "g3")],
        })
        self.db = m.Supabase("https://x", "k", get=self.fake)

    def test_incremental_reads_only_new_batches_games_by_index(self):
        since = datetime(2026, 12, 2, 12, tzinfo=timezone.utc)
        out = self.db and m.read_new_games(self.db, self.fake.tables["telemetry_batches"], since)
        self.assertEqual(sorted(r["game_hash"] for r in out["telemetry_matches"]), ["g2", "g3"])
        self.assertEqual(len(out["telemetry_participants"]), 20)
        self.assertEqual(len(out["ingested_games"]), 2)
        for path, params in self.fake.calls:
            filtered = [k for k in params if k not in ("select", "order", "limit")]
            self.assertTrue(all(params[k].startswith("in.(") for k in filtered), (path, params))

    def test_keyset_pages_by_primary_key_until_a_short_page(self):
        rows = [{"id": f"{i:05d}"} for i in range(2500)]
        fake = FakeSupabase({"devices": rows})
        db = m.Supabase("https://x", "k", get=fake)
        self.assertEqual(len(list(db.keyset("devices", "id", "id"))), 2500)
        self.assertEqual(len(fake.calls), 3)
        self.assertNotIn("offset", json.dumps(fake.calls))
        self.assertEqual(fake.calls[1][1]["id"], "gt.00999")

    def test_in_filter_chunks_keep_urls_short(self):
        hashes = ["f" * 64] * m.HASH_CHUNK
        self.assertLess(len(m.in_filter(hashes)), 4500)


class SummaryTests(unittest.TestCase):
    NOW = datetime(2026, 12, 8, 16, 30, tzinfo=timezone.utc)  # 00:30 Dec 9 Taipei

    def test_taipei_days_match_the_page(self):
        days = m.taipei_days(self.NOW)
        self.assertEqual(len(days), 14)
        self.assertEqual(days[-1]["day"], "2026-12-09")
        self.assertTrue(days[-1]["partial"])
        self.assertEqual(days[-1]["start"], datetime(2026, 12, 8, 16, tzinfo=timezone.utc))
        self.assertEqual(days[0]["day"], "2026-11-26")

    def test_summary_has_the_page_shape_and_keeps_gaps(self):
        row = {"games": "10", "owned_history": "4", "snowball": "6", "screen_games": "3", "participants": "100",
               "field_champion_slug": "100", "rounds": "5", "rounds_selected": "4", "rounds_graded": "2",
               "batches_processed": "7", "batches_stored": "0", "batches_quarantined": "1", "uploaders_all": "3",
               "uploaders_7d": "2", "uploaders_24h": "1", "games_24h": "1", "games_7d": "9", "graded_games": "2",
               "graded_devices": "1", "repeat_devices": "1", **{f"day_{i}": "0" for i in range(14)}}
        out = m.build_summary(row, [{"patch": "26.5", "games": "1"}, {"patch": "26.23", "games": "9"}],
                              [{"version": "not reported", "devices": "1"}, {"version": "0.3.19", "devices": "2"}],
                              self.NOW, "2026-12-08T16:29:00Z")
        overlay = out["overlay"]
        self.assertEqual(overlay["games"], 10)
        self.assertEqual([p["patch"] for p in overlay["byPatch"]], ["26.23", "26.5"])
        self.assertEqual(overlay["versions"][0], {"version": "0.3.19", "devices": 2})
        self.assertIsNone(next(f for f in overlay["fields"] if f["column"] == "augment_damage")["filled"])
        self.assertEqual([f["column"] for f in overlay["fields"]], [c for c, _, _ in m.PARTICIPANT_FIELDS])
        self.assertEqual(out["activity"], {"games24h": 1, "games7d": 9, "uploaders": 2, "uploaders24h": 1,
                                           "gradedGames": 2, "gradedDevices": 1, "repeatDevices": 1})

    def test_windows_first_week_reports_only_aggregate_counts_and_preserves_gaps(self):
        row = {"win_cn_registered": "7", "win_cn_shared": "5", "win_cn_graded": "4", "win_cn_repeat": "1",
               "win_unknown_registered": "0", "device_id": "private-device", "country": "US"}
        out = m.build_summary(row, [], [], self.NOW, "2026-12-08T16:29:00Z")
        self.assertEqual(out["overlay"]["windowsFirstWeek"], {
            "cn": {"registered": 7, "shared": 5, "graded": 4, "repeat": 1},
            "other": {"registered": None, "shared": None, "graded": None, "repeat": None},
            "unknown": {"registered": 0, "shared": None, "graded": None, "repeat": None},
        })
        self.assertNotIn("private-device", json.dumps(out))

    def test_windows_first_week_uses_processed_own_upload_dates_and_explicit_windows(self):
        sql = m.summary_sql("p", self.NOW)
        for market in ("cn", "other", "unknown"):
            for stage in ("registered", "shared", "graded", "repeat"):
                self.assertIn(f"AS win_{market}_{stage}", sql)
        for clause in ("d.platform = 'windows'", "d.linked_at >= TIMESTAMP '2026-11-10 16:30:00+00'",
                       "d.linked_at < TIMESTAMP '2026-12-08 16:30:00+00'", "d.country = 'CN'",
                       "b.status = 'processed'", "tm.source = 'owned-history'", "b.created_at >= d.linked_at",
                       "b.created_at < TIMESTAMP_ADD(d.linked_at, INTERVAL 7 DAY)",
                       "b.created_at < TIMESTAMP '2026-12-08 16:30:00+00'",
                       "DATE(b.created_at, 'Asia/Taipei')", "grade_days >= 2"):
            self.assertIn(clause, sql)

    def test_versions_and_patches_sort_when_counts_tie_with_text(self):
        out = m.build_summary({}, [{"patch": "26.23", "games": "1"}, {"patch": None, "games": "1"},
                                   {"patch": "26.5", "games": "1"}],
                              [{"version": "not reported", "devices": "3"}, {"version": "0.3.19", "devices": "3"},
                               {"version": "0.3.9", "devices": "3"}, {"version": "0.3.18", "devices": "5"}],
                              self.NOW, "2026-12-09T13:00:00Z")
        self.assertEqual([v["version"] for v in out["overlay"]["versions"]],
                         ["0.3.18", "0.3.19", "0.3.9", "not reported"])
        self.assertEqual([p["patch"] for p in out["overlay"]["byPatch"]], ["26.23", "26.5", None])

    def test_summary_sql_names_every_column_build_summary_reads(self):
        sql = m.summary_sql("p", self.NOW)
        for name in ("games", "owned_history", "screen_games", "participants", "rounds_graded", "batches_stored",
                     "uploaders_24h", "games_7d", "graded_games", "repeat_devices", "day_13"):
            self.assertIn(f"AS {name}", sql)
        for column, _, _ in m.PARTICIPANT_FIELDS:
            self.assertIn(f"AS field_{column}", sql)


class FakeBigQuery(m.BigQuery):
    """Records loads and queries; MAX(created_at) answers `last` (epoch seconds as BigQuery returns it)."""

    def __init__(self, last=None):
        self.project, self.loads, self.queries, self.last = "p", [], [], last

    def ensure(self):
        pass

    def load(self, table, rows, truncate):
        self.loads.append((table, len(rows), truncate))

    def query(self, sql):
        self.queries.append(sql)
        if "MAX(created_at)" not in sql:
            return []
        # Answer under the alias the SQL asks for, as BigQuery does.
        alias = re.search(r"MAX\(created_at\) AS (\w+)", sql).group(1)
        return [{alias: self.last}]


# BigQuery GoogleSQL reserved keywords (cloud.google.com/bigquery/docs/reference/standard-sql/lexical#reserved_keywords).
RESERVED = set("""ALL AND ANY ARRAY AS ASC ASSERT_ROWS_MODIFIED AT BETWEEN BY CASE CAST COLLATE CONTAINS CREATE CROSS
CUBE CURRENT DEFAULT DEFINE DESC DISTINCT ELSE END ENUM ESCAPE EXCEPT EXCLUDE EXISTS EXTRACT FALSE FETCH FOLLOWING FOR
FROM FULL GROUP GROUPING GROUPS HASH HAVING IF IGNORE IN INNER INTERSECT INTERVAL INTO IS JOIN LATERAL LEFT LIKE LIMIT
LOOKUP MERGE NATURAL NEW NO NOT NULL NULLS OF ON OR ORDER OUTER OVER PARTITION PRECEDING PROTO QUALIFY RANGE RECURSIVE
RESPECT RIGHT ROLLUP ROWS SELECT SET SOME STRUCT TABLESAMPLE THEN TO TREAT TRUE UNBOUNDED UNION UNNEST USING WHEN WHERE
WINDOW WITH WITHIN""".split())


class BigQuerySqlTests(unittest.TestCase):
    def all_sql(self):
        now = datetime(2026, 12, 9, 8, 0, tzinfo=timezone.utc)
        yield m.last_batch_sql("p")
        yield m.summary_sql("p", now)
        yield m.patch_sql("p")
        yield m.version_sql("p")
        for table in m.TABLES:
            yield m.merge_sql("p", table)

    def test_no_alias_or_column_is_a_reserved_keyword(self):
        for sql in self.all_sql():
            for alias in re.findall(r"\bAS\s+(\w+)", sql):
                self.assertNotIn(alias.upper(), RESERVED, sql[:80])
        for table, (_keys, cols) in m.TABLES.items():
            for name, _type, _mode in cols:
                self.assertNotIn(name.upper(), RESERVED, f"{table}.{name}")

    def test_qualify_has_a_where_clause(self):
        for table in m.TABLES:
            self.assertIn("WHERE TRUE QUALIFY", m.merge_sql("p", table))


def fake_pg(tables, seen):
    def run(argv):
        sql = argv[-1]
        seen.append(sql)
        table = sql.split(" from public.")[1].split()[0].rstrip(")")
        for row in tables.get(table, []):
            yield json.dumps(row) + "\n"
    return m.Postgres("postgres://x", "psql", run=run)


class PostgresTests(unittest.TestCase):
    def test_full_copy_streams_every_table_once_in_chunks(self):
        old = m.LOAD_CHUNK
        m.LOAD_CHUNK = 2
        try:
            seen = []
            parts = [{"game_hash": "g", "slot": str(i), "augment_slugs": None} for i in range(5)]
            pg = fake_pg({"telemetry_participants": parts, "telemetry_batches": [{"id": "b"}]}, seen)
            bq = FakeBigQuery()
            report = m.copy_pg(pg, bq, full=True)
        finally:
            m.LOAD_CHUNK = old
        self.assertEqual(report["rows"]["telemetry_participants"], 5)
        self.assertEqual([l for l in bq.loads if l[0] == "_stage_telemetry_participants"],
                         [("_stage_telemetry_participants", 2, True), ("_stage_telemetry_participants", 2, False),
                          ("_stage_telemetry_participants", 1, False)])
        self.assertTrue(all(" where " not in sql for sql in seen))
        self.assertEqual(bq.loads[-1][0], "telemetry_batches")  # the cursor table goes last
        self.assertTrue(any(q.startswith("MERGE `p.wasfun_mirror.telemetry_participants`") for q in bq.queries))

    def test_full_copy_keeps_games_pruned_from_supabase(self):
        # Owner request 2026-12-17 (old patches are no longer kept in Supabase): BigQuery is the archive, so a
        # full copy merges into the game tables and never replaces them with what Supabase still holds.
        for copier, source in ((m.copy_pg, fake_pg({"telemetry_matches": [{"game_hash": "g"}]}, [])),
                               (m.copy, m.Supabase("https://x", "k", get=FakeSupabase(
                                   {t: [] for t in m.TABLES} |
                                   {"telemetry_matches": [{"game_hash": "g", "batch_id": "b"}]})))):
            bq = FakeBigQuery()
            copier(source, bq, full=True)
            for table in m.GAME_TABLES:
                self.assertNotIn((table, True), [(t, trunc) for t, _, trunc in bq.loads], copier.__name__)
                self.assertFalse(any(q.startswith(f"TRUNCATE TABLE `p.wasfun_mirror.{table}`") for q in bq.queries))
            self.assertTrue(any(q.startswith("MERGE `p.wasfun_mirror.telemetry_matches`") for q in bq.queries))

    def test_incremental_selects_only_games_of_batches_since_the_cursor_minus_overlap(self):
        seen = []
        pg = fake_pg({"telemetry_matches": [{"game_hash": "g", "batch_id": "b"}]}, seen)
        bq = FakeBigQuery(last=str(datetime(2026, 12, 8, 12, tzinfo=timezone.utc).timestamp()))
        report = m.copy_pg(pg, bq, full=False)
        self.assertEqual(report["mode"], "incremental")
        games = [sql for sql in seen if "telemetry_batches where created_at >= '2026-12-08T06:00:00+00'" in sql]
        self.assertEqual(len(games), 4)
        self.assertTrue(any(q.startswith("MERGE `p.wasfun_mirror.telemetry_matches`") for q in bq.queries))
        self.assertFalse(any("MERGE `p.wasfun_mirror.telemetry_participants`" in q for q in bq.queries))

    def test_select_names_only_the_copied_columns(self):
        sql = m.Postgres("u", "psql").sql("devices")
        self.assertIn("select id, platform, kind, overlay_version", sql)
        for private in ("user_id", "device_token_hash", "label", "city", "lat", "lon"):
            self.assertNotIn(private, sql.split(" from ")[0])


if __name__ == "__main__":
    unittest.main()
