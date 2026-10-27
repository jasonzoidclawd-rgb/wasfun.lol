#!/usr/bin/env python3
"""The TW alt-account LCU crawler over a fake client: synthetic payloads in the
LCU match-history shape (championId, stats.playerAugmentN, participantIdentities)
go through the crawl, the sanitizer and the upload format."""

import copy
import gzip
import hashlib
import json
import re
import unittest
import urllib.error
from pathlib import Path

import lcu_crawler as crawler

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "lcu"
GAME = json.loads((FIXTURES / "game-detail-synthetic.json").read_text(encoding="utf-8"))
HISTORY = json.loads((FIXTURES / "history-synthetic.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((FIXTURES / "expected-export.json").read_text(encoding="utf-8"))
CHAMPIONS = crawler.load_champions()
AUGMENTS = crawler.load_augments()
# src/lib/telemetry/validate.ts FORBIDDEN_SUBSTRING / FORBIDDEN_EXACT
FORBIDDEN = re.compile(r"puuid|riotid|summoner|displayname|accountid|chat|email", re.I)
FORBIDDEN_EXACT = {"name", "ip", "ipaddress", "account"}


def keys(value):
    if isinstance(value, dict):
        for key, child in value.items():
            yield key
            yield from keys(child)
    elif isinstance(value, list):
        for child in value:
            yield from keys(child)


def sanitize(game=GAME, source="snowball"):
    return crawler.sanitize_game(game, CHAMPIONS, AUGMENTS, source, "2026-10-27T07:30:00+00:00", slot=lambda: "s")


class FakeLcu:
    def __init__(self, games, histories, friends=(), own="me"):
        self.games, self.histories, self.friends, self.own = games, histories, list(friends), own
        self.calls = []

    def get(self, path):
        self.calls.append(path)
        if path == "/lol-patch/v1/game-version":
            return "16.21.716.4521"
        if path == "/lol-summoner/v1/current-summoner":
            return {"puuid": self.own, "gameName": "alt"}
        if path == "/lol-chat/v1/friends":
            return [{"puuid": puuid, "name": "friend"} for puuid in self.friends]
        if path.startswith("/lol-match-history/v1/games/"):
            game_id = path.rsplit("/", 1)[1]
            if game_id not in self.games:
                raise urllib.error.HTTPError(path, 404, "not found", None, None)
            return self.games[game_id]
        puuid = path.split("/products/lol/")[1].split("/")[0]
        return self.histories.get(puuid, {"games": {"games": []}})


def game_with(game_id, puuids):
    game = copy.deepcopy(GAME)
    game["gameId"] = int(game_id)
    for identity, puuid in zip(game["participantIdentities"], puuids):
        identity["player"]["puuid"] = puuid
    return game


class PureHelpers(unittest.TestCase):
    def test_lockfile(self):
        self.assertEqual(crawler.parse_lockfile("LeagueClient:4242:51234:s3cret:https\n"), (51234, "s3cret"))
        with self.assertRaises(ValueError):
            crawler.parse_lockfile("garbage")

    def test_client_patch(self):
        self.assertEqual(crawler.client_patch("16.21.716.4521"), "16.21")
        self.assertIsNone(crawler.client_patch(""))
        self.assertIsNone(crawler.client_patch("Version 26.21"))

    def test_history_keeps_current_patch_mayhem_and_kiwi_without_queue(self):
        self.assertEqual(crawler.mayhem_game_ids(HISTORY, "16.21"), ["7012345678", "7012345000"])
        self.assertEqual(crawler.mayhem_game_ids(HISTORY, None), ["7012345678", "7012345000", "7011111111"])

    def test_game_hash_matches_the_overlay(self):
        # sanitize.rs: hex(sha256(gameId as a decimal string))
        self.assertEqual(crawler.game_hash(7012345678), hashlib.sha256(b"7012345678").hexdigest())
        self.assertEqual(crawler.game_hash(7012345678), crawler.game_hash("7012345678"))


class Sanitizer(unittest.TestCase):
    def test_matches_the_cross_language_fixture(self):
        # The same file is fed to the TypeScript validator in telemetry.test.ts.
        self.assertEqual(sanitize(), EXPECTED)

    def test_maps_roster_ids_and_champion_ids(self):
        first = sanitize()["participants"][0]
        self.assertEqual(first["championSlug"], "yasuo")
        self.assertEqual(first["augmentSlugs"], ["weapon-of-destiny", "mystic-punch", "esc-a-p-a-de"])
        self.assertEqual(first["itemIds"], ["3078", "3153", "3364"])
        self.assertTrue(first["won"])
        # unknown roster ids are kept, not dropped
        self.assertIn("roster-99999", sanitize()["participants"][9]["augmentSlugs"])

    def test_no_identity_leaves_the_machine(self):
        export = sanitize()
        for key in keys(export):
            self.assertFalse(FORBIDDEN.search(key), key)
            self.assertNotIn(key.lower().replace("_", ""), FORBIDDEN_EXACT)
        self.assertNotIn("puuid-0", json.dumps(export))
        self.assertNotIn("Player0", json.dumps(export))
        self.assertNotIn("7012345678", json.dumps(export))

    def test_rejects_non_mayhem_and_broken_games(self):
        for change in (
            {"queueId": 450, "gameMode": "ARAM"},
            {"gameVersion": None},
            {"gameDuration": 0},
            {"participants": GAME["participants"][:9]},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                sanitize({**GAME, **change})

    def test_upload_body_is_the_overlay_envelope(self):
        body = json.loads(gzip.decompress(crawler.upload_body([EXPECTED])))
        self.assertEqual(body, {"schemaVersion": 1, "matches": [EXPECTED]})


class Crawl(unittest.TestCase):
    def setUp(self):
        self.state = crawler.State(":memory:")
        self.addCleanup(self.state.close)
        self.clock = [1_000_000]
        self.log = []

    def crawl(self, lcu, steps):
        c = crawler.Crawler(lcu, self.state, CHAMPIONS, AUGMENTS, clock=lambda: self.clock[0], log=self.log.append)
        c.start()
        outcomes = [c.step() for _ in range(steps)]
        return c, outcomes

    def test_seeds_from_friends_and_snowballs_through_the_game(self):
        players = [f"p{i}" for i in range(10)]
        lcu = FakeLcu(
            games={"700": game_with(700, players)},
            histories={"friend": {"games": {"games": [{"gameId": 700, "queueId": 2400, "gameVersion": "16.21.1"}]}}},
            friends=["friend"],
        )
        _, outcomes = self.crawl(lcu, 4)
        self.assertEqual(outcomes[:3], ["history", "history", "game"])  # me, friend, game 700
        exports = self.state.spooled(10)
        self.assertEqual(len(exports), 1)
        self.assertEqual(exports[0][1]["source"], "snowball")
        self.assertEqual(self.state.counts()["players"], 12)  # me, friend, 10 participants
        self.assertNotIn("/lol-match-history/v1/games/700", lcu.calls[lcu.calls.index("/lol-match-history/v1/games/700") + 1:])

    def test_own_games_are_owned_history_and_each_game_is_read_once(self):
        lcu = FakeLcu(
            games={"700": game_with(700, [f"p{i}" for i in range(10)])},
            histories={"me": {"games": {"games": [{"gameId": 700, "queueId": 2400, "gameVersion": "16.21.1"}]}},
                       "p0": {"games": {"games": [{"gameId": 700, "queueId": 2400, "gameVersion": "16.21.1"}]}}},
        )
        self.crawl(lcu, 12)
        self.assertEqual(lcu.calls.count("/lol-match-history/v1/games/700"), 1)
        self.assertEqual(self.state.spooled(10)[0][1]["source"], "owned-history")

    def test_visited_players_wait_a_day(self):
        lcu = FakeLcu(games={}, histories={})
        _, outcomes = self.crawl(lcu, 2)
        self.assertEqual(outcomes, ["history", "idle"])
        self.clock[0] += crawler.REVISIT_MS
        self.assertEqual(crawler.Crawler(lcu, self.state, CHAMPIONS, AUGMENTS, clock=lambda: self.clock[0]).step(), "history")

    def test_a_game_the_client_no_longer_has_is_skipped_once(self):
        lcu = FakeLcu(games={}, histories={"me": {"games": {"games": [{"gameId": 9, "queueId": 2400, "gameVersion": "16.21.1"}]}}})
        _, outcomes = self.crawl(lcu, 3)
        self.assertEqual(outcomes, ["history", "game", "idle"])
        self.assertEqual(lcu.calls.count("/lol-match-history/v1/games/9"), 1)

    def test_old_patch_games_neither_spool_nor_spread(self):
        old = game_with(701, [f"q{i}" for i in range(10)])
        old["gameVersion"] = "16.20.1.1"
        lcu = FakeLcu(games={"701": old},
                      histories={"me": {"games": {"games": [{"gameId": 701, "queueId": 2400, "gameVersion": "16.21.1"}]}}})
        self.crawl(lcu, 2)
        self.assertEqual(self.state.spooled(10), [])
        self.assertEqual(self.state.counts()["players"], 1)


class Flush(unittest.TestCase):
    def setUp(self):
        self.state = crawler.State(":memory:")
        self.addCleanup(self.state.close)
        for index in range(120):
            export = dict(EXPECTED, gameHash=f"{index:064x}")
            self.state.finish_game(str(index), export)

    def test_sends_batches_within_the_server_limit_and_unspools(self):
        sizes = []
        ok = crawler.flush(self.state, lambda batch: sizes.append(len(batch)) or 200, 100, print)
        self.assertTrue(ok)
        self.assertEqual(sizes, [100, 20])
        self.assertEqual(self.state.counts()["spooled"], 0)

    def test_bad_token_stops_and_keeps_the_spool(self):
        self.assertFalse(crawler.flush(self.state, lambda batch: 401, 50, lambda _: None))
        self.assertEqual(self.state.counts()["spooled"], 120)

    def test_server_outage_keeps_the_spool(self):
        with self.assertRaises(crawler.UploadError):
            crawler.flush(self.state, lambda batch: 503, 50, lambda _: None)
        self.assertEqual(self.state.counts()["spooled"], 120)

    def test_rejected_batches_are_dropped(self):
        self.assertTrue(crawler.flush(self.state, lambda batch: 422, 50, lambda _: None))
        self.assertEqual(self.state.counts()["spooled"], 0)


if __name__ == "__main__":
    unittest.main()
