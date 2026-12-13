#!/usr/bin/env python3
"""Round rebuilding and screen reading in augment_offer_model (synthetic overlay rows)."""

import json
import unittest
from unittest import mock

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


class PickChain(unittest.TestCase):
    def test_counts_each_step_of_each_sequence(self):
        chain = m.pick_chain({"gsps": 3, "ggpg": 2})
        self.assertEqual(chain["1-2"], {"gold": {"silver": 3, "gold": 2}})
        self.assertEqual(chain["2-3"], {"gold": {"prismatic": 2}, "silver": {"prismatic": 3}})
        self.assertEqual(chain["3-4"], {"prismatic": {"silver": 3, "gold": 2}})

    def test_refuses_anything_but_four_rarity_letters(self):
        for bad in ("gsp", "gspx", "GSPS"):
            with self.assertRaises(ValueError):
                m.pick_chain({bad: 1})

    def test_keeps_round_one_and_the_screen_chain_beside_it(self):
        model = {"rarityChain": {"first": {"gold": 5}, "next": {"1-2": {"gold": {"gold": 1}}}}, "sample": {}}
        out = m.apply_picks(model, {"gggg": 4})
        self.assertEqual(out["rarityChain"]["first"], {"gold": 5})
        self.assertEqual(out["rarityChain"]["next"]["1-2"], {"gold": {"gold": 4}})
        self.assertEqual(out["rarityChainScreens"]["next"]["1-2"], {"gold": {"gold": 1}})
        self.assertEqual(out["sample"]["picks"]["players"], 4)


class RebuildFromStore(unittest.TestCase):
    """The Update Data rebuild: which patches it pools, and when it stops with a gap instead."""

    def run_with(self, picks_players, counts, clean_games=500):
        seen = []

        def run(sql):
            seen.append(sql)
            if "json_object_agg(seq, n)" in sql:
                return json.dumps({"gggg": picks_players})
            if "json_object_agg(patch, slugs)" in sql:
                return json.dumps(counts)
            return "[]"

        def fake_build(rows, patch):
            return {"patch": patch, "sample": {"cleanGames": clean_games}, "slugs": ["old-one"],
                    "rarityChain": {"first": {"gold": 1}, "next": {}}}

        with mock.patch.object(m, "build", side_effect=fake_build):
            model = m.rebuild_from_store("26.24", "26.23", run)
        rounds = [sql for sql in seen if "telemetry_round_choices" in sql]
        return model, rounds[0]

    def test_pools_the_previous_patch_while_no_augment_vanished_and_lists_new_ones(self):
        model, rounds = self.run_with(30_000, {"26.23": {"old-one": 900}, "26.24": {"old-one": 800, "brand-new": 60}})
        self.assertIn("('26.23','26.24')", rounds)
        self.assertEqual(model["sample"]["patches"], ["26.23", "26.24"])
        self.assertEqual(model["unpooled"], ["brand-new"])
        self.assertEqual(model["sample"]["picks"]["players"], 30_000)

    def test_headliner_upgrades_neither_block_pooling_nor_show_as_unpooled(self):
        model, rounds = self.run_with(30_000, {"26.23": {"old-one": 900, "roster-3170": 900},
                                               "26.24": {"old-one": 800, "roster-3171": 500}})
        self.assertIn("('26.23','26.24')", rounds)
        self.assertEqual(model["unpooled"], [])

    def test_an_augment_gone_on_the_new_patch_stops_the_pooling(self):
        model, rounds = self.run_with(30_000, {"26.23": {"old-one": 900, "removed": 400}, "26.24": {"old-one": 800}})
        self.assertIn("('26.24')", rounds)
        self.assertEqual(model["sample"]["patches"], ["26.24"])

    def test_too_few_players_or_games_is_a_gap_not_a_model(self):
        with self.assertRaises(m.ModelGap):
            self.run_with(m.MIN_PICK_PLAYERS - 1, {})
        with self.assertRaises(m.ModelGap):
            self.run_with(30_000, {"26.23": {}, "26.24": {}}, clean_games=m.MIN_CLEAN_GAMES - 1)

    def test_only_patch_labels_reach_the_sql(self):
        for bad in ("26.24'; drop table x; --", "16.24.1", ""):
            with self.assertRaises(ValueError):
                m.rounds_sql([bad])


class RerollRarity(unittest.TestCase):
    rarity = {"s1": "silver", "s2": "silver", "s3": "silver", "s4": "silver", "g1": "gold", "g2": "gold"}

    def test_counts_what_a_card_of_the_screen_rarity_turned_into(self):
        rounds = [{"init": ["s1", "s2", "s3"], "screens": [["s1", "s2", "s3"], ["g1", "s2", "s3"], ["g1", "s4", "s3"]]}]
        counts, check = m.reroll_rarity(rounds, self.rarity)
        self.assertEqual(counts, {"silver": {"gold": 1, "silver": 1}})
        self.assertEqual(check, {"rounds": 1, "slotChangedTwice": 0})

    def test_a_card_brought_up_then_rerolled_again_is_not_a_downgrade_and_is_flagged(self):
        rounds = [{"init": ["s1", "s2", "s3"], "screens": [["s1", "s2", "s3"], ["g1", "s2", "s3"], ["s4", "s2", "s3"]]}]
        counts, check = m.reroll_rarity(rounds, self.rarity)
        self.assertEqual(counts, {"silver": {"gold": 1}})
        self.assertEqual(check["slotChangedTwice"], 1)

    def test_mixed_first_screens_are_left_out(self):
        rounds = [{"init": ["s1", "g1", "s3"], "screens": [["s1", "g1", "s3"], ["s2", "g1", "s3"]]}]
        self.assertEqual(m.reroll_rarity(rounds, self.rarity)[0], {})


class InitialOfferJoint(unittest.TestCase):
    rarity = {"s1": "silver", "s2": "silver", "s3": "silver", "g1": "gold", "g2": "gold", "g3": "gold",
              "p1": "prismatic", "p2": "prismatic", "p3": "prismatic"}

    def test_fits_strictly_from_initial_offers_before_rerolls_and_ignores_post_game_picks(self):
        # Round 1 started silver (s1,s2,s3) and rerolled into gold (g1); J must record silver, not picked gold!
        games = [{
            "rounds": [
                {"init": ["s1", "s2", "s3"], "screens": [["s1", "s2", "s3"], ["g1", "s2", "s3"]]},
                {"init": ["g1", "g2", "g3"], "screens": [["g1", "g2", "g3"]]},
                {"init": ["p1", "p2", "p3"], "screens": [["p1", "p2", "p3"]]},
                {"init": ["g1", "g2", "g3"], "screens": [["g1", "g2", "g3"]]},
            ]
        }]
        table, counted = m.fit_rarity_joint_from_initial_offers(games, self.rarity)
        self.assertEqual(counted, 1)
        self.assertEqual(table["silver"]["gold"]["prismatic"]["gold"], 1)
        self.assertEqual(table["gold"]["gold"]["prismatic"]["gold"], 0)
        model = {"rarityChain": {"first": {"silver": 1}, "next": {}}, "rarityJointScreens": {"games": counted, "table": table}, "sample": {}}
        m.apply_picks(model, {"ggpg": 999})
        self.assertEqual(model["rarityJointScreens"]["table"]["silver"]["gold"]["prismatic"]["gold"], 1)
        self.assertEqual(model["rarityJointScreens"]["table"]["gold"]["gold"]["prismatic"]["gold"], 0)
