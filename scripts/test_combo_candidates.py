#!/usr/bin/env python3
"""combo_candidates.rank_combos: champion-specific gain minus the augment's gain for everyone."""

import unittest

from combo_candidates import rank_combos, to_markdown

STATS = {"rows": [
    {"augmentId": "BEES", "winRate": 52.0, "games": 1000},
    {"augmentId": "Strong", "winRate": 58.0, "games": 1000},
]}  # games-weighted baseline 55.0
BUILD = {"champions": {
    "kaisa": {"winRate": 50.0, "augments": [
        {"augmentId": "BEES", "name": "BEES!!!", "winRate": 60.0, "games": 500},
        {"augmentId": "Strong", "name": "Strong", "winRate": 60.0, "games": 500},
        {"augmentId": "Unknown", "winRate": 90.0, "games": 500},
    ]},
    "rumble": {"winRate": 50.0, "augments": [
        {"augmentId": "BEES", "name": "BEES!!!", "winRate": 53.0, "games": 100},
    ]},
    "nobody": {"winRate": None, "augments": [{"augmentId": "BEES", "winRate": 70.0, "games": 500}]},
}}


class RankCombos(unittest.TestCase):
    def test_subtracts_the_augments_gain_for_every_champion(self):
        rows = rank_combos(BUILD, STATS, min_games=50)
        self.assertEqual([(r["champion"], r["augmentId"]) for r in rows], [("kaisa", "BEES"), ("kaisa", "Strong"), ("rumble", "BEES")])
        # BEES: +10 on Kai'Sa, -3 for everyone -> +13; Strong: +10, +3 for everyone -> +7
        self.assertEqual(rows[0]["synergy"], 13.0)
        self.assertEqual(rows[0]["lift"], 10.0)
        self.assertEqual(rows[1]["synergy"], 7.0)
        self.assertEqual(rows[2]["synergy"], 6.0)

    def test_drops_thin_rows_unknown_augments_and_champions_without_a_rate(self):
        rows = rank_combos(BUILD, STATS, min_games=400)
        self.assertEqual({r["champion"] for r in rows}, {"kaisa"})
        self.assertNotIn("Unknown", {r["augmentId"] for r in rows})
        self.assertEqual(rank_combos(BUILD, {"rows": []}), [])

    def test_markdown_table(self):
        table = to_markdown(rank_combos(BUILD, STATS, min_games=400)[:1])
        self.assertIn("| 1 | kaisa | BEES!!! | 60.0 | +10.0 | +13.0 | 500 |", table)


if __name__ == "__main__":
    unittest.main()
