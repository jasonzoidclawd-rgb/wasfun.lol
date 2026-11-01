#!/usr/bin/env python3
"""The TW crawl aggregator over a synthetic crawl database written by
lcu_crawler.State, so the two scripts agree on the storage format."""

import contextlib
import io
import json
import random
import tempfile
import unittest
from pathlib import Path

import aggregate_lcu_games as agg
import lcu_crawler as crawler

CHAMPS = [f"champ{i:02d}" for i in range(20)]
AUGS = [f"aug{i:02d}" for i in range(12)]


def player(team, champion, won, augments):
    return {"slot": "s", "team": team, "championSlug": champion, "augmentSlugs": augments, "itemIds": [],
            "won": won, "stats": {"kills": 0, "deaths": 0, "assists": 0, "damageToChampions": 0}}


def game(index, champions, augments, blue_wins=True, duration=1200, patch="26.21"):
    return {
        "schemaVersion": 1, "gameHash": f"{index:064x}", "patch": patch, "queueId": 2400,
        "durationSeconds": duration, "collectedAt": "2026-10-27T09:00:00+00:00", "source": "snowball",
        "participants": [
            player(100 if i < 5 else 200, champions[i], (i < 5) == blue_wins, augments[i]) for i in range(10)
        ],
    }


def random_games(count, seed=7, patch="26.21"):
    rng = random.Random(seed)
    out = []
    for index in range(count):
        champions = rng.sample(CHAMPS, 10)
        filled = rng.choice([2, 3, 4, 4, 4])
        augments = [rng.sample(AUGS, filled) for _ in range(10)]
        out.append(game(index, champions, augments, blue_wins=rng.random() < 0.52, patch=patch))
    return out


class Db:
    """A crawl database on disk, the way the crawler leaves it."""

    def __init__(self, test, matches, players=None):
        self.path = Path(tempfile.mkdtemp()) / "crawler.sqlite"
        state = crawler.State(self.path)
        for match in matches:
            state.finish_game(match["gameHash"], match, (players or {}).get(match["gameHash"], []))
        state.close()
        test.addCleanup(self.path.unlink)

    def run(self, patch=None):
        db = agg.open_read_only(self.path)
        try:
            patch = patch or agg.busiest_patch(db)
            feed = agg.aggregate(agg.load_matches(db, patch), patch)
            feed["concentration"] = agg.concentration(db, patch)
            return feed
        finally:
            db.close()


class Statistics(unittest.TestCase):
    def test_wilson_matches_the_closed_form(self):
        self.assertEqual(agg.wilson(50, 100), [40.38, 59.62])
        self.assertEqual(agg.wilson(0, 10)[0], 0.0)
        self.assertIsNone(agg.wilson(0, 0))
        lo, hi = agg.wilson(200, 400)
        self.assertAlmostEqual((hi - lo) / 2, 4.9, delta=0.05)  # what the 400-game bar buys

    def test_spearman_with_ties(self):
        self.assertEqual(agg.spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1.0)
        self.assertEqual(agg.spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1.0)
        self.assertEqual(agg.ranks([5, 1, 5, 2]), [3.5, 1.0, 3.5, 2.0])
        self.assertIsNone(agg.spearman([1, 2], [1, 2]))


class Aggregate(unittest.TestCase):
    def test_champion_win_rate_averages_to_exactly_fifty(self):
        feed = Db(self, random_games(300)).run()
        self.assertEqual(feed["checks"]["gamesWeightedChampionWinRate"], 50.0)
        self.assertEqual(feed["counts"]["valid"], 300)
        self.assertAlmostEqual(sum(c["pickShare"] for c in feed["champions"].values()), 1000, delta=0.5)

    def test_broken_games_are_quarantined_and_short_games_only_fill(self):
        good = random_games(5)
        six_winners = game(100, CHAMPS[:10], [["aug00"]] * 10)
        six_winners["participants"][5]["won"] = True
        repeated = game(101, CHAMPS[:9] + CHAMPS[:1], [["aug00"]] * 10)
        short = game(102, CHAMPS[:10], [["aug00"]] * 10, duration=300)
        feed = Db(self, good + [six_winners, repeated, short]).run()
        self.assertEqual(feed["counts"]["quarantined"], {"duplicate_champion": 1, "winners": 1})
        self.assertEqual(feed["counts"]["short"], 1)
        self.assertEqual(feed["counts"]["valid"], 5)
        self.assertEqual(feed["slotFill"]["1"]["<8m"], {"all": 1})
        self.assertEqual(feed["slotFill"]["2"]["<8m"], {"none": 1})

    def test_slot_rows_only_count_games_where_all_ten_filled_the_slot(self):
        three = game(1, CHAMPS[:10], [["aug00", "aug01", "aug02"]] * 10)
        mixed = game(2, CHAMPS[:10], [["aug00", "aug01", "aug02", "aug03"]] * 9 + [["aug00", "aug01", "aug02"]])
        full = game(3, CHAMPS[:10], [["aug00", "aug01", "aug02", "aug03"]] * 10, blue_wins=False)
        feed = Db(self, [three, mixed, full]).run()
        self.assertEqual(feed["counts"]["slotGames"], {"1": 3, "2": 3, "3": 3, "4": 1})
        self.assertEqual(feed["slotFill"]["4"]["20m+"], {"none": 1, "mixed": 1, "all": 1})
        slot4 = feed["augmentSlots"]["aug03"]["4"]
        self.assertEqual((slot4["games"], slot4["wins"], slot4["winRate"], slot4["share"]), (10, 5, 50.0, 100.0))
        # the any-slot row still counts the mixed game's nine players
        self.assertEqual(feed["champions"]["champ00"]["augments"]["aug03"]["games"], 2)
        self.assertNotIn("4", feed["champions"]["champ00"]["augments"]["aug00"]["slots"])

    def test_lift_shrinkage_and_appearance(self):
        # champ00 is always blue: wins 3 of 4; with aug09 it wins 2 of 2
        games = [
            game(1, CHAMPS[:10], [["aug09"]] + [["aug00"]] * 9),
            game(2, CHAMPS[:10], [["aug09"]] + [["aug00"]] * 9),
            game(3, CHAMPS[:10], [["aug00"]] * 10),
            game(4, CHAMPS[:10], [["aug00"]] * 10, blue_wins=False),
        ]
        row = Db(self, games).run()["champions"]["champ00"]
        self.assertEqual((row["games"], row["wins"], row["winRate"]), (4, 3, 75.0))
        aug = row["augments"]["aug09"]
        self.assertEqual(aug["lift"], 25.0)
        self.assertEqual(aug["appearanceRate"], 50.0)
        self.assertEqual(aug["shrunkWinRate"], round(100 * (2 + 200 * 0.75) / 202, 2))
        self.assertFalse(aug["enoughGames"])

    def test_picks_the_busiest_patch_and_ignores_others(self):
        feed = Db(self, random_games(30) + random_games(5, seed=9, patch="26.20")[:5]).run()
        self.assertEqual(feed["patch"], "26.21")
        self.assertEqual(feed["counts"]["games"], 30)

    def test_concentration_counts_players_without_naming_them(self):
        matches = random_games(4)
        players = {m["gameHash"]: [f"puuid-{i}" for i in range(10)] for m in matches}
        players[matches[0]["gameHash"]] = ["puuid-0", "puuid-x"]
        feed = Db(self, matches, players).run()
        c = feed["concentration"]
        self.assertEqual((c["players"], c["appearances"], c["maxGamesPerPlayer"]), (11, 32, 4))
        self.assertEqual(c["knownParticipantsPerGame"], 8.0)
        self.assertNotIn("puuid", json.dumps(feed))


def aramkit_like(feed, shift=0.0, patch="26.21"):
    """An ARAMKit-shaped feed built from ours; augment rows are keyed by roster id."""
    rosters = {slug: roster for slug, roster in agg.roster_ids(CATALOG).items()}
    champions = {}
    for slug, row in feed["champions"].items():
        augments = []
        for augment, a in row["augments"].items():
            stages = {s: {"games": cell["games"]} for s, cell in a["slots"].items()}
            augments.append({"sourceSlug": rosters.get(augment, augment), "winRate": a["winRate"],
                             "games": a["games"], "stages": stages})
        champions[slug] = {"winRate": row["winRate"] + shift, "pickRate": row["pickShare"],
                           "games": row["games"], "augments": augments}
    return {"patch": patch, "dataVersion": "test", "champions": champions}


CATALOG = {"augments": [{"slug": f"aug{i:02d}", "cdragon": {"rosterId": 1000 + i}} for i in range(12)]}


class Validate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.feed = agg.aggregate(random_games(4500, seed=3), "26.21")  # ~2,250 games a champion

    def test_a_feed_agrees_with_itself(self):
        report = agg.validate(self.feed, aramkit_like(self.feed), CATALOG)
        self.assertEqual(report["verdict"], "ok", report["problems"])
        self.assertEqual(report["spearmanChampionWinRate"], 1.0)
        self.assertEqual(report["spearmanChampionPickShare"], 1.0)
        self.assertGreater(report["comparableAugmentRows"], 0)
        self.assertEqual(report["gamesWeightedMeanAbsDeltaWinRate"], 0.0)

    def test_a_shifted_or_wrong_patch_feed_is_broken(self):
        shifted = agg.validate(self.feed, aramkit_like(self.feed, shift=9.0), CATALOG)
        self.assertEqual(shifted["verdict"], "broken")
        self.assertTrue(any("more than 8.0 points off" in p for p in shifted["problems"]))
        other = agg.validate(self.feed, aramkit_like(self.feed, patch="26.20"), CATALOG)
        self.assertTrue(any("patch mismatch" in p for p in other["problems"]))

    def test_a_feed_that_is_not_fifty_is_a_parsing_bug(self):
        bad = json.loads(json.dumps(self.feed))
        bad["checks"]["gamesWeightedChampionWinRate"] = 51.2
        self.assertTrue(any("parsing bug" in p for p in agg.validate(bad, aramkit_like(self.feed), CATALOG)["problems"]))

    def test_too_few_champions_is_insufficient(self):
        small = agg.aggregate(random_games(30), "26.21")
        self.assertEqual(agg.validate(small, aramkit_like(small), CATALOG)["verdict"], "insufficient")


class SlotOneItems(unittest.TestCase):
    """Finished items held with each slot-1 augment, augment-wide and per champion."""

    @classmethod
    def setUpClass(cls):
        rng = random.Random(11)
        games = []
        for index in range(400):
            champions = ["champ00", *rng.sample(CHAMPS[1:], 9)]
            augments = [rng.sample(AUGS, 4) for _ in range(10)]
            augments[0][0] = "aug00" if index % 2 else "aug01"
            g = game(index, champions, augments, blue_wins=index % 4 < 2)
            for i, p in enumerate(g["participants"]):
                p["itemIds"] = ["3006", "2003", "1038"]  # boots, a potion, a component
                if i == 0:
                    # champ00 finishes item 9001 only with aug00 in slot 1
                    p["itemIds"] += ["9001"] if index % 2 else ["9002"]
            games.append(g)
        games.append(game(999, rng.sample(CHAMPS, 10), [["augX"] for _ in range(9)] + [[]]))  # slot 1 not full
        cls.feed = agg.aggregate(games, "26.21", {"3006", "9001", "9002"})

    def test_only_finished_items_count(self):
        items = self.feed["slot1Items"]["aug00"]["items"]
        self.assertIn("3006", items)
        self.assertNotIn("2003", items)
        self.assertNotIn("1038", items)

    def test_games_without_a_full_slot_one_are_left_out(self):
        self.assertNotIn("augX", self.feed["slot1Items"])

    def test_champion_rows_show_how_far_the_augment_moves_the_build(self):
        pair = self.feed["championSlot1Items"]["champ00"]["aug00"]
        self.assertEqual(pair["games"], 200)
        row = pair["items"]["9001"]
        self.assertEqual(row["share"], 100.0)
        self.assertEqual(row["baseShare"], 50.0)
        self.assertEqual(row["shareLift"], 50.0)
        self.assertEqual(next(iter(pair["items"])), "9001")  # biggest shift first
        self.assertEqual(pair["items"]["3006"]["shareLift"], 0.0)

    def test_thin_pairs_list_no_items(self):
        for augments in self.feed["championSlot1Items"].values():
            for pair in augments.values():
                self.assertGreaterEqual(pair["games"], agg.ITEM_TABLE_MIN_GAMES)

    def test_no_tables_without_a_finished_item_list(self):
        feed = agg.aggregate(random_games(50), "26.21")
        self.assertEqual(feed["slot1Items"], {})
        self.assertEqual(feed["championSlot1Items"], {})

    def test_finished_items_come_from_the_catalog_tiers(self):
        ids = agg.finished_item_ids({"items": [{"id": 1, "tier": "legendary"}, {"id": 2, "tier": "boots"}, {"id": 3, "tier": "epic"}],
                                     "mayhemExclusive": [{"id": 4, "tier": "legendary"}]})
        self.assertEqual(ids, {"1", "2", "4"})


class Entry(unittest.TestCase):
    def test_refuses_to_write_under_public(self):
        with self.assertRaises(SystemExit):
            agg.guard_output(agg.ROOT / "public" / "data" / "tw.json")
        agg.guard_output(Path(tempfile.mkdtemp()) / "tw.json")

    def test_main_writes_the_feed_and_a_validation(self):
        db = Db(self, random_games(50))
        out = Path(tempfile.mkdtemp()) / "tw.json"
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(agg.main(["--db", str(db.path), "--out", str(out)]), 0)
        feed = json.loads(out.read_text())
        self.assertEqual(feed["feed"], "tw-lcu-stats")
        self.assertIn("validation", feed)  # against the checked-in ARAMKit feed

    def test_reads_the_database_read_only(self):
        db = Db(self, random_games(3))
        conn = agg.open_read_only(db.path)
        self.addCleanup(conn.close)
        with self.assertRaises(Exception):
            conn.execute("DELETE FROM matches")


if __name__ == "__main__":
    unittest.main()
