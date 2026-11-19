"""The first-seen ledger dates an augment by the patch whose live game files first carried it."""

import unittest

from augment_first_seen import update_ledger


def catalog(*ids):
    return {"source": "https://raw.communitydragon.org/latest", "augments": [{"augmentId": i} for i in ids]}


def snapshot(version="16.23.8396405+branch.releases-16-23.content.release", label="26.23"):
    return {"branch": "latest", "source_version": version, "source_patch_label": label}


class FirstSeenLedgerTests(unittest.TestCase):
    def test_the_first_run_dates_nothing(self):
        ledger = update_ledger(None, catalog("BEES", "RISE"), snapshot("16.22.1", "26.22"))
        self.assertEqual(ledger["augments"], {"BEES": None, "RISE": None})

    def test_an_id_new_to_the_live_files_is_dated_by_that_patch(self):
        before = update_ledger(None, catalog("BEES"), snapshot("16.22.1", "26.22"))
        after = update_ledger(before, catalog("BEES", "Fortified"), snapshot())
        self.assertEqual(after["augments"], {"BEES": None, "Fortified": "26.23"})

    def test_a_date_once_written_never_moves(self):
        ledger = {"schemaVersion": 1, "augments": {"Fortified": "26.23"}}
        after = update_ledger(ledger, catalog("Fortified"), snapshot("16.24.1", "26.24"))
        self.assertEqual(after["augments"]["Fortified"], "26.23")

    def test_game_files_ahead_of_riots_patch_label_date_nothing_yet(self):
        # CommunityDragon latest already carries 16.24 while Riot's notes still say 26.23:
        # the new id waits (stays out of the ledger) until both agree.
        before = {"schemaVersion": 1, "augments": {"BEES": None}}
        after = update_ledger(before, catalog("BEES", "Next"), snapshot("16.24.1", "26.23"))
        self.assertEqual(after["augments"], {"BEES": None})
        agreed = update_ledger(after, catalog("BEES", "Next"), snapshot("16.24.1", "26.24"))
        self.assertEqual(agreed["augments"]["Next"], "26.24")

    def test_a_catalog_that_is_not_the_live_channel_changes_nothing(self):
        before = {"schemaVersion": 1, "augments": {"BEES": None}}
        pbe = {"source": "https://raw.communitydragon.org/pbe", "augments": [{"augmentId": "Next"}]}
        self.assertEqual(update_ledger(before, pbe, snapshot())["augments"], {"BEES": None})

    def test_a_missing_snapshot_changes_nothing(self):
        before = {"schemaVersion": 1, "augments": {"BEES": None}}
        self.assertEqual(update_ledger(before, catalog("BEES", "Next"), None)["augments"], {"BEES": None})
        self.assertIsNone(update_ledger(None, catalog("BEES"), None))


if __name__ == "__main__":
    unittest.main()
