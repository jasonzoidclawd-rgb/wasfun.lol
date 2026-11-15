#!/usr/bin/env python3
"""Schema-independent normalization: units converted exactly once, counts and ids
checked, zero-game rows dropped, and the two freshness clocks kept apart."""

import unittest
from datetime import datetime, timedelta, timezone

from aramgg_adapter_contract import (
    BatchValidationError,
    NormalizedAramggBatch,
    NormalizedChampion,
    NormalizedChampionAugment,
    NormalizedGlobalAugment,
    Observation,
    drop_zero_game_rows,
)
from aramgg_normalize import source_id, to_count, to_pct
from stats_freshness import assess, carry_first_seen, observation_identity, observed_at

NOW = datetime(2026, 9, 27, 12, 0, tzinfo=timezone.utc)


class Units(unittest.TestCase):
    def test_fraction_source_converted_once(self):
        self.assertEqual(to_pct(0.524, "fraction-0-1", "x"), 52.4)
        self.assertEqual(to_pct("0.5", "fraction-0-1", "x"), 50.0)

    def test_percent_source_kept(self):
        self.assertEqual(to_pct(52.4, "percent-0-100", "x"), 52.4)
        self.assertEqual(to_pct("52.4%", "percent-0-100", "x"), 52.4)

    def test_a_percent_string_is_not_a_fraction(self):
        # "0.52%" is 0.52 percent; read as a fraction it would become 52%
        with self.assertRaises(BatchValidationError):
            to_pct("0.52%", "fraction-0-1", "x")

    def test_wrong_scale_detected(self):
        with self.assertRaises(BatchValidationError):
            to_pct(52.4, "fraction-0-1", "x")  # a percent where fractions are documented
        with self.assertRaises(BatchValidationError):
            to_pct(152, "percent-0-100", "x")
        with self.assertRaises(BatchValidationError):
            to_pct(0.5, None, "x")  # undocumented scale: no guessing

    def test_null_and_malformed(self):
        self.assertIsNone(to_pct(None, "percent-0-100", "x"))
        for bad in ("abc", True, float("nan"), float("inf"), [], {}):
            with self.subTest(bad=bad), self.assertRaises(BatchValidationError):
                to_pct(bad, "percent-0-100", "x")

    def test_counts(self):
        self.assertEqual(to_count(1200, "g"), 1200)
        self.assertEqual(to_count(1200.0, "g"), 1200)
        self.assertEqual(to_count("1200", "g"), 1200)
        self.assertIsNone(to_count(None, "g"))
        for bad in (-1, 1.5, "12a", True):
            with self.subTest(bad=bad), self.assertRaises(BatchValidationError):
                to_count(bad, "g")

    def test_source_ids(self):
        self.assertEqual(source_id(157, "c"), "157")
        for bad in (None, "", "  ", False):
            with self.subTest(bad=bad), self.assertRaises(BatchValidationError):
                source_id(bad, "c")


class ZeroGames(unittest.TestCase):
    def batch(self):
        aug = lambda sid, games: NormalizedChampionAugment(sid, "gold", 55.0, 10.0, games, None, "unknown")
        return NormalizedAramggBatch(
            Observation("26.19", NOW.isoformat(), "v1"),
            (NormalizedGlobalAugment("a1", "A1", "gold", "live", 52.0, 20.0, 100),
             NormalizedGlobalAugment("a2", "A2", "gold", "live", 52.0, 20.0, 0)),
            (NormalizedChampion("1", 50.0, 1.0, 500, (aug("a1", 10), aug("a2", 0), aug("a3", None))),
             NormalizedChampion("2", 50.0, 1.0, 0, (aug("a1", 10),))),
        )

    def test_zero_game_rows_dropped_and_reported(self):
        kept, dropped = drop_zero_game_rows(self.batch())
        self.assertEqual([r.source_id for r in kept.global_augments], ["a1"])
        self.assertEqual([c.source_champion_id for c in kept.champions], ["1"])
        self.assertEqual([r.source_augment_id for r in kept.champions[0].augments], ["a1", "a3"])  # None = not published: kept
        self.assertEqual(dropped.global_augments, ("a2",))
        self.assertEqual(dropped.champions, ("2",))
        self.assertEqual(dropped.champion_augments, (("1", "a2"),))
        self.assertEqual(dropped.total, 3)


class Freshness(unittest.TestCase):
    def test_observed_at_prefers_exact_time_else_end_of_date(self):
        self.assertEqual(observed_at({"observedAt": "2026-09-26T08:00:00Z"}), datetime(2026, 9, 26, 8, tzinfo=timezone.utc))
        self.assertEqual(observed_at({"dataDate": "2026-09-26"}), datetime(2026, 9, 26, 23, 59, 59, tzinfo=timezone.utc))
        self.assertIsNone(observed_at({"observedAt": "2026-09-26T08:00:00"}))  # naive: never guessed

    def test_old_observation_fetched_today_is_stale(self):
        v = assess({"fetchedAt": NOW.isoformat(), "dataDate": "2026-09-21"}, NOW)
        self.assertEqual((v["transport"], v["source"]), ("healthy", "stale"))

    def test_same_version_served_too_long_is_repeating(self):
        v = assess({"fetchedAt": NOW.isoformat(), "observedAt": (NOW - timedelta(hours=10)).isoformat(),
                    "dataVersion": "v7", "observationFirstSeenAt": (NOW - timedelta(hours=60)).isoformat()}, NOW)
        self.assertEqual(v["source"], "repeating")

    def test_aramkit_between_releases_is_fresh(self):
        # ARAMKit publishes every 1-4 days (snapshots 2026-10-24..11-12). The
        # 2026-11-15 false alarm: release 11-12 still the newest 67 h later.
        doc = {"fetchedAt": (NOW - timedelta(hours=68)).isoformat(), "checkedAt": NOW.isoformat(),
               "dataDate": (NOW - timedelta(days=3)).strftime("%Y-%m-%d"), "dataVersion": "data/16.22-x",
               "observationFirstSeenAt": (NOW - timedelta(hours=84)).isoformat(),
               "provenance": {"provider": "aramkit"}}
        self.assertEqual(assess(doc, NOW)["source"], "fresh")

    def test_aramkit_silent_past_its_longest_gap_is_still_caught(self):
        doc = {"fetchedAt": NOW.isoformat(), "dataDate": (NOW - timedelta(days=4)).strftime("%Y-%m-%d"),
               "dataVersion": "data/16.22-x", "observationFirstSeenAt": (NOW - timedelta(hours=121)).isoformat(),
               "provenance": {"provider": "aramkit"}}
        self.assertEqual(assess(doc, NOW)["source"], "repeating")
        doc = {"fetchedAt": NOW.isoformat(), "dataDate": (NOW - timedelta(days=6)).strftime("%Y-%m-%d"),
               "provenance": {"provider": "aramkit"}}
        self.assertEqual(assess(doc, NOW)["source"], "stale")

    def test_daily_providers_keep_the_48h_repeat_bound(self):
        v = assess({"fetchedAt": NOW.isoformat(), "observedAt": (NOW - timedelta(hours=10)).isoformat(),
                    "dataVersion": "v7", "observationFirstSeenAt": (NOW - timedelta(hours=60)).isoformat(),
                    "provenance": {"provider": "aramgg"}}, NOW)
        self.assertEqual(v["source"], "repeating")

    def test_transport_failure_ages_the_transport_not_the_data(self):
        v = assess({"fetchedAt": (NOW - timedelta(days=4)).isoformat(), "observedAt": (NOW - timedelta(hours=5)).isoformat()}, NOW)
        self.assertEqual((v["transport"], v["source"]), ("stale", "fresh"))

    def test_first_seen_carries_across_identical_observations_only(self):
        prev = {"dataVersion": "v7", "observationFirstSeenAt": "2026-09-25T10:00:00+00:00"}
        self.assertEqual(carry_first_seen(prev, {"dataVersion": "v7"}, NOW.isoformat())["observationFirstSeenAt"],
                         "2026-09-25T10:00:00+00:00")
        self.assertEqual(carry_first_seen(prev, {"dataVersion": "v8"}, NOW.isoformat())["observationFirstSeenAt"], NOW.isoformat())
        self.assertEqual(carry_first_seen(None, {"dataVersion": "v8"}, NOW.isoformat())["observationFirstSeenAt"], NOW.isoformat())

    def test_identity_uses_version_then_time_then_date(self):
        self.assertEqual(observation_identity({"dataVersion": "v1", "dataDate": "2026-09-26"}), "dataVersion:v1")
        self.assertEqual(observation_identity({"dataDate": "2026-09-26"}), "dataDate:2026-09-26")
        self.assertIsNone(observation_identity({}))


if __name__ == "__main__":
    unittest.main()
