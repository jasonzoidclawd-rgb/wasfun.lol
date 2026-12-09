#!/usr/bin/env python3
"""Contract tests for the source-versioned CDragon patch event engine."""

from __future__ import annotations

import copy
import json
import tempfile
import unittest
from pathlib import Path

from cdragon_entity_adapters import (
    AdapterError,
    extract_base_stats_from_bin,
    augment_numbers,
    normalize_augment_entities,
    normalize_champion_entities,
    normalize_item_entities,
)
from cdragon_snapshot_diff import (
    SnapshotValidationError,
    advance_preview_lifecycle,
    atomic_write_many,
    build_public_preview_projection,
    build_snapshot,
    compare_snapshots,
    snapshot_filename,
    validate_snapshot,
)


def entity(entity_id: str, slug: str, **fields: object) -> dict:
    return {
        "id": entity_id,
        "slug": slug,
        "names": {"en": slug.replace("-", " ").title()},
        "fields": fields,
    }


def snapshot(
    entity_type: str,
    branch: str,
    version: str,
    rows: list[dict],
) -> dict:
    return build_snapshot(
        entity_type=entity_type,
        branch=branch,
        source_version=version,
        source_patch_label=("26.13" if branch == "latest" else f"pbe-cycle-{version}"),
        observed_at="2026-07-11T00:00:00Z",
        entities=rows,
    )


class CDragonSnapshotDiffTests(unittest.TestCase):
    def test_snapshot_paths_are_lane_and_entity_isolated(self):
        self.assertEqual(
            snapshot_filename("augment", "latest"),
            "cdragon-augment-latest.json",
        )
        self.assertEqual(
            snapshot_filename("champion", "pbe"),
            "cdragon-champion-pbe.json",
        )
        self.assertNotEqual(
            snapshot_filename("item", "latest"),
            snapshot_filename("item", "pbe"),
        )

    def test_augment_addition_removal_and_rarity_change_are_structured(self):
        before = snapshot(
            "augment",
            "latest",
            "16.13.1",
            [entity("A", "arcane-comet", rarity="gold", tooltip="Old")],
        )
        after = snapshot(
            "augment",
            "latest",
            "16.13.2",
            [
                entity("A", "arcane-comet", rarity="prismatic", tooltip="Old"),
                entity("B", "new-augment", rarity="silver", tooltip="New"),
            ],
        )

        events = compare_snapshots(before, after, detected_at="2026-07-11T01:00:00Z")

        self.assertEqual(
            [(event["slug"], event["change_kind"]) for event in events],
            [("arcane-comet", "rarity"), ("new-augment", "added")],
        )
        self.assertEqual(events[0]["fields_changed"], ["rarity"])
        self.assertEqual(events[0]["branch"], "latest")
        self.assertEqual(events[0]["lane"], "live")
        self.assertEqual(events[0]["comparison"]["base_version"], "16.13.1")

    def test_an_augment_riot_only_re_keyed_is_not_announced_as_new(self):
        # 26.24: Echo Cast's id went Ability_SelfAOE_DoubleCast -> EchoCast,
        # same name, rarity and numbers. Not a removal plus a new augment.
        def echo(entity_id: str, delay: float = 0.25) -> dict:
            row = entity(entity_id, "echo-cast", rarity="prismatic", tooltip="Clone", values={"DelayTime": delay})
            row["names"] = {"en": "Echo Cast"}
            return row

        before = snapshot("augment", "latest", "16.23.1", [echo("Ability_SelfAOE_DoubleCast")])
        same = snapshot("augment", "latest", "16.24.1", [echo("EchoCast")])
        self.assertEqual(compare_snapshots(before, same, detected_at="2026-12-09T00:00:00Z"), [])

        tuned = snapshot("augment", "latest", "16.24.1", [echo("EchoCast", delay=0.5)])
        events = compare_snapshots(before, tuned, detected_at="2026-12-09T00:00:00Z")
        self.assertEqual([(e["canonical_id"], e["change_kind"], e.get("previous_id")) for e in events],
                         [("EchoCast", "numeric", "Ability_SelfAOE_DoubleCast")])

        # Two added rows sharing the name: ambiguous, so it stays add + remove.
        other = echo("EchoCast2")
        twins = snapshot("augment", "latest", "16.24.1", [echo("EchoCast"), other])
        kinds = sorted(e["change_kind"] for e in compare_snapshots(before, twins, detected_at="2026-12-09T00:00:00Z"))
        self.assertEqual(kinds, ["added", "added", "removed"])

    def test_champion_addition_removal_and_numeric_ability_change(self):
        before = snapshot(
            "champion",
            "latest",
            "16.13.1",
            [entity("63", "brand", abilities={"Q": {"cooldown": [8, 7, 6]}})],
        )
        after = snapshot(
            "champion",
            "latest",
            "16.13.2",
            [
                entity("63", "brand", abilities={"Q": {"cooldown": [7, 6, 5]}}),
                entity("22", "ashe", base_stats={"health": 640}),
            ],
        )

        events = compare_snapshots(before, after, detected_at="2026-07-11T01:00:00Z")

        self.assertEqual(
            [(event["slug"], event["change_kind"]) for event in events],
            [("ashe", "added"), ("brand", "numeric")],
        )
        self.assertEqual(events[1]["fields_changed"], ["abilities.Q.cooldown"])

    def test_item_addition_removal_and_field_change(self):
        before = snapshot(
            "item",
            "latest",
            "16.13.1",
            [
                entity("1001", "boots", cost=300, stats={"moveSpeed": 25}),
                entity("2003", "potion", cost=50),
            ],
        )
        after = snapshot(
            "item",
            "latest",
            "16.13.2",
            [
                entity("1001", "boots", cost=350, stats={"moveSpeed": 25}),
                entity("3006", "berserkers-greaves", cost=1100),
            ],
        )

        events = compare_snapshots(before, after, detected_at="2026-07-11T01:00:00Z")

        self.assertEqual(
            [(event["slug"], event["change_kind"]) for event in events],
            [
                ("berserkers-greaves", "added"),
                ("boots", "numeric"),
                ("potion", "removed"),
            ],
        )

    def test_same_patch_live_diff_is_an_undocumented_hotfix(self):
        before = snapshot("augment", "latest", "16.13.1", [entity("A", "arcane-comet", tooltip="10")])
        after = snapshot("augment", "latest", "16.13.2", [entity("A", "arcane-comet", tooltip="12")])

        event = compare_snapshots(before, after, detected_at="2026-07-11T01:00:00Z")[0]

        self.assertTrue(event["is_hotfix"])
        self.assertEqual(event["source_patch_label"], "26.13")

    def test_patch_day_diff_across_client_versions_is_not_a_hotfix(self):
        # Riot ships a new patch as a new client major.minor; both snapshots can
        # already carry the new patch label (the label is relabelled at release).
        before = snapshot("augment", "latest", "16.20.1", [entity("A", "arcane-comet", tooltip="10")])
        after = snapshot("augment", "latest", "16.21.1", [entity("A", "arcane-comet", tooltip="12")])

        event = compare_snapshots(before, after, detected_at="2026-10-20T12:00:00Z")[0]

        self.assertEqual(before["source_patch_label"], after["source_patch_label"])
        self.assertFalse(event["is_hotfix"])

    def test_hotfix_needs_the_same_client_major_minor(self):
        for old, new, expected in [
            ("16.13.1", "16.13.2", True),
            ("16.13", "16.13.1", True),
            ("16.13.2", "16.14.1", False),
            ("16.21.9", "17.1.1", False),
        ]:
            with self.subTest(old=old, new=new):
                before = snapshot("augment", "latest", old, [entity("A", "arcane-comet", tooltip="10")])
                after = snapshot("augment", "latest", new, [entity("A", "arcane-comet", tooltip="12")])
                event = compare_snapshots(before, after, detected_at="2026-10-20T12:00:00Z")[0]
                self.assertEqual(event["is_hotfix"], expected)

    def test_comparison_is_stable_and_idempotent(self):
        before = snapshot("item", "latest", "16.13.1", [entity("2", "zeta", cost=2), entity("1", "alpha", cost=1)])
        after = snapshot("item", "latest", "16.13.2", [entity("3", "beta", cost=3), entity("1", "alpha", cost=2)])

        first = compare_snapshots(before, after, detected_at="2026-07-11T01:00:00Z")
        second = compare_snapshots(before, after, detected_at="2026-07-11T01:00:00Z")

        self.assertEqual(json.dumps(first, sort_keys=True), json.dumps(second, sort_keys=True))
        self.assertEqual([event["slug"] for event in first], ["alpha", "beta", "zeta"])

    def test_duplicate_ids_malformed_snapshots_and_coverage_loss_fail_closed(self):
        duplicate = snapshot("item", "latest", "16.13.2", [entity("1", "one")])
        duplicate["entities"].append(entity("1", "duplicate"))
        with self.assertRaisesRegex(SnapshotValidationError, "duplicate canonical id"):
            validate_snapshot(duplicate)

        malformed = {"branch": "latest", "entities": []}
        with self.assertRaisesRegex(SnapshotValidationError, "missing"):
            validate_snapshot(malformed)

        previous = snapshot("item", "latest", "16.13.1", [entity(str(i), f"item-{i}") for i in range(10)])
        reduced = snapshot("item", "latest", "16.13.2", [entity("1", "item-1")])
        with self.assertRaisesRegex(SnapshotValidationError, "coverage loss"):
            validate_snapshot(reduced, previous=previous)

        unsupported_schema = snapshot("item", "latest", "16.13.2", [entity("1", "one")])
        unsupported_schema["schema_version"] = 2
        with self.assertRaisesRegex(SnapshotValidationError, "schema_version"):
            validate_snapshot(unsupported_schema)

        regressed_and_truncated = snapshot("item", "pbe", "16.13.1", [entity("1", "one")])
        previous_pbe = snapshot(
            "item",
            "pbe",
            "16.13.9",
            [entity(str(i), f"item-{i}") for i in range(10)],
        )
        with self.assertRaisesRegex(SnapshotValidationError, "version regression"):
            validate_snapshot(regressed_and_truncated, previous=previous_pbe)

    def test_pbe_version_regression_fails_without_touching_latest(self):
        previous = snapshot("champion", "pbe", "16.14.5", [entity("1", "one")])
        regressed = snapshot("champion", "pbe", "16.14.4", [entity("1", "one")])

        with self.assertRaisesRegex(SnapshotValidationError, "version regression"):
            validate_snapshot(regressed, previous=previous)

    def test_preview_lands_once_without_cross_lane_duplication(self):
        pbe_before = snapshot("champion", "pbe", "16.14.1", [entity("63", "brand", cost=50)])
        pbe_after = snapshot("champion", "pbe", "16.14.2", [entity("63", "brand", cost=40)])
        preview_event = compare_snapshots(pbe_before, pbe_after, detected_at="2026-07-11T01:00:00Z")[0]
        live_before = snapshot("champion", "latest", "16.13.9", [entity("63", "brand", cost=50)])
        live_after = snapshot("champion", "latest", "16.14.1", [entity("63", "brand", cost=40)])
        live_event = compare_snapshots(live_before, live_after, detected_at="2026-07-12T01:00:00Z")[0]

        archive = advance_preview_lifecycle(
            previous_archive=None,
            preview_events=[preview_event],
            latest_events=[],
            current_cycle="pbe-cycle-16.14.2",
            observed_at="2026-07-11T01:00:00Z",
        )
        landed = advance_preview_lifecycle(
            previous_archive=archive,
            preview_events=[preview_event],
            latest_events=[live_event],
            current_cycle="pbe-cycle-16.14.2",
            observed_at="2026-07-12T01:00:00Z",
        )

        self.assertEqual(len(landed["events"]), 1)
        self.assertTrue(landed["events"][0]["landed"])
        self.assertEqual(landed["events"][0]["lifecycle"], "landed")
        projection = build_public_preview_projection(landed)
        self.assertEqual(projection["events"], [])

    def test_preview_ages_out_only_across_cycles_and_repeated_polls_do_not_duplicate(self):
        event = compare_snapshots(
            snapshot("item", "pbe", "16.14.1", [entity("1", "boots", cost=300)]),
            snapshot("item", "pbe", "16.14.2", [entity("1", "boots", cost=350)]),
            detected_at="2026-07-11T01:00:00Z",
        )[0]
        archive = advance_preview_lifecycle(None, [event], [], "pbe-cycle-16.14.2", "2026-07-11T01:00:00Z")
        again = advance_preview_lifecycle(archive, [event], [], "pbe-cycle-16.14.2", "2026-07-11T02:00:00Z")
        self.assertEqual(len(again["events"]), 1)
        self.assertEqual(again["events"][0]["observed_cycles"], 1)

        aged = advance_preview_lifecycle(again, [], [], "pbe-cycle-16.15.1", "2026-07-18T00:00:00Z", max_open_cycles=1)
        self.assertEqual(aged["events"][0]["lifecycle"], "aged_out")

    def test_preview_landing_requires_the_canonical_id(self):
        preview_event = {
            "entity_type": "item",
            "canonical_id": "1001",
            "slug": "shared-slug",
            "change_kind": "numeric",
            "fields_changed": ["cost"],
            "before": {"cost": 300},
            "after": {"cost": 350},
            "branch": "pbe",
            "lane": "preview",
            "detected_at": "2026-07-11T00:00:00Z",
            "source_patch_label": "pbe-cycle-16.14.2",
            "landed": False,
        }
        wrong_entity = {**preview_event, "canonical_id": "2003", "branch": "latest", "lane": "live"}

        archive = advance_preview_lifecycle(
            None,
            [preview_event],
            [wrong_entity],
            "pbe-cycle-16.14.2",
            "2026-07-11T00:00:00Z",
        )

        self.assertFalse(archive["events"][0]["landed"])

    def test_public_preview_contains_only_the_current_open_cycle(self):
        archive = {
            "schema_version": 1,
            "branch": "pbe",
            "lane": "preview",
            "source_patch_label": "pbe-cycle-16.14.2",
            "observed_at": "2026-07-11T01:00:00Z",
            "status": "fresh",
            "events": [
                {
                    "entity_type": "item",
                    "canonical_id": "1",
                    "slug": "old-cycle",
                    "change_kind": "numeric",
                    "fields_changed": ["cost"],
                    "before": {"cost": 300},
                    "after": {"cost": 350},
                    "source_patch_label": "pbe-cycle-16.14.1",
                    "lifecycle": "upcoming",
                    "landed": False,
                },
                {
                    "entity_type": "item",
                    "canonical_id": "2",
                    "slug": "current-cycle",
                    "change_kind": "numeric",
                    "fields_changed": ["cost"],
                    "before": {"cost": 300},
                    "after": {"cost": 350},
                    "source_patch_label": "pbe-cycle-16.14.2",
                    "lifecycle": "upcoming",
                    "landed": False,
                },
            ],
        }

        projection = build_public_preview_projection(archive)

        self.assertEqual([event["slug"] for event in projection["events"]], ["current-cycle"])

    def test_public_projection_is_current_open_cycle_only(self):
        archive = {
            "schema_version": 1,
            "branch": "pbe",
            "source_patch_label": "pbe-cycle-16.14.2",
            "observed_at": "2026-07-11T01:00:00Z",
            "events": [
                {"entity_type": "item", "slug": "active", "landed": False, "lifecycle": "upcoming", "source_patch_label": "pbe-cycle-16.14.2", "before": {}, "after": {}},
                {"entity_type": "item", "slug": "landed", "landed": True, "lifecycle": "landed", "source_patch_label": "pbe-cycle-16.14.2", "before": {}, "after": {}},
                {"entity_type": "item", "slug": "old", "landed": False, "lifecycle": "aged_out", "source_patch_label": "pbe-cycle-16.14.1", "before": {}, "after": {}},
            ],
            "history": [{"private": True}],
        }

        projection = build_public_preview_projection(archive)

        self.assertEqual([event["slug"] for event in projection["events"]], ["active"])
        self.assertNotIn("history", projection)
        self.assertNotIn("private", json.dumps(projection))

    def test_pool_membership_and_the_enabled_flag_are_compared(self):
        # 26.23 PBE: Riot deleted three rows from kiwi.bin; an Enabled flag can also flip
        # (Sneakerhead carries "Enabled": false). Neither touches name, rarity or tooltip.
        def kiwi_bin(*, sneakerhead_enabled, with_shark=True):
            rows = {
                "Augments/Sneakerhead": {"__type": "AugmentData", "AugmentNameId": "Quest_Sneakerhead",
                                         **({} if sneakerhead_enabled else {"Enabled": False})},
                "Augments/Plain": {"__type": "AugmentData", "AugmentNameId": "Plain"},
            }
            if with_shark:
                rows["Augments/SharkTempest"] = {"__type": "AugmentData", "AugmentNameId": "SharkTempest"}
            return {**rows, "{51c6c2b4}": {"AugmentList": sorted(rows)}}

        def rows(kiwi):
            return normalize_augment_entities(
                [{"nameId": name, "slug": name.lower(), "name": name, "rarity": "gold", "tooltip": "same"}
                 for name in ("Quest_Sneakerhead", "Plain", "SharkTempest")],
                augment_numbers(kiwi) if kiwi else None,
                pool_read=bool(kiwi),
            )

        live = kiwi_bin(sneakerhead_enabled=False)
        self.assertEqual(augment_numbers(live)["Quest_Sneakerhead"], {"pool": {"listed": True, "enabled": False}})
        old = snapshot("augment", "latest", "16.22.1", rows(live))
        new = snapshot("augment", "latest", "16.23.1", rows(kiwi_bin(sneakerhead_enabled=True, with_shark=False)))
        events = {event["canonical_id"]: event for event in compare_snapshots(
            old, new, detected_at="2026-11-19T00:00:00Z",
        )}
        self.assertEqual(sorted(events), ["Quest_Sneakerhead", "SharkTempest"])
        self.assertEqual(events["Quest_Sneakerhead"]["before"], {"pool.enabled": False})
        self.assertEqual(events["Quest_Sneakerhead"]["after"], {"pool.enabled": True})
        self.assertEqual(events["SharkTempest"]["before"], {"pool.enabled": True, "pool.listed": True})
        self.assertEqual(events["SharkTempest"]["after"], {"pool.enabled": None, "pool.listed": False})

        # a snapshot written before the group existed is not "everything left the pool"
        legacy = snapshot("augment", "latest", "16.22.0", rows(None))
        self.assertEqual(compare_snapshots(legacy, old, detected_at="2026-11-12T00:00:00Z"), [])

    def test_a_number_only_augment_change_is_a_numeric_event(self):
        # 26.22: Weapon of Destiny's penetration values dropped while its tooltip
        # stayed word for word the same, so the tooltip diff saw nothing.
        def kiwi_bin(pen_flat, pen_percent, calc_end=200.0):
            spell = "Maps/ModeSpecificData/Augments/WeaponOfDestiny/Augment_WeaponOfDestiny"
            extra = "Maps/ModeSpecificData/Augments/WeaponOfDestiny/Augment_WeaponOfDestiny_Stacks"
            return {
                "Maps/ModeSpecificData/Augments/WeaponOfDestiny": {
                    "__type": "AugmentData", "AugmentNameId": "WeaponOfDestiny",
                    "RootSpell": spell, "AdditionalSpells": [extra],
                },
                spell: {"__type": "SpellObject", "mSpell": {
                    "DataValues": [
                        {"name": "GoldValue", "values": [200.0] * 7},
                        {"name": "UpgradeArmorPenFlat", "values": [pen_flat] * 7},
                        # float32 noise, as CommunityDragon prints it
                        {"name": "UpgradeArmorPenPercent", "values": [pen_percent] * 7},
                        {"name": "PerRank", "values": [20.0, 45.0, 70.0, 95.0, 120.0, 145.0, 170.0]},
                        {"name": "NoValues"},
                    ],
                    # Arena's numbers; never Mayhem's
                    "DataValuesModeOverride": {"cherry": [{"name": "GoldValue", "values": [999.0] * 7}]},
                    # 26.22 BEES: 75-200 became 75-140 inside the formula, no DataValue behind it
                    "mSpellCalculations": {"Calc_Damage": {
                        "__type": "{e9a3c91d}", "mDisplayAsPercent": True, "mPrecision": 1,
                        "mFormulaParts": [
                            {"mStartValue": 75.0, "mEndValue": calc_end,
                             "__type": "ByCharLevelInterpolationCalculationPart"},
                            {"mStat": 2, "mCoefficient": 0.30000001192092896,
                             "__type": "StatByCoefficientCalculationPart"},
                            {"mDataValue": "GoldValue", "__type": "NamedDataValueCalculationPart"},
                        ],
                        "mRangedMultiplier": {"mNumber": 0.5, "__type": "NumberCalculationPart"},
                    }},
                }},
                extra: {"__type": "SpellObject", "ObjectName": "Augment_WeaponOfDestiny_Stacks", "mSpell": {
                    "DataValues": [
                        {"name": "GoldValue", "values": [1.0] * 7},  # the root spell's name wins
                        {"name": "MaxStacks", "values": [5.0] * 7},
                    ],
                    "mSpellCalculations": {"{7a4416b1}": {"mFormulaParts": [{"mNumber": 0.5}]}},
                }},
            }

        def rows(values):
            return normalize_augment_entities(
                [{"nameId": "WeaponOfDestiny", "slug": "weapon-of-destiny", "name": "Weapon of Destiny",
                  "rarity": "gold", "tooltip": "same words"}],
                values,
            )

        before_numbers = augment_numbers(kiwi_bin(35.0, 0.25))
        after_numbers = augment_numbers(kiwi_bin(20.0, 0.15000000596046448, calc_end=140.0))
        self.assertEqual(after_numbers["WeaponOfDestiny"], {
            "values": {
                "GoldValue": 200.0,
                "UpgradeArmorPenFlat": 20.0,
                "UpgradeArmorPenPercent": 0.15,
                "PerRank": [20.0, 45.0, 70.0, 95.0, 120.0, 145.0, 170.0],
                "Augment_WeaponOfDestiny_Stacks.MaxStacks": 5.0,
            },
            # display-only fields and __type are left out
            "formulas": {
                "Calc_Damage.0.StartValue": 75.0,
                "Calc_Damage.0.EndValue": 140.0,
                "Calc_Damage.1.Stat": 2.0,
                "Calc_Damage.1.Coefficient": 0.3,
                "Calc_Damage.2.DataValue": "GoldValue",
                "Calc_Damage.RangedMultiplier.Number": 0.5,
                "Augment_WeaponOfDestiny_Stacks.{7a4416b1}.0.Number": 0.5,
            },
        })

        old = snapshot("augment", "latest", "16.21.1", rows(before_numbers))
        new = snapshot("augment", "latest", "16.22.1", rows(after_numbers))
        events = compare_snapshots(old, new, detected_at="2026-11-04T00:00:00Z")
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["change_kind"], "numeric")
        self.assertEqual(events[0]["fields_changed"], [
            "formulas.Calc_Damage.0.EndValue", "values.UpgradeArmorPenFlat", "values.UpgradeArmorPenPercent",
        ])
        self.assertEqual(events[0]["before"], {
            "formulas.Calc_Damage.0.EndValue": 200.0,
            "values.UpgradeArmorPenFlat": 35.0, "values.UpgradeArmorPenPercent": 0.25,
        })
        self.assertEqual(events[0]["after"], {
            "formulas.Calc_Damage.0.EndValue": 140.0,
            "values.UpgradeArmorPenFlat": 20.0, "values.UpgradeArmorPenPercent": 0.15,
        })

        # a snapshot written before the numbers existed is not a change, group by group
        bare = snapshot("augment", "latest", "16.21.1", rows(None))
        self.assertEqual(compare_snapshots(bare, new, detected_at="2026-11-04T00:00:00Z"), [])
        values_only = {"WeaponOfDestiny": {"values": before_numbers["WeaponOfDestiny"]["values"]}}
        partial = compare_snapshots(
            snapshot("augment", "latest", "16.21.1", rows(values_only)), new, detected_at="2026-11-04T00:00:00Z"
        )
        self.assertEqual(partial[0]["fields_changed"], ["values.UpgradeArmorPenFlat", "values.UpgradeArmorPenPercent"])
        self.assertEqual(augment_numbers(None), {})
        self.assertEqual(augment_numbers([]), {})

    def test_a_new_pbe_augment_carries_its_art_without_making_art_a_field(self):
        rows = normalize_augment_entities([
            {"nameId": "ARAM_ADAPt", "slug": "a-d-a-pt", "name": "ADAPt", "rarity": "silver", "tooltip": "Convert",
             "icon": {"small": "", "rosterSmall": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/ADAPt_small.png"}},
            {"nameId": "Fortified", "slug": "fortified", "name": "Fortified", "rarity": "silver", "tooltip": "",
             "icon": {"rosterSmall": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Fortified_small.png"}},
        ])
        self.assertNotIn("icon", rows[0]["fields"])
        latest = snapshot("augment", "latest", "16.22.1", [rows[0]])
        pbe = snapshot("augment", "pbe", "16.23.1", rows)

        events = compare_snapshots(latest, pbe, detected_at="2026-11-06T00:00:00Z",
                                   comparison_base={"branch": "latest", "source_version": "16.22.1"})

        self.assertEqual([event["canonical_id"] for event in events], ["Fortified"])
        self.assertEqual(
            events[0]["icon"],
            "https://raw.communitydragon.org/pbe/plugins/rcp-be-lol-game-data/global/default/"
            "assets/ux/cherry/augments/icons/fortified_small.png",
        )

        # A moved icon file alone is not a change.
        moved = copy.deepcopy(rows)
        moved[0]["icon"] = "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/ADAPt_v2_small.png"
        again = compare_snapshots(pbe, snapshot("augment", "pbe", "16.23.2", moved), detected_at="2026-11-06T01:00:00Z")
        self.assertEqual(again, [])

    def test_adapters_use_stable_ids_and_reject_unmapped_positional_effects(self):
        augments = normalize_augment_entities([
            {"nameId": "ARAM_ADAPt", "slug": "a-d-a-pt", "name": "ADAPt", "names": {"en": "ADAPt"}, "rarity": "silver", "tooltip": "Convert"},
        ])
        self.assertEqual(augments[0]["id"], "ARAM_ADAPt")

        champions = normalize_champion_entities(
            [{"id": 63, "alias": "Brand", "name": "Brand"}],
            {"63": {"spells": [{"cost": [50], "cooldown": [8], "range": [1050], "mDataValues": [{"name": "Damage", "values": [80]}], "effectAmounts": [[80]]}]}},
        )
        self.assertEqual(champions[0]["id"], "63")
        self.assertEqual(champions[0]["fields"]["abilities"]["Q"]["effect_amounts"], {"Damage": [80]})

        items = normalize_item_entities([{"id": 3006, "name": "Berserker's Greaves", "priceTotal": 1100, "stats": {"attackSpeed": 35}}])
        self.assertEqual(items[0]["id"], "3006")
        self.assertEqual(items[0]["fields"]["cost"], 1100)
        with self.assertRaisesRegex(AdapterError, "missing display name"):
            normalize_item_entities([{"id": 3007, "name": "", "priceTotal": 1100}])
        self.assertEqual(normalize_item_entities([{"id": 2008, "name": "", "priceTotal": 60}]), [])

        base_stats = extract_base_stats_from_bin({
            "Characters/Brand/CharacterRecords/Root": {
                "__type": "CharacterRecord",
                "baseHPModifiable": {"baseValue": 570},
                "baseArmorModifiable": {"baseValue": 24},
            },
        })
        self.assertEqual(base_stats, {"health": 570, "armor": 24})

        with self.assertRaisesRegex(AdapterError, "positional"):
            normalize_champion_entities(
                [{"id": 63, "alias": "Brand", "name": "Brand"}],
                {"63": {"spells": [{"effectAmounts": [[80]]}]}},
            )

    def test_atomic_promotion_restores_old_files_after_a_write_failure(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            first = root / "first.json"
            second = root / "second.json"
            first.write_text('{"before": 1}\n', encoding="utf-8")
            second.write_text('{"before": 2}\n', encoding="utf-8")

            with self.assertRaisesRegex(OSError, "fixture failure"):
                atomic_write_many(
                    {first: {"after": 1}, second: {"after": 2}},
                    fail_after=1,
                )

            self.assertEqual(first.read_text(encoding="utf-8"), '{"before": 1}\n')
            self.assertEqual(second.read_text(encoding="utf-8"), '{"before": 2}\n')


if __name__ == "__main__":
    unittest.main()
