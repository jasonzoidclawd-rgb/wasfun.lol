import json
import unittest

import prune_old_patches as p


class FakeDb:
    """Answers the prune's statements from a tiny store: matches {hash: patch}, participants {hash: [damage]}."""

    def __init__(self, matches, participants, screens=(), wal=0):
        self.matches, self.participants, self.screens = dict(matches), dict(participants), set(screens)
        self.wal, self.seen = wal, []

    def __call__(self, sql):
        self.seen.append(sql)
        if sql.startswith("select coalesce(json_agg(distinct patch)"):
            return json.dumps(sorted(set(self.matches.values())))
        if sql.startswith("select coalesce(json_agg(json_build_array("):
            labels = [l.strip(" '") for l in sql.split("m.patch in (")[1].split(")")[0].split(",")]
            return json.dumps([[h, len(self.participants.get(h, [])), sum(self.participants.get(h, []))]
                               for h, patch in self.matches.items() if patch in labels and h not in self.screens])
        if sql == p.WAL_SQL:
            return str(self.wal)
        if sql == p.SIZES_SQL:
            return "{}"
        if sql.startswith("delete from public.telemetry_matches"):
            listed = [h.strip(" '") for h in sql.split("m.game_hash in (")[1].split(")")[0].split(",")]
            labels = [l.strip(" '") for l in sql.split("m.patch in (")[1].split(")")[0].split(",")]
            for h in listed:
                if self.matches.get(h) in labels and h not in self.screens:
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
        return [{"game_hash": r["game_hash"]} for r in self.staged
                if self.copied.get(r["game_hash"]) != (r["n"], r["dmg"])]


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
            p.delete_sql(["abc'"], ["26.23"])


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
