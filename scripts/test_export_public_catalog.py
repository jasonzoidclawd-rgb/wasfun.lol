#!/usr/bin/env python3
"""Public catalog text sanitising: HTML and icon markers out, value/keyword slots kept."""

import unittest

from export_public_catalog import sanitized_description


class SanitizedDescriptionTests(unittest.TestCase):
    def test_strips_tags_and_icon_markers_and_keeps_value_and_keyword_slots(self):
        text = "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒%i:scaleCooldown%。"
        self.assertEqual(sanitized_description(text), "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒。")

        english = "{{ Item_Keyword_OnHit }} reduce the cooldown by @CooldownRefund@ seconds %i:scaleCooldown%."
        self.assertEqual(sanitized_description(english), "{{ Item_Keyword_OnHit }} reduce the cooldown by @CooldownRefund@ seconds.")

        rich = "增加<attackSpeed>@AttackSpeed*100@%總攻速</attackSpeed>。<br><br>獲得 %i:scaleAD% 攻擊力。"
        self.assertEqual(sanitized_description(rich), "增加@AttackSpeed*100@%總攻速。 獲得 攻擊力。")

    def test_non_strings_and_marker_only_text_become_none(self):
        self.assertIsNone(sanitized_description(None))
        self.assertIsNone(sanitized_description(12))
        self.assertIsNone(sanitized_description("%i:scaleAD%"))
        self.assertIsNone(sanitized_description("  <br> "))


if __name__ == "__main__":
    unittest.main()
