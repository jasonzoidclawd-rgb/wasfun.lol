import json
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

    def test_summary_sql_names_every_column_build_summary_reads(self):
        sql = m.summary_sql("p", self.NOW)
        for name in ("games", "owned_history", "screen_games", "participants", "rounds_graded", "batches_stored",
                     "uploaders_24h", "games_7d", "graded_games", "repeat_devices", "day_13"):
            self.assertIn(f"AS {name}", sql)
        for column, _, _ in m.PARTICIPANT_FIELDS:
            self.assertIn(f"AS field_{column}", sql)


if __name__ == "__main__":
    unittest.main()
