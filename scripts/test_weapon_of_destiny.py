"""scripts/weapon_of_destiny.py: Riot's Weapon of Destiny values, copied, never filled in."""
from __future__ import annotations

import unittest

from weapon_of_destiny import constants

SNAPSHOT = {
    "source_version": "16.23.8418428+branch.releases-16-23.content.release",
    "source_patch_label": "26.23",
    "entities": [{"id": "WeaponOfDestiny", "fields": {"values": {
        "BaselineGoldAmp": 1000.0, "GoldValue": 200.0, "UpgradeAD": 30.0, "UpgradeAS": 0.4}}}],
}


class ConstantsTest(unittest.TestCase):
    def test_copies_riots_values(self):
        self.assertEqual(constants(SNAPSHOT), {
            "patch": "26.23", "gameVersion": "16.23.8418428",
            "goldValue": 200.0, "baselineGold": 1000.0, "upgrades": {"UpgradeAD": 30.0, "UpgradeAS": 0.4}})

    def test_missing_augment_is_a_gap(self):
        out = constants({**SNAPSHOT, "entities": []})
        self.assertIn("gap", out)
        self.assertNotIn("upgrades", out)

    def test_missing_gold_value_is_a_gap_not_a_default(self):
        values = {"BaselineGoldAmp": 1000.0, "UpgradeAD": 30.0}
        out = constants({**SNAPSHOT, "entities": [{"id": "WeaponOfDestiny", "fields": {"values": values}}]})
        self.assertEqual(out.get("gap"), "missing GoldValue")
        self.assertNotIn("goldValue", out)

    def test_zero_upgrade_is_a_gap(self):
        values = {**SNAPSHOT["entities"][0]["fields"]["values"], "UpgradeAD": 0}
        out = constants({**SNAPSHOT, "entities": [{"id": "WeaponOfDestiny", "fields": {"values": values}}]})
        self.assertIn("UpgradeAD", out.get("gap", ""))


if __name__ == "__main__":
    unittest.main()
