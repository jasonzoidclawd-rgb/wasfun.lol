#!/usr/bin/env python3
"""Replay highlight planning over synthetic LCU answers (no client needed)."""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import replay_clips as rc
from lcu_crawler import game_hash


def kill(ms, killer, assists=()):
    return {"type": "CHAMPION_KILL", "timestamp": ms, "killerId": killer, "victimId": 9,
            "assistingParticipantIds": list(assists)}


TIMELINE = {"frames": [
    {"events": [kill(95_000, 3), {"type": "ITEM_PURCHASED", "timestamp": 96_000}]},
    {"events": [kill(300_000, 1, [3]), kill(306_000, 3), kill(315_000, 3), kill(320_000, 2)]},
    {"events": [kill(600_000, 4, [3]), kill(900_000, 7)]},
]}


def export(champion, augments, kills, assists, deaths=1):
    return {"patch": "26.21", "participants": [
        {"championSlug": champion, "augmentSlugs": augments, "won": True,
         "stats": {"kills": kills, "assists": assists, "deaths": deaths}},
        {"championSlug": "lux", "augmentSlugs": [], "won": False, "stats": {"kills": 9, "assists": 9}},
    ]}


class ReplayClipTests(unittest.TestCase):
    def test_takedowns_count_kills_and_assists_of_the_target_only(self):
        self.assertEqual(rc.takedown_times(TIMELINE, 3), [95.0, 300.0, 306.0, 315.0, 600.0])

    def test_fights_cluster_and_the_biggest_come_back_in_game_order(self):
        windows = rc.highlight_windows(rc.takedown_times(TIMELINE, 3), 2, duration=1200)
        # 300/306/315 is one fight (gaps <= 12 s): 8 s lead, 4 s tail.
        self.assertEqual(windows, [
            {"start": 87.0, "end": 99.0, "takedowns": 1},
            {"start": 292.0, "end": 319.0, "takedowns": 3},
        ])
        self.assertEqual(rc.highlight_windows([], 2), [])

    def test_recording_waits_for_an_idle_client(self):
        for phase in (None, "None", "EndOfGame"):
            self.assertTrue(rc.client_is_idle(phase))
        for phase in ("Lobby", "Matchmaking", "ChampSelect", "InProgress", "Reconnect"):
            self.assertFalse(rc.client_is_idle(phase))

    def test_clip_is_capped(self):
        times = [100.0 + 10 * i for i in range(8)]
        (window,) = rc.highlight_windows(times, 1)
        self.assertEqual(window["end"] - window["start"], rc.MAX_CLIP_S)

    def test_participant_and_camera_name(self):
        detail = {"participants": [{"championId": 68, "participantId": 4, "teamId": 200}]}
        self.assertEqual(rc.participant_for(detail, 68), {"participantId": 4, "teamId": 200})
        self.assertIsNone(rc.participant_for(detail, 1))
        players = [{"championName": "Twisted Fate", "riotIdGameName": "Card"},
                   {"championName": "Rumble", "summonerName": "Yordle"}]
        self.assertEqual(rc.selection_name(players, "twistedfate"), "Card")
        self.assertEqual(rc.selection_name(players, "rumble"), "Yordle")
        self.assertIsNone(rc.selection_name(players, "lux"))

    def test_rank_games_filters_by_augment_and_sorts_by_takedowns(self):
        rows = [("1", export("rumble", ["bees"], 5, 10)),
                ("2", export("rumble", ["bees", "goliath"], 12, 20)),
                ("3", export("rumble", ["goliath"], 30, 30))]
        ranked = rc.rank_games(rows, "rumble", "bees")
        self.assertEqual([r["gameId"] for r in ranked], ["2", "1"])
        self.assertEqual(ranked[0]["takedowns"], 32)
        self.assertEqual(len(rc.rank_games(rows, "rumble", None)), 3)

    def test_crawler_rows_join_ids_to_exports_by_hash(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "crawler.sqlite"
            db = sqlite3.connect(path)
            db.executescript("CREATE TABLE games (game_id TEXT, source TEXT, done INTEGER);"
                             "CREATE TABLE matches (game_hash TEXT, body TEXT);")
            db.execute("INSERT INTO games VALUES ('42', 'x', 1), ('43', 'x', 0), ('44', 'x', 1)")
            db.execute("INSERT INTO matches VALUES (?, ?)", (game_hash("42"), json.dumps(export("rumble", [], 1, 1))))
            db.commit()
            db.close()
            rows = rc.crawler_rows(path)
        self.assertEqual([game_id for game_id, _ in rows], ["42"])

    def test_render_hides_every_name_surface(self):
        for key in ("healthBarChampions", "interfaceChat", "interfaceKillCallouts", "interfaceScoreboard"):
            self.assertIs(rc.RENDER_SETTINGS[key], False, key)

    def test_enable_replay_api_edits_game_cfg_once(self):
        text, changed = rc.enable_replay_api("[General]\nWindowMode=2\n[HUD]\nX=1\n")
        self.assertTrue(changed)
        self.assertIn("[General]\nEnableReplayApi=1\nWindowMode=2", text)
        self.assertEqual(rc.enable_replay_api(text), (text, False))
        self.assertTrue(rc.enable_replay_api("[General]\nEnableReplayApi=0\n")[0].startswith("[General]\nEnableReplayApi=1"))
        self.assertTrue(rc.enable_replay_api("")[0].startswith("[General]\nEnableReplayApi=1"))

    def test_recording_and_vertical_commands(self):
        body = rc.recording_body({"start": 10.0, "end": 30.0}, Path("/tmp/x"))
        self.assertEqual((body["startTime"], body["endTime"], body["codec"]), (10.0, 30.0, "webm"))
        cmd = rc.vertical_command(Path("a.webm"), Path("b.mp4"))
        self.assertIn("crop=ih*9/16:ih,scale=1080:1920", cmd)

    def test_dry_run_plans_without_touching_the_replay(self):
        calls = []

        class FakeLcu:
            def get(self, path):
                calls.append(path)
                if "/game-timelines/" in path:
                    return TIMELINE
                return {"gameDuration": 1200, "participants": [{"championId": 68, "participantId": 3}]}

            def post(self, path, body):
                raise AssertionError("dry run must not post")

        original = rc.lcu_client, rc.load_champions
        rc.lcu_client = lambda lockfile: FakeLcu()
        rc.load_champions = lambda: {68: "rumble"}
        try:
            self.assertEqual(rc.main(["record", "--game", "5", "--champion", "rumble", "--dry-run"]), 0)
        finally:
            rc.lcu_client, rc.load_champions = original
        self.assertEqual(calls, ["/lol-match-history/v1/games/5", "/lol-match-history/v1/game-timelines/5"])


if __name__ == "__main__":
    unittest.main()
