"""The Pentakill upgrade rows have a name wherever a collected game is read."""
import unittest

from mayhem_non_cards import PENTAKILL_UPGRADE_LABELS, PENTAKILL_UPGRADE_ROSTER_IDS, non_card_label


class NonCardLabelTests(unittest.TestCase):
    def test_every_upgrade_row_has_a_label(self):
        self.assertEqual(set(PENTAKILL_UPGRADE_LABELS), set(PENTAKILL_UPGRADE_ROSTER_IDS))

    def test_the_collector_slug_and_the_bare_id_both_resolve(self):
        # lcu_crawler.py writes an id its catalog has no row for as "roster-<id>".
        self.assertEqual(non_card_label("roster-3170"), "Pentakill upgrade: HEAVY [Q]")
        self.assertEqual(non_card_label(3171), "Pentakill upgrade: POWER [W]")
        self.assertEqual(non_card_label("3176"), "Pentakill upgrade (no ability chosen)")

    def test_an_augment_card_or_an_unknown_id_has_no_label(self):
        self.assertIsNone(non_card_label("recursion"))
        self.assertIsNone(non_card_label("roster-3060"))
        self.assertIsNone(non_card_label("roster-"))
        self.assertIsNone(non_card_label(None))


if __name__ == "__main__":
    unittest.main()
