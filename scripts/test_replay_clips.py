#!/usr/bin/env python3
"""Replay highlight planning over synthetic LCU answers (no client needed)."""

import json
import sqlite3
import tempfile
import unittest
from unittest import mock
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

    def test_multikill_windows_cover_the_run_up_and_the_last_banner(self):
        # Only the target's own kills count: 306 and 315 (assist at 300 is not a kill) -> a double.
        self.assertEqual(rc.kill_times(TIMELINE, 3), [95.0, 306.0, 315.0])
        self.assertEqual(rc.multikill_windows(rc.kill_times(TIMELINE, 3)),
                         [{"kills": [306.0, 315.0], "start": 300.0, "end": 322.0}])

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

    def test_selection_name_reads_the_raw_name_in_a_localized_client(self):
        players = [{"championName": "伊澤瑞爾", "rawChampionName": "game_character_displayname_Ezreal",
                    "riotIdGameName": "Blue", "summonerName": "Blue#TW2"}]
        self.assertEqual(rc.selection_name(players, "ezreal"), "Blue#TW2")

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

    def test_render_hides_name_lists_but_keeps_health_bars(self):
        # Jason 2026-11-25: without health bars "it's really hard to tell who's fighting who"
        self.assertIs(rc.RENDER_SETTINGS["healthBarChampions"], True)
        for key in ("interfaceChat", "interfaceKillCallouts", "interfaceScoreboard"):
            self.assertIs(rc.RENDER_SETTINGS[key], False, key)

    def test_player_names_over_health_bars_follow_game_cfg(self):
        self.assertTrue(rc.summoner_names_shown("[HUD]\nShowSummonerNames=1\n"))
        self.assertTrue(rc.summoner_names_shown("[HUD]\n"))
        self.assertFalse(rc.summoner_names_shown("[HUD]\nShowSummonerNamesInScoreboard=1\nShowSummonerNames=0\n"))
        self.assertTrue(rc.summoner_names_shown("[HUD]\nShowSummonerNames=0\nShowSummonerNames=1\n"))

    def test_recording_fails_closed_without_explicit_name_hiding(self):
        with self.assertRaisesRegex(SystemExit, "game.cfg was not found"):
            rc.require_summoner_names_hidden(None)
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "game.cfg"
            for text in ("[HUD]\n", "[HUD]\nShowSummonerNames=1\n",
                         "[HUD]\nShowSummonerNames=0\nShowSummonerNames=1\n"):
                cfg.write_text(text)
                with self.assertRaisesRegex(SystemExit, "ShowSummonerNames=0"):
                    rc.require_summoner_names_hidden(cfg)
            cfg.write_text("[HUD]\nShowSummonerNames=0\n")
            self.assertIsNone(rc.require_summoner_names_hidden(cfg))

    def test_announcements_and_the_hud_are_opt_in_and_names_stay_hidden(self):
        # Jason 2026-11-21: the penta needs the game's own announcement, and the build is read off the HUD
        self.assertEqual(rc.render_settings(), rc.RENDER_SETTINGS)
        shown = rc.render_settings(announce=True, hud=True)
        self.assertIs(shown["interfaceAnnounce"], True)
        self.assertIs(shown["interfaceFrames"], True)
        for key in ("interfaceChat", "interfaceKillCallouts", "interfaceScoreboard"):
            self.assertIs(shown[key], False, key)

    def test_the_team_kill_score_is_opt_in(self):
        # the 323-kill game: the score bar shows the team kill count climbing (2026-11-27)
        self.assertIs(rc.render_settings()["interfaceScore"], False)
        shown = rc.render_settings(score=True)
        self.assertIs(shown["interfaceScore"], True)
        for key in ("interfaceChat", "interfaceKillCallouts", "interfaceScoreboard"):
            self.assertIs(shown[key], False, key)

    def test_a_chosen_window_replaces_the_plan_and_gets_its_own_folder(self):
        self.assertEqual(rc.chosen_window(1586.0, 1626.0), {"start": 1586.0, "end": 1626.0, "takedowns": None})
        self.assertIsNone(rc.chosen_window(None, None))
        with self.assertRaises(SystemExit):
            rc.chosen_window(1626.0, 1586.0)
        self.assertEqual(rc.clip_folder("jayce", 1, {"start": 1586.0, "end": 1626.0, "takedowns": None}), "jayce-t1586-1626")
        self.assertEqual(rc.clip_folder("jayce", 2, {"start": 10.0, "end": 20.0, "takedowns": 3}), "jayce-w2")

    def test_a_recording_without_game_sound_is_reported(self):
        quiet, loud = Path("quiet.webm"), Path("loud.webm")
        # ffprobe prints one line per sound stream it finds
        answers = {str(quiet): "", str(loud): "1\n"}
        probe = lambda command, **_: rc.subprocess.CompletedProcess(command, 0, answers[command[-1]], "")
        with mock.patch.object(rc.shutil, "which", return_value="/usr/bin/ffprobe"), \
                mock.patch.object(rc.subprocess, "run", side_effect=probe):
            self.assertEqual(rc.silent_clips([quiet, loud]), [quiet])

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

    def test_the_game_is_given_an_absolute_folder(self):
        # a relative --out recorded nothing: the game was handed a path it could not use (2026-11-22)
        body = rc.recording_body({"start": 10.0, "end": 30.0}, Path("clips/ezreal"))
        self.assertTrue(Path(body["path"]).is_absolute())
        self.assertEqual(Path(body["path"]), Path.cwd() / "clips/ezreal")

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


class DownloadReplayTests(unittest.TestCase):
    """Owner decision 2026-12-13: download is part of the replay exception, incl. a never-listed game."""

    DETAIL = {"gameVersion": "16.24.845.1234", "gameType": "MATCHED_GAME", "queueId": 2400}

    def fake(self, states):
        import urllib.error
        posts = []

        class FakeLcu:
            def get(self, path):
                state = states[0] if len(states) == 1 else states.pop(0)
                if state == 404:
                    raise urllib.error.HTTPError(path, 404, "not found", {}, None)
                return {"state": state}

            def post(self, path, body):
                posts.append(path)

        return FakeLcu(), posts

    def test_a_never_listed_game_gets_its_entry_created_then_downloaded(self):
        lcu, posts = self.fake([404, "checking", "download", "download", "downloading", "watch"])
        self.assertEqual(rc.download_replay(lcu, "470234740", self.DETAIL, sleep=lambda s: None), "watch")
        self.assertEqual(posts, [
            "/lol-replays/v1/metadata/470234740/create/gameVersion/16.24.845.1234/gameType/MATCHED_GAME/queueId/2400",
            "/lol-replays/v1/rofls/470234740/download",
        ])

    def test_a_ready_replay_is_left_alone(self):
        lcu, posts = self.fake(["watch"])
        self.assertEqual(rc.download_replay(lcu, "1", self.DETAIL, sleep=lambda s: None), "watch")
        self.assertEqual(posts, [])

    def test_an_old_patch_replay_stops_without_downloading(self):
        lcu, posts = self.fake(["incompatible"])
        with self.assertRaises(SystemExit):
            rc.download_replay(lcu, "1", self.DETAIL, sleep=lambda s: None)
        self.assertEqual(posts, [])

    def test_missing_match_details_stop_before_any_post(self):
        lcu, posts = self.fake([404])
        with self.assertRaises(SystemExit):
            rc.download_replay(lcu, "1", {"gameType": "MATCHED_GAME"}, sleep=lambda s: None)
        self.assertEqual(posts, [])


def rofl(folder, name, version, players, length_ms=1_494_367):
    """A file with a .rofl's two ends: header with the version, metadata with its length."""
    meta = json.dumps({"gameLength": length_ms, "lastGameChunkId": 52, "statsJson": json.dumps(players)}).encode()
    head = b"RIOT" + b"\x02\x00" + b"\x00" * 8 + bytes([len(version)]) + version.encode()
    path = Path(folder) / name
    path.write_bytes(head + b"\x00" * 4096 + meta + len(meta).to_bytes(4, "little"))
    return path


def player(skin, kills, multikill, augments, **extra):
    row = {"SKIN": skin, "CHAMPIONS_KILLED": str(kills), "NUM_DEATHS": "8", "ASSISTS": "37",
           "LARGEST_MULTI_KILL": str(multikill), "TOTAL_DAMAGE_DEALT_TO_CHAMPIONS": "50000", "WIN": "Win",
           "NAME": "someone", "RIOT_ID_GAME_NAME": "someone", "PUUID": "abc", "SUMMONER_ID": "77"}
    row.update({f"PLAYER_AUGMENT_{slot}": str(number) for slot, number in enumerate(augments + [0] * 6, start=1) if slot <= 6})
    return {**row, **extra}


class RoflScanTests(unittest.TestCase):
    AUGMENTS = {1353: "tank-engine", 1390: "phenomenal-evil"}

    def scan(self, folder):
        rows = []
        for path in sorted(Path(folder).glob("*.rofl")):
            version, meta = rc.read_rofl(path)
            rows += rc.rofl_players(path.stem.rsplit("-", 1)[-1], version, meta, self.AUGMENTS)
        return rows

    def test_a_pentakill_upgrade_row_is_named_not_printed_as_a_number(self):
        with tempfile.TemporaryDirectory() as folder:
            rofl(folder, "TW2-462221665.rofl", "16.23.834.8910", [player("TahmKench", 3, 1, [1353, 3170, 3176])])
            row = self.scan(folder)[0]
        self.assertEqual(
            row["augments"],
            ["tank-engine", "Pentakill upgrade: HEAVY [Q]", "Pentakill upgrade (no ability chosen)"])

    def test_a_replay_file_gives_patch_champion_augments_and_score(self):
        with tempfile.TemporaryDirectory() as folder:
            rofl(folder, "TW2-462221664.rofl", "16.22.834.8910", [player("TahmKench", 37, 4, [1353, 1390, 9999])])
            row = self.scan(folder)[0]
        self.assertEqual((row["gameId"], row["patch"], row["champion"]), ("462221664", "16.22", "tahmkench"))
        # an id the catalog does not know stays visible as its number; empty slots are dropped
        self.assertEqual(row["augments"], ["tank-engine", "phenomenal-evil", "9999"])
        self.assertEqual((row["kills"], row["deaths"], row["assists"], row["multikill"]), (37, 8, 37, 4))
        self.assertTrue(row["won"])
        self.assertEqual(row["minutes"], 24.9)

    def test_a_row_counts_each_multikill_size_apart_from_the_biggest_one(self):
        # A largest multikill of 3 once read as "three triple kills" in a script.
        meta = {"gameLength": "1646000", "statsJson": json.dumps([player(
            "MonkeyKing", 31, 3, [], DOUBLE_KILLS="8", TRIPLE_KILLS="1", LARGEST_KILLING_SPREE="6")])}
        row = rc.rofl_players("462830723", "16.22.834.8910", meta, {})[0]
        self.assertEqual(row["multikill"], 3)
        self.assertEqual(row["multikills"], {"double": 8, "triple": 1, "quadra": 0, "penta": 0})
        self.assertEqual(row["spree"], 6)

    def test_no_player_name_or_id_leaves_the_file(self):
        with tempfile.TemporaryDirectory() as folder:
            rofl(folder, "TW2-1.rofl", "16.22.1.1", [player("Zeri", 14, 2, [1353])])
            printed = json.dumps(self.scan(folder))
        for secret in ("someone", "abc", "77"):
            self.assertNotIn(secret, printed)

    def test_best_rows_first_and_filters_by_champion_augment_and_patch(self):
        with tempfile.TemporaryDirectory() as folder:
            rofl(folder, "TW2-1.rofl", "16.22.1.1", [player("Zeri", 14, 2, [1353]), player("TahmKench", 37, 4, [1353])])
            rofl(folder, "TW2-2.rofl", "16.21.1.1", [player("Draven", 40, 5, [1390])])
            rows = self.scan(folder)
        self.assertEqual([row["champion"] for row in rc.rank_players(rows)], ["draven", "tahmkench", "zeri"])
        self.assertEqual([row["champion"] for row in rc.rank_players(rows, patch="16.22")], ["tahmkench", "zeri"])
        self.assertEqual([row["gameId"] for row in rc.rank_players(rows, augment="phenomenal-evil")], ["2"])
        self.assertEqual([row["champion"] for row in rc.rank_players(rows, champion="Tahm Kench")], ["tahmkench"])

    def test_a_file_that_is_not_a_replay_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "x.rofl"
            path.write_bytes(b"not a replay at all, just some bytes")
            with self.assertRaises(ValueError):
                rc.read_rofl(path)


class RecordingSafetyTests(unittest.TestCase):
    def test_idle_time_is_read_from_ioreg_in_seconds(self):
        text = '    | |   "HIDIdleTime" = 107000000000\n    | |   "HIDParameters" = {}'
        self.assertEqual(rc.idle_seconds(text), 107.0)
        self.assertIsNone(rc.idle_seconds("no such line"))

    def test_a_clip_the_game_never_closed_is_found_only_when_no_finished_clip_exists(self):
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder)
            self.assertIsNone(rc.unfinished_clip(clip))
            stuck = clip / "16-22_TW2-1_01.webm.tmp"
            stuck.write_bytes(b"frames")
            self.assertEqual(rc.unfinished_clip(clip), stuck)
            command = rc.salvage_command(stuck, clip / "16-22_TW2-1_01-salvaged.webm")
            self.assertEqual(command[command.index("-c") + 1], "copy")
            # the game sound comes along: v4 of the Jayce short had 30 silent seconds because only the video was kept
            maps = [command[i + 1] for i, part in enumerate(command) if part == "-map"]
            self.assertIn("0:v:0", maps)
            self.assertIn("0:a:0?", maps)
            # an earlier recovery does not hide a newer unclosed recording
            (clip / "16-22_TW2-1_01-salvaged.webm").write_bytes(b"older")
            self.assertEqual(rc.unfinished_clip(clip), stuck)
            (clip / "16-22_TW2-1_01.webm").write_bytes(b"done")
            self.assertIsNone(rc.unfinished_clip(clip))


class SiteAugmentTests(unittest.TestCase):
    def test_replay_augment_numbers_map_to_the_slug_the_site_uses(self):
        catalog = [
            {"augmentId": "ARAM_DivineDomain", "slug": "divine-domain", "cdragon": {"rosterId": 2099}},
            {"augmentId": "ARAM_Unlisted", "slug": "unlisted", "cdragon": {"rosterId": 7}},
            {"augmentId": "ARAM_NoNumber", "slug": "no-number", "cdragon": {}},
        ]
        public = [{"augmentId": "ARAM_DivineDomain", "slug": "rite-of-ascension"}]
        self.assertEqual(rc.site_augments(catalog, public), {2099: "rite-of-ascension", 7: "unlisted"})

    def test_every_live_site_augment_with_a_number_is_reachable(self):
        public = json.loads(rc.SITE_AUGMENTS_PATH.read_text(encoding="utf-8"))
        public = public if isinstance(public, list) else public["augments"]
        catalog = json.loads(rc.AUGMENT_CATALOG_PATH.read_text(encoding="utf-8"))["augments"]
        mapped = set(rc.site_augments(catalog, public).values())
        self.assertIn("rite-of-ascension", mapped)
        self.assertIn("quest-urfs-champion", mapped)


class RecordingBodyTests(unittest.TestCase):
    def test_the_frame_rate_lock_can_be_left_off(self):
        window = {"start": 10.0, "end": 20.0}
        self.assertTrue(rc.recording_body(window, Path("/tmp/x"))["enforceFrameRate"])
        self.assertFalse(rc.recording_body(window, Path("/tmp/x"), enforce=False)["enforceFrameRate"])


class OutlierTests(unittest.TestCase):
    def test_only_stats_the_champion_leads_come_back_biggest_lead_first(self):
        rows = [
            {"SKIN": "Singed", "NAME": "x", "TRUE_DAMAGE_DEALT_TO_CHAMPIONS": "77465", "TOTAL_HEAL": "89270",
             "MINIONS_KILLED": "168", "PING": "40"},
            {"SKIN": "Jayce", "NAME": "y", "TRUE_DAMAGE_DEALT_TO_CHAMPIONS": "15929", "TOTAL_HEAL": "173336",
             "MINIONS_KILLED": "127", "PING": "10"},
        ]
        found = rc.stat_outliers(rows, "singed")
        self.assertEqual([row["stat"] for row in found], ["TRUE_DAMAGE_DEALT_TO_CHAMPIONS", "MINIONS_KILLED"])
        self.assertEqual(found[0]["runnerUpChampion"], "jayce")
        self.assertEqual(found[0]["times"], 4.86)
        self.assertNotIn("x", json.dumps(found))


class HoldKeyTests(unittest.TestCase):
    def test_a_key_holder_without_permission_stops_before_any_replay_opens(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "replays"
            binary = Path(tmp) / "bin" / "hold_key"
            binary.parent.mkdir()
            binary.write_text("")
            denied = mock.Mock(returncode=3)
            with mock.patch.object(rc.subprocess, "run", return_value=denied) as run:
                with self.assertRaises(SystemExit) as stop:
                    rc.hold_key_binary(out)
            self.assertIn("Accessibility", str(stop.exception))
            self.assertEqual(run.call_args.args[0], [str(binary), "8", "0"])



class DirectLaunchTest(unittest.TestCase):
    def test_a_copied_game_folder_opens_the_replay_without_the_client(self):
        base = Path("/copies/lol-16.23.841")
        rofl = Path("/replays/TW2-1.rofl")
        command = rc.direct_launch_command(base, rofl, "zh_TW")
        self.assertEqual(command[0], str(base / "Game/LeagueofLegends.app/Contents/MacOS/LeagueofLegends"))
        self.assertEqual(command[1], str(rofl))
        self.assertIn(f"-GameBaseDir={base}", command)
        self.assertIn("-Locale=zh_TW", command)
        self.assertIn("-SkipBuild", command)

    def test_the_copy_checks_its_own_game_cfg_for_hidden_names(self):
        self.assertEqual(rc.game_cfg_for(Path("/copies/lol")), Path("/copies/lol/Config/game.cfg"))
        self.assertEqual(rc.game_cfg_for(None), rc.find_game_cfg())

    def test_the_replay_file_is_found_by_game_id(self):
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "TW2-465716874.rofl").write_bytes(b"RIOT")
            self.assertEqual(rc.rofl_for("465716874", Path(folder)), Path(folder) / "TW2-465716874.rofl")
            with self.assertRaises(SystemExit):
                rc.rofl_for("1", Path(folder))

if __name__ == "__main__":
    unittest.main()
