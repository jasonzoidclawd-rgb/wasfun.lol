"""Friday decisions use weighted retention, never invented attribution."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import shorts_review as review


class ShortsReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.shorts = self.root / "shorts.csv"
        self.visits = self.root / "visits.csv"
        self.visits.write_text("guide_path,visits\n/zh-TW/guides/rumble-bees-combo,20\n", encoding="utf-8")

    def report(self, rows):
        self.shorts.write_text("short_id,views,average_retention,skeleton,guide_path\n" + rows, encoding="utf-8")
        return review.review(self.shorts, self.visits)

    def test_keep_change_drop_and_insufficient(self):
        for retention, verdict in ((70, "keep"), (50, "change"), (39, "drop")):
            rows = "".join(f"{i},500,{retention},hook,/zh-TW/guides/rumble-bees-combo\n" for i in range(3))
            result = self.report(rows)
            self.assertIn(f"hook: {verdict}", result)
            self.assertIn("20 visits", result)
            self.assertIn("not attributed", result)
        self.assertIn("insufficient", self.report("a,0,0,hook,/zh-TW/guides/rumble-bees-combo\n"))

    def test_view_weighting_and_shared_page_not_double_counted(self):
        result = self.report("a,1000,80,hook,/zh-TW/guides/rumble-bees-combo\n"
                             "b,10,0,hook,/zh-TW/guides/rumble-bees-combo\n"
                             "c,10,0,hook,/zh-TW/guides/rumble-bees-combo\n"
                             "d,50,90,myth,/zh-TW/guides/rumble-bees-combo\n")
        self.assertIn("hook: keep", result)
        self.assertIn("78.4%", result)
        self.assertEqual(result.count("20 visits"), 1)

    def test_replays_can_exceed_one_hundred_percent(self):
        self.assertIn("120.0%", self.report("a,10,120,hook,/guides/a\n"))

    def test_missing_page_not_zero(self):
        self.assertIn("visits missing", self.report("a,10,50,hook,/guides/other\n"))

    def test_reject_bad_metrics_duplicate_ids_paths_and_headers(self):
        for row in ("a,-1,50,hook,/guides/a\n", "a,10,nan,hook,/guides/a\n",
                    "a,10,-1,hook,/guides/a\n", "a,10,50,,/guides/a\n",
                    "a,10,50,hook,https://example.com\n",
                    "a,10,50,hook,/guides/a\na,10,50,hook,/guides/a\n"):
            with self.subTest(row=row), self.assertRaises(ValueError):
                self.report(row)
        self.visits.write_text("guide_path,visits\n/guides/a,-1\n")
        with self.assertRaises(ValueError):
            self.report("a,10,50,hook,/guides/a\n")
        self.visits.write_text("wrong,columns\n")
        with self.assertRaises(ValueError):
            self.report("")

    def test_cli(self):
        self.report("a,10,50,hook,/guides/a\n")
        result = subprocess.run([sys.executable, str(Path(review.__file__)), str(self.shorts), str(self.visits)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("hook: change", result.stdout)


if __name__ == "__main__":
    unittest.main()
