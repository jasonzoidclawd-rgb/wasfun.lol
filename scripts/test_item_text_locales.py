"""Tests for item stats/effect text per language (item_text_locales.py)."""

from __future__ import annotations

import unittest

import item_text_locales as itl

EN = (
    "<mainText><stats><attention> 50</attention> Attack Damage<br><attention> 10</attention> Lethality<br>"
    "<attention> 25%</attention> Critical Strike Chance</stats><br><br><passive>Death</passive><br>Your damage "
    "executes champions that are <scaleHealth>below 5% Health</scaleHealth>.<br><br><passive>Taxes</passive><br>"
    "Champion kills grant <gold>25 bonus gold</gold>.</mainText>"
)
ZH = (
    "<mainText><stats><attention> 50</attention> 攻擊力<br><attention> 10</attention> 物理穿透<br>"
    "<attention> 25%</attention> 暴擊機率</stats><br><br><passive>死亡</passive><br>你的傷害會處決"
    "<scaleHealth>生命低於5%</scaleHealth>的英雄。<br><br><passive>稅收</passive><br>擊殺英雄額外獲得"
    "<gold>25金錢</gold>。</mainText>"
)
ROW = {"id": 6676, "name": "The Collector", "description": "50 Attack Damage 10 Lethality 25% Critical Strike Chance"}


class ParseItemHtml(unittest.TestCase):
    def test_splits_stats_and_named_effects_in_any_language(self):
        self.assertEqual(
            itl.parse_item_html(ZH),
            {
                "stats": ["50 攻擊力", "10 物理穿透", "25% 暴擊機率"],
                "effects": [
                    {"name": "死亡", "text": "你的傷害會處決生命低於5%的英雄。"},
                    {"name": "稅收", "text": "擊殺英雄額外獲得25金錢。"},
                ],
            },
        )

    def test_joins_split_active_labels_and_drops_zero_template_lines(self):
        raw = (
            "<mainText><stats><attention> 55</attention> Ability Power</stats><br><br> +0 Health Regen per 5s<br>"
            " -0% Cooldown Reduction<br><br> <active>Active -</active> <active>Stasis:</active> You become "
            "<status>Invulnerable</status> for 2.5 seconds <buffedStat>(120s)</buffedStat>.</mainText>"
        )
        self.assertEqual(
            itl.parse_item_html(raw),
            {
                "stats": ["55 Ability Power"],
                "effects": [{"name": "Active - Stasis:", "text": "You become Invulnerable for 2.5 seconds (120s)."}],
            },
        )


class Build(unittest.TestCase):
    def test_keeps_a_language_only_when_its_numbers_match_english(self):
        wrong = ZH.replace("25金錢", "50金錢")
        out = itl.build([ROW], {6676: EN}, {"zh_TW": {6676: ZH}, "ko": {6676: wrong}})
        entry = out["items"]["6676"]
        self.assertEqual(sorted(entry["text"]), ["zh_TW"])
        self.assertEqual(entry["en"], itl.description_hash(ROW["description"]))

    def test_a_counted_one_is_not_a_mismatch_but_an_uncomputed_zero_is(self):
        en = "<mainText><stats><attention> 50</attention> Health</stats><br><br><passive>Pick</passive><br>Gain a Prismatic item.</mainText>"
        zh = "<mainText><stats><attention> 50</attention> 生命</stats><br><br><passive>選擇</passive><br>獲得1件稜彩裝備。</mainText>"
        zero = zh.replace("獲得1件稜彩裝備。", "獲得1件稜彩裝備，造成0魔法傷害。")
        row = {**ROW, "description": "50 Health"}
        self.assertIn("zh_TW", itl.build([row], {6676: en}, {"zh_TW": {6676: zh}})["items"]["6676"]["text"])
        self.assertEqual(itl.build([row], {6676: en}, {"zh_TW": {6676: zero}})["items"], {})

    def test_skips_hand_overridden_and_template_text(self):
        overridden = next(iter(itl.MAYHEM_DESCRIPTION_OVERRIDES))
        row = {**ROW, "id": overridden}
        self.assertEqual(itl.build([row], {overridden: EN}, {"zh_TW": {overridden: ZH}})["items"], {})
        template = ZH.replace("攻擊力", "@Damage@")
        self.assertEqual(itl.build([ROW], {6676: EN}, {"zh_TW": {6676: template}})["items"], {})

    def test_an_unread_language_keeps_its_previous_text_while_english_is_unchanged(self):
        previous = itl.build([ROW], {6676: EN}, {"zh_TW": {6676: ZH}})
        out = itl.build([ROW], {6676: EN}, {"ja": {}}, previous, ("zh_TW",))
        self.assertIn("zh_TW", out["items"]["6676"]["text"])
        changed = {**ROW, "description": "55 Attack Damage"}
        self.assertEqual(itl.build([changed], {6676: EN}, {"ja": {}}, previous, ("zh_TW",))["items"], {})


class PublicExport(unittest.TestCase):
    def test_publishes_only_items_whose_english_text_is_unchanged(self):
        doc = itl.build([ROW], {6676: EN}, {"zh_TW": {6676: ZH}})
        public = itl.build_public_item_text({"items": [ROW]}, doc)
        self.assertEqual(list(public["items"]["6676"]), ["zh_TW"])
        stale = itl.build_public_item_text({"items": [{**ROW, "description": "55 Attack Damage"}]}, doc)
        self.assertEqual(stale["items"], {})
        self.assertEqual(itl.build_public_item_text({"items": [ROW]}, {})["items"], {})


if __name__ == "__main__":
    unittest.main()
