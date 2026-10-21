#!/usr/bin/env python3
"""Regression for ARAMGG live rows that are deliberately provider-only today."""

from __future__ import annotations

import unittest

from aramgg_adapter_contract import NormalizedGlobalAugment
from aramgg_feeds import resolve_global_augment
from augment_stats_identity import load_identity_context


# (provider id, provider key, name, rarity), as ARAMGG's augments.json listed them on 2026-09-28.
# Reviewed as provider-only then: CDragon had not unhashed their kiwi name keys, so
# the catalog had no card. Since 2026-10-11 the catalog admits a registry row the
# LoL Wiki names (scrape_mayhem_augments_cdragon.py), so the review was retired:
# once the catalog carries the key, the key names our card and no alias may hide it.
FORMERLY_PROVIDER_ONLY = [
    ("2115", "SquishySlappyGrab", "Squishy Slappy Grab", "prismatic"),
    ("2116", "SpecializedEmpowerment", "Pursuit of Power", "gold"),
    ("2125", "ItsGoTime", "It's Go Time", "silver"),
    ("2127", "ForgedByTheMaster", "Forged By The Master", "silver"),
    ("2129", "Terraind", "Terrain'd", "gold"),
    ("2131", "DontChangeTheChannel", "Don't Change the Channel", "silver"),
    ("2132", "WarlockJuicebox", "Warlock Juicebox", "gold"),
    ("2135", "Overkill", "Pin Cushion", "prismatic"),
    ("2136", "TrustyWeapon", "Trusty Weapon", "silver"),
    ("2137", "PatOnTheBack", "Pat On The Back", "gold"),
    ("2138", "WardingWeapon", "Adaptive Ward", "silver"),
    ("2139", "PinCushion", "Porcupine", "gold"),
    ("2140", "Upgrade_Ravenous", "Upgrade Ravenous Hydra", "gold"),
    ("2141", "Quest_UltraHydra", "Ultra Hydra", "prismatic"),
    ("2143", "Upgrade_SunderedSky", "Upgrade Sundered Sky", "gold"),
    ("2157", "Upgrade_DeathDance", "Upgrade Death's Dance", "silver"),
    ("2123", "Overloaded", "Overloaded", "prismatic"),
    ("2134", "SurgeField", "Surge Field", "prismatic"),
]


class AramggLiveIdentityTests(unittest.TestCase):
    def test_rows_resolve_by_key_once_the_catalog_carries_it_and_never_to_another_card(self):
        ctx = load_identity_context()
        for source_id, key, name, rarity in FORMERLY_PROVIDER_ONLY:
            with self.subTest(source_id=source_id, name=name):
                row = NormalizedGlobalAugment(source_id, name, rarity, "live", 50.0, 1.0, source_key=key)
                augment_id, method = resolve_global_augment(row, ctx)
                if key in ctx.known_ids:
                    self.assertEqual((augment_id, method), (key, "key"))
                else:
                    self.assertIsNone(augment_id)

    def test_no_stale_no_card_review_hides_a_catalog_key(self):
        ctx = load_identity_context()
        for source_id, *_ in FORMERLY_PROVIDER_ONLY:
            self.assertNotIn(source_id, ctx.aliases)


if __name__ == "__main__":
    unittest.main()
