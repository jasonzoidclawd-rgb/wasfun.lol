#!/usr/bin/env python3

import json
import tempfile
import unittest
from pathlib import Path

from datetime import datetime, timezone

from check_upstream_change import decide, main, riot_is_newer, started_recently

BUILD_20 = "16.20.8248524+branch.releases-16-20.content.release"
BUILD_21 = "16.21.8301522+branch.releases-16-21.content.release"


class DecideTests(unittest.TestCase):
    def test_nothing_moved(self):
        verdict = decide(published="26.21", builds={BUILD_20}, riot_patch="26.21", cdragon_build=BUILD_20)
        self.assertFalse(verdict["refresh"])
        self.assertEqual(verdict["reasons"], [])
        self.assertEqual(verdict["signature"], "")

    def test_new_game_build_triggers(self):
        # 2026-10-21: Riot's 26.21 notes were already published, the game
        # files were still 16.20, so only the CDragon roll can start the
        # refresh that fills the 26.21 patch page.
        verdict = decide(published="26.21", builds={BUILD_20}, riot_patch="26.21", cdragon_build=BUILD_21)
        self.assertTrue(verdict["refresh"])
        self.assertTrue(verdict["reasons"][0].startswith("cdragon:"))
        self.assertEqual(verdict["signature"], "cdragon 16.21.8301522")

    def test_new_patch_notes_trigger(self):
        verdict = decide(published="26.20", builds={BUILD_20}, riot_patch="26.21", cdragon_build=BUILD_20)
        self.assertTrue(verdict["refresh"])
        self.assertTrue(verdict["reasons"][0].startswith("riot:"))
        self.assertEqual(verdict["signature"], "riot 26.21")

    def test_riot_and_cdragon_give_distinct_signatures(self):
        notes_only = decide(published="26.20", builds={BUILD_20}, riot_patch="26.21", cdragon_build=BUILD_20)
        both = decide(published="26.20", builds={BUILD_20}, riot_patch="26.21", cdragon_build=BUILD_21)
        self.assertNotEqual(notes_only["signature"], both["signature"])

    def test_snapshots_split_across_builds_trigger(self):
        verdict = decide(published="26.21", builds={BUILD_20, BUILD_21}, riot_patch="26.21", cdragon_build=BUILD_21)
        self.assertTrue(verdict["refresh"])

    def test_unreadable_sources_never_trigger(self):
        verdict = decide(published="26.21", builds={BUILD_20}, riot_patch=None, cdragon_build=None)
        self.assertFalse(verdict["refresh"])

    def test_riot_ordering(self):
        self.assertFalse(riot_is_newer("26.21", "26.20"))
        self.assertTrue(riot_is_newer("26.9", "26.10"))
        self.assertTrue(riot_is_newer("26.24", "27.1"))
        self.assertTrue(riot_is_newer("26.21", "26.21b"))
        self.assertFalse(riot_is_newer("26.21b", "26.21b"))
        self.assertTrue(riot_is_newer(None, "26.21"))


class MainTests(unittest.TestCase):
    def test_reads_committed_state_and_reports_fetch_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            public, internal = Path(tmp, "public"), Path(tmp, "internal")
            public.mkdir()
            internal.mkdir()
            (public / "pipeline-status.json").write_text(json.dumps({"structural": {"patch": "26.21"}}))
            for kind in ("augment", "champion", "item"):
                (internal / f"cdragon-{kind}-latest.json").write_text(json.dumps({"source_version": BUILD_20}))

            def offline():
                raise OSError("HTTP Error 502: Bad Gateway")

            verdict = main(
                fetch_riot=offline,
                fetch_cdragon=lambda: BUILD_21,
                public_dir=public,
                internal_dir=internal,
            )

        self.assertTrue(verdict["refresh"])
        self.assertEqual(verdict["published_patch"], "26.21")
        self.assertEqual(verdict["published_builds"], [BUILD_20])
        self.assertEqual(len(verdict["errors"]), 1)
        self.assertIn("riot", verdict["errors"][0])


class StartedRecentlyTests(unittest.TestCase):
    NOW = datetime(2026, 10, 21, 15, 0, tzinfo=timezone.utc)
    RUNS = [
        {"displayTitle": "Update Data (riot 26.21)", "createdAt": "2026-10-21T13:00:00Z"},
        {"displayTitle": "Update Data (cdragon 16.20.8248524)", "createdAt": "2026-10-21T08:00:00Z"},
        {"displayTitle": "Update Data", "createdAt": "2026-10-21T14:00:00Z"},
    ]

    def test_same_change_inside_the_window_waits(self):
        self.assertTrue(started_recently(self.RUNS, "riot 26.21", self.NOW))

    def test_new_change_never_waits_on_an_earlier_one(self):
        self.assertFalse(started_recently(self.RUNS, "cdragon 16.21.8298620", self.NOW))
        self.assertFalse(started_recently(self.RUNS, "riot 26.21; cdragon 16.21.8298620", self.NOW))

    def test_same_change_retries_after_the_window(self):
        self.assertFalse(started_recently(self.RUNS, "cdragon 16.20.8248524", self.NOW))


if __name__ == "__main__":
    unittest.main()
