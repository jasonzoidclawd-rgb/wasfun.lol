#!/usr/bin/env python3
"""Public catalog text sanitising: HTML and icon markers out, value/keyword slots kept."""

import json
import tempfile
import unittest
from pathlib import Path

from export_public_catalog import build_live_augment_slugs, sanitized_description


class SanitizedDescriptionTests(unittest.TestCase):
    def test_strips_tags_and_icon_markers_and_keeps_value_and_keyword_slots(self):
        text = "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒%i:scaleCooldown%。"
        self.assertEqual(sanitized_description(text), "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒。")

        english = "{{ Item_Keyword_OnHit }} reduce the cooldown by @CooldownRefund@ seconds %i:scaleCooldown%."
        self.assertEqual(sanitized_description(english), "{{ Item_Keyword_OnHit }} reduce the cooldown by @CooldownRefund@ seconds.")

        rich = "增加<attackSpeed>@AttackSpeed*100@%總攻速</attackSpeed>。<br><br>獲得 %i:scaleAD% 攻擊力。"
        self.assertEqual(sanitized_description(rich), "增加@AttackSpeed*100@%總攻速。 獲得 攻擊力。")

    def test_drops_in_game_stat_trackers_but_keeps_rules_prose(self):
        # Jeweled Bracelet, ko_kr: the tracker counts damage during a game and has
        # no value outside one, so it would only ever render as "?".
        tooltip = "<crit>치명타</crit>가 적용됩니다.<br><br><rules>챔피언에게 입힌 피해량: @f1.0@</rules>"
        self.assertEqual(sanitized_description(tooltip), "치명타가 적용됩니다.")
        prose = "자동 사용합니다.<br><br><rules><spellName>인내의 아리아</spellName>는 체력을 회복시킵니다.</rules>"
        self.assertEqual(sanitized_description(prose), "자동 사용합니다. 인내의 아리아는 체력을 회복시킵니다.")

    def test_non_strings_and_marker_only_text_become_none(self):
        self.assertIsNone(sanitized_description(None))
        self.assertIsNone(sanitized_description(12))
        self.assertIsNone(sanitized_description("%i:scaleAD%"))
        self.assertIsNone(sanitized_description("  <br> "))


class LiveAugmentSlugsTests(unittest.TestCase):
    def test_only_augments_confirmed_live_count(self):
        rows = [
            {"slug": "multishot", "availability": {"status": "confirmed_live"}},
            {"slug": "high-roller", "availability": {"status": "removed"}},
            {"slug": "dimension-shift", "availability": {"status": "disabled"}},
            {"slug": "no-availability"},
            {"availability": {"status": "confirmed_live"}},
        ]
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "augments.json").write_text(json.dumps({"augments": rows}))
            self.assertEqual(build_live_augment_slugs(Path(directory)), {"multishot"})


if __name__ == "__main__":
    unittest.main()
