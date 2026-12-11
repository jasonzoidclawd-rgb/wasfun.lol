#!/usr/bin/env python3

import json
import subprocess
import sys
import unittest
from datetime import datetime, timezone
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from check_data_freshness import (
    compare_patches,
    freshness_status,
    main,
    resolve_upstream_patch,
)


class DataFreshnessTests(unittest.TestCase):
    def test_compare_patches_uses_numeric_ordering(self):
        self.assertLess(compare_patches("26.12", "26.13"), 0)
        self.assertGreater(compare_patches("26.13", "26.12"), 0)
        self.assertGreater(compare_patches("26.10", "26.9"), 0)
        self.assertEqual(compare_patches("26.13", "26.13"), 0)

    def test_resolve_upstream_patch_uses_highest_search_or_page_patch(self):
        upstream = resolve_upstream_patch(
            {"patch": "26.13"},
            [
                "<html>Patch 26.12</html>",
                "<html>Patch 26.11</html>",
            ],
        )

        self.assertEqual(upstream, "26.13")

    def test_bounded_statistics_policy_decision_table(self):
        """Both bounds must hold. Patch inequality alone is not a verdict."""
        from check_data_freshness import (
            observation_age_hours, overall_status, patch_lag,
        )
        NOW = datetime(2026, 9, 11, tzinfo=timezone.utc)

        def classify(stats_pub, stats_up, struct_pub, struct_up, observed_at):
            return overall_status(
                freshness_status(struct_pub, struct_up),
                freshness_status(stats_pub, stats_up),
                stats_patch_lag=patch_lag(stats_pub, stats_up),
                stats_age_hours=observation_age_hours(observed_at, NOW),
                stats_structural_lag=patch_lag(stats_pub, struct_pub),
            )

        FRESH = "2026-09-10T22:00:00Z"
        OUTAGE_59D = "2026-07-13T22:00:00Z"
        YEAR_OLD = "2025-09-10T22:00:00Z"

        cases = [
            ("26.17", "26.17", "26.18", "26.18", FRESH, "statistics_source_current"),
            ("26.16", "26.17", "26.17", "26.17", FRESH, "statistics_recently_behind"),
            # One patch behind the provider is fine; two behind the game is not.
            ("26.16", "26.17", "26.18", "26.18", FRESH, "statistics_stale"),
            ("26.16", "26.17", "26.18", "26.18", OUTAGE_59D, "statistics_stale"),
            ("26.13", "26.17", "26.18", "26.18", FRESH, "statistics_stale"),
            ("26.13", "26.17", "26.18", "26.18", OUTAGE_59D, "statistics_stale"),
            ("25.10", "26.17", "26.18", "26.18", YEAR_OLD, "statistics_stale"),
            ("26.17", "26.17", "26.18", "26.18", None, "unknown"),
            ("26.17", "26.17", "26.17", "26.18", FRESH, "structural_stale"),
            ("26.17", None, "26.18", "26.18", FRESH, "unknown"),
        ]
        for stats_pub, stats_up, struct_pub, struct_up, observed, expected in cases:
            with self.subTest(stats=stats_pub, observed=observed):
                self.assertEqual(
                    classify(stats_pub, stats_up, struct_pub, struct_up, observed),
                    expected,
                )

    def test_the_59_day_outage_is_never_reported_healthy(self):
        """The regression that motivated the bound.

        Every day of the 2026-07-12 -> 2026-09-10 outage looked like "just one
        more patch behind" and was reported as an expected steady state, which
        auto-closed the tracking issue.
        """
        from check_data_freshness import (
            HEALTHY_STATUSES, observation_age_hours, overall_status, patch_lag,
        )
        NOW = datetime(2026, 9, 10, tzinfo=timezone.utc)
        status = overall_status(
            freshness_status("26.18", "26.18"),
            freshness_status("26.13", "26.17"),
            stats_patch_lag=patch_lag("26.13", "26.17"),
            stats_age_hours=observation_age_hours("2026-07-12T22:38:58Z", NOW),
        )
        self.assertEqual(status, "statistics_stale")
        self.assertNotIn(status, HEALTHY_STATUSES)

    def test_cross_season_lag_counts_releases_across_the_year_boundary(self):
        from check_data_freshness import patch_lag
        # the normal one-patch statistics lag must survive a season rollover
        self.assertEqual(patch_lag("26.24", "27.1"), 1)
        self.assertEqual(patch_lag("25.24", "26.01"), 1)
        # a real gap across the boundary is still a gap
        self.assertEqual(patch_lag("26.22", "27.1"), 3)
        self.assertGreater(patch_lag("26.20", "27.1"), 1)
        self.assertEqual(patch_lag("27.1", "26.24"), 0)

    def test_statistics_one_patch_behind_across_season_is_not_stale(self):
        from check_data_freshness import HEALTHY_STATUSES, overall_status, patch_lag
        status = overall_status(
            freshness_status("27.1", "27.1"),
            freshness_status("26.24", "27.1"),
            stats_patch_lag=patch_lag("26.24", "27.1"),
            stats_age_hours=1.0,
            stats_structural_lag=patch_lag("26.24", "27.1"),
        )
        self.assertIn(status, HEALTHY_STATUSES)

    def test_freshness_status_flags_stale_published_data(self):
        self.assertEqual(freshness_status("26.12", "26.13"), "stale")
        self.assertEqual(freshness_status("26.13", "26.13"), "fresh")
        self.assertEqual(freshness_status("26.14", "26.13"), "fresh")

    # Both clocks are always supplied explicitly so these stay hermetic — the
    # structural clock would otherwise be fetched from Riot over the network.
    BOTH_FRESH = [
        "--published-patch", "26.17", "--upstream-patch", "26.17",
        "--published-structural-patch", "26.18", "--upstream-structural-patch", "26.18",
        "--published-observed-at", "2026-09-10T22:00:00Z",
        "--now", "2026-09-11T00:00:00Z",
    ]

    def test_main_reports_fresh_json_with_zero_exit(self):
        out = StringIO()
        with patch("sys.argv", ["check", *self.BOTH_FRESH, "--json"]):
            with patch("sys.stdout", out):
                main()

        self.assertIn('"status": "statistics_source_current"', out.getvalue())

    def test_statistics_behind_within_policy_is_publishable(self):
        """The deadlock fix.

        Our statistics provider routinely lags the live game by a patch. That is
        the normal steady state, so it must not fail the run — the gate used to
        exit 2 here, before the commit step, which meant a run that acquired
        good data but still trailed upstream published nothing.
        """
        out = StringIO()
        with patch("sys.argv", [
            "check",
            "--published-patch", "26.17", "--upstream-patch", "26.17",
            "--published-structural-patch", "26.18", "--upstream-structural-patch", "26.18",
            "--published-observed-at", "2026-09-10T22:00:00Z",
            "--now", "2026-09-11T00:00:00Z",
            "--json",
        ]):
            with patch("sys.stdout", out):
                main()  # must not raise
        self.assertIn('"status": "statistics_source_current"', out.getvalue())

        # Provider-lag case: one behind the provider, and within one patch of the
        # live game (a 26.18 game with 26.16 statistics is two behind; see
        # StatisticsVersusLiveGameTests).
        out = StringIO()
        with patch("sys.argv", [
            "check",
            "--published-patch", "26.16", "--upstream-patch", "26.17",
            "--published-structural-patch", "26.17", "--upstream-structural-patch", "26.17",
            "--published-observed-at", "2026-09-10T22:00:00Z",
            "--now", "2026-09-11T00:00:00Z",
            "--json",
        ]):
            with patch("sys.stdout", out):
                main()  # must not raise
        self.assertIn('"status": "statistics_recently_behind"', out.getvalue())
        self.assertIn('"healthy": true', out.getvalue())

    def test_structural_drift_still_fails_with_exit_2(self):
        """Our catalog behind Riot's live patch remains a real failure."""
        out = StringIO()
        with patch("sys.argv", [
            "check",
            "--published-patch", "26.17", "--upstream-patch", "26.17",
            "--published-structural-patch", "26.17", "--upstream-structural-patch", "26.18",
            "--published-observed-at", "2026-09-10T22:00:00Z",
            "--now", "2026-09-11T00:00:00Z",
            "--json",
        ]):
            with patch("sys.stdout", out):
                with self.assertRaises(SystemExit) as cm:
                    main()

        self.assertEqual(cm.exception.code, 2)
        self.assertIn('"status": "structural_stale"', out.getvalue())

    def test_main_reports_unknown_json_when_upstream_fetch_fails(self):
        out = StringIO()
        with patch("sys.argv", [
            "check", "--published-patch", "26.13",
            "--published-structural-patch", "26.18", "--upstream-structural-patch", "26.18",
            "--published-observed-at", "2026-09-10T22:00:00Z",
            "--now", "2026-09-11T00:00:00Z",
            "--json",
        ]):
            with patch("check_data_freshness.fetch_upstream_patch", side_effect=RuntimeError("upstream unavailable")):
                with patch("sys.stdout", out):
                    with self.assertRaises(SystemExit) as cm:
                        main()

        self.assertEqual(cm.exception.code, 1)
        self.assertIn('"status": "unknown"', out.getvalue())
        self.assertIn('"upstream_error": "upstream unavailable"', out.getvalue())

    def test_json_mode_redirects_fetch_stdout_and_outputs_parseable_json(self):
        out = StringIO()
        err = StringIO()

        def noisy_fetch(*_):
            print("Fetching https://example.test/search-index.json ...")
            return "26.13"

        # Structural args are explicit so this stays hermetic; the subject of
        # the test is stdout/stderr routing, not clock classification (so the
        # structural clock sits within the one-patch bound of the statistics).
        with patch("sys.argv", [
            "check", "--published-patch", "26.13",
            "--published-structural-patch", "26.14",
            "--upstream-structural-patch", "26.14",
            "--published-observed-at", "2026-09-10T22:00:00Z",
            "--now", "2026-09-11T00:00:00Z",
            "--json",
        ]):
            with patch("check_data_freshness.fetch_upstream_patch", side_effect=noisy_fetch):
                with patch("sys.stdout", out), patch("sys.stderr", err):
                    main()

        payload = json.loads(out.getvalue())
        self.assertEqual(payload["status"], "statistics_source_current")
        self.assertEqual(payload["published_patch"], "26.13")
        self.assertEqual(payload["upstream_patch"], "26.13")
        self.assertNotIn("Fetching", out.getvalue())
        self.assertIn("Fetching https://example.test/search-index.json ...", err.getvalue())


if __name__ == "__main__":
    unittest.main()


class FreshnessSemanticsTests(unittest.TestCase):
    """Two different relationships must not share a name.

    The healthy status describes the STATISTICS SOURCE only. An earlier revision
    called it "aligned", which reads as "the clocks agree" — while structural was
    26.18 and statistics 26.17, and `clocks.ts` reported aligned=false on the
    same data.
    """

    def _payload(self, **overrides):
        args = {
            "--published-patch": "26.17", "--upstream-patch": "26.17",
            "--published-structural-patch": "26.18",
            "--upstream-structural-patch": "26.18",
            "--published-observed-at": "2026-09-10T22:00:00Z",
            "--now": "2026-09-11T00:00:00Z",
        }
        args.update(overrides)
        argv = ["check"]
        for k, v in args.items():
            argv += [k, v]
        argv.append("--json")
        out = StringIO()
        with patch("sys.argv", argv), patch("sys.stdout", out):
            try:
                main()
            except SystemExit:
                pass
        return json.loads(out.getvalue())

    def test_healthy_status_names_the_statistics_source_not_the_clocks(self):
        payload = self._payload()
        self.assertEqual(payload["status"], "statistics_source_current")
        rel = payload["relationships"]
        self.assertTrue(rel["statisticsSourceCurrent"])
        self.assertTrue(rel["structuralCurrent"])
        # The clocks genuinely differ, and the payload says so.
        self.assertFalse(rel["crossLaneAligned"])
        self.assertTrue(rel["statisticsPredateStructural"])
        self.assertEqual(rel["crossLanePatchDelta"], 1)

    def test_cross_lane_aligned_only_when_patches_match(self):
        rel = self._payload(**{"--published-structural-patch": "26.17",
                               "--upstream-structural-patch": "26.17"})["relationships"]
        self.assertTrue(rel["crossLaneAligned"])
        self.assertFalse(rel["statisticsPredateStructural"])
        self.assertEqual(rel["crossLanePatchDelta"], 0)

    def test_future_timestamp_beyond_skew_is_not_fresh(self):
        payload = self._payload(**{"--published-observed-at": "2026-09-11T05:00:00Z"})
        self.assertEqual(payload["status"], "unknown")

    def test_small_clock_skew_is_tolerated(self):
        payload = self._payload(**{"--published-observed-at": "2026-09-11T00:01:00Z"})
        self.assertEqual(payload["status"], "statistics_source_current")
        self.assertEqual(payload["statistics"]["observation_age_hours"], 0.0)


class StatisticsVersusLiveGameTests(unittest.TestCase):
    """The one-patch lag bound is measured against the LIVE GAME, not only the provider.

    Regression: statistics 26.17 matching a provider still on 26.17 reported
    healthy while the game was on 26.21 — crossLanePatchDelta 4. A provider that
    has itself stopped following the game must not make us look current.
    """

    _payload = FreshnessSemanticsTests._payload

    def _at(self, structural: str, statistics: str = "26.17", provider: str = "26.17"):
        return self._payload(**{
            "--published-patch": statistics, "--upstream-patch": provider,
            "--published-structural-patch": structural,
            "--upstream-structural-patch": structural,
        })

    def test_delta_0_is_healthy(self):
        payload = self._at("26.17")
        self.assertEqual(payload["relationships"]["crossLanePatchDelta"], 0)
        self.assertTrue(payload["healthy"])
        self.assertEqual(payload["status"], "statistics_source_current")

    def test_delta_1_is_healthy(self):
        """The current valid state: structural 26.18, statistics 26.17."""
        payload = self._at("26.18")
        rel = payload["relationships"]
        self.assertEqual(rel["crossLanePatchDelta"], 1)
        self.assertTrue(rel["structuralCurrent"])
        self.assertTrue(rel["statisticsSourceCurrent"])
        self.assertFalse(rel["crossLaneAligned"])
        self.assertTrue(rel["statisticsPredateStructural"])
        self.assertTrue(payload["healthy"])
        self.assertEqual(payload["status"], "statistics_source_current")

    def test_delta_2_or_more_is_not_healthy(self):
        for structural, delta in (("26.19", 2), ("26.20", 3), ("26.24", 7)):
            with self.subTest(structural=structural):
                payload = self._at(structural)
                self.assertEqual(payload["relationships"]["crossLanePatchDelta"], delta)
                self.assertFalse(payload["healthy"])
                self.assertEqual(payload["status"], "statistics_stale")

    def test_provider_current_but_four_behind_the_game_is_not_healthy(self):
        payload = self._at("26.21")
        self.assertTrue(payload["relationships"]["statisticsSourceCurrent"])
        self.assertEqual(payload["relationships"]["crossLanePatchDelta"], 4)
        self.assertFalse(payload["healthy"])
        self.assertEqual(payload["status"], "statistics_stale")

    def test_cross_lane_breach_exits_as_statistics_stale(self):
        argv = [
            "check", "--published-patch", "26.17", "--upstream-patch", "26.17",
            "--published-structural-patch", "26.21", "--upstream-structural-patch", "26.21",
            "--published-observed-at", "2026-09-10T22:00:00Z",
            "--now", "2026-09-11T00:00:00Z", "--json",
        ]
        with patch("sys.argv", argv), patch("sys.stdout", StringIO()):
            with self.assertRaises(SystemExit) as cm:
                main()
        self.assertEqual(cm.exception.code, 3)

    def test_age_and_future_guards_still_apply_at_delta_1(self):
        stale = self._payload(**{"--published-observed-at": "2026-09-01T00:00:00Z"})
        self.assertEqual(stale["status"], "statistics_stale")
        future = self._payload(**{"--published-observed-at": "2026-09-11T05:00:00Z"})
        self.assertEqual(future["status"], "unknown")

    def test_unmeasured_cross_lane_lag_is_never_asserted_healthy(self):
        from check_data_freshness import overall_status
        self.assertEqual(
            overall_status("fresh", "fresh", stats_patch_lag=0, stats_age_hours=1.0),
            "unknown",
        )


class V3LaneTests(unittest.TestCase):
    """The v3 lane is judged by the provider's observation, not by when we fetched it."""

    def run_main(self, stats: dict, build: dict, observed_at: str = "2026-09-10T22:00:00Z") -> dict:
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            Path(d, "augment-stats-feed.json").write_text(json.dumps(stats))
            Path(d, "champion-build-feed.json").write_text(json.dumps(build))
            out = subprocess.run(
                [sys.executable, str(Path(__file__).with_name("check_data_freshness.py")),
                 "--published-patch", "26.19", "--upstream-patch", "26.19",
                 "--published-structural-patch", "26.19", "--upstream-structural-patch", "26.19",
                 "--published-observed-at", observed_at, "--internal-dir", d,
                 "--now", "2026-09-11T00:00:00Z", "--json"],
                capture_output=True, text=True,
            )
        return json.loads(out.stdout)

    def feed(self, **over):
        return {"fetchedAt": "2026-09-10T22:00:00+00:00", "dataDate": "2026-09-10",
                "observationFirstSeenAt": "2026-09-10T22:00:00+00:00", **over}

    def test_fresh_fetch_and_fresh_observation_is_healthy(self):
        r = self.run_main(self.feed(), self.feed())
        self.assertEqual(r["status"], "statistics_source_current")
        self.assertEqual(r["statistics"]["v3_problems"], [])

    def test_old_observation_fetched_today_is_stale(self):
        r = self.run_main(self.feed(dataDate="2026-09-04"), self.feed())
        self.assertEqual(r["status"], "statistics_stale")
        self.assertEqual(r["statistics"]["v3_lane"]["augment-stats-feed"]["transport"], "healthy")
        self.assertEqual(r["statistics"]["v3_lane"]["augment-stats-feed"]["source"], "stale")

    def test_same_observation_served_too_long_is_repeating(self):
        r = self.run_main(self.feed(dataVersion="v7", observedAt="2026-09-10T20:00:00+00:00",
                                    observationFirstSeenAt="2026-09-08T10:00:00+00:00"), self.feed())
        self.assertEqual(r["status"], "statistics_stale")
        self.assertEqual(r["statistics"]["v3_lane"]["augment-stats-feed"]["source"], "repeating")

    def test_aramkit_between_releases_is_healthy(self):
        # Run 43697049832 (2026-11-15): ARAMKit's newest release was 67 h old,
        # within its normal cadence, yet the run failed and opened #359/#360.
        feed = self.feed(dataVersion="data/16.22-20260908-x", dataDate="2026-09-08",
                         fetchedAt="2026-09-08T05:00:00+00:00", checkedAt="2026-09-10T22:00:00+00:00",
                         observationFirstSeenAt="2026-09-08T05:00:00+00:00",
                         provenance={"provider": "aramkit"})
        r = self.run_main(feed, feed, observed_at="2026-09-08T05:00:00Z")
        self.assertEqual(r["statistics"]["v3_problems"], [])
        self.assertEqual(r["status"], "statistics_source_current")
        self.assertEqual(r["policy"]["maxObservationAgeHours"], 120)

    def test_aramkit_silent_past_its_bound_is_stale(self):
        feed = self.feed(dataVersion="data/16.22-20260905-x", dataDate="2026-09-05",
                         observationFirstSeenAt="2026-09-05T20:00:00+00:00",
                         provenance={"provider": "aramkit"})
        r = self.run_main(feed, feed, observed_at="2026-09-05T20:00:00Z")
        self.assertEqual(r["status"], "statistics_stale")

    def test_transport_outage_with_recent_data_is_stale(self):
        r = self.run_main(self.feed(fetchedAt="2026-09-05T00:00:00+00:00"), self.feed())
        self.assertEqual(r["statistics"]["v3_lane"]["augment-stats-feed"]["transport"], "stale")
        self.assertEqual(r["status"], "statistics_stale")

    def test_missing_observation_date_is_not_healthy(self):
        r = self.run_main({"fetchedAt": "2026-09-10T22:00:00+00:00"}, self.feed())
        self.assertEqual(r["status"], "statistics_stale")


class UpstreamProviderTests(unittest.TestCase):
    """The statistics clock asks the provider whose feed we published, never another site."""

    def ask(self, provider):
        import tempfile
        import check_data_freshness as cdf
        asked = []
        readers = {name: (lambda name=name: asked.append(name) or "26.23") for name in ("aramkit", "aramhex", "aramgg", "wasfun")}
        with tempfile.TemporaryDirectory() as d:
            feed = {"provenance": {"provider": provider}} if provider else {}
            Path(d, "augment-stats-feed.json").write_text(json.dumps(feed))
            with patch.dict(cdf.PROVIDER_RELEASE_PATCH, readers, clear=True), \
                    patch("check_data_freshness.fetch", side_effect=AssertionError("asked arammayhem.com")):
                return cdf.fetch_upstream_patch(Path(d)), asked

    def test_each_promoted_provider_is_asked_for_its_own_release(self):
        for provider in ("aramkit", "aramhex", "aramgg", "wasfun"):
            self.assertEqual(self.ask(provider), ("26.23", [provider]))

    def test_an_unknown_provider_is_a_gap_not_another_sites_patch(self):
        with self.assertRaisesRegex(RuntimeError, "no release check for statistics provider 'newsite'"):
            self.ask("newsite")
