#!/usr/bin/env python3
"""own_stats_readiness: the query it prints, the gates, and the ARAMKit check."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import own_stats_readiness as r


def own(champions, augments=(), pair_count=0, pairs_at_min=0, patch="26.24"):
    return {"patch": patch, "matches": 10, "rows": 100, "champions": list(champions),
            "augments": list(augments), "pairCount": pair_count, "pairsAtMinGames": pairs_at_min}


class SqlTest(unittest.TestCase):
    def test_query_is_for_one_patch_and_drops_headliner_upgrades(self):
        sql = r.build_sql("26.24")
        self.assertIn("m.patch = '26.24'", sql)
        self.assertIn("NOT LIKE 'roster-317%'", sql)
        self.assertIn(f"HAVING count(*) >= {r.PAIR_MIN_GAMES}", sql)
        for verb in ("INSERT", "UPDATE", "DELETE", "DROP", "CREATE"):
            self.assertNotIn(verb, sql.upper())

    def test_rejects_anything_but_a_patch(self):
        for bad in ("26", "26.24'; drop table x; --", "x.y", "26.245"):
            with self.assertRaises(ValueError):
                r.build_sql(bad)


class StatsTest(unittest.TestCase):
    def test_ci95_at_the_gate(self):
        self.assertAlmostEqual(r.ci95(1000), 3.099, places=2)
        self.assertAlmostEqual(r.ci95(385), 4.995, places=2)

    def test_ranks_share_ties(self):
        self.assertEqual(r.ranks([10, 20, 20, 30]), [0, 1.5, 1.5, 3])

    def test_spearman_ignores_scale(self):
        self.assertAlmostEqual(r.spearman([1, 2, 3, 4], [10, 40, 90, 160]), 1.0)

    def test_quintile_top_is_one(self):
        q = r.quintile({k: v for k, v in zip("abcdefghij", range(10, 0, -1))})
        self.assertEqual((q["a"], q["b"], q["i"], q["j"]), (1, 1, 5, 5))


class GateTest(unittest.TestCase):
    def test_ready_only_at_the_required_share(self):
        nine = {str(i): 1000 for i in range(9)}
        self.assertTrue(r.gate({**nine, "x": 999})["ready"])  # 9 of 10 = 90%
        self.assertFalse(r.gate({**nine, "x": 999, "y": 999})["ready"])  # 9 of 11
        self.assertFalse(r.gate({})["ready"])

    def test_headliner_upgrades_never_count_as_augments(self):
        report = r.readiness(own([["ashe", 1000, 500]], [["bees", 1000, 500], ["roster-3176", 5000, 2500]]),
                             None, None)
        self.assertEqual(report["augments"]["items"], 1)
        self.assertTrue(report["augments"]["ready"])

    def test_pairs_are_reported_not_gated(self):
        report = r.readiness(own([], pair_count=200, pairs_at_min=29), None, None)
        self.assertEqual(report["pairs"], {"items": 200, "atMinGames": 29, "minGames": 385, "share": 0.145})
        self.assertNotIn("ready", report["pairs"])


class CompareTest(unittest.TestCase):
    def test_same_rates_agree_everywhere(self):
        mine = {"a": (1000, 550), "b": (1000, 500), "c": (1000, 450), "d": (1000, 400)}
        ref = {"a": 55.0, "b": 50.0, "c": 45.0, "d": 40.0, "z": 60.0}
        got = r.compare(mine, ref)
        self.assertEqual((got["matched"], got["pearson"], got["spearman"]), (4, 1.0, 1.0))
        self.assertEqual((got["meanAbsDiffPoints"], got["insideOwnCi95"]), (0.0, 4))
        self.assertEqual(got["refOnly"], ["z"])

    def test_a_gap_outside_our_interval_is_counted_outside(self):
        mine = {"a": (1000, 600), "b": (1000, 500), "c": (1000, 400)}
        ref = {"a": 50.0, "b": 50.0, "c": 40.0}  # a is 10 points off, CI is ~3.1
        self.assertEqual(r.compare(mine, ref)["insideOwnCi95"], 2)

    def test_too_few_matches_give_no_comparison(self):
        self.assertIsNone(r.compare({"a": (10, 5)}, {"a": 50.0}))


class AramkitFeedTest(unittest.TestCase):
    def write_feeds(self, root: Path, patch: str):
        internal = root / "internal"
        internal.mkdir()
        (internal / "champion-build-feed.json").write_text(json.dumps(
            {"patch": patch, "champions": {"ashe": {"winRate": 44.0}}}))
        (internal / "augment-stats-feed.json").write_text(json.dumps(
            {"patch": patch, "rows": [{"augmentId": "BouncingBees", "winRate": 53.8}]}))
        catalog = root / "augments.json"
        catalog.write_text(json.dumps({"augments": [{"augmentId": "BouncingBees", "slug": "bouncing-bees"},
                                                    {"slug": "no-id"}]}))
        return internal, catalog

    def test_reads_slugs_when_the_patch_matches(self):
        with tempfile.TemporaryDirectory() as tmp:
            internal, catalog = self.write_feeds(Path(tmp), "26.24")
            with mock.patch.object(r, "INTERNAL", internal), mock.patch.object(r, "CATALOG", catalog):
                self.assertEqual(r.load_aramkit("26.24"),
                                 ({"ashe": 44.0}, {"bouncing-bees": 53.8}, None))

    def test_another_patch_is_skipped_with_the_reason(self):
        with tempfile.TemporaryDirectory() as tmp:
            internal, catalog = self.write_feeds(Path(tmp), "26.23")
            with mock.patch.object(r, "INTERNAL", internal), mock.patch.object(r, "CATALOG", catalog):
                champs, augs, note = r.load_aramkit("26.24")
        self.assertIsNone(champs)
        self.assertIsNone(augs)
        self.assertIn("26.23, not 26.24", note)


if __name__ == "__main__":
    unittest.main()
