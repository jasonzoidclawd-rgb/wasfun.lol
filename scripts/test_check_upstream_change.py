#!/usr/bin/env python3

import json
import tempfile
import unittest
from pathlib import Path

from datetime import datetime, timezone

from check_upstream_change import aramkit_due, aramkit_is_newer, decide, main, riot_is_newer, started_recently

BUILD_20 = "16.20.8248524+branch.releases-16-20.content.release"
BUILD_21 = "16.21.8301522+branch.releases-16-21.content.release"
AK_20 = "data/16.20-20261020-a65e40be3e25"
AK_21 = "data/16.21-20261024-4f0c2b9e1d7a"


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


class AramkitTests(unittest.TestCase):
    # 2026-10-24: ARAMKit published 16.21 that morning, but the site kept
    # showing 26.20 stats until a refresh happened to run; Riot and CDragon
    # had not moved, so nothing started one.
    def test_new_aramkit_release_triggers(self):
        verdict = decide(published="26.21", builds={BUILD_21}, riot_patch="26.21", cdragon_build=BUILD_21,
                         aramkit_published=AK_20, aramkit_release=AK_21)
        self.assertTrue(verdict["refresh"])
        self.assertTrue(verdict["reasons"][0].startswith("aramkit:"))
        self.assertEqual(verdict["signature"], "aramkit 16.21-20261024")

    def test_same_aramkit_release_does_not_trigger(self):
        verdict = decide(published="26.21", builds={BUILD_21}, riot_patch="26.21", cdragon_build=BUILD_21,
                         aramkit_published=AK_21, aramkit_release=AK_21)
        self.assertFalse(verdict["refresh"])

    def test_unreadable_aramkit_never_triggers(self):
        verdict = decide(published="26.21", builds={BUILD_21}, riot_patch="26.21", cdragon_build=BUILD_21,
                         aramkit_published=AK_20, aramkit_release=None)
        self.assertFalse(verdict["refresh"])

    def test_aramkit_ordering(self):
        self.assertTrue(aramkit_is_newer(AK_20, AK_21))
        self.assertFalse(aramkit_is_newer(AK_21, AK_20))
        self.assertTrue(aramkit_is_newer("data/16.21-20261023-aaaaaa", "data/16.21-20261024-bbbbbb"))
        self.assertTrue(aramkit_is_newer(None, AK_21))
        self.assertFalse(aramkit_is_newer(AK_21, "not a data path"))

    def test_aramkit_is_read_every_third_hour_only(self):
        due = [h for h in range(24) if aramkit_due(datetime(2026, 10, 24, h, 17, tzinfo=timezone.utc))]
        self.assertEqual(due, [0, 3, 6, 9, 12, 15, 18, 21])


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
                fetch_aramkit=lambda: None,
                public_dir=public,
                internal_dir=internal,
            )

        self.assertTrue(verdict["refresh"])
        self.assertEqual(verdict["published_patch"], "26.21")
        self.assertEqual(verdict["published_builds"], [BUILD_20])
        self.assertEqual(len(verdict["errors"]), 1)
        self.assertIn("riot", verdict["errors"][0])

    def _dirs(self, tmp):
        public, internal = Path(tmp, "public"), Path(tmp, "internal")
        public.mkdir()
        internal.mkdir()
        (public / "pipeline-status.json").write_text(json.dumps({"structural": {"patch": "26.21"}}))
        for kind in ("augment", "champion", "item"):
            (internal / f"cdragon-{kind}-latest.json").write_text(json.dumps({"source_version": BUILD_21}))
        (internal / "augment-stats-feed.json").write_text(json.dumps({"dataVersion": AK_20}))
        return public, internal

    def test_reads_published_aramkit_release_when_due(self):
        with tempfile.TemporaryDirectory() as tmp:
            public, internal = self._dirs(tmp)
            verdict = main(
                fetch_riot=lambda: "26.21",
                fetch_cdragon=lambda: BUILD_21,
                fetch_aramkit=lambda: AK_21,
                now=datetime(2026, 10, 24, 15, 17, tzinfo=timezone.utc),
                public_dir=public,
                internal_dir=internal,
            )
        self.assertTrue(verdict["refresh"])
        self.assertEqual(verdict["aramkit_published"], AK_20)
        self.assertEqual(verdict["signature"], "aramkit 16.21-20261024")

    def test_aramkit_not_read_between_due_hours(self):
        def must_not_run():
            raise AssertionError("ARAMKit read outside its hour")

        with tempfile.TemporaryDirectory() as tmp:
            public, internal = self._dirs(tmp)
            verdict = main(
                fetch_riot=lambda: "26.21",
                fetch_cdragon=lambda: BUILD_21,
                fetch_aramkit=must_not_run,
                now=datetime(2026, 10, 24, 16, 17, tzinfo=timezone.utc),
                public_dir=public,
                internal_dir=internal,
            )
        self.assertFalse(verdict["refresh"])
        self.assertEqual(verdict["errors"], [])
        self.assertIsNone(verdict["aramkit_release"])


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
