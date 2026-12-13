#!/usr/bin/env python3
"""Public catalog text sanitising: HTML and icon markers out, value/keyword slots kept."""

import json
import tempfile
import unittest
from pathlib import Path

from export_public_catalog import (
    add_public_localized_augment_descriptions,
    build_augment_introductions,
    build_combo_teaser,
    build_public_augments,
    build_live_augment_slugs,
    build_shipped_augment_ids,
    sanitized_description,
)


class SanitizedDescriptionTests(unittest.TestCase):
    def test_strips_tags_and_icon_markers_and_keeps_value_and_keyword_slots(self):
        text = "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒%i:scaleCooldown%。"
        self.assertEqual(sanitized_description(text), "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒。")

        english = "{{ Item_Keyword_OnHit }} reduce the cooldown by @CooldownRefund@ seconds %i:scaleCooldown%."
        self.assertEqual(sanitized_description(english), "{{ Item_Keyword_OnHit }} reduce the cooldown by @CooldownRefund@ seconds.")

        rich = "增加<attackSpeed>@AttackSpeed*100@%總攻速</attackSpeed>。<br><br>獲得 %i:scaleAD% 攻擊力。"
        self.assertEqual(sanitized_description(rich), "增加@AttackSpeed*100@%總攻速。 獲得 攻擊力。")

    def test_drops_in_game_stat_trackers_but_keeps_rules_prose(self):
        # Jeweled Bracelet, ko_kr: the tracker counts damage during a game and has
        # no value outside one, so it would only ever render as "?".
        tooltip = "<crit>치명타</crit>가 적용됩니다.<br><br><rules>챔피언에게 입힌 피해량: @f1.0@</rules>"
        self.assertEqual(sanitized_description(tooltip), "치명타가 적용됩니다.")
        prose = "자동 사용합니다.<br><br><rules><spellName>인내의 아리아</spellName>는 체력을 회복시킵니다.</rules>"
        self.assertEqual(sanitized_description(prose), "자동 사용합니다. 인내의 아리아는 체력을 회복시킵니다.")

    def test_non_strings_and_marker_only_text_become_none(self):
        self.assertIsNone(sanitized_description(None))
        self.assertIsNone(sanitized_description(12))
        self.assertIsNone(sanitized_description("%i:scaleAD%"))
        self.assertIsNone(sanitized_description("  <br> "))


class LiveAugmentSlugsTests(unittest.TestCase):
    def test_only_augments_confirmed_live_count(self):
        rows = [
            {"slug": "multishot", "availability": {"status": "confirmed_live"}},
            {"slug": "high-roller", "availability": {"status": "removed"}},
            {"slug": "dimension-shift", "availability": {"status": "disabled"}},
            {"slug": "no-availability"},
            {"availability": {"status": "confirmed_live"}},
        ]
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "augments.json").write_text(json.dumps({"augments": rows}))
            self.assertEqual(build_live_augment_slugs(Path(directory)), {"multishot"})

    def test_shipped_augment_ids_are_the_community_dragon_ids_of_every_played_augment(self):
        rows = [
            {"augmentId": "BEES", "slug": "bees", "availability": {"status": "confirmed_live"}},
            {"augmentId": "PoroCharge_Active", "slug": "poro-stampede", "availability": {"status": "removed"}},
            {"augmentId": "ARAM_Overloaded", "availability": {"status": "candidate_registry_present"}},
            {"slug": "mystery-augment", "availability": {"status": "confirmed_live"}},
        ]
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "augments.json").write_text(json.dumps({"augments": rows}))
            self.assertEqual(build_shipped_augment_ids(Path(directory)), {"BEES", "PoroCharge_Active"})


class AugmentIntroductionsTests(unittest.TestCase):
    def test_each_manifest_addition_is_dated_to_the_manifest_patch(self):
        manifest = {
            "patch": "26.21",
            "additions": {"rows": [{"augmentId": "BEES"}, {"augmentId": "Sound_Barrier"}, {"name": "no id"}]},
            "removals": [{"slug": "poro-stampede"}],
        }
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "augment-release-manifest.json").write_text(json.dumps(manifest))
            self.assertEqual(
                build_augment_introductions(Path(directory)),
                {"BEES": "26.21", "Sound_Barrier": "26.21"},
            )

    def test_no_manifest_dates_nothing(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(build_augment_introductions(Path(directory)), {})



class PublicAugmentTextTests(unittest.TestCase):
    def test_english_card_text_fills_a_missing_wiki_text(self):
        row = {"slug": "orbitallaser", "effectTextByLocale": {
            "en": {"desc": "Gain <spellName>Orbital Laser</spellName> Summoner Spell."},
            "zh_tw": {"desc": "獲得衛星雷射炮召喚師技能。"},
        }}
        add_public_localized_augment_descriptions(row)
        self.assertEqual(row["description"], "Gain Orbital Laser Summoner Spell.")
        self.assertEqual(row["description_zh_TW"], "獲得衛星雷射炮召喚師技能。")

    def test_wiki_text_wins_and_tooltip_backs_an_empty_desc(self):
        row = {"slug": "x", "wikiDescription": "Wiki text.", "effectTextByLocale": {"en": {"desc": "Card."}}}
        add_public_localized_augment_descriptions(row)
        self.assertNotIn("description", row)
        upgrade = {"slug": "upgrade-mikaels-blessing", "effectTextByLocale": {
            "en": {"desc": "", "tooltip": "Gain Mikael's Blessing."},
        }}
        add_public_localized_augment_descriptions(upgrade)
        self.assertEqual(upgrade["description"], "Gain Mikael's Blessing.")

    def test_english_card_text_stands_in_for_a_wiki_text_riot_contradicts(self):
        fragment = "your next instance of damage against an enemy champion fires all of your collected Butterflies"
        row = {"slug": "enchanting-butterflies", "wikiDescription": f"Gain Butterflies; {fragment}.",
               "effectTextByLocale": {"en": {"desc": "After collecting 7 Butterflies, damaging an enemy champion fires all of them."}}}
        add_public_localized_augment_descriptions(row)
        self.assertEqual(row["description"], "After collecting 7 Butterflies, damaging an enemy champion fires all of them.")
        edited = {**row, "wikiDescription": "After collecting 7 Butterflies, your next hit fires them."}
        edited.pop("description")
        add_public_localized_augment_descriptions(edited)
        self.assertNotIn("description", edited)


class PublicAugmentCatalogTests(unittest.TestCase):
    def test_placeholders_and_win_rate_coverage_stay_out(self):
        rows = [
            {"slug": "bees", "augmentId": "BEES", "name": "Bees!", "availability": {"status": "confirmed_live"}},
            {"slug": "mystery-augment", "name": "???", "availability": {"status": "removed"}},
            {"slug": "missing-ping-augment", "augmentId": "ARAM_MissingPingAugment", "name": "???", "availability": {"status": "candidate_registry_present"}},
        ]
        catalog = {"augments": rows, "counts": {"augments": 3, "winRateCoverage": 1, "availability": {
            "confirmed_live": 1, "removed": 1, "candidate_registry_present": 1}}}
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "augments.json").write_text(json.dumps(catalog))
            (Path(directory) / "pool-rules.json").write_text(json.dumps({}))
            public = build_public_augments(Path(directory), {"winRateCoverage"})
        self.assertEqual([a["slug"] for a in public["augments"]], ["bees"])
        self.assertEqual(public["counts"]["augments"], 1)
        self.assertEqual(public["counts"]["availability"], {"confirmed_live": 1, "removed": 0, "candidate_registry_present": 0})
        self.assertNotIn("winRateCoverage", public["counts"])


class RiotNotesRelabelTests(unittest.TestCase):
    """Owner rule: site changes follow the patch version. A patch whose Riot notes
    list an augment as new dates it, even when a snapshot diff labelled it earlier."""

    def _export(self, snapshot_added, manifests):
        rows = [
            {"slug": "salvation", "augmentId": "Salvation", "name": "Salvation", "availability": {"status": "confirmed_live"}},
            {"slug": "bees", "augmentId": "BEES", "name": "Bouncing Bees", "availability": {"status": "confirmed_live"}},
        ]
        riot = {"manifests": [
            {"patch": patch, "additions": {"rows": [{"augmentId": i} for i in ids]}}
            for patch, ids in manifests
        ]}
        with tempfile.TemporaryDirectory() as directory:
            d = Path(directory)
            (d / "augments.json").write_text(json.dumps({"augments": rows}))
            (d / "pool-rules.json").write_text(json.dumps({"lifecycle": {"added": snapshot_added, "removed": {}}}))
            (d / "augment-riot-releases.json").write_text(json.dumps(riot))
            public = build_public_augments(d, set())
        return {a["slug"]: a.get("flags", {}) for a in public["augments"]}

    def test_a_later_riot_list_relabels_a_snapshot_dated_addition(self):
        flags = self._export({"salvation": "26.21"}, [("26.21", ["Salvation"]), ("26.22", ["Salvation", "BEES"])])
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.22")
        self.assertEqual(flags["salvation"]["lifecycle_event"], "added")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "riot_patch_notes")
        # an augment with no snapshot label is dated by Riot's list too
        self.assertEqual(flags["bees"]["lifecycle_patch"], "26.22")

    def test_an_augment_listed_only_in_the_older_patch_keeps_it(self):
        flags = self._export({"salvation": "26.21"}, [("26.21", ["Salvation"]), ("26.22", ["BEES"])])
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.21")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "riot_patch_notes")

    def test_no_riot_list_leaves_the_snapshot_label(self):
        flags = self._export({"salvation": "26.21"}, [])
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.21")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "snapshot_diff")
        self.assertNotIn("lifecycle_patch", flags["bees"])

    def test_a_snapshot_label_newer_than_the_list_stands(self):
        flags = self._export({"salvation": "26.23"}, [("26.22", ["Salvation"])])
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.23")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "snapshot_diff")


class FirstSeenLabelTests(unittest.TestCase):
    """An augment no snapshot diff and no Riot list dates takes the patch whose
    live game files first carried it (`augment-first-seen.json`)."""

    def _export(self, first_seen, snapshot_added=None, removed=None, riot=None):
        rows = [
            {"slug": "fortified", "augmentId": "Fortified", "name": "Fortified", "availability": {"status": "confirmed_live"}},
            {"slug": "bees", "augmentId": "BEES", "name": "Bouncing Bees", "availability": {"status": "confirmed_live"}},
        ]
        with tempfile.TemporaryDirectory() as directory:
            d = Path(directory)
            (d / "augments.json").write_text(json.dumps({"augments": rows}))
            (d / "pool-rules.json").write_text(json.dumps({"lifecycle": {"added": snapshot_added or {}, "removed": removed or {}}}))
            if riot:
                (d / "augment-riot-releases.json").write_text(json.dumps(
                    {"manifests": [{"patch": riot, "additions": {"rows": [{"augmentId": "Fortified"}]}}]}))
            if first_seen is not None:
                (d / "augment-first-seen.json").write_text(json.dumps({"schemaVersion": 1, "augments": first_seen}))
            public = build_public_augments(d, set())
        return {a["slug"]: a.get("flags", {}) for a in public["augments"]}

    def test_a_dated_ledger_row_labels_the_augment_as_first_observed(self):
        flags = self._export({"Fortified": "26.23", "BEES": None})
        self.assertEqual(flags["fortified"]["lifecycle_patch"], "26.23")
        self.assertEqual(flags["fortified"]["lifecycle_event"], "added")
        self.assertEqual(flags["fortified"]["lifecycle_provenance"], "snapshot_diff")
        self.assertNotIn("lifecycle_patch", flags["bees"])

    def test_a_snapshot_event_a_riot_list_and_a_removal_each_win(self):
        self.assertEqual(self._export({"Fortified": "26.23"}, snapshot_added={"fortified": "26.22"})["fortified"]["lifecycle_patch"], "26.22")
        riot = self._export({"Fortified": "26.23"}, riot="26.24")["fortified"]
        self.assertEqual((riot["lifecycle_patch"], riot["lifecycle_provenance"]), ("26.24", "riot_patch_notes"))
        self.assertEqual(self._export({"Fortified": "26.23"}, removed={"fortified": "26.24"})["fortified"]["lifecycle_event"], "removed")

    def test_no_ledger_or_a_malformed_date_labels_nothing(self):
        self.assertNotIn("lifecycle_patch", self._export(None)["fortified"])
        self.assertNotIn("lifecycle_patch", self._export({"Fortified": "soon"})["fortified"])


class PlayablePatchOverrideTests(unittest.TestCase):
    """Owner review: an augment Riot's notes list but the game never shipped is
    dated by the reviewed override (`augment-playable-patch.json`)."""

    OVERRIDE = {"schemaVersion": 1, "rows": [{"augmentId": "Salvation", "patch": "26.22"}]}

    def _export(self, snapshot_added, removed, riot_patches, override):
        rows = [
            {"slug": "salvation", "augmentId": "Salvation", "name": "Salvation", "availability": {"status": "confirmed_live"}},
            {"slug": "other", "augmentId": "Other", "name": "Other", "availability": {"status": "confirmed_live"}},
        ]
        riot = {"manifests": [
            {"patch": p, "additions": {"rows": [{"augmentId": "Salvation"}, {"augmentId": "Other"}]}}
            for p in riot_patches
        ]}
        with tempfile.TemporaryDirectory() as directory:
            d = Path(directory)
            (d / "augments.json").write_text(json.dumps({"augments": rows}))
            (d / "pool-rules.json").write_text(json.dumps({"lifecycle": {"added": snapshot_added, "removed": removed}}))
            (d / "augment-riot-releases.json").write_text(json.dumps(riot))
            if override is not None:
                (d / "augment-playable-patch.json").write_text(json.dumps(override))
            public = build_public_augments(d, set())
            introductions = build_augment_introductions(d)
        return {a["slug"]: a.get("flags", {}) for a in public["augments"]}, introductions

    def test_override_beats_a_26_21_riot_list_and_snapshot_label(self):
        flags, _ = self._export({"salvation": "26.21", "other": "26.21"}, {}, ["26.21"], self.OVERRIDE)
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.22")
        self.assertEqual(flags["salvation"]["lifecycle_event"], "added")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "owner_review")
        self.assertEqual(flags["other"]["lifecycle_patch"], "26.21")
        self.assertEqual(flags["other"]["lifecycle_provenance"], "riot_patch_notes")

    def test_override_dates_an_augment_with_no_snapshot_label(self):
        flags, _ = self._export({}, {}, ["26.21"], self.OVERRIDE)
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.22")

    def test_no_override_leaves_the_riot_label(self):
        flags, introductions = self._export({"salvation": "26.21"}, {}, ["26.21"], None)
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.21")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "riot_patch_notes")
        self.assertEqual(introductions["Salvation"], "26.21")

    def test_a_removal_is_not_overridden(self):
        flags, _ = self._export({}, {"salvation": "26.22"}, ["26.21"], self.OVERRIDE)
        self.assertEqual(flags["salvation"]["lifecycle_event"], "removed")
        self.assertEqual(flags["salvation"]["lifecycle_provenance"], "snapshot_diff")

    def test_introductions_use_the_override(self):
        _, introductions = self._export({}, {}, ["26.21"], self.OVERRIDE)
        self.assertEqual(introductions["Salvation"], "26.22")
        self.assertEqual(introductions["Other"], "26.21")

    def test_a_malformed_override_is_ignored(self):
        bad = {"rows": [{"augmentId": "Salvation", "patch": "soon"}, "x", {"patch": "26.22"}]}
        flags, introductions = self._export({}, {}, ["26.21"], bad)
        self.assertEqual(flags["salvation"]["lifecycle_patch"], "26.21")
        self.assertEqual(introductions["Salvation"], "26.21")


if __name__ == "__main__":
    unittest.main()


class AgreedSlotValueTests(unittest.TestCase):
    """A formula slot is published only while a second implementation's answer still matches ours."""

    ENTRY = {
        "values": {"BaseShield": 100.0},
        "calculations": {
            "Calc_Crit": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "NumberCalculationPart", "mNumber": 0.25}]},
        },
    }

    def augment(self):
        return {"augmentId": "ARAM_Test", "description_zh_TW": "獲得@Calc_Crit@暴擊率，@f1@層。", "description_de": "@Calc_Crit@ / @Missing@"}

    def test_an_agreed_slot_is_published_with_our_current_value(self):
        from export_public_catalog import description_slot_values
        values = description_slot_values(self.augment(), self.ENTRY, {"Calc_Crit": {"b": [25.0], "pct": True}})
        self.assertEqual(values, {"Calc_Crit": {"b": [25.0], "pct": True}})

    def test_a_fraction_agreed_as_a_plain_number_is_published_as_one(self):
        from export_public_catalog import description_slot_values
        values = description_slot_values(self.augment(), self.ENTRY, {"Calc_Crit": {"b": [0.25]}})
        self.assertEqual(values, {"Calc_Crit": {"b": [0.25]}})

    def test_a_slot_nobody_checked_stays_masked(self):
        from export_public_catalog import description_slot_values
        self.assertEqual(description_slot_values(self.augment(), self.ENTRY, {}), {})
        self.assertEqual(description_slot_values(self.augment(), self.ENTRY, None), {})

    def test_a_value_that_moved_since_the_check_is_masked_again(self):
        # A patch changes 25% to 30%: the old agreement is about another number.
        from export_public_catalog import description_slot_values
        self.assertEqual(
            description_slot_values(self.augment(), self.ENTRY, {"Calc_Crit": {"b": [30.0], "pct": True}}), {})

    def test_an_agreed_slot_the_data_no_longer_resolves_is_masked(self):
        from export_public_catalog import description_slot_values
        self.assertEqual(
            description_slot_values(self.augment(), self.ENTRY, {"Missing": {"b": [1.0]}, "f1": {"b": [3.0]}}), {})
        self.assertEqual(description_slot_values(self.augment(), None, {"Calc_Crit": {"b": [25.0], "pct": True}}), {})


class ValueSlotTests(unittest.TestCase):
    """A description's `@Name@` slots take the augment's own Mayhem data values."""

    def test_a_slot_takes_its_data_value_times_the_multiplier(self):
        from export_public_catalog import fill_value_slots
        self.assertEqual(
            fill_value_slots("增加@ADAmp*100@%物攻。", {"ADAmp": 0.15}, "zh_tw"),
            "增加15%物攻。",
        )

    def test_the_name_is_matched_whatever_its_letter_case(self):
        from export_public_catalog import fill_value_slots
        self.assertEqual(fill_value_slots("@cooldown@s", {"Cooldown": 8.0}, "en"), "8s")

    def test_a_slot_with_no_data_value_is_left_for_the_page_to_mask(self):
        from export_public_catalog import fill_value_slots
        text = "Deal @Calc_Damage@ damage every @Cooldown@ seconds (@f1@)."
        self.assertEqual(
            fill_value_slots(text, {"Cooldown": 8.0}, "en"),
            "Deal @Calc_Damage@ damage every 8 seconds (@f1@).",
        )
        self.assertEqual(fill_value_slots(text, {}, "en"), text)
        self.assertEqual(fill_value_slots(text, None, "en"), text)

    def test_a_value_that_two_decimals_cannot_show_exactly_stays_a_slot(self):
        # 1.66666 is neither "1.66" nor "1.67" for certain: the client's rounding is not ours to guess.
        from export_public_catalog import fill_value_slots
        self.assertEqual(fill_value_slots("@InverseRate@", {"InverseRate": 1.66666}, "en"), "@InverseRate@")
        self.assertEqual(fill_value_slots("@Rate@", {"Rate": 0.6}, "en"), "0.6")
        self.assertEqual(fill_value_slots("@Amp*100@", {"Amp": 0.075}, "en"), "7.5")

    def test_the_decimal_mark_follows_the_language(self):
        from export_public_catalog import fill_value_slots
        self.assertEqual(fill_value_slots("@Amp*100@ %", {"Amp": 0.075}, "de"), "7,5 %")
        self.assertEqual(fill_value_slots("@Amp*100@%", {"Amp": 0.075}, "pt_br"), "7,5%")
        self.assertEqual(fill_value_slots("@Amp*100@%", {"Amp": 0.075}, "ja"), "7.5%")

    def test_a_value_that_is_not_a_number_is_not_used(self):
        from export_public_catalog import fill_value_slots
        self.assertEqual(fill_value_slots("@Amp@", {"Amp": [1, 2]}, "en"), "@Amp@")
        self.assertEqual(fill_value_slots("@Amp@", {"Amp": True}, "en"), "@Amp@")

    def test_public_descriptions_are_filled_from_the_augment_values(self):
        from export_public_catalog import add_public_localized_augment_descriptions
        augment = {
            "augmentId": "ARAM_escAPADe",
            "wikiDescription": "wiki",
            "effectTextByLocale": {
                "zh_tw": {"desc": "增加<scaleAD>@ADAmp*100@%物攻</scaleAD>。"},
                "de": {"desc": "Du erhältst @ADAmp*100@ % Angriffsschaden."},
            },
        }
        add_public_localized_augment_descriptions(augment, {"ADAmp": 0.15})
        self.assertEqual(augment["description_zh_TW"], "增加15%物攻。")
        self.assertEqual(augment["description_de"], "Du erhältst 15 % Angriffsschaden.")


class ComboTeaserTests(unittest.TestCase):
    """The champion page shows the first three teaser combos as its synergy picks."""

    COMBOS = [
        {"champion": "fiora", "augment": "Armored Impact", "augmentSlug": "armored-impact", "tier": "S", "ref": "x"},
        {"champion": "fiora", "augment": "BEES!!!", "augmentSlug": "bees", "tier": "S", "ref": "x"},
        {"champion": "fiora", "augment": "Big Shot", "augmentSlug": "big-shot", "tier": "S", "ref": "x"},
        {"champion": "fiora", "augment": "Mystic Punch", "augmentSlug": "mystic-punch", "tier": "S", "ref": "x"},
        {"champion": "fiora", "augment": "The Boom and the Bass", "augmentSlug": "the-boom-and-the-bass", "tier": "S", "ref": "x"},
        {"champion": "fiora", "augment": "Goredrink", "augmentSlug": "goredrink", "tier": "A", "ref": "x"},
        {"champion": "zoe", "augment": "Big Shot", "augmentSlug": "big-shot", "tier": "S", "ref": "x"},
    ]
    IDS = {"bees": "ARAM_Bees", "mystic-punch": "ARAM_MysticPunch", "the-boom-and-the-bass": "ARAM_Boom", "goredrink": "ARAM_Gore"}

    def feed(self, status="champion-specific"):
        return {
            "semantics": {"augments[].winRate": {"status": status}},
            "champions": {"fiora": {"augments": [
                {"augmentId": "ARAM_Bees", "winRate": 57.62, "games": 18410},
                {"augmentId": "ARAM_MysticPunch", "winRate": 65.7, "games": 112904},
                {"augmentId": "ARAM_Boom", "winRate": 63.26, "games": 118336},
                {"augmentId": "ARAM_Gore", "winRate": 70.0, "games": 5000},
            ]}},
        }

    def test_measured_champion_combos_rank_by_the_champions_own_win_rate(self):
        # Before: all 42 Fiora S combos tie, so the first three alphabetically
        # (Armored Impact, BEES!!!, Big Shot) became her synergy picks, two of
        # them with no Fiora games at all.
        teaser = build_combo_teaser(self.COMBOS, self.feed(), self.IDS)
        fiora = [c["augment"] for c in teaser if c["champion"] == "fiora"]
        self.assertEqual(fiora, ["Mystic Punch", "The Boom and the Bass", "BEES!!!"])
        self.assertTrue(all(set(c) == {"champion", "augment", "tier"} for c in teaser))

    def test_unmeasured_combos_only_fill_slots_measured_ones_leave(self):
        combos = [c for c in self.COMBOS if c["augment"] not in ("Mystic Punch", "The Boom and the Bass")]
        teaser = build_combo_teaser(combos, self.feed(), self.IDS)
        fiora = [c["augment"] for c in teaser if c["champion"] == "fiora"]
        self.assertEqual(fiora, ["BEES!!!", "Armored Impact", "Big Shot"])

    def test_a_champion_without_own_rows_keeps_the_generator_order(self):
        teaser = build_combo_teaser(self.COMBOS, self.feed(), self.IDS)
        self.assertEqual([c["augment"] for c in teaser if c["champion"] == "zoe"], ["Big Shot"])

    def test_global_or_missing_rates_never_order_combos(self):
        for feed in (self.feed(status="global"), None):
            teaser = build_combo_teaser(self.COMBOS, feed, self.IDS)
            fiora = [c["augment"] for c in teaser if c["champion"] == "fiora"]
            self.assertEqual(fiora, ["Armored Impact", "BEES!!!", "Big Shot"])
