#!/usr/bin/env python3
"""Variant item rows must not keep art that Riot refreshed on their base item.

CommunityDragon ships the refreshed Summoner's Rift art as
`<id>_<class>_t<tier>_<name>.png`. The 22xxxx / 77xxxx variant rows (the ones
the patch page links to) kept pointing at the pre-refresh files, so a
patch-notes row for "Banshee's Veil" showed old art next to the new one.
"""

import copy
import json
import random
import unittest
from pathlib import Path
from unittest import mock

import scrape_community_dragon as cd

ICONS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/items/icons2d/"
BANSHEE_NEW = ICONS + "3102_mage_t3_bansheesveil.png"
BANSHEE_OLD = ICONS + "773102_bansheesveil.png"
WARMOG_NEW = ICONS + "3083_tank_t3_warmogs.png"
WARMOG_JADE = ICONS + "3083_warmog_the_living_armor.project_jade.png"
FORCE_NEW = ICONS + "4401_tank_t3_forceofnature.png"
FORCE_JADE = ICONS + "124_gladiators_pride.project_jade.png"

REPO_ROOT = Path(__file__).resolve().parent.parent


def row(item_id, name, icon, **extra):
    return {"id": item_id, "name": name, "cost": 1000, "icon": icon, "categories": [], **extra}


def icons_by_id(rows):
    return {r["id"]: r["icon"] for r in rows}


class CurrentIconStyleTests(unittest.TestCase):
    def test_only_class_tier_filenames_are_current(self):
        self.assertTrue(cd.has_current_item_icon(BANSHEE_NEW))
        self.assertTrue(cd.has_current_item_icon(ICONS + "3190_enchanter_t4_locketofironsolari.png"))
        self.assertFalse(cd.has_current_item_icon(BANSHEE_OLD))
        self.assertFalse(cd.has_current_item_icon(WARMOG_JADE))
        self.assertFalse(cd.has_current_item_icon(ICONS + "boots_tier3_mercury_64.png"))
        self.assertFalse(cd.has_current_item_icon(""))
        self.assertFalse(cd.has_current_item_icon(None))


class PreferCurrentItemIconsTests(unittest.TestCase):
    def test_variant_with_old_art_takes_the_same_name_current_icon(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(223102, "Banshee's Veil", BANSHEE_NEW),
            row(773102, "Banshee's Veil", BANSHEE_OLD),
        ]
        self.assertEqual(icons_by_id(cd.prefer_current_item_icons(rows))[773102], BANSHEE_NEW)

    def test_project_jade_art_is_replaced_like_any_other_old_art(self):
        rows = [
            row(3083, "Warmog's Armor", WARMOG_NEW),
            row(773083, "Warmog's Armor", WARMOG_JADE),
        ]
        self.assertEqual(icons_by_id(cd.prefer_current_item_icons(rows))[773083], WARMOG_NEW)

    def test_a_mislabelled_jade_file_is_replaced_too(self):
        rows = [
            row(4401, "Force of Nature", FORCE_NEW),
            row(773064, "Force of Nature", FORCE_JADE),
        ]
        self.assertEqual(icons_by_id(cd.prefer_current_item_icons(rows))[773064], FORCE_NEW)

    def test_only_the_icon_changes_on_a_replaced_row(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW, tier="legendary"),
            row(773102, "Banshee's Veil", BANSHEE_OLD, cost=2750, tier="legendary", description="450 Health"),
        ]
        after = {r["id"]: r for r in cd.prefer_current_item_icons(rows)}
        expected = {**rows[1], "icon": BANSHEE_NEW}
        self.assertEqual(after[773102], expected)

    def test_a_different_item_never_donates_its_icon(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(773089, "Rabadon's Deathcap", ICONS + "773089_rabadons_deathcap.png"),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_names_must_match_exactly(self):
        rows = [
            row(3430, "Rite Of Ruin", ICONS + "3430_fighter_t3_riteofruin.png"),
            row(773430, "Rite of Ruin", ICONS + "3430_riteofruin.png"),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_the_lowest_id_row_keeps_its_own_icon(self):
        rows = [
            row(3000, "Old Thing", ICONS + "3000_old_thing.png"),
            row(223000, "Old Thing", ICONS + "3000_mage_t3_oldthing.png"),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_current_art_is_never_replaced(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(773102, "Banshee's Veil", ICONS + "773102_mage_t3_bansheesveil.png"),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_no_current_sibling_leaves_the_row_alone(self):
        rows = [
            row(447110, "Moonflair Spellblade", ICONS + "7110_moonflairspellblade.png"),
            row(773161, "Moonflair Spellblade", ICONS + "3170_moonflair_spellblade.project_jade.png"),
            row(773162, "Cloak and Dagger", ICONS + "3172_cloak_and_dagger.project_jade.png"),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_siblings_with_different_current_art_are_ambiguous_so_nothing_changes(self):
        rows = [
            row(3000, "Twin", ICONS + "3000_mage_t3_twin.png"),
            row(223000, "Twin", ICONS + "3000_tank_t3_twin.png"),
            row(773000, "Twin", ICONS + "773000_twin.png"),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_a_row_without_an_icon_is_not_given_one(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(773102, "Banshee's Veil", ""),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_rows_without_a_usable_id_are_left_alone(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(None, "Banshee's Veil", BANSHEE_OLD),
        ]
        self.assertEqual(cd.prefer_current_item_icons(rows), rows)

    def test_input_is_not_mutated_and_the_rule_is_idempotent(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(773102, "Banshee's Veil", BANSHEE_OLD),
        ]
        snapshot = copy.deepcopy(rows)
        once = cd.prefer_current_item_icons(rows)
        self.assertEqual(rows, snapshot)
        self.assertNotEqual(once, rows)
        self.assertEqual(cd.prefer_current_item_icons(once), once)

    def test_input_order_does_not_change_the_result(self):
        rows = [
            row(3102, "Banshee's Veil", BANSHEE_NEW),
            row(223102, "Banshee's Veil", BANSHEE_NEW),
            row(773102, "Banshee's Veil", BANSHEE_OLD),
            row(3083, "Warmog's Armor", WARMOG_NEW),
            row(443083, "Warmog's Armor", WARMOG_NEW),
            row(773083, "Warmog's Armor", WARMOG_JADE),
        ]
        expected = icons_by_id(cd.prefer_current_item_icons(rows))
        rng = random.Random(7)
        for _ in range(10):
            shuffled = rows[:]
            rng.shuffle(shuffled)
            self.assertEqual(icons_by_id(cd.prefer_current_item_icons(shuffled)), expected)


class BuildItemsWiringTests(unittest.TestCase):
    """The scraper must apply the rule to what it publishes."""

    RAW = [
        {"id": 3102, "name": "Banshee's Veil", "inStore": True, "priceTotal": 3000,
         "iconPath": "/lol-game-data/assets/ASSETS/Items/Icons2D/3102_Mage_T3_BansheesVeil.png",
         "categories": [], "description": ""},
        {"id": 773102, "name": "Banshee's Veil", "inStore": True, "priceTotal": 2750,
         "iconPath": "/lol-game-data/assets/ASSETS/Items/Icons2D/773102_BansheesVeil.png",
         "categories": [], "description": ""},
    ]

    def test_build_items_publishes_the_current_icon_for_the_variant(self):
        with mock.patch.object(cd, "fetch_json", return_value=copy.deepcopy(self.RAW)):
            _, catalog = cd.build_items()
        by_id = icons_by_id(catalog)
        self.assertEqual(by_id[773102], BANSHEE_NEW)
        self.assertEqual(by_id[3102], BANSHEE_NEW)
        # The variant is still its own row with its own stats.
        self.assertEqual({r["id"]: r["cost"] for r in catalog}[773102], 2750)


class CheckedInCatalogTests(unittest.TestCase):
    """Generated state must be a fixed point of the rule the pipeline applies."""

    def test_checked_in_item_catalogs_already_follow_the_rule(self):
        for relative in ("data/internal/items.json", "public/data/items.json"):
            with self.subTest(file=relative):
                rows = json.loads((REPO_ROOT / relative).read_text(encoding="utf-8"))["items"]
                self.assertEqual(
                    [(r["id"], r["icon"]) for r in cd.prefer_current_item_icons(rows)],
                    [(r["id"], r["icon"]) for r in rows],
                    "run scripts/scrape_community_dragon.py (Update Data) to refresh item icons",
                )


if __name__ == "__main__":
    unittest.main()
