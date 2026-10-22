#!/usr/bin/env python3
import unittest

from build_tencent_feed import (
    classify_tencent_status,
    has_mayhem_section,
    merge_feed,
    parse_jsonp,
    pick_latest_patch_notes,
)


class TencentFeedSectionTests(unittest.TestCase):
    def test_removed_section_does_not_corroborate_live(self):
        text = (
            "海克斯大乱斗 已移除的强化符文 ？？？ 一板一眼 "
            "新增的强化符文 白银阶强化符文 任务：主玩辅助 "
            "强化符文调整 亮出你的剑 已禁用的强化符文 刃下生风 "
            "地图与系统更新 斗魂竞技场 BUG修复 珠光护手"
        )

        self.assertEqual(classify_tencent_status(text, ["一板一眼"])["tencent_status"], "removed")
        self.assertEqual(classify_tencent_status(text, ["任务：主玩辅助"])["tencent_status"], "live")
        self.assertEqual(classify_tencent_status(text, ["刃下生风"])["tencent_status"], "disabled")
        self.assertIsNone(classify_tencent_status(text, ["珠光护手"])["tencent_status"])

    def test_mid_season_shape_reads_adjusted_list_as_live_and_ignores_bug_fixes(self):
        # 26.20 shape: 海克斯大乱斗 > 英雄 / 强化符文 / BUG修复, no removed or added headings,
        # a "[已移除]" tag on an effect, and no Arena block after it.
        text = (
            "经典模式 英雄 ... 海克斯大乱斗 英雄 阿狸 强化符文 注魔 [已移除]普攻法力消耗 "
            "牙仙子 [新]伤害判定 练腿日 BUG修复 尊我为王 终极九头蛇 5人排位赛 开放时间"
        )
        self.assertTrue(has_mayhem_section(text))
        self.assertEqual(classify_tencent_status(text, ["注魔"])["tencent_status"], "live")
        self.assertEqual(classify_tencent_status(text, ["牙仙子"])["tencent_status"], "live")
        self.assertIsNone(classify_tencent_status(text, ["尊我为王"])["tencent_status"])
        self.assertIsNone(classify_tencent_status(text, ["终极九头蛇"])["tencent_status"])
        self.assertIsNone(classify_tencent_status(text, ["阿狸"])["tencent_status"])

    def test_notes_without_a_mayhem_section_have_no_signals(self):
        text = "经典模式 英雄 阿狸 斗魂竞技场 强化符文 注魔"
        self.assertFalse(has_mayhem_section(text))
        self.assertIsNone(classify_tencent_status(text, ["注魔"])["tencent_status"])


class PatchNotesDiscoveryTests(unittest.TestCase):
    ITEMS = [
        {"sTitle": "10月9日周免英雄更新公告", "sRedirectURL": "https://lol.qq.com/act/x.html", "sCreated": "2026-10-09"},
        {"sTitle": "18.4云顶之弈版本更新公告", "sRedirectURL": "https://lol.qq.com/gicp/news/662/37098543.html"},
        {"sTitle": "26.20版本更新公告", "sRedirectURL": "https://lol.qq.com/gicp/news/410/37098539.html", "sCreated": "2026-10-08 19:55:23"},
        {"sTitle": "26.19版本更新公告", "sRedirectURL": "https://lol.qq.com/gicp/news/410/37097271.html", "sCreated": "2026-09-22"},
        {"sTitle": "26.21版本更新公告", "sRedirectURL": "", "sUrl": ""},  # listed but no page yet
    ]

    def test_parse_jsonp_strips_the_callback_wrapper(self):
        payload = 'callback({"from":"go","status":1,"data":{"result":[{"sTitle":"x"}]}});'
        self.assertEqual(parse_jsonp(payload)["data"]["result"][0]["sTitle"], "x")
        self.assertEqual(parse_jsonp('{"status":1}')["status"], 1)
        with self.assertRaises(ValueError):
            parse_jsonp("<html>oops</html>")

    def test_picks_the_newest_league_patch_notes_with_a_page(self):
        notes = pick_latest_patch_notes(self.ITEMS)
        self.assertEqual(notes["patch"], "26.20")
        self.assertEqual(notes["url"], "https://lol.qq.com/gicp/news/410/37098539.html")
        self.assertEqual(notes["created"], "2026-10-08 19:55:23")

    def test_orders_by_version_not_by_listing_position(self):
        items = list(reversed(self.ITEMS)) + [{"sTitle": "26.9版本更新公告", "sRedirectURL": "https://lol.qq.com/gicp/news/410/1.html"}]
        self.assertEqual(pick_latest_patch_notes(items)["patch"], "26.20")
        self.assertIsNone(pick_latest_patch_notes([{"sTitle": "周免英雄更新公告", "sRedirectURL": "https://x"}]))
        self.assertIsNone(pick_latest_patch_notes([]))


class MergeFeedTests(unittest.TestCase):
    def test_keys_the_new_page_does_not_name_keep_their_last_signal(self):
        previous = {
            "patch": "26.12",
            "source": "https://lol.qq.com/gicp/news/410/37088140.html",
            "augments": {
                "ARAM_Old": {"tencent_status": "removed", "matchedNames": ["一板一眼"], "matchedSections": {"removed": ["一板一眼"]}},
                "ARAM_Kept": {"tencent_status": "live", "matchedNames": ["亮出你的剑"], "matchedSections": {"live": ["亮出你的剑"]}},
                "ARAM_Silent": {"tencent_status": None, "matchedNames": [], "matchedSections": {}},
            },
        }
        fresh = {
            "ARAM_Old": {"tencent_status": None, "matchedNames": [], "matchedSections": {}},
            "ARAM_Kept": {"tencent_status": "live", "matchedNames": ["亮出你的剑"], "matchedSections": {"live": ["亮出你的剑"]}},
            "ARAM_Silent": {"tencent_status": None, "matchedNames": [], "matchedSections": {}},
            "ARAM_New": {"tencent_status": "live", "matchedNames": ["注魔"], "matchedSections": {"live": ["注魔"]}},
        }
        merged = merge_feed(previous, fresh, patch="26.20", source="https://lol.qq.com/gicp/news/410/37098539.html")
        self.assertEqual(merged["ARAM_Old"]["tencent_status"], "removed")
        self.assertEqual(merged["ARAM_Old"]["patch"], "26.12")
        self.assertEqual(merged["ARAM_Kept"]["patch"], "26.20")
        self.assertEqual(merged["ARAM_New"]["patch"], "26.20")
        self.assertIsNone(merged["ARAM_Silent"]["tencent_status"])

    def test_first_build_has_nothing_to_carry(self):
        merged = merge_feed(None, {"A": {"tencent_status": "live"}, "B": {"tencent_status": None}}, patch="26.21", source="u")
        self.assertEqual(merged["A"]["patch"], "26.21")
        self.assertNotIn("patch", merged["B"])


if __name__ == "__main__":
    unittest.main()
