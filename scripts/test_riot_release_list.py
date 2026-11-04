#!/usr/bin/env python3
"""Riot's own Mayhem lists become release manifests without a hand-made list."""

import unittest

from release_manifest import ReleaseManifests, manifest_introductions, riot_release_manifests
from scrape_mayhem_augments_cdragon import build_base_catalog, registry_rows_for_release_lists

# CommunityDragon cherry-augments.json rows (26.22 PBE ids where real).
ROSTER = [
    {"id": 3159, "augmentNameId": "RISE", "nameTRA": "RISE", "rarity": "kPrismatic"},
    {"id": 3060, "augmentNameId": "OneHitWonder", "nameTRA": "One Hit Wonder", "rarity": "kGold"},
    {"id": 3150, "augmentNameId": "Upgrade_Stormsurge", "nameTRA": "Upgrade Stormsurge", "rarity": "kGold"},
    {"id": 2046, "augmentNameId": "PoroCharge_Active", "nameTRA": "Poro Stampede", "rarity": "kPrismatic"},
    # one display name on two registry rows (Mayhem and Arena): never guessed
    {"id": 1201, "augmentNameId": "ARAM_Twin", "nameTRA": "Twin", "rarity": "kGold"},
    {"id": 9201, "augmentNameId": "Arena_Twin", "nameTRA": "Twin", "rarity": "kGold"},
    # a Headliner band row is never a card
    {"id": 3170, "augmentNameId": "GoH_PentakillAug_Q", "nameTRA": "HEAVY", "rarity": "kGold"},
]

METADATA = {
    "patch": "26.22",
    "patches": [
        {
            "version": "26.22",
            "publishedAt": "2026-11-03T18:00:00.000Z",
            "sourceUrl": "https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-22-notes",
            "modeNotes": {"mayhem": {
                "source": "riot-notes",
                "newAugments": [
                    {"name": "RISE", "rarity": "prismatic"},
                    {"name": "One Hit Wonder", "rarity": "silver"},  # Riot and the files disagree: not listed
                    {"name": "Twin", "rarity": "gold"},
                    {"name": "HEAVY", "rarity": "gold"},
                ],
                "removedAugments": ["Upgrade: Stormsurge", "Nothing By This Name"],
            }},
        },
        {"version": "26.21", "publishedAt": "2026-10-20T18:00:00.000Z"},
    ],
}


class RiotReleaseListTests(unittest.TestCase):
    def manifests(self):
        return riot_release_manifests(METADATA, registry_rows_for_release_lists(ROSTER))

    def test_a_listed_augment_matches_exactly_one_registry_row_or_is_reported(self):
        (manifest,), report = self.manifests()

        self.assertEqual(manifest["patch"], "26.22")
        self.assertEqual(manifest["source"], "riot-notes")
        self.assertEqual(manifest["additions"]["listedAt"], "2026-11-03")
        self.assertEqual(
            manifest["additions"]["rows"],
            [{"augmentId": "RISE", "rosterId": 3159, "name": "RISE", "rarity": "prismatic", "listedName": "RISE"}],
        )
        # Riot's "Upgrade: Stormsurge" is the registry's "Upgrade Stormsurge"
        self.assertEqual(manifest["removals"], [{"augmentId": "Upgrade_Stormsurge", "listedName": "Upgrade: Stormsurge"}])
        unmatched = {row["name"] for row in report["26.22"]["unmatched"]}
        self.assertEqual(unmatched, {"One Hit Wonder", "Twin", "HEAVY", "Nothing By This Name"})

    def test_a_patch_without_a_mayhem_section_yields_nothing(self):
        manifests, report = riot_release_manifests({"patches": [{"version": "26.21"}]}, [])
        self.assertEqual((manifests, report), ([], {}))

    def test_the_base_catalog_admits_riots_listed_row_without_a_kiwi_key(self):
        (manifest,), _ = self.manifests()
        catalog = build_base_catalog(
            roster=ROSTER,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {}}},
            fetched_at="2026-11-04T00:00:00+00:00",
            release_manifest=[manifest],
        )

        (rise,) = catalog["augments"]
        self.assertEqual(rise["augmentId"], "RISE")
        self.assertEqual(rise["cdragon"]["membership"]["list"], "riot-notes")
        self.assertEqual(rise["cdragon"]["membership"]["patch"], "26.22")

    def test_the_newest_patch_that_lists_an_augment_decides(self):
        removed_in_21 = {"patch": "26.21", "removals": [{"augmentId": "PoroCharge_Active"}]}
        back_in_23 = {
            "patch": "26.23",
            "additions": {"listedAt": "2026-11-17", "rows": [
                {"augmentId": "PoroCharge_Active", "rosterId": 2046, "name": "Poro Stampede", "rarity": "prismatic"},
            ]},
        }
        on_22 = ReleaseManifests([removed_in_21, back_in_23], structural_patch="26.22", as_of="2026-11-05")
        on_23 = ReleaseManifests([removed_in_21, back_in_23], structural_patch="26.23", as_of="2026-11-18")

        self.assertTrue(on_22.availability_kwargs("PoroCharge_Active", "poro-stampede")["release_removed"])
        self.assertTrue(on_23.availability_kwargs("PoroCharge_Active", "poro-stampede")["release_added"])
        self.assertEqual(manifest_introductions([removed_in_21, back_in_23]), {"PoroCharge_Active": "26.23"})

    def test_an_augment_two_lists_add_is_introduced_by_the_earlier(self):
        reviewed = {"patch": "26.21", "additions": {"rows": [{"augmentId": "BEES"}]}}
        riot = {"patch": "26.22", "additions": {"rows": [{"augmentId": "BEES"}, {"augmentId": "RISE"}]}}
        self.assertEqual(manifest_introductions([riot, reviewed]), {"BEES": "26.21", "RISE": "26.22"})


class RaritylessAdditionTests(unittest.TestCase):
    """26.22's notes give no rarity: a name alone matches when exactly one registry row has it."""

    def run_notes(self, names, roster=ROSTER):
        metadata = {"patches": [{
            "version": "26.22",
            "publishedAt": "2026-11-03T18:00:00.000Z",
            "modeNotes": {"mayhem": {
                "source": "riot-notes",
                "newAugments": [{"name": name, "rarity": None} for name in names],
                "removedAugments": [],
            }},
        }]}
        return riot_release_manifests(metadata, registry_rows_for_release_lists(roster))

    def test_rise_bang_matches_registry_rise_and_takes_its_rarity(self):
        (manifest,), report = self.run_notes(["One Hit Wonder", "RISE!"])

        rows = {row["augmentId"]: row for row in manifest["additions"]["rows"]}
        self.assertEqual(rows["RISE"]["rarity"], "prismatic")
        self.assertEqual(rows["RISE"]["listedName"], "RISE!")
        self.assertEqual(rows["OneHitWonder"]["rarity"], "gold")
        self.assertEqual(report["26.22"]["unmatched"], [])

    def test_name_drift_in_case_and_punctuation_still_matches(self):
        (manifest,), _ = self.run_notes(["ONE HIT  WONDER"])

        self.assertEqual([row["augmentId"] for row in manifest["additions"]["rows"]], ["OneHitWonder"])

    def test_an_ambiguous_name_stays_unmatched_and_reported(self):
        manifests, report = self.run_notes(["Twin"])

        self.assertEqual(manifests, [])
        self.assertEqual(report["26.22"]["unmatched"], [{"kind": "added", "name": "Twin", "rarity": None, "registryRows": 2}])

    def test_a_rarityless_manifest_row_is_admitted_by_the_base_catalog(self):
        (manifest,), _ = self.run_notes(["RISE!"])
        catalog = build_base_catalog(
            roster=ROSTER,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {}}},
            fetched_at="2026-11-04T00:00:00+00:00",
            release_manifest=[manifest],
        )

        self.assertIn("RISE", [row["augmentId"] for row in catalog["augments"]])


if __name__ == "__main__":
    unittest.main()
