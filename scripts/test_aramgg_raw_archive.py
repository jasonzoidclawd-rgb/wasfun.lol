#!/usr/bin/env python3
"""RawArchive on its own: what's on disk after each call, and what survives a torn write."""

import shutil
import tempfile
import unittest
from pathlib import Path

from aramgg_raw_archive import RawArchive


class RawArchiveTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.archive = RawArchive(self.dir)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def test_empty_archive_has_no_version_and_no_details(self):
        self.assertIsNone(self.archive.data_version())
        self.assertIsNone(self.archive.version_payload())
        self.assertEqual(self.archive.load_details(), {})

    def test_round_trips_version_global_index_and_details(self):
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_global({"g": 1})
        self.archive.set_index({"i": 1})
        self.archive.set_detail("10", {"d": 10})
        self.archive.set_detail("11", None)  # a confirmed 404
        self.assertEqual(self.archive.data_version(), "dv-1")
        self.assertEqual(self.archive.version_payload(), {"v": 1})
        self.assertEqual(self.archive.global_payload(), {"g": 1})
        self.assertEqual(self.archive.index_payload(), {"i": 1})
        self.assertEqual(self.archive.load_details(), {"10": {"d": 10}, "11": None})

    def test_details_accumulate_as_they_arrive(self):
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_detail("10", {"d": 10})
        self.assertEqual(self.archive.load_details(), {"10": {"d": 10}})
        self.archive.set_detail("11", {"d": 11})
        self.assertEqual(self.archive.load_details(), {"10": {"d": 10}, "11": {"d": 11}})

    def test_a_new_data_version_wipes_the_old_one(self):
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_global({"g": 1})
        self.archive.set_detail("10", {"d": 10})
        self.archive.ensure_version("dv-2", {"v": 2})
        self.assertEqual(self.archive.data_version(), "dv-2")
        self.assertIsNone(self.archive.global_payload())
        self.assertEqual(self.archive.load_details(), {})

    def test_the_same_data_version_keeps_what_is_already_archived(self):
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_detail("10", {"d": 10})
        self.archive.ensure_version("dv-1", {"v": 1})
        self.assertEqual(self.archive.load_details(), {"10": {"d": 10}})

    def test_a_torn_detail_file_is_treated_as_not_yet_fetched(self):
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_detail("10", {"d": 10})
        (self.dir / "details" / "11.json").write_text('{"fetched": true, "pay', encoding="utf-8")  # truncated
        self.assertEqual(self.archive.load_details(), {"10": {"d": 10}})

    def test_writes_are_rename_not_truncate(self):
        # a write leaves no .tmp file behind and never a zero-byte target
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_detail("10", {"d": 10})
        leftovers = list(self.dir.rglob("*.tmp"))
        self.assertEqual(leftovers, [])
        self.assertGreater((self.dir / "details" / "10.json").stat().st_size, 0)

    def test_clear_removes_everything(self):
        self.archive.ensure_version("dv-1", {"v": 1})
        self.archive.set_detail("10", {"d": 10})
        self.archive.clear()
        self.assertIsNone(self.archive.data_version())
        self.assertFalse(self.dir.exists())


if __name__ == "__main__":
    unittest.main()
