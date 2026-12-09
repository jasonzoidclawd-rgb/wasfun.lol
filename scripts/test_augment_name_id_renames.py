"""A Riot-renamed augment id keeps the id our data already uses (16.24: EchoCast)."""

from __future__ import annotations

import unittest

from cdragon_entity_adapters import augment_calculation_trees, augment_numbers
from game_tooltips import augment_owners
from patch_text_locales import roster_names
from scrape_mayhem_augments_cdragon import _roster_rows

OLD, NEW = "Ability_SelfAOE_DoubleCast", "EchoCast"


def kiwi(name_id: str) -> dict:
    return {
        "Augments/Echo": {
            "__type": "AugmentData",
            "AugmentNameId": name_id,
            "AugmentPlatformId": 2062,
            "AugmentTooltipTra": "augment_kiwi_echo_tooltip",
            "RootSpell": "Spells/Echo",
        },
        "Spells/Echo": {"mSpell": {"DataValues": [{"name": "DelayTime", "values": [0.25]}]}},
    }


class RenamedAugmentIdTest(unittest.TestCase):
    def test_roster_row_comes_back_under_the_old_id(self):
        rows = _roster_rows([{"id": 2062, "augmentNameId": NEW, "nameTRA": "Echo Cast", "rarity": "kPrismatic"}])
        self.assertEqual([row["augmentNameId"] for row in rows], [OLD])
        self.assertEqual(rows[0]["id"], 2062)

    def test_an_unrenamed_row_is_untouched(self):
        row = {"id": 1, "augmentNameId": "BigShot", "nameTRA": "Big Shot"}
        self.assertIs(_roster_rows([row])[0], row)

    def test_kiwi_numbers_and_tooltips_key_by_the_old_id(self):
        self.assertEqual(set(augment_numbers(kiwi(NEW))), {OLD})
        self.assertEqual(set(augment_calculation_trees(kiwi(NEW))), {OLD})
        self.assertEqual(set(augment_owners(kiwi(NEW))), {OLD})

    def test_localized_roster_names_key_by_the_old_id(self):
        self.assertEqual(roster_names([{"augmentNameId": NEW, "nameTRA": "Echo Cast"}]), {OLD: "Echo Cast"})


if __name__ == "__main__":
    unittest.main()
