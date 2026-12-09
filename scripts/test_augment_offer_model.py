#!/usr/bin/env python3
"""Round rebuilding and screen reading in augment_offer_model (synthetic overlay rows)."""

import unittest

import augment_offer_model as m

RARITY = {"a": "gold", "b": "gold", "c": "gold", "d": "gold", "e": "gold", "x": "silver", "y": "silver", "z": "silver"}


def row(k, t, final, rerolled=(), sel=None, conf=1):
    return {"k": k, "t": t, "f": list(final), "rf": [list(s) for s in rerolled], "s": sel, "c": conf}


class PhysicalRounds(unittest.TestCase):
    def test_split_round_is_merged(self):
        # the overlay wrote one offer screen as rounds 2 and 3, eight seconds apart, sharing card "b"
        rows = [row(1, 20, "xyz", sel="x"), row(2, 300, "abc", ["abd"]), row(3, 308, "abe", sel="e")]
        rounds = m.physical_rounds(rows)
        self.assertEqual(len(rounds), 2)
        self.assertEqual(rounds[1]["init"], ["a", "b", "d"])
        self.assertEqual(rounds[1]["sel"], "e")
        self.assertEqual(rounds[1]["cards"], {"a", "b", "c", "d", "e"})

    def test_rounds_minutes_apart_stay_apart_even_when_a_card_repeats(self):
        rows = [row(1, 20, "abc"), row(2, 260, "cde")]
        self.assertEqual(len(m.physical_rounds(rows)), 2)

    def test_rounds_seconds_apart_without_a_shared_card_stay_apart(self):
        # two queued rounds shown back to back after a death
        rows = [row(1, 20, "abc"), row(2, 24, "xyz")]
        self.assertEqual(len(m.physical_rounds(rows)), 2)

    def test_first_screen_is_the_first_rerolled_from_entry(self):
        rounds = m.physical_rounds([row(1, 20, "abe", ["abc", "abd"])])
        self.assertEqual(rounds[0]["init"], ["a", "b", "c"])


class ScreenRarity(unittest.TestCase):
    def test_single_rarity(self):
        self.assertEqual(m.screen_rarity(["a", "b", "c"], RARITY), "gold")

    def test_mixed_unreadable_and_duplicate_screens_are_none(self):
        self.assertIsNone(m.screen_rarity(["a", "b", "x"], RARITY))
        self.assertIsNone(m.screen_rarity(["a", "", "c"], RARITY))
        self.assertIsNone(m.screen_rarity(["a", "a", "c"], RARITY))
        self.assertIsNone(m.screen_rarity(["a", "b", "unknown"], RARITY))


class Weights(unittest.TestCase):
    def test_a_card_shown_more_often_gets_a_larger_weight(self):
        cands = ["a", "b", "c", "d", "e"]
        screens = [(cands, {"a", "b", "c"})] * 30 + [(cands, {"a", "d", "e"})] * 30
        w = m.fit_weights(screens, tau=5)
        self.assertGreater(w["a"], w["b"])
        self.assertAlmostEqual(sum(w.values()) / len(w), 1.0, places=6)


if __name__ == "__main__":
    unittest.main()
