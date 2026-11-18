"""scripts/game_tooltips.py: Riot's tooltip templates filled with the Mayhem (Kiwi) numbers."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from game_tooltips import Gap, build, level_up_label, Spell, _display_hints, item_owners, item_sections, probe_calculation, render

# Sterak's Gage 3053, trimmed from items.cdtb.bin (26.22): Rift Lifeline 90 s, Kiwi 60 s and a 70% shield.
STERAKS = {"Items/3053": {
    "__type": "ItemData", "itemID": 3053, "mFlatHPPoolMod": 400.0, "mPercentTenacityItemMod": 0.2,
    "mDataValues": [{"mName": "LowHealthThreshold", "mValue": 0.3}, {"mName": "BaseShieldRatio", "mValue": 0.6},
                    {"mName": "ADtoAD", "mValue": 0.5}, {"mName": "Cooldown", "mValue": 90.0},
                    {"mName": "TenacityAmount"}],
    "DataValuesModeOverride": {
        "ARAM": {"DataValues": [{"mName": "Cooldown", "mValue": 75.0}]},
        "Kiwi": {"DataValues": [{"mName": "BaseShieldRatio", "mValue": 0.7}, {"mName": "Cooldown", "mValue": 60.0}]}},
    "mItemCalculations": {
        "ShieldSize": {"__type": "GameCalculation", "mFormulaParts": [
            {"__type": "StatByNamedDataValueCalculationPart", "mStat": 12, "mStatFormula": 2,
             "mDataValue": "BaseShieldRatio"}]},
        "BonusAD": {"__type": "GameCalculation", "mFormulaParts": [
            {"__type": "StatByNamedDataValueCalculationPart", "mStat": 2, "mStatFormula": 1, "mDataValue": "ADtoAD"}]}},
    "mItemDataClient": {"mDescription": "GeneratedTip_Item_3053_Description"}},
    "Items/223053": {"__type": "ItemData", "itemID": 223053, "mDataValues": []},
    "Items/443053": {"__type": "ItemData", "itemID": 443053, "mDataValues": []}}

TEMPLATE = ("<section></section><section><attention>%i:scaleHealth% @FlatHPPoolMod@</attention> Health<br>"
            "<attention>%i:scaleTenacity% @PercentTenacityItemMod*100@%</attention> Tenacity</section><section>"
            "<passive>Lifeline</passive> {{ Item_Cooldown }}<br>Below @LowHealthThreshold*100@% gain a "
            "<shield>@ShieldSize@ Shield</shield> and <scaleAD>@BonusAD@ bonus Attack Damage</scaleAD>."
            "</section><section><flavorText></flavorText></section>")
TABLE = {"item_cooldown": "%i:cooldown% (@Cooldown@s)"}


def values(parts):
    return {p["n"]: {k: v for k, v in p.items() if k != "n"} for p in parts if isinstance(p, dict)}


class ItemTests(unittest.TestCase):
    def setUp(self):
        self.owners = item_owners(STERAKS)

    def test_only_base_and_22xxxx_items_and_riots_description_key(self):
        self.assertEqual(sorted(self.owners), [3053, 223053])
        self.assertEqual(self.owners[3053][0], "GeneratedTip_Item_3053_Description")

    def test_sections_split_stats_from_passives(self):
        stats, effects = item_sections(TEMPLATE)
        self.assertTrue(stats.startswith("<attention>%i:scaleHealth%"))
        self.assertTrue(effects.startswith("<passive>Lifeline</passive>"))
        self.assertNotIn("flavorText", effects)

    def test_mayhem_numbers_fill_the_template(self):
        spell = self.owners[3053][1]
        stats, effects = item_sections(TEMPLATE)
        gaps: list[str] = []
        got = {**values(render(stats, spell, TABLE, gaps)), **values(render(effects, spell, TABLE, gaps))}
        self.assertEqual(gaps, [])
        self.assertEqual(got["FlatHPPoolMod"], {"b": [400.0]})
        self.assertEqual(got["PercentTenacityItemMod"], {"b": [20.0]})
        self.assertEqual(got["Cooldown"], {"b": [60.0]})  # Kiwi, not Rift 90 or ARAM 75
        self.assertEqual(got["LowHealthThreshold"], {"b": [30.0]})
        self.assertEqual(got["ShieldSize"], {"b": [0.0], "r": [{"s": "bonus_health", "c": [0.7], "u": "pct"}]})
        self.assertEqual(got["BonusAD"], {"b": [0.0], "r": [{"s": "base_ad", "c": [0.5], "u": "pct"}]})

    def test_an_unknown_slot_is_a_gap_never_a_number(self):
        gaps: list[str] = []
        parts = render("Deals @Nothing@ damage.", self.owners[3053][1], TABLE, gaps)
        self.assertEqual(values(parts)["Nothing"], {"gap": "no value Nothing"})
        self.assertEqual(gaps, ["Nothing: no value Nothing"])


class ProbeTests(unittest.TestCase):
    def test_a_ranged_branch_becomes_a_melee_ranged_split(self):
        entry = {"calculations": {
            "Melee": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 10}]},
            "Ranged": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 6}]},
            "Split": {"__type": "GameCalculationConditional", "mDefaultGameCalculation": "Melee",
                      "mConditionalGameCalculation": "Ranged",
                      "mConditionalCalculationRequirements": {"__type": "IsRangedCastRequirement"}}}}
        self.assertEqual(probe_calculation(entry, "Split", [1]), {"split": [{"b": [10.0]}, {"b": [6.0]}]})

    def test_a_rank_ladder_and_an_ap_ratio(self):
        entry = {"values": {"Base": [0, 100, 145, 190, 235, 280, 0], "Ratio": 0.7}, "calculations": {
            "Damage": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "NamedDataValueCalculationPart", "mDataValue": "Base"},
                {"__type": "StatByNamedDataValueCalculationPart", "mDataValue": "Ratio"}]}}}
        spec = Spell(entry, ranks=[1, 2, 3, 4, 5]).slot("Damage", None)
        self.assertEqual(spec, {"b": [100.0, 145.0, 190.0, 235.0, 280.0], "r": [{"s": "ap", "c": [0.7], "u": "pct"}]})

    def test_a_rank_past_a_value_list_is_a_gap_not_its_last_value(self):
        # Ranks 1-5 read indexes 1-5; a 4-entry list has no rank 4 or 5 value to show.
        spell = Spell({"values": {"Short": [0, 10, 20, 30]}}, ranks=[1, 2, 3, 4, 5])
        with self.assertRaises(Gap):
            spell.slot("Short", None)
        self.assertEqual(Spell({"values": {"Short": [0, 10, 20, 30]}}, ranks=[1, 2, 3]).slot("Short", None),
                         {"b": [10.0, 20.0, 30.0]})

    def test_a_modified_calculation_shows_as_percent_like_its_base(self):
        # Gwen P 26.22: PercentHealth1000Cuts = 0.01 x {540bce84} (1 + 0.6% AP, mDisplayAsPercent) = wiki 1% (+0.6% per 100 AP)
        calcs = {
            "{540bce84}": {"__type": "GameCalculation", "mDisplayAsPercent": True, "mFormulaParts": [
                {"__type": "NumberCalculationPart", "mNumber": 1.0},
                {"__type": "StatByCoefficientCalculationPart", "mCoefficient": 0.006}]},
            "PercentHealth1000Cuts": {"__type": "GameCalculationModified", "mModifiedGameCalculation": "{540bce84}",
                                      "mMultiplier": {"__type": "NumberCalculationPart", "mNumber": 0.01}}}
        self.assertEqual(_display_hints(calcs)["PercentHealth1000Cuts"], {"mDisplayAsPercent": True})
        trees = {k: {f: v for f, v in c.items() if f != "mDisplayAsPercent"} for k, c in calcs.items()}  # as the adapter keeps them
        spell = Spell({"calculations": trees}, ranks=[1], display=_display_hints(calcs))
        self.assertEqual(spell.slot("PercentHealth1000Cuts", None),
                         {"b": [1.0], "r": [{"s": "ap", "c": [0.006], "u": "pct"}], "pct": True})

    def test_a_state_condition_is_a_gap(self):
        entry = {"calculations": {"C": {"__type": "GameCalculationConditional", "mDefaultGameCalculation": "C"}}}
        with self.assertRaises(Gap):
            probe_calculation(entry, "C", [1])



class MissingStringsTest(unittest.TestCase):
    def test_a_missing_stringtable_stops_the_build_instead_of_writing_an_empty_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp)
            (raw / "kiwi.bin.json").write_text("{}")
            (raw / "strings").mkdir()
            (raw / "strings" / "en_us.json").write_text(json.dumps({"entries": {}}))
            with self.assertRaises(SystemExit) as stop:
                build(raw)
            self.assertIn("stringtable", str(stop.exception))

class LevelUpLabelTest(unittest.TestCase):
    # en_us stringtable read 2026-11-18: Spell_ListType_Cooldown and _RechargeTime exist;
    # _AmmoRechargeTime, _BaseCost and _CastRange do not, and 12 spells in all 13 languages
    # showed those internal names as their level-up labels.
    table = {"Spell_ListType_Cooldown": "Cooldown", "Spell_ListType_Cost": "@AbilityResourceName@ Cost",
             "Spell_Override_X": "Recharge"}

    def test_riot_list_label(self):
        self.assertEqual(level_up_label({"type": "Cooldown"}, self.table), "Cooldown")
        self.assertEqual(level_up_label({"type": "Cost"}, self.table), "Cost")

    def test_name_override_wins(self):
        self.assertEqual(level_up_label({"type": "AmmoRechargeTime", "nameOverride": "Spell_Override_X"}, self.table), "Recharge")

    def test_no_label_is_a_gap_not_the_internal_type(self):
        self.assertIsNone(level_up_label({"type": "AmmoRechargeTime"}, self.table))


if __name__ == "__main__":
    unittest.main()
