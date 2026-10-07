#!/usr/bin/env python3
"""Failure modes found in the phase 4 red-team review of the statistics lane."""

import copy
import gzip
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

import scrape_mayhem_stats
import stats_snapshots
import validate_stats_feeds

DATA = Path(__file__).resolve().parent.parent / "data" / "internal"
FEEDS = ("augment-stats-feed.json", "champion-build-feed.json", "changed-augments.json", "augment-kit-tags.json")


class Lane(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for f in FEEDS:
            shutil.copy(DATA / f, self.dir / f)

    def tearDown(self):
        shutil.rmtree(self.dir)

    def doc(self, name):
        return json.loads((self.dir / name).read_text(encoding="utf-8"))

    def write(self, name, doc):
        (self.dir / name).write_text(json.dumps(doc), encoding="utf-8")

    def errors(self):
        return validate_stats_feeds.validate(self.dir).errors


class Snapshots(Lane):
    def test_truncated_snapshot_is_rewritten_not_wedged(self):
        snaps = self.dir / "stats-snapshots"
        day = snaps / "2026-09-21"
        day.mkdir(parents=True)
        # a write cut short by a full disk
        (day / "augment-stats-feed.json.gz").write_bytes(gzip.compress(b'{"patch":"26.19"}')[:10])
        # the validator warns instead of crashing, so the lane reaches the snapshot step
        rep = validate_stats_feeds.validate(self.dir)
        self.assertEqual(rep.errors, [])
        self.assertTrue(any("unreadable" in w for w in rep.warnings))
        # the lane's order: snapshot (rewrites today's torn file), then prune
        written = stats_snapshots.take_snapshot("2026-09-21", data_dir=self.dir, snap_dir=snaps)
        self.assertIn("2026-09-21/augment-stats-feed.json.gz", written)
        self.assertEqual(stats_snapshots.prune(snaps), [])
        self.assertEqual(stats_snapshots.read_snapshot(day / "augment-stats-feed.json.gz")["patch"], self.doc(FEEDS[0])["patch"])
        self.assertEqual(list(day.glob("*.tmp")), [])

    def test_prune_deletes_unrepairable_past_day_files(self):
        snaps = self.dir / "stats-snapshots"
        old = snaps / "2026-09-01"
        old.mkdir(parents=True)
        (old / "augment-stats-feed.json.gz").write_bytes(b"\x1f\x8b broken")
        removed = stats_snapshots.prune(snaps)
        self.assertIn("2026-09-01/augment-stats-feed.json.gz", removed)
        self.assertFalse(old.exists())

    def test_failed_write_leaves_no_file(self):
        snaps = self.dir / "stats-snapshots"
        with patch.object(Path, "write_bytes", side_effect=OSError("No space left on device")):
            with self.assertRaises(OSError):
                stats_snapshots.take_snapshot("2026-09-21", data_dir=self.dir, snap_dir=snaps)
        self.assertEqual(list(snaps.glob("*/*")), [])


class FeedChecks(Lane):
    def test_real_feeds_pass(self):
        self.assertEqual(self.errors(), [])

    def test_feeds_on_different_patches(self):
        doc = self.doc("augment-stats-feed.json")
        doc["patch"] = "26.18"
        self.write("augment-stats-feed.json", doc)
        self.assertTrue(any("patch" in e and "!=" in e for e in self.errors()))

    def test_unparseable_or_naive_fetched_at(self):
        for stamp in ("yesterday", "2026-09-23T20:23:11"):
            doc = self.doc("champion-build-feed.json")
            doc["fetchedAt"] = stamp
            self.write("champion-build-feed.json", doc)
            with self.subTest(stamp=stamp):
                self.assertTrue(any("fetchedAt" in e for e in self.errors()))

    def test_second_live_row_for_one_augment(self):
        doc = self.doc("augment-stats-feed.json")
        live = next(r for r in doc["rows"] if r["availability"] == "live" and r.get("augmentId"))
        dup = {**copy.deepcopy(live), "sourceSlug": live["sourceSlug"] + "-2", "winRate": 99.0}
        doc["rows"].append(dup)
        self.write("augment-stats-feed.json", doc)
        self.assertTrue(any("second live row" in e for e in self.errors()))

    def test_champions_with_no_augment_rows(self):
        doc = self.doc("champion-build-feed.json")
        doc["champions"]["yasuo"]["augments"] = []
        self.write("champion-build-feed.json", doc)
        # one (a brand-new champion, say) is a warning, not a lane freeze
        rep = validate_stats_feeds.validate(self.dir)
        self.assertEqual(rep.errors, [])
        self.assertTrue(any("yasuo" in w for w in rep.warnings))
        for slug in list(doc["champions"])[:20]:
            doc["champions"][slug]["augments"] = []
        self.write("champion-build-feed.json", doc)
        self.assertTrue(any("no augment rows" in e for e in self.errors()))

    def test_two_champion_rows_for_one_augment(self):
        doc = self.doc("champion-build-feed.json")
        rows = doc["champions"]["yasuo"]["augments"]
        rows.append({**copy.deepcopy(rows[0]), "sourceSlug": rows[0]["sourceSlug"] + "-2", "rarity": "silver"})
        self.write("champion-build-feed.json", doc)
        self.assertTrue(any("two augment rows resolve" in e for e in self.errors()))

    def test_appearance_rates_in_the_wrong_scale(self):
        doc = self.doc("champion-build-feed.json")
        for champ in doc["champions"].values():
            for r in champ["augments"]:
                r["appearanceRate"] = round(r["appearanceRate"] / 100, 4)
        self.write("champion-build-feed.json", doc)
        self.assertTrue(any("appearanceRate is <= 1" in e for e in self.errors()))

    def test_pick_rates_in_the_wrong_scale(self):
        doc = self.doc("augment-stats-feed.json")
        for r in doc["rows"]:
            r["pickRate"] = round(r["pickRate"] / 100, 4)
        self.write("augment-stats-feed.json", doc)
        self.assertTrue(any("pickRate is <= 1" in e for e in self.errors()))

    def test_rates_in_the_wrong_scale(self):
        doc = self.doc("augment-stats-feed.json")
        for r in doc["rows"]:
            r["winRate"] = round(r["winRate"] / 100, 4)
            r["pickRate"] = round(r["pickRate"] / 100, 4)
        self.write("augment-stats-feed.json", doc)
        self.assertTrue(any("median live win rate" in e for e in self.errors()))


class Fetch(unittest.TestCase):
    def call(self, code, headers=None):
        err = HTTPError("https://x", code, "x", headers or {}, None)
        with patch.object(scrape_mayhem_stats, "urlopen", side_effect=err) as opened, \
                patch.object(scrape_mayhem_stats.time, "sleep") as slept:
            with self.assertRaises((HTTPError, RuntimeError)):
                scrape_mayhem_stats.fetch("/x")
        return opened.call_count, [c.args[0] for c in slept.call_args_list]

    def test_auth_failures_are_not_retried(self):
        for code in (401, 403, 404):
            with self.subTest(code=code):
                self.assertEqual(self.call(code), (1, []))

    def test_429_honors_retry_after_and_never_sleeps_after_the_last_try(self):
        calls, sleeps = self.call(429, {"Retry-After": "30"})
        self.assertEqual(calls, 3)
        self.assertEqual(sleeps, [30, 30])

    def test_server_errors_back_off(self):
        self.assertEqual(self.call(500), (3, [2, 4]))


if __name__ == "__main__":
    unittest.main()


class LegacyScrapeNeverReplacesAramgg(unittest.TestCase):
    """Owner constraint (2026-10-07): the legacy lane cannot overwrite a promoted ARAMGG snapshot, whoever calls it."""

    def run_main(self, provider: str):
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp)
        stats, builds = tmp / "augment-stats-feed.json", tmp / "champion-build-feed.json"
        for path in (stats, builds):
            path.write_text(json.dumps({"provenance": {"provider": provider}}), encoding="utf-8")
        with patch.object(scrape_mayhem_stats, "AUGMENT_STATS_PATH", stats), \
                patch.object(scrape_mayhem_stats, "CHAMPION_BUILD_PATH", builds), \
                patch.object(scrape_mayhem_stats, "fetch", side_effect=AssertionError("fetched")) as fetched:
            try:
                code = scrape_mayhem_stats.main([])
            except AssertionError:
                code = None
        return code, fetched.called, stats.read_text(encoding="utf-8")

    def test_refuses_before_any_request_when_aramgg_is_promoted(self):
        code, fetched, stats = self.run_main("aramgg")
        self.assertEqual(code, 4)
        self.assertFalse(fetched)
        self.assertIn('"aramgg"', stats)

    def test_runs_when_the_feeds_are_its_own(self):
        _, fetched, _ = self.run_main("arammayhem.com")
        self.assertTrue(fetched)
