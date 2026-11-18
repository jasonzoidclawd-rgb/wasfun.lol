from __future__ import annotations

import unittest

from tooltip_raw_dump import required_misses


class RequiredMissesTest(unittest.TestCase):
    def test_a_complete_dump_has_none(self):
        manifest = {"champions": {"annie": 12, "garen": 9}, "misses": {"map30.bin.json": "HTTP Error 404"}}
        self.assertEqual(required_misses(manifest), [])

    def test_a_champion_that_failed_after_retries_is_a_gap(self):
        manifest = {"champions": {"annie": 12, "garen": -2}, "misses": {}}
        self.assertEqual(required_misses(manifest), ["champion:garen"])

    def test_a_champion_without_a_bin_is_not(self):
        self.assertEqual(required_misses({"champions": {"newchamp": -1}, "misses": {}}), [])

    def test_kiwi_items_and_any_language_are_required(self):
        manifest = {"champions": {}, "misses": {"kiwi.bin.json": "x", "items.cdtb.bin.json": "x",
                                                  "stringtable:ja_jp": "x", "files.exported.txt": "x"}}
        self.assertEqual(required_misses(manifest), ["kiwi.bin.json", "items.cdtb.bin.json", "stringtable:ja_jp"])


if __name__ == "__main__":
    unittest.main()
