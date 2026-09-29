#!/usr/bin/env python3
"""Regression for ARAMGG live rows that are deliberately provider-only today."""

from __future__ import annotations

import unittest

from aramgg_adapter_contract import NormalizedGlobalAugment
from aramgg_feeds import resolve_global_augment
from augment_stats_identity import load_identity_context


# (provider id, provider key, name, rarity), as ARAMGG's augments.json listed them on 2026-09-28
REVIEWED_PROVIDER_ONLY = [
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
]

# Reviewed as provider-only on 2026-09-28, until the catalog promoted them (confirmed_live):
# the provider key now names our card, and no alias may hide it.
RESOLVED_BY_KEY = [
    ("2123", "Overloaded", "Overloaded", "prismatic"),
    ("2134", "SurgeField", "Surge Field", "prismatic"),
]


class AramggLiveIdentityTests(unittest.TestCase):
    def test_live_provider_only_rows_are_reviewed_not_new_unmatched(self):
        ctx = load_identity_context()
        for source_id, key, name, rarity in REVIEWED_PROVIDER_ONLY:
            with self.subTest(source_id=source_id, name=name):
                # the lane's own path: the provider key first, then the alias table
                row = NormalizedGlobalAugment(source_id, name, rarity, "live", 50.0, 1.0, source_key=key)
                self.assertEqual(resolve_global_augment(row, ctx), (None, "alias:unresolved"))

    def test_promoted_rows_resolve_by_their_provider_key(self):
        ctx = load_identity_context()
        for source_id, key, name, rarity in RESOLVED_BY_KEY:
            with self.subTest(source_id=source_id, name=name):
                row = NormalizedGlobalAugment(source_id, name, rarity, "live", 50.0, 1.0, source_key=key)
                self.assertEqual(resolve_global_augment(row, ctx), (key, "key"))

    def test_numeric_provider_aliases_are_unique_and_have_reasons(self):
        ctx = load_identity_context()
        for source_id, *_ in REVIEWED_PROVIDER_ONLY:
            entry = ctx.aliases[source_id]
            self.assertIsNone(entry.get("augmentId"))
            self.assertTrue(entry.get("reason"))
            self.assertEqual(entry.get("reviewedAt"), "2026-09-28")


if __name__ == "__main__":
    unittest.main()
