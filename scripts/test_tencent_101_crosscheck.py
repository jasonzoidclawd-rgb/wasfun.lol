"""Tests for tencent_101_crosscheck.py (internal 101 cross-check, reporting only).

The answer shapes below are cut from real 101 answers read on 2026-12-09
(16.23, Mayhem mode): field order, the JSON-in-a-string result, the change
lines' wording. The expected Yasuo/Corki findings are the ones the first
manual check found against Riot's 26.23 / 26.15 notes."""

from __future__ import annotations

import json
import unittest

import tencent_101_crosscheck as t


def hero_rank_payload(records: list[str]) -> dict:
    return {"code": 0, "data": {"result": json.dumps({"listcollect": "#".join(records)})}}


def detail_payload(items: list[tuple[str, str]]) -> dict:
    return {"code": 0, "data": {"change_count": str(len(items)), "list": [
        {"heroId": hero, "title": "x", "attach_content": text} for hero, text in items]}}


VERSIONS = {"code": 0, "data": [
    {"id": "233", "name": "16.24", "public_date": "2026-12-10", "key": "lol_20261210_233"},
    {"id": "232", "name": "16.23", "public_date": "2026-11-19", "key": "lol_20261119_232"},
    {"id": "231", "name": "16.22", "public_date": "2026-11-05", "key": "lol_20261105_231"},
]}

CHAMPIONS = {"patch": "26.23", "champions": [
    {"slug": "tahmkench", "id": "223", "win_rate": 55.4},
    {"slug": "yasuo", "id": "157", "win_rate": 58.9},
    {"slug": "sivir", "id": "15", "win_rate": 50.0},
    {"slug": "ekko", "id": "245", "win_rate": 54.07},
    {"slug": "hecarim", "id": "120", "win_rate": 48.08},
    {"slug": "corki", "id": "42", "win_rate": 52.2},
]}

BALANCE = {"champions": {
    "yasuo": {"mayhem": {"total_as": 1.025}},
    "sivir": {"mayhem": {"dmg_dealt": 0.95, "dmg_taken": 1.0}},
    "ekko": {"mayhem": {"dmg_dealt": 1.05, "tenacity": 1.1}},
    "corki": {"mayhem": {"dmg_taken": 0.95}},
}}


class ParseTests(unittest.TestCase):
    def test_hero_rank_reads_win_and_pick_rate_in_percent(self):
        payload = hero_rank_payload([
            "223_1_未变化_0.5449_0.1431_4,0.0561,0.6078,1&157,0.053,0.6118,2_221.3_0.63_0.2_0.33_1353,1041,1029",
            "157_3_未变化_0.5835_0.1211_4,0.0537,0.6565,1_200_0.6_0.2_0.3_3078",
            "garbage",
        ])
        self.assertEqual(t.parse_hero_rank(payload), {
            223: {"winRate": 54.49, "pickRate": 14.31},
            157: {"winRate": 58.35, "pickRate": 12.11},
        })

    def test_version_list_newest_first_and_patch_names(self):
        rows = t.parse_version_list(VERSIONS)
        self.assertEqual([r["name"] for r in rows], ["16.24", "16.23", "16.22"])
        self.assertEqual(t.game_patch("16.23"), "26.23")
        self.assertIsNone(t.game_patch("26.23"))
        self.assertEqual(t.hero_detail_key("lol_20261119_232"), "lol_20261119_hero_232")

    def test_balance_lines_both_notations(self):
        changes, unparsed = t.parse_balance_changes(detail_payload([
            ("15", "•\t造成伤害：93% ⇒ 95%\r\n•\t承受伤害：105% ⇒ 100%"),
            ("157", "•\t总攻击速度提升：2.5% ⇒ 0%"),
            ("245", "•\t韧性：20% ⇒ 10%"),
            ("120", "•\t技能急速：10 ⇒ 0"),
            ("42", "承受伤害：10% ⇒ 5%"),
            ("64", "•\t被动 能量回复：20 / 30 / 40 ⇒ 30 / 40 / 50"),
            ("", "BUG修复"),
        ]))
        self.assertEqual(changes, [
            {"championId": 15, "key": "dmg_dealt", "value": 0.95},
            {"championId": 15, "key": "dmg_taken", "value": 1.0},
            {"championId": 157, "key": "total_as", "value": 1.0},
            {"championId": 245, "key": "tenacity", "value": 1.1},
            {"championId": 120, "key": "ability_haste", "value": 0.0},
            {"championId": 42, "key": "dmg_taken", "value": 1.05},
        ])
        self.assertEqual(unparsed, 1)

    def test_newest_patch_wins(self):
        newest = t.newest_values([
            ("26.23", [{"championId": 15, "key": "dmg_dealt", "value": 0.95}]),
            ("26.15", [{"championId": 15, "key": "dmg_dealt", "value": 0.93},
                       {"championId": 42, "key": "dmg_taken", "value": 1.05}]),
        ])
        self.assertEqual(newest[(15, "dmg_dealt")]["value"], 0.95)
        self.assertEqual(newest[(42, "dmg_taken")]["patch"], "26.15")


class CompareTests(unittest.TestCase):
    def read(self, **overrides):
        base = {
            "dataDate": "2026-12-08", "patch": "26.23", "unparsedLines": 0,
            "champions": {223: {"winRate": 54.49, "pickRate": 14.31}, 157: {"winRate": 58.35, "pickRate": 12.11},
                          15: {"winRate": 47.0, "pickRate": 3.0}},
            "balance": t.newest_values([
                ("26.23", [{"championId": 15, "key": "dmg_dealt", "value": 0.95},
                           {"championId": 157, "key": "total_as", "value": 1.0},
                           {"championId": 245, "key": "tenacity", "value": 1.1}]),
                ("26.22", [{"championId": 120, "key": "ability_haste", "value": 0.0}]),
                ("26.15", [{"championId": 42, "key": "dmg_taken", "value": 1.05}]),
            ]),
        }
        return {**base, **overrides}

    def test_finds_yasuo_and_corki_and_wr_outlier(self):
        report = t.build_report(self.read(), CHAMPIONS, BALANCE)
        mismatches = {(m["slug"], m["key"]) for m in report["balance"]["mismatches"]}
        self.assertEqual(mismatches, {("yasuo", "total_as"), ("corki", "dmg_taken")})
        # Sivir, Ekko and Hecarim (absent = neutral haste 0) agree.
        self.assertEqual(report["balance"]["agree"], 3)
        self.assertEqual([o["slug"] for o in report["winRate"]["outliers"]], ["sivir"])
        self.assertEqual(report["winRate"]["compared"], 3)
        self.assertEqual(report["findings"], 3)
        md = t.markdown(report)
        self.assertIn(f"tencent-101-crosscheck:{report['fingerprint']}", md)
        self.assertIn("yasuo `total_as`", md)

    def test_win_rates_skipped_when_patches_differ(self):
        report = t.build_report(self.read(patch="26.24"), CHAMPIONS, BALANCE)
        self.assertIn("skipped", report["winRate"])
        self.assertEqual(report["findings"], 2)

    def test_fingerprint_stable_for_same_findings(self):
        a = t.build_report(self.read(), CHAMPIONS, BALANCE)
        b = t.build_report(self.read(dataDate="2026-12-09"), CHAMPIONS, BALANCE)
        self.assertEqual(a["fingerprint"], b["fingerprint"])

    def test_read_101_uses_yesterdays_table_and_pauses(self):
        calls, pauses = [], []

        def fetch(path):
            calls.append(path)
            if path.startswith("/database/versionlist"):
                return VERSIONS
            if path.startswith("/database/versiondetail"):
                return detail_payload([("157", "•\t总攻击速度提升：2.5% ⇒ 0%")] if "232" in path else [])
            return hero_rank_payload(["157_3_x_0.5835_0.1211_a_1_2_3_4_5"])

        read = t.read_101(fetch=fetch, pause=pauses.append)
        self.assertEqual(len(calls), 1 + 3 + 1)
        self.assertTrue(all(p >= 1.0 for p in pauses))
        self.assertIn("mode=%E6%B5%B7%E5%85%8B%E6%96%AF%E5%A4%A7%E4%B9%B1%E6%96%97", calls[1])
        self.assertTrue(calls[-1].startswith("/battle_info/odp_proxy/fuwen_aram_hero_rank_v2?dtstatdate="))
        self.assertEqual(read["balance"][(157, "total_as")]["patch"], "26.23")
        self.assertEqual(read["champions"][157]["winRate"], 58.35)


if __name__ == "__main__":
    unittest.main()
