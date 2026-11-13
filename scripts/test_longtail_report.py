#!/usr/bin/env python3
"""The long-tail before/after table over small Search Console exports."""

import json
import tempfile
import unittest
from pathlib import Path

import longtail_report as lr


def period(folder: Path, queries: str, pages: str, names=("queries.tsv", "pages.tsv")) -> Path:
    folder.mkdir()
    (folder / names[0]).write_text(queries, encoding="utf-8")
    (folder / names[1]).write_text(pages, encoding="utf-8")
    return folder


class LongtailReport(unittest.TestCase):
    def test_keys_ignore_case_width_host_and_trailing_slash(self):
        self.assertEqual(lr.query_key("  ARAM  Mayhem　４.0 "), "aram mayhem 4.0")
        self.assertEqual(lr.page_key("https://www.wasfun.lol/zh-TW/"), "/zh-TW")
        self.assertEqual(lr.page_key("https://www.wasfun.lol/"), "/")
        self.assertEqual(lr.page_key("https://www.wasfun.lol/ko/augments/x?y=1"), "/ko/augments/x")

    def test_reads_export_csv_in_any_header_language_and_tsv(self):
        with tempfile.TemporaryDirectory() as tmp:
            before = period(
                Path(tmp) / "before",
                "熱門查詢,點擊,曝光,點閱率,排名\n海克斯大亂鬥 數據網站,0,12,0%,18.4\n",
                "熱門網頁,點擊,曝光,點閱率,排名\nhttps://www.wasfun.lol/zh-TW,1,\"1,240\",0.1%,22.5\n",
                names=("查詢.csv", "網頁.csv"),
            )
            after = period(
                Path(tmp) / "after",
                "query\tclicks\timpressions\tctr\tposition\n海克斯大亂鬥 數據網站\t3\t40\t7.5%\t6.2\n",
                "page\tclicks\timpressions\tctr\tposition\nhttps://www.wasfun.lol/zh-TW/\t9\t900\t1%\t9.0\n",
            )
            targets = [
                {"query": "海克斯大亂鬥 數據網站", "page": "/zh-TW"},
                {"query": "海鬥4.0", "page": "/zh-TW/guides/aram-mayhem-4-0"},
            ]
            report = lr.build_report(targets, lr.read_period(before), lr.read_period(after))
        self.assertIn("| 海克斯大亂鬥 數據網站 → /zh-TW | 0 / 12 / 18.4 → 3 / 40 / 6.2 | 1 / 1240 / 22.5 → 9 / 900 / 9.0 |", report)
        # no row is "not shown", never a zero
        self.assertIn("| 海鬥4.0 → /zh-TW/guides/aram-mayhem-4-0 | – → – | – → – |", report)
        self.assertIn("After: 1 of 2 searches and 1 of 2 pages have a row.", report)

    def test_target_file_is_well_formed(self):
        targets = json.loads(lr.TARGETS.read_text(encoding="utf-8"))["targets"]
        ids = [t["id"] for t in targets]
        self.assertEqual(len(ids), len(set(ids)))
        for target in targets:
            self.assertTrue(target["page"].startswith("/"), target["id"])
            self.assertTrue(target["evidence"], target["id"])
            self.assertRegex(target["shipped"] or "2026-01-01", r"^\d{4}-\d{2}-\d{2}$")


if __name__ == "__main__":
    unittest.main()
