import json
import tempfile
import unittest
from pathlib import Path

import own_champion_augments as oca


class OwnChampionAugmentsTest(unittest.TestCase):
    def test_query_is_read_only_and_pinned_to_the_patch(self):
        sql = oca.build_sql("26.24")
        self.assertIn("m.patch = '26.24'", sql)
        self.assertIn("players = 10", sql)
        self.assertIn("NOT LIKE 'roster-317%'", sql)
        for word in ("INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "CREATE"):
            self.assertNotIn(word, sql.upper().replace("CREATED", ""))
        with self.assertRaises(ValueError):
            oca.build_sql("26.24'; drop table x; --")

    def test_shape_keeps_pairs_and_refuses_another_patch(self):
        out = oca.shape({"patch": "26.24", "games": 3, "pairs": [["ryze", "void-immolation", 1], ["ahri", "bees", 2]]}, "26.24")
        self.assertEqual(out["games"], 3)
        self.assertEqual(list(out["champions"]), ["ahri", "ryze"])
        self.assertEqual(out["champions"]["ryze"], {"void-immolation": 1})
        with self.assertRaises(ValueError):
            oca.shape({"patch": "26.23", "games": 1, "pairs": []}, "26.24")

    def test_shape_refuses_malformed_or_headliner_rows(self):
        for bad in (["Ryze", "bees", 1], ["ryze", "roster-3170", 1], ["ryze", "bees", 0], ["ryze", "bees", "1"]):
            with self.assertRaises(ValueError, msg=bad):
                oca.shape({"patch": "26.24", "games": 1, "pairs": [bad]}, "26.24")

    def test_input_mode_reads_a_saved_result_row_and_writes_the_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "result.json"
            src.write_text(json.dumps([{"json_build_object": {"patch": "26.24", "games": 1, "pairs": [["ryze", "bees", 1]]}}]))
            out = Path(tmp) / "out.json"
            self.assertEqual(oca.main(["--patch", "26.24", "--input", str(src), "--out", str(out)]), 0)
            self.assertEqual(json.loads(out.read_text())["champions"], {"ryze": {"bees": 1}})

    def test_from_db_without_a_store_leaves_the_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out.json"
            out.write_text("keep")
            import os

            saved = os.environ.pop("SUPABASE_DB_URL", None)
            try:
                self.assertEqual(oca.main(["--patch", "26.24", "--from-db", "--out", str(out)]), 2)
            finally:
                if saved is not None:
                    os.environ["SUPABASE_DB_URL"] = saved
            self.assertEqual(out.read_text(), "keep")


if __name__ == "__main__":
    unittest.main()
