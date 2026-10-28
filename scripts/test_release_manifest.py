#!/usr/bin/env python3
"""26.21 release manifest: leaked removals turn off with the patch, real data undoes them."""

import unittest

from assemble_augments import assemble_catalog
from test_assemble_augments import base_row

MANIFEST = {
    "schemaVersion": 1,
    "patch": "26.21",
    "removals": [
        {"augmentId": "ARAM_Dropkick", "name": "Dropkick"},
        {"augmentId": "ARAM_HighRoller", "name": "High Roller"},
    ],
    "cdragonDiffNeedsSecondSource": True,
    "undo": {"providerMinGames": 1000},
    "additions": {
        "listedAt": "2026-10-21",
        "corroborationWindowDays": 14,
        "rows": [{"augmentId": "ArcaneAxiom", "rosterId": 3118, "name": "Arcane Axiom", "rarity": "gold"}],
    },
}


def listed_base(augment_id: str, name: str) -> dict:
    """A registry row the manifest lists: no kiwi key, no wiki row."""
    base = base_row(augment_id, name)
    base["cdragon"]["kiwi"] = {"present": False, "keys": [], "tokens": []}
    base["cdragon"]["membership"] = {"source": "release_manifest", "patch": "26.21", "listedName": name}
    return base


def live_base(augment_id: str, name: str) -> dict:
    base = base_row(augment_id, name)
    base["cdragon"]["kiwi"] = {"present": True, "keys": [f"kiwi_{augment_id}_name"], "tokens": [augment_id.lower()]}
    return base


BASES = [
    live_base("ARAM_Dropkick", "Dropkick"),
    live_base("ARAM_HighRoller", "High Roller"),
    live_base("ARAM_Multishot", "Multishot"),
    live_base("ARAM_ADAPt", "ADAPt"),
    listed_base("ArcaneAxiom", "Arcane Axiom"),
]


def assemble(*, structural_patch="26.21", existing=None, removed_slugs=None, tencent=None, stats=None, wiki=None, generated_at="2026-10-21T00:00:00+00:00"):
    return assemble_catalog(
        existing_catalog=existing or {"patch": "26.20", "augments": []},
        base_catalog={"generated_at": generated_at, "augments": BASES},
        wiki_feed={"augments": wiki or {}},
        winrate_feed={"win_rates": {}},
        identity_map={"mappings": []},
        removed_slugs=removed_slugs or set(),
        tencent_feed=tencent,
        release_manifest=MANIFEST,
        structural_patch=structural_patch,
        stats_feed=stats,
    )


def by_id(output: dict) -> dict:
    return {row["augmentId"]: row for row in output["augments"]}


def status(output: dict, augment_id: str) -> str:
    return by_id(output)[augment_id]["availability"]["status"]


class ReleaseManifestTests(unittest.TestCase):
    def test_listed_removals_wait_for_the_manifest_patch(self):
        output = assemble(structural_patch="26.20")
        self.assertEqual(status(output, "ARAM_Dropkick"), "confirmed_live")

    def test_listed_removals_turn_off_when_the_site_reaches_the_patch(self):
        output = assemble(structural_patch="26.21")
        row = by_id(output)["ARAM_Dropkick"]
        self.assertEqual(row["availability"]["status"], "removed")
        self.assertEqual(row["flags"]["lifecycle"], "removed")
        self.assertIn("release_manifest", row["availability"]["signals"]["resolution"]["removedSources"])
        self.assertEqual(row["availability"]["signals"]["release_manifest"]["patch"], "26.21")
        self.assertEqual(status(output, "ARAM_ADAPt"), "confirmed_live")
        # a later patch keeps the removal: the manifest is not a one-patch switch
        self.assertEqual(status(assemble(structural_patch="26.22"), "ARAM_Dropkick"), "removed")

    def test_provider_games_on_the_new_patch_undo_a_listed_removal(self):
        stats = {"patch": "26.21", "rows": [{"augmentId": "ARAM_Dropkick", "games": 5000}]}
        row = by_id(assemble(stats=stats))["ARAM_Dropkick"]
        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["availability"]["signals"]["release_manifest"]["undoneBy"], ["provider:26.21"])

    def test_old_patch_games_or_a_thin_sample_do_not_undo(self):
        old = {"patch": "26.20", "rows": [{"augmentId": "ARAM_Dropkick", "games": 900000}]}
        thin = {"patch": "26.21", "rows": [{"augmentId": "ARAM_Dropkick", "games": 40}]}
        self.assertEqual(status(assemble(stats=old), "ARAM_Dropkick"), "removed")
        self.assertEqual(status(assemble(stats=thin), "ARAM_Dropkick"), "removed")

    def test_tencent_live_on_the_new_notes_undoes_but_old_notes_do_not(self):
        current = {"patch": "26.21", "augments": {"ARAM_Dropkick": {"tencent_status": "live", "patch": "26.21"}}}
        stale = {"patch": "26.21", "augments": {"ARAM_Dropkick": {"tencent_status": "live", "patch": "26.12"}}}
        stale_feed = {"patch": "26.12", "augments": {"ARAM_Dropkick": {"tencent_status": "live"}}}
        self.assertEqual(status(assemble(tencent=current), "ARAM_Dropkick"), "confirmed_live")
        self.assertEqual(status(assemble(tencent=stale), "ARAM_Dropkick"), "removed")
        self.assertEqual(status(assemble(tencent=stale_feed), "ARAM_Dropkick"), "removed")

    def test_a_manifest_removal_never_latches_as_a_tombstone(self):
        first = assemble()
        self.assertEqual(status(first, "ARAM_Dropkick"), "removed")
        stats = {"patch": "26.21", "rows": [{"augmentId": "ARAM_Dropkick", "games": 5000}]}
        rerun = assemble(existing=first, stats=stats)
        self.assertEqual(status(rerun, "ARAM_Dropkick"), "confirmed_live")

    def test_an_unlisted_cdragon_diff_removal_waits_for_a_second_source(self):
        # Multishot: PBE dropped its name key, but no leak or official list removes it.
        held = by_id(assemble(removed_slugs={"multishot"}))["ARAM_Multishot"]
        self.assertEqual(held["availability"]["status"], "confirmed_live")
        self.assertTrue(held["availability"]["signals"]["cdragon_diff"]["heldForSecondSource"])

        tencent = {"patch": "26.21", "augments": {"ARAM_Multishot": {"tencent_status": "removed", "patch": "26.21"}}}
        self.assertEqual(status(assemble(removed_slugs={"multishot"}, tencent=tencent), "ARAM_Multishot"), "removed")

    def test_a_held_diff_removal_does_not_tombstone_an_existing_live_row(self):
        # 2026-10-21 data commit 431c4b5: Multishot was an existing live row, so
        # the held name-key removal came back as a "tombstone" and flipped it.
        first = assemble()
        rerun = by_id(assemble(existing=first, removed_slugs={"multishot"}))["ARAM_Multishot"]
        self.assertEqual(rerun["availability"]["status"], "confirmed_live")
        self.assertEqual(rerun["flags"]["lifecycle"], "active")
        self.assertTrue(rerun["availability"]["signals"]["cdragon_diff"]["heldForSecondSource"])
        self.assertFalse(rerun["availability"]["signals"]["tombstone"]["removed"])
        self.assertEqual(rerun["availability"]["signals"]["resolution"]["removedSources"], [])

    def test_a_tombstone_written_from_a_held_diff_does_not_latch(self):
        # the row main published on 2026-10-21: removed by the tombstone alone
        latched = assemble()
        row = by_id(latched)["ARAM_Multishot"]
        row["availability"]["status"] = "removed"
        row["flags"]["lifecycle"] = "removed"
        row["availability"]["signals"]["tombstone"] = {"removed": True}
        row["availability"]["signals"]["cdragon_diff"] = {"removed": True, "heldForSecondSource": True}
        row["availability"]["signals"]["resolution"]["removedSources"] = ["tombstone"]
        rerun = by_id(assemble(existing=latched, removed_slugs={"multishot"}))["ARAM_Multishot"]
        self.assertEqual(rerun["availability"]["status"], "confirmed_live")
        self.assertFalse(rerun["availability"]["signals"]["tombstone"]["removed"])

    def test_a_second_source_removes_an_existing_row_the_diff_held(self):
        first = assemble()
        tencent = {"patch": "26.21", "augments": {"ARAM_Multishot": {"tencent_status": "removed", "patch": "26.21"}}}
        removed = assemble(existing=first, removed_slugs={"multishot"}, tencent=tencent)
        self.assertEqual(status(removed, "ARAM_Multishot"), "removed")
        self.assertEqual(status(assemble(existing=removed, removed_slugs={"multishot"}, tencent=tencent), "ARAM_Multishot"), "removed")

    def test_a_listed_addition_is_live_on_the_manifest_patch_without_any_other_source(self):
        row = by_id(assemble())["ArcaneAxiom"]
        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["flags"]["lifecycle"], "active")
        self.assertEqual(row["availability"]["signals"]["resolution"]["liveSources"], ["release_manifest"])
        signal = row["availability"]["signals"]["release_manifest"]
        self.assertEqual(signal["patch"], "26.21")
        self.assertTrue(signal["listedAddition"])
        self.assertFalse(signal["expired"])
        self.assertEqual(signal["corroboratedBy"], [])
        # before the manifest patch the registry row alone is only a candidate
        self.assertEqual(status(assemble(structural_patch="26.20"), "ArcaneAxiom"), "candidate_registry_present")

    def test_an_uncorroborated_addition_parks_after_the_window_and_provider_games_keep_it(self):
        late = "2026-11-05T00:00:00+00:00"  # listedAt + 15 days
        parked = by_id(assemble(generated_at=late))["ArcaneAxiom"]
        self.assertEqual(parked["availability"]["status"], "candidate_registry_present")
        self.assertTrue(parked["availability"]["signals"]["release_manifest"]["expired"])
        stats = {"patch": "26.21", "rows": [{"augmentId": "ArcaneAxiom", "games": 5000}]}
        kept = by_id(assemble(generated_at=late, stats=stats))["ArcaneAxiom"]
        self.assertEqual(kept["availability"]["status"], "confirmed_live")
        self.assertEqual(kept["availability"]["signals"]["release_manifest"]["corroboratedBy"], ["provider:26.21"])
        # the window is inclusive of its last day
        self.assertEqual(status(assemble(generated_at="2026-11-04T23:00:00+00:00"), "ArcaneAxiom"), "confirmed_live")

    def test_a_listed_addition_never_counts_as_a_removal(self):
        row = by_id(assemble())["ArcaneAxiom"]
        self.assertNotIn("release_manifest", row["availability"]["signals"]["resolution"]["removedSources"])
        self.assertNotIn("listed", row["availability"]["signals"]["release_manifest"])

    def test_a_listed_augment_the_diff_also_removes_is_removed(self):
        self.assertEqual(status(assemble(removed_slugs={"high-roller"}), "ARAM_HighRoller"), "removed")

    def test_before_the_manifest_patch_the_diff_still_removes_on_its_own(self):
        self.assertEqual(
            status(assemble(structural_patch="26.20", removed_slugs={"multishot"}), "ARAM_Multishot"),
            "removed",
        )


if __name__ == "__main__":
    unittest.main()
