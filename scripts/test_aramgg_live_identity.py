#!/usr/bin/env python3
"""Regression for ARAMGG live rows that are deliberately provider-only today."""

from __future__ import annotations

import unittest

from augment_stats_identity import load_identity_context, resolve_augment


REVIEWED_PROVIDER_ONLY = [
    ("2115", "Squishy Slappy Grab", "prismatic"),
    ("2116", "Pursuit of Power", "gold"),
    ("2123", "Overloaded", "prismatic"),
    ("2125", "It's Go Time", "silver"),
    ("2127", "Forged By The Master", "silver"),
    ("2129", "Terrain'd", "gold"),
    ("2131", "Don't Change the Channel", "silver"),
    ("2132", "Warlock Juicebox", "gold"),
    ("2134", "Surge Field", "prismatic"),
    ("2135", "Pin Cushion", "prismatic"),
    ("2136", "Trusty Weapon", "silver"),
    ("2137", "Pat On The Back", "gold"),
    ("2138", "Adaptive Ward", "silver"),
    ("2139", "Porcupine", "gold"),
    ("2140", "Upgrade Ravenous Hydra", "gold"),
    ("2141", "Ultra Hydra", "prismatic"),
    ("2143", "Upgrade Sundered Sky", "gold"),
    ("2157", "Upgrade Death's Dance", "silver"),
]


class AramggLiveIdentityTests(unittest.TestCase):
    def test_live_provider_only_rows_are_reviewed_not_new_unmatched(self):
        ctx = load_identity_context()
        for source_id, name, rarity in REVIEWED_PROVIDER_ONLY:
            with self.subTest(source_id=source_id, name=name):
                self.assertEqual(
                    resolve_augment(source_id, name, rarity, ctx),
                    (None, "alias:unresolved"),
                )

    def test_numeric_provider_aliases_are_unique_and_have_reasons(self):
        ctx = load_identity_context()
        for source_id, _, _ in REVIEWED_PROVIDER_ONLY:
            entry = ctx.aliases[source_id]
            self.assertIsNone(entry.get("augmentId"))
            self.assertTrue(entry.get("reason"))
            self.assertEqual(entry.get("reviewedAt"), "2026-09-28")


if __name__ == "__main__":
    unittest.main()
