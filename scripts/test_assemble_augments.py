#!/usr/bin/env python3

import unittest
from unittest import mock

from apply_removed_augment_tombstones import REMOVED_TOMBSTONES
from assemble_augments import (
    assemble_catalog,
    build_cdragon_row,
    is_patch_removed,
    lifecycle_for_availability,
    preferred_icon_url,
    removed_snapshot_event_slugs,
    resolve_availability,
)


def base_row(augment_id: str, name: str = "Test Augment") -> dict:
    return {
        "augmentId": augment_id,
        "cdragon": {"augmentNameId": augment_id, "arenaApiName": name.replace(" ", "")},
        "name": name,
        "names": {
            "en": name,
            "zh_cn": f"{name} zh-CN",
            "zh_tw": f"{name} zh-TW",
            "ja": f"{name} ja",
            "ko": f"{name} ko",
        },
        "rarity": "gold",
        "icon": {
            "large": "assets/ux/cherry/augments/icons/test_large.png",
            "small": "assets/ux/cherry/augments/icons/test_small.png",
            "rosterSmall": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Test_small.png",
        },
        "effectText": {"desc": "CDragon desc.", "tooltip": "CDragon tooltip."},
        "effectTextByLocale": {"en": {"desc": "CDragon desc.", "tooltip": "CDragon tooltip."}},
        "dataValues": {"Amount": [1.0]},
        "calculations": {"AmountCalc": {"__type": "GameCalculation"}},
        "definitionPlaceholder": False,
        "provenance": {"definition": "cdragon", "name": "cdragon:test"},
    }


class AvailabilityResolverTests(unittest.TestCase):
    def test_legacy_only_resolves_unverified_legacy_non_live(self):
        availability = resolve_availability(
            augment_id=None,
            slug="legacy-only",
            cdragon_present=False,
            wiki_row=None,
            definition_placeholder=False,
            tombstone_removed=False,
            existing_lifecycle="active",
        )

        self.assertEqual(availability["status"], "unverified_legacy")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertFalse(availability["signals"]["cdragon_registry"]["present"])
        self.assertFalse(availability["signals"]["wiki"]["present"])

    def test_registry_only_resolves_candidate_registry_present(self):
        availability = resolve_availability(
            augment_id="ARAM_RegistryOnly",
            slug="registry-only",
            cdragon_present=True,
            kiwi_present=False,
            wiki_row=None,
            definition_placeholder=False,
            tombstone_removed=False,
        )

        self.assertEqual(availability["status"], "candidate_registry_present")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertTrue(availability["signals"]["cdragon_registry"]["present"])
        self.assertFalse(availability["signals"]["kiwi"]["present"])
        self.assertFalse(availability["signals"]["wiki"]["present"])

    def test_registry_with_kiwi_resolves_confirmed_live(self):
        availability = resolve_availability(
            augment_id="ARAM_RegistryWithKiwi",
            slug="registry-with-kiwi",
            cdragon_present=True,
            kiwi_present=True,
            kiwi_keys=["kiwi_registrywithkiwi_name"],
            kiwi_tokens=["registrywithkiwi"],
            wiki_row=None,
            definition_placeholder=False,
            tombstone_removed=False,
        )

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "active")
        self.assertTrue(availability["signals"]["cdragon_registry"]["present"])
        self.assertTrue(availability["signals"]["kiwi"]["present"])
        self.assertEqual(availability["signals"]["wiki"]["status"], "absent")

    def test_wiki_currently_disabled_resolves_disabled(self):
        availability = resolve_availability(
            augment_id="ARAM_ClownCollege",
            slug="clown-college",
            cdragon_present=True,
            kiwi_present=True,
            wiki_row={"wikiAvailabilityNotes": ["This augment is currently disabled."]},
            definition_placeholder=False,
            tombstone_removed=False,
        )

        self.assertEqual(availability["status"], "disabled")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertEqual(availability["signals"]["wiki"]["status"], "disabled")

    def test_missing_ping_placeholder_never_becomes_confirmed_live(self):
        availability = resolve_availability(
            augment_id="ARAM_MissingPingAugment",
            slug="missing-ping-augment",
            cdragon_present=True,
            kiwi_present=True,
            wiki_row={"wikiDescription": "Placeholder should not be live evidence."},
            definition_placeholder=True,
            tombstone_removed=False,
        )

        self.assertEqual(availability["status"], "candidate_registry_present")
        self.assertNotEqual(availability["status"], "confirmed_live")
        self.assertTrue(availability["signals"]["cdragon_registry"]["definitionPlaceholder"])

    def test_placeholder_candidate_is_non_live_in_assembled_catalog(self):
        existing = {"patch": "26.12", "scraped_at": "old", "augments": []}
        placeholder_base = base_row("ARAM_MissingPingAugment", "Missing Ping Augment")
        placeholder_base["definitionPlaceholder"] = True
        base_catalog = {"generated_at": "2026-06-23T00:00:00+00:00", "augments": [placeholder_base]}
        wiki_feed = {
            "augments": {
                "ARAM_MissingPingAugment": {
                    "wikiDescription": "Placeholder should not be live evidence.",
                    "wikiAvailabilityNotes": [],
                }
            }
        }

        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog=base_catalog,
            wiki_feed=wiki_feed,
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
        )

        row = output["augments"][0]
        self.assertEqual(row["availability"]["status"], "candidate_registry_present")
        self.assertEqual(row["flags"]["lifecycle"], "removed")

    def test_registry_with_wiki_live_resolves_confirmed_live(self):
        availability = resolve_availability(
            augment_id="ARAM_Live",
            slug="live",
            cdragon_present=True,
            wiki_row={"wikiDescription": "A current wiki row."},
            definition_placeholder=False,
            tombstone_removed=False,
        )

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "active")
        self.assertEqual(availability["signals"]["wiki"]["status"], "live")

    def test_stale_tombstone_removal_outranks_cdragon_and_wiki_live(self):
        availability = resolve_availability(
            augment_id="ARAM_Removed",
            slug="removed",
            cdragon_present=True,
            kiwi_present=True,
            wiki_row={"wikiDescription": "A current wiki row."},
            definition_placeholder=False,
            tombstone_removed=True,
        )

        self.assertEqual(availability["status"], "removed")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertTrue(availability["signals"]["tombstone"]["removed"])

    def test_explicit_patch_removed_stays_removed_even_with_registry_and_wiki_text(self):
        availability = resolve_availability(
            augment_id="Upgrade_SwordOfBlossom",
            slug="upgrade-sword-of-blossoming-dawn",
            cdragon_present=True,
            kiwi_present=True,
            wiki_row={"wikiDescription": "Stale wiki row."},
            definition_placeholder=False,
            tombstone_removed=True,
            patch_removed=True,
        )

        self.assertEqual(availability["status"], "removed")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertEqual(availability["signals"]["resolution"]["removedSources"], ["cdragon_diff", "tombstone"])

    def test_tencent_removed_overrides_stale_wiki_live(self):
        availability = resolve_availability(
            augment_id="ARAM_CurrentConflict",
            slug="current-conflict",
            cdragon_present=True,
            wiki_row={"wikiDescription": "A current wiki row."},
            definition_placeholder=False,
            tombstone_removed=False,
            kiwi_present=True,
            tencent_status="removed",
        )

        self.assertEqual(availability["status"], "removed")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertEqual(availability["signals"]["wiki"]["status"], "live")
        self.assertEqual(availability["signals"]["tencent"]["status"], "removed")

    def test_telemetry_live_conflicts_with_tencent_removed(self):
        availability = resolve_availability(
            augment_id="ARAM_ObservedConflict",
            slug="observed-conflict",
            cdragon_present=True,
            wiki_row=None,
            definition_placeholder=False,
            tombstone_removed=False,
            kiwi_present=True,
            tencent_status="removed",
            telemetry_status="observed_live",
        )

        self.assertEqual(availability["status"], "conflict")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertEqual(availability["signals"]["tencent"]["status"], "removed")
        self.assertEqual(availability["signals"]["telemetry"]["status"], "observed_live")

    def test_wiki_live_absent_from_cdragon_resolves_conflict(self):
        availability = resolve_availability(
            augment_id="ARAM_WikiOnly",
            slug="wiki-only",
            cdragon_present=False,
            kiwi_present=False,
            wiki_row={"wikiDescription": "A current wiki row."},
            definition_placeholder=False,
            tombstone_removed=False,
        )

        self.assertEqual(availability["status"], "conflict")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "removed")
        self.assertEqual(availability["signals"]["wiki"]["status"], "live")

    def test_confirmed_live_preserves_corroboration_signals(self):
        availability = resolve_availability(
            augment_id="ARAM_Corroborated",
            slug="corroborated",
            cdragon_present=True,
            kiwi_present=True,
            wiki_row={"wikiDescription": "A current wiki row."},
            definition_placeholder=False,
            tombstone_removed=False,
            tencent_status="live",
        )

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertTrue(availability["signals"]["kiwi"]["present"])
        self.assertEqual(availability["signals"]["wiki"]["status"], "live")
        self.assertEqual(availability["signals"]["tencent"]["status"], "live")
        self.assertEqual(availability["signals"]["resolution"]["liveSources"], ["wiki", "tencent"])

    def test_derived_removed_lifecycle_is_not_tombstone_evidence_on_rerun(self):
        existing = {
            "patch": "26.12",
            "scraped_at": "old",
            "augments": [
                {
                    "slug": "legacy-only",
                    "name": "Legacy Only",
                    "rarity": "gold",
                    "win_rate": None,
                    "icon": "https://example.test/legacy.png",
                    "name_zh_CN": "legacy zh-CN",
                    "name_zh_TW": "legacy zh-TW",
                    "name_ja": "legacy ja",
                    "name_ko": "legacy ko",
                    "kit_tags": [],
                    "flags": {"system_breaker": False, "lifecycle": "removed"},
                    "availability": {
                        "status": "unverified_legacy",
                        "signals": {
                            "tombstone": {"removed": False},
                        },
                    },
                    "type": "standalone",
                }
            ],
        }

        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog={"generated_at": "2026-06-23T00:00:00+00:00", "augments": []},
            wiki_feed={"augments": {}},
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
        )

        row = output["augments"][0]
        self.assertEqual(row["availability"]["status"], "unverified_legacy")
        self.assertFalse(row["availability"]["signals"]["tombstone"]["removed"])
        self.assertEqual(row["flags"]["lifecycle"], "removed")

    def test_existing_cdragon_row_without_identity_mapping_stays_registry_backed_on_rerun(self):
        existing = {
            "patch": "26.12",
            "scraped_at": "old",
            "augments": [
                {
                    "augmentId": "ARAM_Earthwake",
                    "slug": "earthwake",
                    "name": "Earthwake",
                    "rarity": "prismatic",
                    "win_rate": None,
                    "icon": "https://example.test/earthwake.png",
                    "name_zh_CN": "earthwake zh-CN",
                    "name_zh_TW": "earthwake zh-TW",
                    "name_ja": "earthwake ja",
                    "name_ko": "earthwake ko",
                    "kit_tags": [],
                    "flags": {"system_breaker": False, "lifecycle": "active"},
                    "availability": {"status": "confirmed_live", "signals": {"tombstone": {"removed": False}}},
                    "type": "standalone",
                }
            ],
        }
        base_catalog = {
            "generated_at": "2026-06-23T00:00:00+00:00",
            "augments": [base_row("ARAM_Earthwake", "Earthwake")],
        }
        wiki_feed = {"augments": {"ARAM_Earthwake": {"wikiDescription": "A current wiki row."}}}

        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog=base_catalog,
            wiki_feed=wiki_feed,
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
        )

        row = output["augments"][0]
        self.assertEqual(row["augmentId"], "ARAM_Earthwake")
        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["flags"]["lifecycle"], "active")
        self.assertFalse(row.get("legacyCatalogRow", False))

    def test_stale_candidate_tombstone_does_not_block_current_cdragon_kiwi_live(self):
        existing = {
            "patch": "26.12",
            "scraped_at": "old",
            "augments": [
                {
                    "augmentId": "ARAM_OrbitalLaser_Active",
                    "slug": "orbitallaser",
                    "name": "Orbital Laser",
                    "rarity": "gold",
                    "win_rate": None,
                    "icon": "https://example.test/orbitallaser.png",
                    "name_zh_CN": "orbitallaser zh-CN",
                    "name_zh_TW": "orbitallaser zh-TW",
                    "name_ja": "orbitallaser ja",
                    "name_ko": "orbitallaser ko",
                    "kit_tags": [],
                    "flags": {"system_breaker": False, "lifecycle": "removed"},
                    "availability": {
                        "status": "candidate_registry_present",
                        "signals": {
                            "patch_notes": {"removed": False},
                            "tombstone": {"removed": True},
                        },
                    },
                    "type": "standalone",
                }
            ],
        }
        base = base_row("ARAM_OrbitalLaser_Active", "Orbital Laser")
        base["cdragon"]["kiwi"] = {
            "present": True,
            "keys": ["kiwi_aram_orbitallaser_active_name"],
            "tokens": ["orbitallaseractive"],
        }

        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog={"generated_at": "2026-06-23T00:00:00+00:00", "augments": [base]},
            wiki_feed={"augments": {}},
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
        )

        row = output["augments"][0]
        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["flags"]["lifecycle"], "active")
        self.assertFalse(row["availability"]["signals"]["tombstone"]["removed"])

    def test_removed_catalog_tombstone_stays_removed_without_current_live_evidence(self):
        existing = {
            "patch": "26.12",
            "scraped_at": "old",
            "augments": [
                {
                    "slug": "retired-augment",
                    "name": "Retired Augment",
                    "rarity": "gold",
                    "win_rate": None,
                    "icon": "https://example.test/retired.png",
                    "name_zh_CN": "retired zh-CN",
                    "name_zh_TW": "retired zh-TW",
                    "name_ja": "retired ja",
                    "name_ko": "retired ko",
                    "kit_tags": [],
                    "flags": {"system_breaker": False, "lifecycle": "removed"},
                    "availability": {
                        "status": "removed",
                        "signals": {
                            "patch_notes": {"removed": False},
                            "tombstone": {"removed": True},
                        },
                    },
                    "type": "standalone",
                }
            ],
        }

        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog={"generated_at": "2026-06-23T00:00:00+00:00", "augments": []},
            wiki_feed={"augments": {}},
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
        )

        row = output["augments"][0]
        self.assertEqual(row["availability"]["status"], "removed")
        self.assertEqual(row["flags"]["lifecycle"], "removed")
        self.assertTrue(row["availability"]["signals"]["tombstone"]["removed"])


class RemovalEventKeyTests(unittest.TestCase):
    """26.21 dry run: Poro Stampede's removal event carries the registry slug
    `poro-charge_-active`, the catalog row the display slug `poro-stampede`."""

    PATCH_EVENTS = {
        "events": [
            {"entity_type": "augment", "change_kind": "removed", "slug": "poro-charge_-active", "canonical_id": "PoroCharge_Active"},
            {"entity_type": "augment", "change_kind": "removed", "slug": "high-roller", "canonical_id": "ARAM_HighRoller"},
            {"entity_type": "augment", "change_kind": "text", "slug": "jeweled-gauntlet", "canonical_id": "ARAM_JeweledGauntlet"},
            {"entity_type": "item", "change_kind": "removed", "slug": "some-item", "canonical_id": "223069"},
        ]
    }

    def test_removal_keys_carry_slug_and_registry_id_for_augments_only(self):
        keys = removed_snapshot_event_slugs(self.PATCH_EVENTS)
        self.assertEqual(keys, {"poro-charge_-active", "PoroCharge_Active", "high-roller", "ARAM_HighRoller"})

    def test_row_with_display_slug_is_removed_through_its_registry_id(self):
        keys = removed_snapshot_event_slugs(self.PATCH_EVENTS)
        self.assertTrue(is_patch_removed("poro-stampede", "PoroCharge_Active", keys))
        self.assertTrue(is_patch_removed("high-roller", None, keys))
        self.assertFalse(is_patch_removed("jeweled-gauntlet", "ARAM_JeweledGauntlet", keys))
        self.assertFalse(is_patch_removed(None, None, keys))

    def test_assembled_catalog_removes_a_row_whose_slug_differs_from_the_event_slug(self):
        base = base_row("PoroCharge_Active", "Poro Stampede")
        base["cdragon"]["kiwi"] = {"present": True, "keys": ["kiwi_porocharge_name"], "tokens": ["porocharge"]}
        existing = {"augments": [{"augmentId": "PoroCharge_Active", "slug": "poro-stampede", "name": "Poro Stampede",
                                   "rarity": "prismatic", "flags": {"lifecycle": "active"},
                                   "availability": {"status": "confirmed_live", "signals": {"tombstone": {"removed": False}}}}]}
        identity_map = {"rows": [{"augmentId": "PoroCharge_Active", "slug": "poro-stampede", "name": "Poro Stampede", "lifecycle": "active"}]}
        wiki = {"augments": {"PoroCharge_Active": {"name": "Poro Stampede", "status": "live", "description": "Poros."}}}
        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog={"augments": [base]},
            wiki_feed=wiki,
            winrate_feed={"win_rates": {}},
            identity_map=identity_map,
            removed_slugs=removed_snapshot_event_slugs(self.PATCH_EVENTS),
        )
        row = next(r for r in output["augments"] if r["augmentId"] == "PoroCharge_Active")
        self.assertEqual(row["slug"], "poro-stampede")
        self.assertEqual(row["availability"]["status"], "removed")
        self.assertIn("cdragon_diff", row["availability"]["signals"]["resolution"]["removedSources"])
        self.assertEqual(row["flags"]["lifecycle"], "removed")


class PreferredIconUrlTests(unittest.TestCase):
    CDN = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/"

    def test_small_icon_wins_over_large_because_cdragon_dropped_large_files(self):
        # CommunityDragon serves backtobasics_small.png but 404s backtobasics_large.png
        # (the Arena row's iconLarge is stale), so the large path must never be preferred.
        icon = {
            "large": "assets/ux/cherry/augments/icons/backtobasics_large.png",
            "small": "assets/ux/cherry/augments/icons/backtobasics_small.png",
            "rosterSmall": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/BackToBasics_small.png",
        }
        self.assertEqual(
            preferred_icon_url(icon),
            self.CDN + "assets/ux/cherry/augments/icons/backtobasics_small.png",
        )

    def test_roster_small_is_the_fallback_when_arena_row_has_no_icon(self):
        icon = {
            "large": "",
            "small": "",
            "rosterSmall": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/UpgradeIE_small.png",
        }
        self.assertEqual(
            preferred_icon_url(icon),
            self.CDN + "assets/ux/kiwi/augments/icons/upgradeie_small.png",
        )

    def test_large_icon_is_used_only_when_nothing_else_exists(self):
        icon = {"large": "assets/ux/cherry/augments/icons/only_large.png"}
        self.assertEqual(
            preferred_icon_url(icon),
            self.CDN + "assets/ux/cherry/augments/icons/only_large.png",
        )


class AssembleCatalogTests(unittest.TestCase):
    def test_assembles_with_source_precedence_and_preserved_curated_fields(self):
        existing = {
            "patch": "26.12",
            "scraped_at": "old",
            "augments": [
                {
                    "slug": "adapt",
                    "name": "Old ADAPt",
                    "rarity": "prismatic",
                    "win_rate": 1.23,
                    "icon": "https://example.test/old.png",
                    "name_zh_CN": "old zh-CN",
                    "name_zh_TW": "old zh-TW",
                    "name_ja": "old ja",
                    "name_ko": "old ko",
                    "wikiDescription": "old wiki text",
                    "kit_tags": ["ability"],
                    "flags": {
                        "system_breaker": True,
                        "lifecycle": "active",
                        "availability_override": "bug_mechanism",
                        "availability_label": "BUG/MECHANISM",
                        "availability_source": "player-observed-live-game",
                        "availability_observed_at": "2026-06-20",
                    },
                    "type": "standalone",
                }
            ],
        }
        identity_map = {
            "mappings": [
                {
                    "augmentId": "ARAM_ADAPt",
                    "cdragon": {"name": "ADAPt", "slug": "adapt", "rarity": "silver"},
                    "sources": {
                        "internal_augments": [
                            {"slug": "adapt", "name": "Old ADAPt", "lifecycle": "active"}
                        ]
                    },
                }
            ]
        }
        base_catalog = {"generated_at": "2026-06-23T00:00:00+00:00", "augments": [base_row("ARAM_ADAPt", "ADAPt")]}
        wiki_feed = {
            "augments": {
                "ARAM_ADAPt": {
                    "wikiDescription": "Wiki display text.",
                    "wikiNotes": ["Wiki note."],
                    "wikiAvailabilityNotes": [],
                    "wikiFetchedAt": "2026-06-22T17:54:33+00:00",
                    "wikiRarity": "gold",
                }
            }
        }
        winrate_feed = {"win_rates": {"ARAM_ADAPt": 55.5}}

        output = assemble_catalog(
            existing_catalog=existing,
            base_catalog=base_catalog,
            wiki_feed=wiki_feed,
            winrate_feed=winrate_feed,
            identity_map=identity_map,
        )

        row = output["augments"][0]
        self.assertEqual(row["augmentId"], "ARAM_ADAPt")
        self.assertEqual(row["slug"], "adapt")
        self.assertEqual(row["name"], "ADAPt")
        self.assertEqual(row["rarity"], "gold")
        self.assertEqual(row["cdragonRarity"], "gold")
        self.assertTrue(row["icon"].startswith("https://raw.communitydragon.org/latest/plugins/"))
        self.assertEqual(row["effectText"]["tooltip"], "CDragon tooltip.")
        self.assertEqual(row["dataValues"], {"Amount": [1.0]})
        self.assertEqual(row["wikiDescription"], "Wiki display text.")
        self.assertEqual(row["wikiNotes"], ["Wiki note."])
        self.assertEqual(row["win_rate"], 55.5)
        self.assertEqual(row["kit_tags"], ["ability"])
        self.assertTrue(row["flags"]["system_breaker"])
        self.assertNotIn("availability_override", row["flags"])
        self.assertNotIn("availability_label", row["flags"])
        self.assertNotIn("availability_source", row["flags"])
        self.assertNotIn("availability_observed_at", row["flags"])
        self.assertEqual(row["type"], "standalone")
        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["flags"]["lifecycle"], "active")
        self.assertEqual(row["provenance"]["win_rate"], "arammayhem:augment-winrate-feed")
        self.assertEqual(row["provenance"]["wikiDescription"], "wiki:augment-wiki-feed")

    DUPLICATE_IDENTITY = {"mappings": [{
        "augmentId": "ARAM_RabbleRousing",
        "cdragon": {"name": "Rejuvenation", "slug": "rabble-rousing", "rarity": "gold"},
        "sources": {"internal_augments": [
            {"slug": "rabble-rousing", "name": "Rabble Rousing", "lifecycle": "active"},
            {"slug": "rejuvenation", "name": "Rejuvenation", "lifecycle": "active"},
        ]},
    }]}

    def _duplicate_catalog(self, existing_slugs):
        base = base_row("ARAM_RabbleRousing", "Rejuvenation")
        base["cdragon"]["kiwi"] = {"present": True, "keys": ["kiwi_rabblerousing_name"], "tokens": ["rabblerousing"]}
        names = {"rabble-rousing": "Rabble Rousing", "rejuvenation": "Rejuvenation"}
        existing = {"augments": [
            {"slug": slug, "name": names[slug], "rarity": "gold", "augmentId": "ARAM_RabbleRousing",
             "flags": {"lifecycle": "active"}, "availability": {"status": "confirmed_live"}}
            for slug in existing_slugs
        ]}
        return existing, {"augments": [base]}

    def test_a_second_row_for_one_augment_id_is_retired(self):
        # arammayhem calls ARAM_RabbleRousing "Rabble Rousing", CDragon "Rejuvenation": one augment, listed twice
        existing, base_catalog = self._duplicate_catalog(["rabble-rousing", "rejuvenation"])
        output = assemble_catalog(existing_catalog=existing, base_catalog=base_catalog, wiki_feed={"augments": {}},
                                  winrate_feed={"win_rates": {}}, identity_map=self.DUPLICATE_IDENTITY)
        rows = [r for r in output["augments"] if r.get("augmentId") == "ARAM_RabbleRousing"]
        self.assertEqual([r["slug"] for r in rows], ["rejuvenation"])
        self.assertEqual(rows[0]["availability"]["status"], "confirmed_live")
        self.assertEqual(output["counts"]["augments"], 1)
        again = assemble_catalog(existing_catalog=output, base_catalog=base_catalog, wiki_feed={"augments": {}},
                                 winrate_feed={"win_rates": {}}, identity_map=self.DUPLICATE_IDENTITY)
        self.assertEqual([r["slug"] for r in again["augments"]], ["rejuvenation"], "stable on the next run")

    def test_a_retired_duplicate_alone_does_not_hide_the_augment(self):
        existing, base_catalog = self._duplicate_catalog(["rabble-rousing"])
        output = assemble_catalog(existing_catalog=existing, base_catalog=base_catalog, wiki_feed={"augments": {}},
                                  winrate_feed={"win_rates": {}}, identity_map=self.DUPLICATE_IDENTITY)
        self.assertEqual([(r["slug"], r["availability"]["status"]) for r in output["augments"]],
                         [("rejuvenation", "confirmed_live")])

    def test_repaired_name_replaces_poisoned_prior_display_name(self):
        base = base_row("ARAM_SonicBoom", "Sonic Boom")
        old = {"name": "Buffing <healing>healing</healing> deals @Damage@ damage"}
        args = {
            "base": base,
            "slug": "sonic-boom",
            "wiki_row": None,
            "win_rate": None,
            "has_win_rate": False,
            "availability": {"status": "confirmed_live"},
        }
        repaired = build_cdragon_row(existing_row=old, **args)
        self.assertEqual(repaired["name"], "Sonic Boom")
        self.assertEqual(repaired["displayName"], "Sonic Boom")

        # A normal curated name should continue to survive a refresh.
        curated = build_cdragon_row(existing_row={"name": "Curated label"}, **args)
        self.assertEqual(curated["displayName"], "Curated label")

    def test_assembled_catalog_uses_meta_patch_when_provided(self):
        output = assemble_catalog(
            existing_catalog={"patch": "26.12", "scraped_at": "old", "augments": []},
            base_catalog={"generated_at": "2026-06-23T00:00:00+00:00", "augments": []},
            wiki_feed={"augments": {}},
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
            patch="26.13",
        )

        self.assertEqual(output["patch"], "26.13")


class DefaultTypeTests(unittest.TestCase):
    def test_a_new_ability_upgrade_starts_as_ability_and_everything_else_as_standalone(self):
        from assemble_augments import default_type
        self.assertEqual(default_type({"wikiDescription": "Modifies one of your champion's abilities to have ..."}), "ability")
        self.assertEqual(default_type({"wikiDescription": "Upgrades one of your champion's abilities, empowering ..."}), "ability")
        self.assertEqual(default_type({"wikiDescription": "Your ultimate ability now gains a recast ..."}), "standalone")
        self.assertEqual(default_type(None), "standalone")


class ProviderGamesStaleTombstoneTests(unittest.TestCase):
    """26.21: the catalog kept Pursuit of Power and Pat On The Back removed from a
    tombstone left by an earlier run, while the statistics provider counted over
    a million games with them on the patch being played (and a player was offered
    Pursuit of Power). Games on the current patch release such a tombstone."""

    def resolve(self, **overrides):
        args = dict(
            augment_id="SpecializedEmpowerment",
            slug="pursuit-of-power",
            cdragon_present=True,
            wiki_row={"wikiDescription": "A current wiki row."},
            definition_placeholder=False,
            tombstone_removed=True,
        )
        args.update(overrides)
        return resolve_availability(**args)

    def test_provider_games_release_a_stale_tombstone(self):
        availability = self.resolve(provider_games=1_618_425)

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertEqual(lifecycle_for_availability(availability["status"]), "active")
        self.assertEqual(
            availability["signals"]["provider"], {"games": 1_618_425, "releasedTombstone": True}
        )
        self.assertEqual(availability["signals"]["resolution"]["liveSources"], ["wiki", "provider"])

    def test_without_provider_games_the_tombstone_stands(self):
        availability = self.resolve()

        self.assertEqual(availability["status"], "removed")
        self.assertNotIn("provider", availability["signals"])

    def test_an_official_removal_beats_provider_games(self):
        availability = self.resolve(tencent_status="removed", provider_games=5_000)

        self.assertEqual(availability["status"], "removed")
        self.assertNotIn("provider", availability["signals"])

    def test_a_patch_removal_beats_provider_games(self):
        availability = self.resolve(patch_removed=True, provider_games=5_000)

        self.assertEqual(availability["status"], "removed")
        self.assertNotIn("provider", availability["signals"])

    def test_provider_games_alone_do_not_make_a_row_live(self):
        availability = self.resolve(tombstone_removed=False, wiki_row=None, provider_games=5_000)

        self.assertEqual(availability["status"], "candidate_registry_present")
        self.assertNotIn("provider", availability["signals"])


class ProviderGamesStaleWikiDisableTests(unittest.TestCase):
    """26.22: nine augments (Tooth Fairy, Hellbent, ...) sat in kiwi.bin's pool
    with no Enabled flag while Riot kept them off server-side; the wiki's
    "currently disabled" note was the only source saying so. When Riot turns
    them back on no file changes, so games on the patch being played are what
    tells us, and they must outrank a note the wiki has not caught up on."""

    DISABLED_WIKI_ROW = {
        "wikiDescription": "A wiki row.",
        "wikiAvailabilityNotes": ["This augment is currently disabled."],
    }

    def resolve(self, **overrides):
        args = dict(
            augment_id="BurstingTeeth",
            slug="tooth-fairy",
            cdragon_present=True,
            kiwi_present=True,
            wiki_row=self.DISABLED_WIKI_ROW,
            definition_placeholder=False,
            tombstone_removed=False,
        )
        args.update(overrides)
        return resolve_availability(**args)

    def test_a_wiki_only_disable_stands_without_games(self):
        availability = self.resolve()

        self.assertEqual(availability["status"], "disabled")
        self.assertNotIn("provider", availability["signals"])

    def test_games_on_the_played_patch_release_a_wiki_only_disable(self):
        availability = self.resolve(provider_games=412_000)

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertEqual(
            availability["signals"]["provider"], {"games": 412_000, "releasedWikiDisable": True}
        )
        self.assertEqual(availability["signals"]["wiki"]["status"], "disabled")
        self.assertEqual(availability["signals"]["resolution"]["disabledSources"], [])

    def test_an_official_disable_beats_provider_games(self):
        availability = self.resolve(tencent_status="disabled", provider_games=412_000)

        self.assertEqual(availability["status"], "disabled")
        self.assertNotIn("provider", availability["signals"])

    def test_an_official_removal_beats_provider_games(self):
        availability = self.resolve(tencent_status="removed", provider_games=412_000)

        self.assertNotEqual(availability["status"], "confirmed_live")
        self.assertNotIn("provider", availability["signals"])

    def assemble(
        self,
        *,
        existing=None,
        stats_patch="26.21",
        games=1_618_425,
        structural="26.21",
        augment_id="SpecializedEmpowerment",
        slug="pursuit-of-power",
        name="Pursuit of Power",
    ):
        base = base_row(augment_id, name)
        existing = existing or {
            "augments": [
                {
                    "augmentId": augment_id,
                    "slug": slug,
                    "name": name,
                    "rarity": "gold",
                    "flags": {"system_breaker": False, "lifecycle": "removed"},
                    "availability": {"status": "removed", "signals": {"tombstone": {"removed": True}}},
                    "type": "ability",
                }
            ]
        }
        return assemble_catalog(
            existing_catalog=existing,
            base_catalog={"generated_at": "2026-10-24T00:00:00+00:00", "augments": [base]},
            wiki_feed={"augments": {augment_id: {"wikiDescription": "A quest."}}},
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
            structural_patch=structural,
            stats_feed={"patch": stats_patch, "rows": [{"augmentId": augment_id, "games": games}]},
        )

    def test_assembled_row_goes_live_and_stays_live_on_the_next_run(self):
        output = self.assemble()
        row = output["augments"][0]

        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["flags"]["lifecycle"], "active")
        self.assertEqual(output["counts"]["availability"]["confirmed_live"], 1)

        # The release clears the latch: the next run no longer sees a tombstone,
        # even once the provider's games stop counting.
        again = self.assemble(existing=output, games=0)["augments"][0]
        self.assertEqual(again["availability"]["status"], "confirmed_live")
        self.assertFalse(again["availability"]["signals"]["tombstone"]["removed"])

    def test_statistics_one_patch_behind_release_nothing(self):
        # While the provider lags, augments Riot just removed still have games.
        row = self.assemble(stats_patch="26.20")["augments"][0]
        self.assertEqual(row["availability"]["status"], "removed")

    def test_a_handful_of_games_release_nothing(self):
        row = self.assemble(games=999)["augments"][0]
        self.assertEqual(row["availability"]["status"], "removed")

    def test_without_a_structural_patch_nothing_is_released(self):
        row = self.assemble(structural=None)["augments"][0]
        self.assertEqual(row["availability"]["status"], "removed")

    def test_a_curated_removal_tombstone_is_not_released(self):
        # An entry of the tombstone table is a removal on purpose, not a latch:
        # provider games do not release it.
        with mock.patch.dict(REMOVED_TOMBSTONES, {"pursuit-of-power": {"slug": "pursuit-of-power"}}):
            row = self.assemble()["augments"][0]
        self.assertEqual(row["availability"]["status"], "removed")
        self.assertNotIn("provider", row["availability"]["signals"])

    def test_the_sword_upgrade_is_not_pinned_removed(self):
        # Its only removal was a June player report about the sword item, never a Riot notice. On 26.21 the
        # game files, the wiki and 70,540 provider games all carry it, so the latch releases like any other.
        self.assertNotIn("upgrade-sword-of-blossoming-dawn", REMOVED_TOMBSTONES)
        row = self.assemble(
            augment_id="Upgrade_SwordOfBlossom",
            slug="upgrade-sword-of-blossoming-dawn",
            name="Upgrade Sword of Blossoming Dawn",
            games=70_540,
        )["augments"][0]
        self.assertEqual(row["availability"]["status"], "confirmed_live")
        self.assertEqual(row["availability"]["signals"]["provider"], {"games": 70_540, "releasedTombstone": True})


class KiwiPoolUnplayedTests(unittest.TestCase):
    """26.23: 25 augments (Shark Tempest, Orbital Laser, the ten 26.18 additions
    Riot never listed, ...) kept a registry entry and a Mayhem name key while
    kiwi.bin's AugmentList no longer offered them (Snap Back: listed with
    Enabled false), and the provider's 26.23 statistics had no game with any of
    them. A name key says the augment exists, not that the mode offers it, so
    they stayed live in champion pool counts and the overlay's pool. Riot's list
    not offering it plus no real play on the patch being played is "disabled";
    never "removed", which is Riot's to announce."""

    LIVE_WIKI_ROW = {"wikiDescription": "A wiki row.", "wikiAvailabilityNotes": []}

    def resolve(self, **overrides):
        args = dict(
            augment_id="ARAM_OrbitalLaser_Active",
            slug="orbitallaser",
            cdragon_present=True,
            kiwi_present=True,
            kiwi_keys=["kiwi_aram_orbitallaser_active_name"],
            wiki_row=None,
            definition_placeholder=False,
            tombstone_removed=False,
            kiwi_pool=False,
            provider_unplayed=True,
        )
        args.update(overrides)
        return resolve_availability(**args)

    def test_unlisted_and_unplayed_is_disabled_never_removed(self):
        availability = self.resolve()

        self.assertEqual(availability["status"], "disabled")
        self.assertEqual(availability["signals"]["resolution"]["disabledSources"], ["kiwi_pool"])
        self.assertEqual(availability["signals"]["resolution"]["removedSources"], [])
        self.assertIs(availability["signals"]["kiwi"]["pool"], False)
        self.assertFalse(availability["signals"]["tombstone"]["removed"])

    def test_a_wiki_or_tencent_live_row_does_not_keep_it_offerable(self):
        # Six of the 25 (Yowch, My Coins!; Shark Tempest; ...) still had one.
        availability = self.resolve(wiki_row=self.LIVE_WIKI_ROW, tencent_status="live")

        self.assertEqual(availability["status"], "disabled")

    def test_real_play_keeps_an_unlisted_augment_live(self):
        availability = self.resolve(provider_unplayed=False)

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertEqual(availability["signals"]["resolution"]["disabledSources"], [])

    def test_an_unreadable_pool_list_changes_nothing(self):
        availability = self.resolve(kiwi_pool=None)

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertNotIn("pool", availability["signals"]["kiwi"])

    def test_a_listed_augment_nobody_played_stays_live(self):
        # Reload on 26.23: Riot's list offers it, no game has it. Reported, not demoted.
        availability = self.resolve(kiwi_pool=True)

        self.assertEqual(availability["status"], "confirmed_live")
        self.assertIs(availability["signals"]["kiwi"]["pool"], True)

    def test_a_removal_stays_a_removal(self):
        for removal in ({"release_removed": True}, {"tencent_status": "removed"}, {"tombstone_removed": True}):
            with self.subTest(removal=removal):
                availability = self.resolve(**removal)
                self.assertEqual(availability["status"], "removed")
                self.assertNotIn("kiwi_pool", availability["signals"]["resolution"]["disabledSources"])

    def test_a_row_that_was_never_live_is_not_called_disabled(self):
        availability = self.resolve(kiwi_present=False)

        self.assertEqual(availability["status"], "candidate_registry_present")

    def test_observed_play_against_the_list_is_a_conflict(self):
        availability = self.resolve(telemetry_status="observed_live")

        self.assertEqual(availability["status"], "conflict")

    def assemble(self, *, existing=None, pool=False, stats_patch="26.23", rows=None, structural="26.23"):
        base = base_row("ARAM_OrbitalLaser_Active", "Orbital Laser")
        base["cdragon"]["kiwi"] = {
            "present": True,
            "tokens": ["orbitallaseractive"],
            "keys": ["kiwi_aram_orbitallaser_active_name"],
            "kinds": ["name"],
            "pool": pool,
        }
        return assemble_catalog(
            existing_catalog=existing or {"augments": []},
            base_catalog={"generated_at": "2026-11-30T03:04:46+00:00", "augments": [base]},
            wiki_feed={"augments": {}},
            winrate_feed={"win_rates": {}},
            identity_map={"mappings": []},
            structural_patch=structural,
            stats_feed={
                "patch": stats_patch,
                "rows": [{"augmentId": "ARAM_WindspeakersBlessing", "games": 417_759}] if rows is None else rows,
            },
        )

    def test_assembled_row_is_disabled_with_the_non_live_lifecycle(self):
        output = self.assemble()
        row = output["augments"][0]

        self.assertEqual(row["availability"]["status"], "disabled")
        self.assertEqual(row["flags"]["lifecycle"], "removed")
        self.assertEqual(output["counts"]["availability"]["disabled"], 1)
        self.assertEqual(output["counts"]["availability"]["removed"], 0)

    def test_statistics_a_patch_behind_disable_nothing(self):
        # Release day: the provider has not counted the new patch, so its silence says nothing.
        row = self.assemble(stats_patch="26.22")["augments"][0]
        self.assertEqual(row["availability"]["status"], "confirmed_live")

    def test_a_feed_with_no_rows_disables_nothing(self):
        row = self.assemble(rows=[])["augments"][0]
        self.assertEqual(row["availability"]["status"], "confirmed_live")

    def test_without_a_structural_patch_nothing_is_disabled(self):
        row = self.assemble(structural=None)["augments"][0]
        self.assertEqual(row["availability"]["status"], "confirmed_live")

    def test_real_games_on_the_played_patch_keep_it_live(self):
        row = self.assemble(
            rows=[{"augmentId": "ARAM_OrbitalLaser_Active", "games": 52_000}],
        )["augments"][0]
        self.assertEqual(row["availability"]["status"], "confirmed_live")

    def test_a_handful_of_games_do_not_count_as_play(self):
        row = self.assemble(
            rows=[
                {"augmentId": "ARAM_WindspeakersBlessing", "games": 417_759},
                {"augmentId": "ARAM_OrbitalLaser_Active", "games": 999},
            ],
        )["augments"][0]
        self.assertEqual(row["availability"]["status"], "disabled")

    def test_it_returns_when_riot_lists_it_again(self):
        # No latch: the disable holds only while its two sources say so.
        disabled = self.assemble()
        self.assertEqual(disabled["augments"][0]["availability"]["status"], "disabled")

        again = self.assemble(existing=disabled, pool=True)["augments"][0]
        self.assertEqual(again["availability"]["status"], "confirmed_live")
        self.assertEqual(again["flags"]["lifecycle"], "active")

        played = self.assemble(
            existing=disabled,
            rows=[{"augmentId": "ARAM_OrbitalLaser_Active", "games": 52_000}],
        )["augments"][0]
        self.assertEqual(played["availability"]["status"], "confirmed_live")


if __name__ == "__main__":
    unittest.main()
