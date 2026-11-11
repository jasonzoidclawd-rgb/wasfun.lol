#!/usr/bin/env python3
"""New PBE Mayhem augments whose kiwi_ name keys are still hashed (26.21 set)."""

import unittest

from cdragon_patch_pipeline import fetch_branch_entities
from scrape_mayhem_augments_cdragon import pending_pbe_augments

LIVE_ROSTER = {
    "augments": [
        {"id": 1205, "augmentNameId": "ARAM_ADAPt", "nameTRA": "ADAPt", "rarity": "kSilver"},
        {"id": 1300, "augmentNameId": "DropBear", "nameTRA": "Drop Bear", "rarity": "kGold"},
    ]
}
PBE_ROSTER = {
    "augments": [
        *LIVE_ROSTER["augments"],
        {"id": 3004, "augmentNameId": "GetJinxed", "nameTRA": "Get Jinxed", "rarity": "kGold",
         "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/GetJinxed_small.png"},
        {"id": 3079, "augmentNameId": "Totentanz", "nameTRA": "Totentanz", "rarity": "kPrismatic"},
        {"id": 3150, "augmentNameId": "Upgrade_Stormsurge", "nameTRA": "Upgrade Stormsurge", "rarity": "kGold"},
        # No display name yet: nothing to show, so it waits.
        {"id": 3176, "augmentNameId": "GoH_PentakillAug_Generic", "nameTRA": "", "rarity": "kGold"},
        # 26.21 Pentakill Headliner ability upgrades: named, new, not Arena, and still not cards.
        {"id": 3170, "augmentNameId": "GoH_PentakillAug_Q", "nameTRA": "HEAVY", "rarity": "kGold"},
        {"id": 3173, "augmentNameId": "GoH_PentakillAug_R", "nameTRA": "DOOM", "rarity": "kPrismatic"},
        {"id": 3177, "augmentNameId": "Placeholder", "nameTRA": "???", "rarity": "kGold"},
        # A new Arena augment shares the registry; the arena file names it.
        {"id": 3200, "augmentNameId": "ArenaOnlyThing", "nameTRA": "Arena Only Thing", "rarity": "kSilver"},
        # Duplicate bare codename of a live ARAM_ row.
        {"id": 3201, "augmentNameId": "ADAPt", "nameTRA": "ADAPt", "rarity": "kGold"},
    ]
}
ARENA = {"augments": [{"id": 900, "apiName": "ArenaOnlyThing", "name": "Arena Only Thing"}]}
EXTRACTED = [{"nameId": "ARAM_ADAPt", "slug": "a-d-a-pt"}]


class PendingPbeAugmentTests(unittest.TestCase):
    def test_new_named_non_arena_rows_become_pending_additions(self):
        pending = pending_pbe_augments(PBE_ROSTER, LIVE_ROSTER, ARENA, EXTRACTED)

        self.assertEqual(
            [(row["nameId"], row["name"], row["rarity"], row["slug"]) for row in pending],
            [
                ("GetJinxed", "Get Jinxed", "gold", "get-jinxed"),
                ("Totentanz", "Totentanz", "prismatic", "totentanz"),
                ("Upgrade_Stormsurge", "Upgrade Stormsurge", "gold", "upgrade_-stormsurge"),
            ],
        )
        for row in pending:
            self.assertEqual(row["names"], {"en": row["name"]})
            self.assertEqual(row["tooltip"], "")
        # The roster's card art arrives before any text does.
        self.assertEqual(
            pending[0]["icon"],
            {"rosterSmall": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/GetJinxed_small.png"},
        )

    def test_pentakill_headliner_upgrades_are_never_pending(self):
        names = [row["nameId"] for row in pending_pbe_augments(PBE_ROSTER, LIVE_ROSTER, ARENA, EXTRACTED)]
        self.assertNotIn("GoH_PentakillAug_Q", names)
        self.assertNotIn("GoH_PentakillAug_R", names)

    def test_rows_already_live_or_extracted_are_never_pending(self):
        self.assertEqual(pending_pbe_augments(LIVE_ROSTER, LIVE_ROSTER, ARENA, EXTRACTED), [])
        extracted = [*EXTRACTED, {"nameId": "GetJinxed", "slug": "get-jinxed"}]
        names = [row["nameId"] for row in pending_pbe_augments(PBE_ROSTER, LIVE_ROSTER, ARENA, extracted)]
        self.assertNotIn("GetJinxed", names)


def make_fetcher(*, arena_available=True):
    def fetch(url: str):
        if url.endswith("/content-metadata.json"):
            return {"version": "16.21.8268295+branch.main.content.beta"}
        if url.startswith("https://raw.communitydragon.org/latest/") and url.endswith("/cherry-augments.json"):
            return LIVE_ROSTER
        if url.endswith("/cherry-augments.json"):
            return PBE_ROSTER
        if url.endswith("/cdragon/arena/en_us.json"):
            if not arena_available:
                raise OSError("arena file unavailable")
            return ARENA
        if url.endswith("lol.stringtable.json"):
            return {"entries": {"kiwi_ADAPt_name": "ADAPt"}}
        if url.endswith("/champion-summary.json"):
            return [{"id": 1, "alias": "Annie", "name": "Annie"}]
        if url.endswith("/champions/1.json"):
            return {"id": 1, "alias": "Annie", "name": "Annie", "spells": []}
        if url.endswith(".bin.json"):
            return {"x": {"__type": "CharacterRecord", "baseHPModifiable": {"baseValue": 600}}}
        if url.endswith("/items.json"):
            return []
        if url.endswith("/kiwi.bin.json"):
            return {}
        raise AssertionError(f"unexpected URL: {url}")

    return fetch


class PbeLaneIntegrationTests(unittest.TestCase):
    def test_pbe_lane_previews_the_pending_augments(self):
        report: dict = {}
        _, entities, _ = fetch_branch_entities("pbe", fetch_json=make_fetcher(), report=report)
        ids = {row["id"] for row in entities["augment"]}

        self.assertTrue({"GetJinxed", "Totentanz", "Upgrade_Stormsurge"} <= ids)
        self.assertNotIn("ArenaOnlyThing", ids)
        self.assertEqual(report["pending_augments"]["added"], ["GetJinxed", "Totentanz", "Upgrade_Stormsurge"])

    def test_latest_lane_keeps_the_kiwi_gate(self):
        _, entities, _ = fetch_branch_entities("latest", fetch_json=make_fetcher())
        self.assertNotIn("GetJinxed", {row["id"] for row in entities["augment"]})

    def test_without_the_arena_file_nothing_is_guessed(self):
        report: dict = {}
        _, entities, _ = fetch_branch_entities("pbe", fetch_json=make_fetcher(arena_available=False), report=report)
        self.assertNotIn("GetJinxed", {row["id"] for row in entities["augment"]})
        self.assertIn("skipped", report["pending_augments"])


if __name__ == "__main__":
    unittest.main()
