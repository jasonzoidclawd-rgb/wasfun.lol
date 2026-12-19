import json
import unittest

import prune_old_patches as p


class FakeDb:
    """Answers the prune's statements from a tiny store: matches {hash: patch}, participants {hash: [damage]},
    ages {hash: days since stored}, fills {hash: rows with replay stats}."""

    def __init__(self, matches, participants, screens=(), wal=0, ages=None, fills=None):
        self.matches, self.participants, self.screens = dict(matches), dict(participants), set(screens)
        self.ages, self.fills = dict(ages or {}), dict(fills or {})
        self.wal, self.seen = wal, []

    def _old(self, sql, h):
        labels = ([l.strip(" '") for l in sql.split("m.patch in (")[1].split(")")[0].split(",")]
                  if "m.patch in (" in sql else [])
        days = int(sql.split("interval '")[1].split(" ")[0]) if "interval '" in sql else None
        return (self.matches.get(h) in labels or (days is not None and self.ages.get(h, 0) > days)) \
            and h not in self.screens

    def __call__(self, sql):
        self.seen.append(sql)
        if sql.startswith("select coalesce(json_agg(distinct patch)"):
            return json.dumps(sorted(set(self.matches.values())))
        if sql.startswith("select coalesce(json_agg(json_build_array("):
            return json.dumps([[h, len(self.participants.get(h, [])), sum(self.participants.get(h, [])),
                                self.fills.get(h, 0)] for h in self.matches if self._old(sql, h)])
        if sql == p.WAL_SQL:
            return str(self.wal)
        if sql == p.SIZES_SQL:
            return "{}"
        if sql.startswith("delete from public.telemetry_matches"):
            listed = [h.strip(" '") for h in sql.split("m.game_hash in (")[1].split(")")[0].split(",")]
            for h in listed:
                if self._old(sql, h):
                    del self.matches[h]
                    self.participants.pop(h, None)
            return ""
        if sql.startswith("vacuum"):
            return ""
        raise AssertionError(sql)


class FakeBigQuery:
    project = "proj"

    def __init__(self, copied):
        self.copied, self.loads, self.staged = copied, [], []

    def load(self, table, rows, truncate, fields=None):
        self.loads.append((table, truncate, fields))
        self.staged = rows

    def query(self, sql):
        assert "_stage_prune_check" in sql
        # copied {hash: (n, dmg) or (n, dmg, fill)}; a missing fill is 0
        held = {h: (tuple(c) + (0,))[:3] for h, c in self.copied.items()}
        return [{"game_hash": r["game_hash"]} for r in self.staged
                if held.get(r["game_hash"]) != (r["n"], r["dmg"], r["fill"])]


def store():
    matches = {"a1": "26.23", "a2": "26.23", "s1": "26.23", "b1": "26.24", "c1": "26.22", "x1": "not reported"}
    participants = {h: [100, 200] for h in matches}
    return matches, participants


class LabelTests(unittest.TestCase):
    def test_only_releases_before_the_kept_ones_are_old(self):
        labels = ["26.24", "26.23", "26.9", "25.24", "27.1", "not reported", "26.24.1"]
        self.assertEqual(p.old_labels(labels, "26.24", 1), ["25.24", "26.9", "26.23"])
        self.assertEqual(p.old_labels(labels, "26.24", 2), ["25.24", "26.9"])
        self.assertEqual(p.old_labels(["26.24", "26.23"], "27.1", 2), ["26.23"])

    def test_non_patch_text_never_reaches_sql(self):
        with self.assertRaises(ValueError):
            p.quoted(["26.23'; drop table x; --"])
        with self.assertRaises(ValueError):
            p.delete_sql(["abc'"], p.prune_predicate(["26.23"]))
        with self.assertRaises(ValueError):
            p.prune_predicate([], 0)
        with self.assertRaises(ValueError):
            p.prune_predicate([], -3)
        self.assertEqual(p.prune_predicate(["26.23"], 7),
                         "(m.patch in ('26.23') or m.ingested_at < now() - interval '7 days')")


class PruneTests(unittest.TestCase):
    def test_check_only_counts_and_deletes_nothing(self):
        matches, parts = store()
        db = FakeDb(matches, parts, screens={"s1"})
        report = p.prune(db, FakeBigQuery({h: (2, 300) for h in matches}), "26.24", 1, apply=False,
                         sleep=lambda s: None)
        self.assertEqual(report["oldPatches"], ["26.22", "26.23"])
        self.assertEqual(report["candidates"], 3)  # a1, a2, c1; s1 has screen reads
        self.assertEqual(report["verified"], 3)
        self.assertEqual(report["deleted"], 0)
        self.assertFalse(any(s.startswith("delete") for s in db.seen))

    def test_apply_deletes_only_games_bigquery_holds_unchanged(self):
        matches, parts = store()
        db = FakeDb(matches, parts, screens={"s1"})
        copied = {"a1": (2, 300), "a2": (1, 100), "s1": (2, 300), "b1": (2, 300)}  # a2 differs, c1 missing
        report = p.prune(db, FakeBigQuery(copied), "26.24", 1, apply=True, sleep=lambda s: None)
        self.assertEqual(report["deleted"], 1)
        self.assertEqual(report["notInBigQuery"], 2)
        self.assertEqual(sorted(db.matches), ["a2", "b1", "c1", "s1", "x1"])
        self.assertTrue(any(s.startswith("vacuum (analyze) public.telemetry_participants") for s in db.seen))
        self.assertFalse(any("full" in s for s in db.seen if s.startswith("vacuum")))

    def test_keep_two_patches_keeps_the_previous_release(self):
        matches, parts = store()
        db = FakeDb(matches, parts)
        report = p.prune(db, FakeBigQuery({h: (2, 300) for h in matches}), "26.24", 2, apply=True,
                         sleep=lambda s: None)
        self.assertEqual(report["oldPatches"], ["26.22"])
        self.assertIn("a1", db.matches)
        self.assertNotIn("c1", db.matches)

    def test_waits_while_the_wal_folder_is_large_and_gives_up(self):
        matches, parts = store()
        db = FakeDb(matches, parts, wal=p.WAL_CEILING_BYTES + 1)
        slept = []
        with self.assertRaises(RuntimeError):
            p.prune(db, FakeBigQuery({h: (2, 300) for h in matches}), "26.24", 1, apply=True, sleep=slept.append)
        self.assertEqual(len(slept), p.WAL_WAITS)
        self.assertFalse(any(s.startswith("delete") for s in db.seen))

    def test_stops_when_the_copy_is_far_behind(self):
        old = p.MAX_UNVERIFIED
        p.MAX_UNVERIFIED = 1
        try:
            matches, parts = store()
            with self.assertRaises(RuntimeError):
                p.prune(FakeDb(matches, parts), FakeBigQuery({}), "26.24", 1, apply=True, sleep=lambda s: None)
        finally:
            p.MAX_UNVERIFIED = old

    def test_keep_days_drops_games_stored_before_the_window_even_of_the_current_patch(self):
        matches = {"new": "26.24", "week": "26.24", "old": "26.24", "oldscreen": "26.24"}
        parts = {h: [100, 200] for h in matches}
        db = FakeDb(matches, parts, screens={"oldscreen"}, ages={"new": 0, "week": 7, "old": 8, "oldscreen": 30})
        report = p.prune(db, FakeBigQuery({h: (2, 300) for h in matches}), "26.24", 1, apply=True,
                         sleep=lambda s: None, keep_days=7)
        self.assertEqual(report["oldPatches"], [])
        self.assertEqual(report["keepDays"], 7)
        self.assertEqual(report["deleted"], 1)
        self.assertEqual(sorted(db.matches), ["new", "oldscreen", "week"])
        deletes = [s for s in db.seen if s.startswith("delete")]
        self.assertTrue(deletes and all("interval '7 days'" in s for s in deletes))

    def test_a_game_given_replay_stats_after_the_copy_is_kept(self):
        matches = {"g1": "26.23", "g2": "26.23"}
        parts = {h: [100, 200] for h in matches}
        db = FakeDb(matches, parts, fills={"g1": 2})
        report = p.prune(db, FakeBigQuery({"g1": (2, 300, 0), "g2": (2, 300, 0)}), "26.24", 1, apply=True,
                         sleep=lambda s: None)
        self.assertEqual(report["notInBigQuery"], 1)
        self.assertEqual(sorted(db.matches), ["g1"])

    def test_compact_rewrites_each_match_table_and_retries_a_lock_timeout(self):
        seen, failed = [], set()

        def db(sql):
            seen.append(sql)
            if sql == p.DB_SIZE_SQL:
                return "1000" if not any(s.startswith("vacuum") for s in seen) else "400"
            if sql in (p.SIZES_SQL,):
                return "{}"
            if sql == p.WAL_SQL:
                return "0"
            if sql.startswith("vacuum") and "matches" in sql and "matches" not in failed:
                failed.add("matches")
                raise RuntimeError("psql exited 1: ERROR:  canceling statement due to lock timeout")
            return ""

        slept = []
        report = p.compact(db, sleep=slept.append)
        vacuums = [s for s in seen if s.startswith("vacuum")]
        self.assertEqual(vacuums, ["vacuum (full, analyze) public.telemetry_participants",
                                   "vacuum (full, analyze) public.telemetry_matches",
                                   "vacuum (full, analyze) public.telemetry_matches",
                                   "vacuum (full, analyze) public.telemetry_round_choices"])
        self.assertEqual(report["tables"]["telemetry_matches"]["attempts"], 2)
        self.assertEqual((report["databaseBefore"], report["databaseAfter"]), (1000, 400))
        self.assertEqual(slept, [60])

    def test_compact_stops_on_any_other_error(self):
        def db(sql):
            if sql.startswith("vacuum"):
                raise RuntimeError("psql exited 1: ERROR:  could not extend file: No space left on device")
            return "0" if sql in (p.DB_SIZE_SQL, p.WAL_SQL) else "{}"
        with self.assertRaisesRegex(RuntimeError, "No space"):
            p.compact(db, sleep=lambda s: None)

    def test_psql_passes_extra_settings_before_the_statement(self):
        argv = []
        p.Psql("postgres://x", "psql", run=lambda a: argv.extend(a) or "",
               settings=("set lock_timeout = '20s'",))("vacuum x")
        self.assertLess(argv.index("set lock_timeout = '20s'"), argv.index("vacuum x"))

    def test_psql_sets_work_mem_so_sorts_stay_off_disk(self):
        argv = []
        p.Psql("postgres://x", "psql", run=lambda a: argv.extend(a) or "")("select 1")
        self.assertIn("set work_mem = '64MB'", argv)
        self.assertEqual(argv[-1], "select 1")

    def test_staged_check_rows_carry_their_own_schema(self):
        matches, parts = store()
        bq = FakeBigQuery({h: (2, 300) for h in matches})
        p.prune(FakeDb(matches, parts), bq, "26.24", 1, apply=False, sleep=lambda s: None)
        self.assertEqual(bq.loads, [("_stage_prune_check", True, p.CHECK_FIELDS)])


if __name__ == "__main__":
    unittest.main()
