import json
import os
import re
import unittest
from unittest import mock

import augment_offer_model
import match_store
import match_store_parity as parity
import own_champion_augments
import wasfun_stats_client
from test_bigquery_mirror import RESERVED


def bq_reads(patch="26.24"):
    for name, build in parity.reads(patch, "26.23").items():
        yield name, build("proj")


class StoreReaderTests(unittest.TestCase):
    def test_without_the_bigquery_copy_it_refuses_instead_of_reading_partial_supabase(self):
        env = {"SUPABASE_DB_URL": "postgres://x"}
        with mock.patch.dict(os.environ, env, clear=True):
            with self.assertRaisesRegex(RuntimeError, "BigQuery"):
                match_store.store_reader()

    def test_postgres_only_when_named(self):
        with mock.patch.dict(os.environ, {"WASFUN_STORE_READS": "postgres"}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "SUPABASE_DB_URL"):
                match_store.store_reader()

    def test_bigquery_runner_returns_the_single_cell(self):
        class Bq:
            def query(self, sql):
                return [{"f0_": '{"a": 1}'}]
        self.assertEqual(match_store.bigquery_runner(Bq())("select"), '{"a": 1}')


class BigQuerySqlTests(unittest.TestCase):
    def test_reads_name_only_the_copy_and_no_postgres_syntax(self):
        for name, sql in bq_reads():
            with self.subTest(name):
                self.assertNotIn("public.", sql)
                self.assertNotIn("::", sql)
                self.assertNotIn("json_build", sql)
                for ref in re.findall(r"`([^`]+)`", sql):
                    self.assertTrue(ref.startswith("proj.wasfun_mirror."), ref)

    def test_no_alias_is_a_reserved_keyword(self):
        for name, sql in bq_reads():
            for alias in re.findall(r"\bAS\s+(\w+)", sql, flags=re.I):
                self.assertNotIn(alias.upper(), RESERVED, f"{name}: {alias}")

    def test_qualify_has_a_where_clause(self):
        sql = wasfun_stats_client.build_sql("26.24", "proj")
        self.assertIn("WHERE TRUE\n      QUALIFY", sql)

    def test_patch_text_is_checked_before_it_reaches_either_dialect(self):
        for project in (None, "proj"):
            with self.assertRaises(ValueError):
                augment_offer_model.rounds_sql(["26.24'; drop"], project)
            with self.assertRaises(ValueError):
                wasfun_stats_client.build_sql("26.24'", project)
            with self.assertRaises(ValueError):
                own_champion_augments.build_sql("26.24' or 1=1", project)

    def test_the_two_dialects_answer_the_same_top_level_keys(self):
        for sql_pg, sql_bq in ((wasfun_stats_client.build_sql("26.24"), wasfun_stats_client.build_sql("26.24", "p")),
                               (own_champion_augments.build_sql("26.24"),
                                own_champion_augments.build_sql("26.24", "p"))):
            pg = set(re.findall(r"'(\w+)', ", sql_pg.split("json_build_object(")[-1]))
            bq = set(re.findall(r"'(\w+)', ", sql_bq.split("JSON_OBJECT(")[1 if "TO_JSON_STRING" in sql_bq else -1]))
            self.assertTrue(pg)
            self.assertEqual(pg, bq)


class ParityTests(unittest.TestCase):
    def test_engine_spelling_differences_are_not_differences(self):
        pg = {"observedAt": "2026-12-17T10:00:00.5+00:00", "champions": [["a", 2, 1], ["b", 3, 2]], "c": 0.87,
              "f": ["x", "y"]}
        bq = {"observedAt": "2026-12-17T10:00:00.500Z", "champions": [["b", 3, 2], ["a", 2, 1]], "c": 0.8700000001,
              "f": ["x", "y"]}
        self.assertEqual(parity.differences(parity.normal(pg), parity.normal(bq)), [])

    def test_slug_order_inside_a_row_still_counts(self):
        a, b = parity.normal({"f": ["x", "y"]}), parity.normal({"f": ["y", "x"]})
        self.assertTrue(parity.differences(a, b))

    def test_missing_rows_are_reported_with_samples(self):
        a = parity.normal({"pairs": [["a", "x", 2, 1], ["a", "y", 1, 0]]})
        b = parity.normal({"pairs": [["a", "x", 2, 1]]})
        diff = parity.differences(a, b)
        self.assertEqual(len(diff), 1)
        self.assertIn("1 only in postgres", diff[0])

    def test_reroll_screen_order_still_counts(self):
        a = parity.normal([{"rf": [["a", "b"], ["c", None]]}])
        b = parity.normal([{"rf": [["c", None], ["a", "b"]]}])
        self.assertTrue(parity.differences(a, b))

    def test_both_stores_are_read_as_of_the_copys_newest_game(self):
        cutoff = "2026-12-17 12:40:54.307000+00"
        for name, build in parity.reads("26.24", "26.23").items():
            with self.subTest(name):
                pg = parity.as_of(build(None), None, cutoff)
                self.assertIn(f"where ingested_at <= '{cutoff}'::timestamptz) m", pg)
                bq = parity.as_of(build("proj"), "proj", cutoff)
                self.assertIn(f"WHERE ingested_at <= TIMESTAMP '{cutoff}') m", bq)
        with self.assertRaises(ValueError):
            parity.as_of("select 1", None, cutoff)
        with self.assertRaises(ValueError):
            parity.as_of(parity.reads("26.24", None)["offer_rounds"](None), None, "2026-12-17'; drop")

    def test_bigquery_rounds_unwrap_reroll_screens_stored_as_json_text(self):
        sql = augment_offer_model.rounds_sql(["26.24"], "proj")
        self.assertIn("'rf', COALESCE(SAFE.PARSE_JSON(JSON_VALUE(r.rerolled_from)), r.rerolled_from)", sql)

    def test_compare_runs_each_read_on_both_stores(self):
        seen = {"pg": [], "bq": []}

        def pg(sql):
            seen["pg"].append(sql)
            return json.dumps({"matches": 5, "rows": [[1], [2]]})

        def bq(sql):
            seen["bq"].append(sql)
            if sql.startswith("SELECT FORMAT_TIMESTAMP"):
                return "2026-12-17 12:40:54.307000+00"
            return json.dumps({"matches": 5 if "wasfun_stats_client" not in sql else 4, "rows": [[2], [1]]})

        report = parity.compare("26.24", None, pg, bq, "proj")
        self.assertEqual(len(seen["pg"]), len(parity.reads("26.24", None)))
        self.assertTrue(all("`proj." in s for s in seen["bq"]))
        self.assertTrue(all("ingested_at <=" in s for s in seen["pg"]))
        self.assertFalse(report["same"])
        self.assertFalse(report["reads"]["own_stats_lane"]["same"])
        self.assertTrue(report["reads"]["champion_augments"]["same"])


if __name__ == "__main__":
    unittest.main()
