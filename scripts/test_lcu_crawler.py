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
from unittest import mock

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
        self.version = "16.21.716.4521"

    def get(self, path):
        self.calls.append(path)
        if path == "/lol-patch/v1/game-version":
            return self.version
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

    def test_site_patch_is_year_based(self):
        # pipeline-status / ARAMKit / the telemetry loader say 26.21 for client 16.21
        self.assertEqual(crawler.site_patch("16.21"), "26.21")
        self.assertEqual(sanitize()["patch"], "26.21")

    def test_history_keeps_current_patch_mayhem_and_kiwi_without_queue(self):
        self.assertEqual(crawler.mayhem_game_ids(HISTORY, "16.21"), ["7012345678", "7012345000"])
        self.assertEqual(crawler.mayhem_game_ids(HISTORY, None), ["7012345678", "7012345000", "7011111111"])

    def test_queue_3270_is_mayhem_too(self):
        # Jason's TW client reported Mayhem as queue 3270 on 2026-10-28
        history = {"games": {"games": [
            {"gameId": 1, "queueId": 3270, "gameVersion": "16.21.1"},
            {"gameId": 2, "queueId": 2400, "gameVersion": "16.21.1"},
            {"gameId": 3, "queueId": 450, "gameVersion": "16.21.1"},
        ]}}
        self.assertEqual(crawler.mayhem_game_ids(history, "16.21"), ["1", "2"])
        export = sanitize({**GAME, "queueId": 3270})
        self.assertEqual(export["queueId"], 2400)  # the contract's id for the mode
        self.assertEqual({k: v for k, v in export.items() if k != "queueId"},
                         {k: v for k, v in EXPECTED.items() if k != "queueId"})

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
        lcu = FakeLcu(games={"9": game_with(9, [f"p{i}" for i in range(10)])},
                      histories={"me": {"games": {"games": [{"gameId": 9, "queueId": 2400, "gameVersion": "16.21.1"}]}}})
        c, _ = self.crawl(lcu, 2)
        self.state.db.execute("UPDATE players SET next_visit_ms = 0 WHERE puuid != 'me'")  # only "me" is under test
        self.state.db.execute("DELETE FROM players WHERE puuid != 'me'")
        self.assertEqual(c.step(), "idle")
        self.clock[0] += crawler.REVISIT_MS
        self.assertEqual([c.step(), c.step()], ["patch", "history"])

    def test_a_page_without_mayhem_waits_a_week(self):
        lcu = FakeLcu(games={}, histories={})
        c, outcomes = self.crawl(lcu, 2)
        self.assertEqual(outcomes, ["history", "idle"])
        self.clock[0] += crawler.REVISIT_MS
        self.assertEqual([c.step(), c.step()], ["patch", "idle"])
        self.clock[0] += crawler.IDLE_REVISIT_MS - crawler.REVISIT_MS
        self.assertEqual([c.step(), c.step()], ["patch", "history"])

    def test_a_client_update_is_seen_while_players_are_still_due(self):
        # Codex review: the patch was re-read only when the frontier ran dry
        lcu = FakeLcu(games={}, histories={})
        lcu.friends = [f"f{i}" for i in range(5)]
        c, _ = self.crawl(lcu, 1)
        self.assertEqual(c.patch, "16.21")
        lcu.version = "16.22.1.1"
        self.clock[0] += crawler.PATCH_CHECK_MS
        self.assertEqual(c.step(), "patch")
        self.assertEqual(c.patch, "16.22")
        self.assertIsNotNone(self.state.due_player(self.clock[0]))  # the frontier was not empty

    def test_newest_game_is_read_first_and_players_stay_local(self):
        history = {"games": {"games": [
            {"gameId": 700, "queueId": 2400, "gameVersion": "16.21.1", "gameCreation": 1000},
            {"gameId": 701, "queueId": 2400, "gameVersion": "16.21.1", "gameCreation": 5000},
        ]}}
        lcu = FakeLcu(games={"700": game_with(700, [f"a{i}" for i in range(10)]),
                             "701": game_with(701, [f"player-b{i}" for i in range(10)])},
                      histories={"me": history})
        self.crawl(lcu, 2)
        games_read = [call for call in lcu.calls if call.startswith("/lol-match-history/v1/games/")]
        self.assertEqual(games_read, ["/lol-match-history/v1/games/701"])
        hash_701 = crawler.game_hash(701)
        self.assertEqual(
            sorted(row[0] for row in self.state.db.execute("SELECT puuid FROM game_players WHERE game_hash = ?", (hash_701,))),
            [f"player-b{i}" for i in range(10)],
        )
        self.assertEqual(self.state.db.execute("SELECT created_ms FROM matches").fetchone()[0],
                         game_with(701, [])["gameCreation"])
        # the exported body still carries no identity
        self.assertNotIn("player-b", json.dumps(self.state.spooled(1)[0][1]))

    def test_records_the_queue_ids_it_sees_for_the_dry_run(self):
        history = {"games": {"games": [
            {"gameId": 1, "queueId": 3270, "gameMode": "KIWI", "gameVersion": "16.21.1"},
            {"gameId": 2, "queueId": 450, "gameMode": "ARAM", "gameVersion": "16.21.1"},
        ]}}
        c, _ = self.crawl(FakeLcu(games={}, histories={"me": history}), 1)
        self.assertEqual(dict(c.seen_queues), {"3270/KIWI": 1, "450/ARAM": 1})

    def test_older_databases_gain_the_new_columns(self):
        import sqlite3
        import tempfile
        path = Path(tempfile.mkdtemp()) / "old.sqlite"
        db = sqlite3.connect(path)
        db.executescript("""
            CREATE TABLE games (game_id TEXT PRIMARY KEY, source TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE matches (game_hash TEXT PRIMARY KEY, patch TEXT NOT NULL, body TEXT NOT NULL,
                                  uploaded INTEGER NOT NULL DEFAULT 0);
        """)
        db.close()
        state = crawler.State(path)
        self.addCleanup(state.close)
        state.add_game("1", "snowball", 42)
        self.assertEqual(state.pending_game(), ("1", "snowball"))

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

    def test_a_network_failure_is_an_upload_error_not_a_crash(self):
        # Codex review: URLError / timeouts escaped the crawl loop
        for failure in (urllib.error.URLError("dns"), TimeoutError("timed out"), ConnectionResetError()):
            with self.subTest(failure=failure), \
                    mock.patch.object(crawler.urllib.request, "urlopen", side_effect=failure), \
                    self.assertRaises(crawler.UploadError):
                crawler.post_batch("https://wasfun.lol/api/telemetry/upload", "token", [EXPECTED])

    def test_rejected_batches_are_dropped(self):
        self.assertTrue(crawler.flush(self.state, lambda batch: 422, 50, lambda _: None))
        self.assertEqual(self.state.counts()["spooled"], 0)


REPLAY_SKINS = ["Fiora", "Jayce", "Tristana", "Ekko", "Gangplank", "Aatrox", "Akshan", "Shaco", "Ryze", "MonkeyKing"]


def replay_bytes(augment_damage=True, drop=None):
    rows = []
    for index, skin in enumerate(REPLAY_SKINS):
        row = {"SKIN": skin, "TEAM": "100" if index < 5 else "200", "NAME": "someone", "PUUID": "p",
               "TOTAL_HEAL_ON_TEAMMATES": str(index * 100), "TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES": str(index * 10),
               "TOTAL_HEAL": "5493"}
        if augment_damage:
            row["2026_S2A2_Kiwi_AugmentDamage"] = str(index)
        rows.append(row)
    if drop:
        del rows[4][drop]
    meta = json.dumps({"gameLength": 1000, "statsJson": json.dumps(rows)}).encode()
    return b"RIOT" + b"\0" * 64 + meta + len(meta).to_bytes(4, "little")


class ReplayNumbers(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.dir = Path(tempfile.mkdtemp())

    def write(self, name="TW2-42.rofl", **kwargs):
        path = self.dir / name
        path.write_bytes(replay_bytes(**kwargs))
        return path

    def test_reads_only_champion_side_and_the_three_numbers(self):
        players = crawler.replay_players(crawler.read_replay_metadata(self.write()))
        self.assertEqual(players[9], {"championSlug": "monkeyking", "team": 200, "healsOnTeammates": 900,
                                      "damageShieldedOnTeammates": 90, "augmentDamage": 9})
        self.assertTrue(all(set(p) <= {"championSlug", "team", "healsOnTeammates", "damageShieldedOnTeammates",
                                       "augmentDamage"} for p in players))

    def test_a_missing_augment_count_is_left_out_never_zero(self):
        players = crawler.replay_players(crawler.read_replay_metadata(self.write(augment_damage=False)))
        self.assertTrue(all("augmentDamage" not in p for p in players))

    def test_a_missing_healing_number_drops_the_game(self):
        meta = crawler.read_replay_metadata(self.write(drop="TOTAL_HEAL_ON_TEAMMATES"))
        self.assertIsNone(crawler.replay_players(meta))

    def test_not_a_replay(self):
        path = self.dir / "x.rofl"
        path.write_bytes(b"nope" + b"\0" * 20)
        with self.assertRaises(ValueError):
            crawler.read_replay_metadata(path)


class FakeReplayLcu:
    """/lol-replays: a download writes the file and the state becomes watch."""

    def __init__(self, folder, state="checking", downloads_to="watch"):
        self.folder, self.state, self.downloads_to = folder, state, downloads_to
        self.posts = []

    def get(self, path):
        if path == "/lol-replays/v1/rofls/path":
            return str(self.folder)
        if path.startswith("/lol-replays/v1/metadata/"):
            return {"gameId": int(path.rsplit("/", 1)[1]), "state": self.state}
        raise AssertionError(path)

    def post(self, path, body):
        self.posts.append(path)
        self.state = self.downloads_to
        if self.downloads_to == "watch":
            game_id = path.split("/rofls/")[1].split("/")[0]
            (self.folder / f"TW2-{game_id}.rofl").write_bytes(replay_bytes())


class ReplayCrawl(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.dir = Path(tempfile.mkdtemp())
        self.state = crawler.State(":memory:")
        export = dict(EXPECTED, gameHash=crawler.game_hash("42"), patch="26.21")
        self.state.add_game("42", "snowball")
        self.state.finish_game("42", export)

    def test_downloads_reads_and_deletes_the_file(self):
        lcu = FakeReplayLcu(self.dir)
        self.assertEqual(crawler.replay_step(lcu, self.state, lambda _: None), "read")
        self.assertEqual(lcu.posts, ["/lol-replays/v1/rofls/42/download"])
        self.assertEqual(list(self.dir.iterdir()), [])
        self.assertEqual(self.state.counts()["replays_read"], 1)

    def test_a_replay_the_player_already_had_is_read_and_kept(self):
        (self.dir / "TW2-42.rofl").write_bytes(replay_bytes())
        lcu = FakeReplayLcu(self.dir, state="watch")
        self.assertEqual(crawler.replay_step(lcu, self.state, lambda _: None), "read")
        self.assertEqual(lcu.posts, [])
        self.assertTrue((self.dir / "TW2-42.rofl").exists())

    def test_an_expired_replay_is_gone_and_not_retried(self):
        lcu = FakeReplayLcu(self.dir, state="missingOrExpired")
        self.assertEqual(crawler.replay_step(lcu, self.state, lambda _: None), "gone")
        self.assertIsNone(self.state.pending_replay())

    def test_a_stuck_download_is_retried_a_few_times_then_dropped(self):
        lcu = FakeReplayLcu(self.dir, downloads_to="downloading")
        with mock.patch.object(crawler, "REPLAY_TIMEOUT_S", 0):
            for _ in range(crawler.REPLAY_MAX_TRIES):
                outcome, _players = crawler.fetch_replay(lcu, "42", sleep=lambda _: None, timeout_s=0)
                self.assertEqual(outcome, "failed")
                self.state.replay_failed(crawler.game_hash("42"))
        self.assertIsNone(self.state.pending_replay())

    def test_numbers_are_sent_only_after_the_match_upload(self):
        crawler.replay_step(FakeReplayLcu(self.dir), self.state, lambda _: None)
        sent = []
        send = lambda games: (sent.append(games) or 200, [g["gameHash"] for g in games])  # noqa: E731
        self.assertTrue(crawler.flush_replays(self.state, send, lambda _: None))
        self.assertEqual(sent, [])  # match still spooled
        self.state.unspool([crawler.game_hash("42")])
        self.assertTrue(crawler.flush_replays(self.state, send, lambda _: None))
        self.assertEqual(len(sent[0]), 1)
        self.assertEqual(set(sent[0][0]), {"gameHash", "players"})
        self.assertEqual(self.state.counts()["replays_sent"], 1)

    def test_a_retry_answer_keeps_the_numbers(self):
        crawler.replay_step(FakeReplayLcu(self.dir), self.state, lambda _: None)
        self.state.unspool([crawler.game_hash("42")])
        self.assertTrue(crawler.flush_replays(self.state, lambda games: (200, []), lambda _: None))
        self.assertEqual(self.state.counts()["replays_read"], 1)
        self.assertFalse(crawler.flush_replays(self.state, lambda games: (401, []), lambda _: None))

    def test_backfill_queues_earlier_games_of_the_patch_once(self):
        state = crawler.State(":memory:")
        state.add_game("7", "snowball")
        state.finish_game("7", dict(EXPECTED, gameHash=crawler.game_hash("7"), patch="26.21"))
        state.db.execute("DELETE FROM replays")
        self.assertEqual(state.backfill_replays("26.22"), 0)
        self.assertEqual(state.backfill_replays("26.21"), 1)
        self.assertEqual(state.backfill_replays("26.21"), 0)


if __name__ == "__main__":
    unittest.main()
