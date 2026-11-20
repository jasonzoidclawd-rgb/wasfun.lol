"""scripts/game_tooltips.py: Riot's tooltip templates filled with the Mayhem (Kiwi) numbers."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from game_tooltips import (Gap, build, drop_counter_lines, level_up_label, Spell, _display_hints, item_owners, item_sections,
                           probe_calculation, render, spell_owners)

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

    def test_an_effect_value_part_reads_the_items_effect_amounts(self):
        # Jungle companion 1035 (26.23): TotalBurnDamage = effect 1 (60) + 30% AP; `@Effect3Amount@` = 5 s.
        owners = item_owners({"Items/1035": {
            "__type": "ItemData", "itemID": 1035, "mEffectAmount": [60.0, 25.0, 5.0],
            "mItemCalculations": {"TotalBurnDamage": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "EffectValueCalculationPart", "mEffectIndex": 1},
                {"__type": "StatByCoefficientCalculationPart", "mCoefficient": 0.3}]}}}})
        gaps: list[str] = []
        got = values(render("Burns for @TotalBurnDamage@ over @Effect3Amount@ seconds.", owners[1035][1], TABLE, gaps))
        self.assertEqual(gaps, [])
        self.assertEqual(got["TotalBurnDamage"], {"b": [60.0], "r": [{"s": "ap", "c": [0.3], "u": "pct"}]})
        self.assertEqual(got["Effect3Amount"], {"b": [5.0]})

    def test_a_split_slot_riot_never_defines_reads_its_melee_and_ranged_values(self):
        # 26.23: `@BonusAS@` (Experimental Hexplate 3073) and `@LethalityBonusModMeleeRangedSplit@`
        # (Voltaic Cyclosword 6699) name nothing in the item; the numbers sit beside them as
        # <name>Melee / <name>Ranged. Hexdrinker 3155's `@MeleeRangedSplit@` has only the generic
        # MeleeItemCalcValue / RangedItemCalcValue pair that `{{ Item_Melee_Ranged_Split }}` reads.
        spell = Spell({"values": {"BonusASMelee": 50.0, "BonusASRanged": 25.0, "BonusMSMelee": 20.0, "BonusMSRanged": 20.0,
                                  "LethalityBonusModMelee": 15.0, "LethalityBonusModRanged": 12.0,
                                  "ShieldShred": 50.0, "ShieldShredRange": 35.0}}, ranks=[1])
        self.assertEqual(spell.slot("BonusAS", None), {"split": [{"b": [50.0]}, {"b": [25.0]}]})
        self.assertEqual(spell.slot("BonusMS", None), {"b": [20.0]})
        self.assertEqual(spell.slot("LethalityBonusModMeleeRangedSplit", None), {"split": [{"b": [15.0]}, {"b": [12.0]}]})
        with self.assertRaises(Gap):  # ShieldShred / ShieldShredRange is a different spelling: not guessed
            spell.slot("ShieldShredMeleeRangedSplit", None)
        number = lambda n: {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": n}]}
        hexdrinker = Spell({"calculations": {"MeleeItemCalcValue": number(110.0), "RangedItemCalcValue": number(82.5)}}, ranks=[1])
        self.assertEqual(hexdrinker.slot("MeleeRangedSplit", None), {"split": [{"b": [110.0]}, {"b": [82.5]}]})
        self.assertEqual(hexdrinker.slot("SlowAmountMeleeRangedSplit", None), {"split": [{"b": [110.0]}, {"b": [82.5]}]})
        two_pairs = Spell({"calculations": {"MeleeItemCalcValue": number(1.0), "RangedItemCalcValue": number(2.0),
                                            "MeleeItemCalcValueB": number(3.0), "RangedItemCalcValueB": number(4.0)}}, ranks=[1])
        with self.assertRaises(Gap):  # two generic pairs: nothing says which one the slot means
            two_pairs.slot("SlowAmountMeleeRangedSplit", None)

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

    def test_a_calculation_the_bin_names_by_hash_keeps_its_percent(self):
        # Spin To Win 26.23: kiwi.bin prints SpinDamageAmp_Ult as {90a024ae} (0.5, mDisplayAsPercent).
        # The game card says 50%; the page said "0.5" because the hint was looked up by the readable name.
        calcs = {
            "SpinDamageAmp": {"__type": "GameCalculation", "mDisplayAsPercent": True,
                              "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 0.3}]},
            "{90a024ae}": {"__type": "GameCalculation", "mDisplayAsPercent": True,
                           "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 0.5}]}}
        trees = {k: {f: v for f, v in c.items() if f != "mDisplayAsPercent"} for k, c in calcs.items()}
        spell = Spell({"calculations": trees}, ranks=[1], display=_display_hints(calcs))
        self.assertEqual(spell.slot("SpinDamageAmp", None), {"b": [30.0], "pct": True})
        self.assertEqual(spell.slot("SpinDamageAmp_Ult", None), {"b": [50.0], "pct": True})

    def test_a_crit_term_that_vanishes_at_crit_damage_one_is_no_plain_ratio(self):
        # Viego R 26.23: 1.2 AD x (1 + crit chance x (crit damage - 1)). Moving every input to 1 step
        # lands on crit damage 1, where the crit term is 0 and the moves look additive. It is not
        # "120% AD": it is Riot's product, read part by part.
        entry = {"calculations": {"Damage": {"__type": "GameCalculation", "mFormulaParts": [{
            "__type": "ProductOfSubPartsCalculationPart",
            "mPart1": {"__type": "StatByCoefficientCalculationPart", "mStat": 2, "mCoefficient": 1.2},
            "mPart2": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                {"__type": "NumberCalculationPart", "mNumber": 1.0},
                {"__type": "ProductOfSubPartsCalculationPart",
                 "mPart1": {"__type": "StatByCoefficientCalculationPart", "mStat": 8, "mCoefficient": 1.0},
                 "mPart2": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                     {"__type": "StatByCoefficientCalculationPart", "mStat": 9, "mCoefficient": 1.0},
                     {"__type": "NumberCalculationPart", "mNumber": -1.0}]}}]}}]}}}
        ratio = lambda stat, coef: {"b": [0.0], "r": [{"s": stat, "c": [coef], "u": "pct"}]}  # noqa: E731
        self.assertEqual(probe_calculation(entry, "Damage", [1]), {"x": {"mul": [
            ratio("ad", 1.2),
            {"add": [{"b": [1.0]}, {"mul": [ratio("crit_chance", 1.0),
                                             {"b": [-1.0], "r": [{"s": "crit_damage", "c": [1.0], "u": "pct"}]}]}]}]}})

    def test_a_formula_tree_follows_the_multiplier_and_folds_a_plain_number(self):
        # Akshan R 26.23: MaxDamagePerBullet = DamagePerBulletWithCrit x 3, itself (base + AD) x a crit
        # multiplier. The x3 is multiplied into the damage bracket; the crit bracket stays Riot's.
        crit = {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
            {"__type": "NumberCalculationPart", "mNumber": 1.0},
            {"__type": "ProductOfSubPartsCalculationPart",
             "mPart1": {"__type": "StatByNamedDataValueCalculationPart", "mStat": 8, "mDataValue": "CritMod"},
             "mPart2": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                 {"__type": "StatByCoefficientCalculationPart", "mStat": 9, "mCoefficient": 1.0},
                 {"__type": "NumberCalculationPart", "mNumber": -1.0}]}}]}
        entry = {"values": {"Base": [0.0, 25.0, 35.0, 45.0], "CritMod": [0.3] * 4}, "calculations": {
            "PerBullet": {"__type": "GameCalculation", "mMultiplier": crit, "mFormulaParts": [
                {"__type": "NamedDataValueCalculationPart", "mDataValue": "Base"},
                {"__type": "StatByCoefficientCalculationPart", "mStat": 2, "mCoefficient": 0.15}]},
            "Max": {"__type": "GameCalculationModified", "mModifiedGameCalculation": "PerBullet",
                    "mMultiplier": {"__type": "NumberCalculationPart", "mNumber": 3.0}}}}
        multiplier = {"add": [{"b": [1.0]}, {"mul": [
            {"b": [0.0], "r": [{"s": "crit_chance", "c": [0.3], "u": "pct"}]},
            {"b": [-1.0], "r": [{"s": "crit_damage", "c": [1.0], "u": "pct"}]}]}]}
        self.assertEqual(probe_calculation(entry, "PerBullet", [1, 2, 3]), {"x": {"mul": [
            {"b": [25.0, 35.0, 45.0], "r": [{"s": "ad", "c": [0.15], "u": "pct"}]}, multiplier]}})
        self.assertEqual(probe_calculation(entry, "Max", [1, 2, 3]), {"x": {"mul": [
            {"b": [75.0, 105.0, 135.0], "r": [{"s": "ad", "c": [0.45], "u": "pct"}]}, multiplier]}})

    def test_a_formula_tree_is_marked_percent_never_scaled_and_takes_no_template_multiplier(self):
        # Ashe P 26.23 (mDisplayAsPercent): 1 + crit chance x (1 + bonus crit damage). The tree keeps
        # its fractions; `@DamageBonus*100@` on a tree would need a second scale, so it stays a gap.
        calc = {"__type": "GameCalculation", "mDisplayAsPercent": True, "mFormulaParts": [
            {"__type": "NumberCalculationPart", "mNumber": 1.0},
            {"__type": "StatBySubPartCalculationPart", "mStat": 8, "mSubpart": {
                "__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                    {"__type": "NumberCalculationPart", "mNumber": 1.0},
                    {"__type": "StatByCoefficientCalculationPart", "mStat": 9, "mStatFormula": 2, "mCoefficient": 1.0}]}}]}
        spell = Spell({"calculations": {"DamageBonus": {k: v for k, v in calc.items() if k != "mDisplayAsPercent"}}},
                      ranks=[1], display={"DamageBonus": {"mDisplayAsPercent": True}})
        self.assertEqual(spell.slot("DamageBonus", None), {"pct": True, "x": {"add": [{"b": [1.0]}, {"mul": [
            {"b": [0.0], "r": [{"s": "crit_chance", "c": [1.0], "u": "pct"}]},
            {"b": [1.0], "r": [{"s": "bonus_crit_damage", "c": [1.0], "u": "pct"}]}]}]}})
        with self.assertRaises(Gap):
            spell.slot("DamageBonus", 100.0)

    def test_a_formula_no_part_of_which_is_linear_stays_a_gap(self):
        # Kai'Sa E 26.23: clamp(1 + bonus attack speed, 1, 2) is not a product or a sum of ratios.
        entry = {"calculations": {"Speed": {"__type": "GameCalculation", "mFormulaParts": [{
            "__type": "ClampSubPartsCalculationPart", "mFloor": 1.0, "mCeiling": 2.0, "mSubparts": [
                {"__type": "NumberCalculationPart", "mNumber": 1.0},
                {"__type": "StatByCoefficientCalculationPart", "mStat": 4, "mStatFormula": 2, "mCoefficient": 1.0}]}]}}}
        with self.assertRaises(Gap) as caught:
            probe_calculation(entry, "Speed", [1])
        self.assertIn("not linear", str(caught.exception))

    def test_a_ranged_multiplier_on_a_pure_ratio_is_a_split_not_a_gap(self):
        # Ravenous-line cleave 226668 (26.23): 80% AD, ranged x0.5, no flat part. Moving `ranged`
        # alone changes nothing, so the split only shows once AD is moved with it.
        entry = {"calculations": {"Cleave": {"__type": "{e9a3c91d}", "mFormulaParts": [
            {"__type": "StatByCoefficientCalculationPart", "mStat": 2, "mCoefficient": 0.8}],
            "mRangedMultiplier": {"__type": "NumberCalculationPart", "mNumber": 0.5}}}}
        self.assertEqual(probe_calculation(entry, "Cleave", [1]), {"split": [
            {"b": [0.0], "r": [{"s": "ad", "c": [0.8], "u": "pct"}]},
            {"b": [0.0], "r": [{"s": "ad", "c": [0.4], "u": "pct"}]}]})

    def test_a_cooldown_scaled_by_ability_haste_is_shown_at_no_haste(self):
        # Ashe E 26.23: ChargeCooldown = (100 / (100 + ability haste)) x BaseCooldown. Every cooldown
        # on the page is the one at 0 haste, so this one is too.
        entry = {"values": {"BaseCooldown": [90.0, 90.0, 80.0, 70.0, 60.0, 50.0, 50.0]}, "calculations": {"ChargeCooldown": {
            "__type": "GameCalculation", "mFormulaParts": [{"__type": "ProductOfSubPartsCalculationPart",
                "mPart1": {"__type": "CooldownMultiplierCalculationPart"},
                "mPart2": {"__type": "NamedDataValueCalculationPart", "mDataValue": "BaseCooldown"}}]}}}
        self.assertEqual(probe_calculation(entry, "ChargeCooldown", [1, 2, 3, 4, 5]), {"b": [90.0, 80.0, 70.0, 60.0, 50.0]})

    def test_a_rank_ladder_plus_a_level_ladder_keeps_both(self):
        # Azir W: soldier damage = a per-level table + a per-rank base. The two add, so the value is
        # the rank ladder at level 1 plus what levels add by 18.
        level = {"__type": "ByCharLevelInterpolationCalculationPart", "mStartValue": 0.0, "mEndValue": 85.0}
        rank = {"__type": "NamedDataValueCalculationPart", "mDataValue": "Base"}
        entry = {"values": {"Base": [50.0, 50.0, 67.0, 84.0, 101.0, 118.0, 118.0]}, "calculations": {
            "Sum": {"__type": "GameCalculation", "mFormulaParts": [level, rank]},
            "Product": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "ProductOfSubPartsCalculationPart", "mPart1": level, "mPart2": rank}]}}}
        self.assertEqual(probe_calculation(entry, "Sum", [1, 2, 3, 4, 5]),
                         {"b": [50.0, 67.0, 84.0, 101.0, 118.0], "lva": [0.0, 85.0]})
        # the product is neither ladder: it is the two values, multiplied (Yuumi R, Katarina E)
        self.assertEqual(probe_calculation(entry, "Product", [1, 2, 3, 4, 5]),
                         {"x": {"mul": [{"lv": [0.0, 85.0]}, {"b": [50.0, 67.0, 84.0, 101.0, 118.0]}]}})

    def test_a_state_condition_is_a_gap(self):
        entry = {"calculations": {"C": {"__type": "GameCalculationConditional", "mDefaultGameCalculation": "C"}}}
        with self.assertRaises(Gap):
            probe_calculation(entry, "C", [1])



class SelectorTests(unittest.TestCase):
    """`{{ Key_@Name@ }}`: the value of Name picks which string is shown. 26.23 showed the raw
    `{{...}}` on 13 skills (Kha'Zix, Karma, six game-mode passives) and 27 items."""

    NUMBER = {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 1.0}]}

    def test_a_game_mode_number_picks_mayhems_string(self):
        # Twisted Fate P: GameModeInteger is 1, and 2 only in Arena (cherry).
        table = {"T_1": "Rolls his dice.", "T_2": "Arena text."}
        spell = Spell({"values": {"GameModeInteger": [1.0] * 7},
                       "modes": {"cherry": {"values": {"GameModeInteger": [2.0] * 7}}}}, ranks=[1])
        gaps: list[str] = []
        self.assertEqual(render("{{ T_@GameModeInteger@ }}", spell, table, gaps), ["Rolls his dice."])
        self.assertEqual(gaps, [])

    def test_a_buff_condition_shows_the_plain_then_the_changed_text(self):
        # Kha'Zix E: IsEvolved is 1 with the evolve buff, else 0. Riot's own extended tooltip is
        # `{{Spell_KhazixE_Tooltip_0}}<br><br>{{Spell_KhazixE_Tooltip_1}}`.
        zero = {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 0.0}]}
        entry = {"values": {"Damage": [65.0] * 7}, "calculations": {
            "IsEvolved": {"__type": "GameCalculationConditional",
                          "mConditionalCalculationRequirements": {"__type": "HasBuffCastRequirement", "mBuffName": "x"},
                          "mConditionalGameCalculation": "One", "mDefaultGameCalculation": "Zero"},
            "One": self.NUMBER, "Zero": zero}}
        table = {"E_0": "Leaps for @Damage@.", "E_1": "Evolved: leaps further."}
        gaps: list[str] = []
        out = render("{{E_@IsEvolved@}}", Spell(entry, ranks=[1]), table, gaps)
        self.assertEqual(out, ["Leaps for ", {"b": [65.0], "n": "Damage"}, ".<br><br>Evolved: leaps further."])
        self.assertEqual(gaps, [])

    def test_another_spells_condition_is_read_from_that_spell(self):
        # Karma W: `{{Spell_KarmaW_Tooltip_@spell.KarmaQ:IsEmpowered@}}`.
        zero = {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 0.0}]}
        spells = {"KarmaQ": {"calculations": {
            "IsEmpowered": {"__type": "GameCalculationConditional",
                            "mConditionalCalculationRequirements": {"__type": "HasBuffCastRequirement", "mBuffName": "x"},
                            "mConditionalGameCalculation": "One", "mDefaultGameCalculation": "Zero"},
            "One": self.NUMBER, "Zero": zero}}}
        table = {"W_0": "Tethers.", "W_1": "Mantra: heals."}
        gaps: list[str] = []
        out = render("{{W_@spell.KarmaQ:IsEmpowered@}}", Spell({}, ranks=[1], spells=spells), table, gaps)
        self.assertEqual(out, ["Tethers.<br><br>Mantra: heals."])

    RANGE = {"calculations": {
        "ChampRange": {"__type": "GameCalculationConditional",
                       "mConditionalCalculationRequirements": {"__type": "IsRangedCastRequirement"},
                       "mConditionalGameCalculation": "Two", "mDefaultGameCalculation": "One"},
        "One": NUMBER,
        "Two": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 2.0}]}},
        "values": {"MeleeValue": 0.09, "RangedValue": 0.06}}
    RANGE_TABLE = {
        "Item_Melee_Ranged_Split": "{{ Item_Range_Mod_@ChampRange@ }}",
        "Item_Range_Mod_1": "{{ Item_Range_Type_Melee }}", "Item_Range_Mod_2": "{{ Item_Range_Type_Ranged }}",
        "Item_Range_Type_Melee": "(%i:meleeActive%@MeleeValue*100@% | %i:rangedInactive%<if0is0>@RangedValue*100@%</if0is0>)",
        "Item_Range_Type_Ranged": "(%i:meleeInactive%<if0is0>@MeleeValue*100@%</if0is0> | %i:rangedActive%@RangedValue*100@%)",
        "Item_Range_Mod_1_Dynamic": "%i:meleeActive%@MeleeValue*100@%", "Item_Range_Mod_2_Dynamic": "%i:rangedActive%@RangedValue*100@%"}

    def test_a_melee_ranged_selector_is_one_split_value(self):
        # Blade of the Ruined King 3153: 9% melee, 6% ranged. Riot's two strings show the same pair
        # with a different half lit; a page with no champion shows the pair once.
        split = {"split": [{"b": [9.0], "pct": True, "sign": True}, {"b": [6.0], "pct": True, "sign": True}],
                 "n": "MeleeValue|RangedValue"}
        for template in ("Deals {{ Item_Melee_Ranged_Split }} of current Health.",
                         "Deals {{ Item_Range_Mod_@ChampRange@_Dynamic }} of current Health."):
            gaps: list[str] = []
            out = render(template, Spell(self.RANGE, ranks=[1]), self.RANGE_TABLE, gaps)
            self.assertEqual(out, ["Deals ", split, " of current Health."], template)
            self.assertEqual(gaps, [])

    def test_a_percent_sign_after_a_pair_belongs_to_both_halves(self):
        # Youmuu's 3142: "@MeleeItemCalcValueB@ | @RangedItemCalcValueB@" then "% Move Speed" read "30 ranged% Move Speed".
        table = {**self.RANGE_TABLE, "Item_Range_Mod_1_Dynamic": "%i:meleeActive%@MeleeValue*100@",
                 "Item_Range_Mod_2_Dynamic": "%i:rangedActive%@RangedValue*100@"}
        out = render("Gain {{ Item_Range_Mod_@ChampRange@_Dynamic }}% Move Speed %i:x%", Spell(self.RANGE, ranks=[1]), table, [])
        self.assertEqual(out, ["Gain ", {"split": [{"b": [9.0], "pct": True, "sign": True}, {"b": [6.0], "pct": True, "sign": True}],
                                         "n": "MeleeValue|RangedValue"}, " Move Speed %i:x%"])

    def test_a_percent_sign_written_the_german_or_turkish_way_is_still_the_pairs(self):
        # 26.23: German writes "@MeleeValue*100@&nbsp;%" (Steel Shoulderguards 3854 read "?"),
        # Turkish "%@MeleeValue*100@" (its sign was lost: "50 / 30" for 50% / 30%).
        split = {"split": [{"b": [9.0], "pct": True, "sign": True}, {"b": [6.0], "pct": True, "sign": True}],
                 "n": "MeleeValue|RangedValue"}
        german = {**self.RANGE_TABLE,
                  "Item_Range_Type_Melee": "(<attention>%i:meleeActive%@MeleeValue*100@&nbsp;%</attention> | %i:rangedInactive%<if0is0>@RangedValue*100@&nbsp;%</if0is0>)",
                  "Item_Range_Type_Ranged": "(%i:meleeInactive%<if0is0>@MeleeValue*100@&nbsp;%</if0is0> | <attention>%i:rangedActive%@RangedValue*100@&nbsp;%</attention>)"}
        turkish = {**self.RANGE_TABLE,
                   "Item_Range_Type_Melee": "(<attention>%i:meleeActive%%@MeleeValue*100@</attention> | %i:rangedInactive%<if0is0>%@RangedValue*100@</if0is0>)",
                   "Item_Range_Type_Ranged": "(%i:meleeInactive%<if0is0>%@MeleeValue*100@</if0is0> | <attention>%i:rangedActive%%@RangedValue*100@</attention>)"}
        for table in (german, turkish):
            gaps: list[str] = []
            out = render("Deals {{ Item_Melee_Ranged_Split }} of current Health.", Spell(self.RANGE, ranks=[1]), table, gaps)
            self.assertEqual(out, ["Deals ", split, " of current Health."])
            self.assertEqual(gaps, [])

    def test_a_percent_sign_beside_a_pair_in_the_sentence_belongs_to_both_halves_in_every_language(self):
        # Hexplate 3073: German "…@BonusAS@&nbsp;% Angriffstempo", Turkish "%@BonusAS@ Saldırı Hızı".
        table = {**self.RANGE_TABLE, "Item_Range_Mod_1_Dynamic": "%i:meleeActive%@MeleeValue*100@",
                 "Item_Range_Mod_2_Dynamic": "%i:rangedActive%@RangedValue*100@"}
        split = {"split": [{"b": [9.0], "pct": True, "sign": True}, {"b": [6.0], "pct": True, "sign": True}],
                 "n": "MeleeValue|RangedValue"}
        plain = {"split": [{"b": [9.0]}, {"b": [6.0]}], "n": "MeleeValue|RangedValue"}
        spell = Spell(self.RANGE, ranks=[1])
        pair = "{{ Item_Range_Mod_@ChampRange@_Dynamic }}"
        self.assertEqual(render(f"Erhalte <speed>{pair}&nbsp;% Lauftempo</speed>.", spell, table, []),
                         ["Erhalte <speed>", split, " Lauftempo</speed>."])
        self.assertEqual(render(f"<speed>%{pair} Hareket Hızı</speed> kazandırır.", spell, table, []),
                         ["<speed>", split, " Hareket Hızı</speed> kazandırır."])
        # An icon's closing "%" is no percent sign.
        self.assertEqual(render(f"%i:cooldown%{pair} %i:x%", spell, table, []), ["%i:cooldown%", plain, " %i:x%"])

    def test_a_selector_riot_has_no_string_for_is_a_gap(self):
        spell = Spell({"values": {"GameModeInteger": [1.0] * 7}}, ranks=[1])
        gaps: list[str] = []
        render("{{ T_@GameModeInteger@ }}", spell, {"T_2": "Arena text."}, gaps)
        self.assertTrue(gaps)


class MayhemSpellFieldTests(unittest.TestCase):
    """Mayhem's own cooldown and ammo recharge sit in two fields the bins print as hashes."""

    RECORD = {"Characters/Ashe/CharacterRecords/Root": {"__type": "CharacterRecord", "spellNames": ["Volley", "BardW"]}}

    def owners(self, cooldown_key: str, ammo_key: str):
        # Ashe W 26.23: Rift 18/14.5/11/7.5/4, Mayhem 18/17/16/15/14. Bard W: Rift recharge 18, Mayhem 10.
        objects = {
            "Characters/Ashe/Spells/VolleyAbility/Volley": {"mSpell": {
                "DataValues": [{"name": "Arrows", "values": [7.0] * 7}],
                "cooldownTime": [18.0, 18.0, 14.5, 11.0, 7.5, 4.0, 4.0],
                cooldown_key: {"cherry": {"value": [9.0] * 7}, "Kiwi": {"value": [18.0, 18.0, 17.0, 16.0, 15.0, 14.0, 14.0]}}}},
            "Characters/Ashe/Spells/BardWAbility/BardW": {"mSpell": {
                "DataValues": [{"name": "Shrines", "values": [3.0] * 7}],
                "cooldownTime": [0.0] * 7, "mAmmoRechargeTime": [18.0] * 7,
                ammo_key: {"Kiwi": {"value": [10.0] * 7}}}}}
        return spell_owners(objects, self.RECORD)

    def test_the_mayhem_cooldown_replaces_the_rift_one(self):
        for cooldown_key, ammo_key in (("{f9c2333e}", "{b08bc498}"), ("cooldownTimeModeOverride", "AmmoRechargeTimeModeOverride")):
            owners = self.owners(cooldown_key, ammo_key)
            self.assertEqual(owners["Q"]["spell"].slot("Cooldown", None), {"b": [18.0, 17.0, 16.0, 15.0, 14.0]})
            self.assertEqual(owners["W"]["spell"].slot("AmmoRechargeTime", None), {"b": [10.0]})

    def test_another_modes_cooldown_is_not_mayhems(self):
        objects = {"Characters/Ashe/Spells/VolleyAbility/Volley": {"mSpell": {
            "DataValues": [{"name": "Arrows", "values": [7.0] * 7}],
            "cooldownTime": [18.0, 18.0, 14.5, 11.0, 7.5, 4.0, 4.0], "{f9c2333e}": {"cherry": {"value": [9.0] * 7}}}}}
        self.assertEqual(spell_owners(objects, self.RECORD)["Q"]["spell"].slot("Cooldown", None),
                         {"b": [18.0, 14.5, 11.0, 7.5, 4.0]})


class SlotSuffixTest(unittest.TestCase):
    def test_a_decimals_suffix_reads_the_value_it_names(self):
        # `@ShieldDuration.1@` (Rumble W), `@GraceWindow.2@`: the suffix is how many decimals Riot prints.
        spell = Spell({"values": {"ShieldDuration": [1.5] * 7, "Reduction": [0.33333] * 7}}, ranks=[1, 2, 3, 4, 5])
        self.assertEqual(spell.slot("ShieldDuration.1", None), {"b": [1.5]})
        self.assertEqual(spell.slot("Reduction.0", 100.0), {"b": [33.333]})


class OtherSpellEffectTest(unittest.TestCase):
    def test_another_spells_effect_amount_is_read_from_that_spell(self):
        # Kai'Sa P 26.23: "@spell.KaisaQ:Effect6Amount@" = the 100 bonus AD that evolves Q.
        spells = {"KaisaQ": {"calculations": {"C": {"__type": "GameCalculation", "mFormulaParts": []}},
                             "effects": [None, None, None, None, None, [100.0] * 7]}}
        spell = Spell({}, ranks=[1], spells=spells)
        self.assertEqual(spell.slot("spell.KaisaQ:Effect6Amount", None), {"b": [100.0]})
        with self.assertRaises(Gap):
            spell.slot("spell.KaisaQ:Effect7Amount", None)
        with self.assertRaises(Gap):
            spell.slot("spell.KaisaQ:Effect1Amount", None)


class CounterLineTest(unittest.TestCase):
    PER_STACK = {"b": [30.0], "n": "HealthGainPerStack"}
    TOTAL = {"b": [0.0], "r": [{"s": "stacks.{14cf4ae0}", "c": [30.0], "u": "per"}], "n": "HealthGained"}
    MARK = {"b": [0.0], "r": [{"s": "stacks.{64290302}", "c": [5.0], "u": "per"}], "pct": True, "n": "QMarkBonus"}

    def test_a_running_total_of_a_number_the_text_gives_is_dropped(self):
        head = ["Immobilizing a champion grants ", self.PER_STACK, " max Health."]
        for label in ("Total Health Gained: <scaleHealth>", "체력 획득량: 총 <scaleHealth>", "Toplam Can: <scaleHealth>%"):
            parts = [*head[:2], head[2] + "<br><br>" + label, self.TOTAL, "</scaleHealth>"]
            self.assertEqual(drop_counter_lines(parts), head, label)

    def test_a_per_stack_bonus_the_text_gives_nowhere_else_is_kept(self):
        # Kindred P, 26.23: the only place the tooltip says what a Mark gives. English has a colon in
        # front of the list and lost the three bonuses; Korean has none and kept them.
        parts = ["After ", {"b": [4.0], "n": "InitialMarkThreshold"}, " Marks, Kindred gains range.<br><br>Marks empower"
                 " Kindred's basic Abilities:<li><spellName>Dance of Arrows</spellName> grants an additional <attackSpeed>",
                 self.MARK, " Attack Speed</attackSpeed>"]
        self.assertEqual(drop_counter_lines(parts), parts)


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
