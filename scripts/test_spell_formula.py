"""Offline checks for the spell formula evaluator (trees shaped like CommunityDragon's)."""
import contextlib
import io
import json
import math
import unittest
from unittest import mock

from cdragon_entity_adapters import champion_spell_numbers
import spell_formula
from spell_formula import evaluate, run

# Caitlyn R as read from caitlyn.bin on 2026-11-15 (Mac mini): base + 100% bonus AD, times
# 1 + 0.3 x crit chance x (crit damage - 1)
CAITLYN_R = {
    "values": {"RBaseDamage": [125.0, 300.0, 475.0, 650.0, 825.0, 1000.0, 1175.0], "RADRatio": 1.0,
               "CriticalStrikeModifier": 0.3},
    "calculations": {"RTotalDamage": {
        "__type": "GameCalculation",
        "mFormulaParts": [
            {"__type": "NamedDataValueCalculationPart", "mDataValue": "RBaseDamage"},
            {"__type": "StatByNamedDataValueCalculationPart", "mDataValue": "RADRatio", "mStat": 2, "mStatFormula": 2},
        ],
        "mMultiplier": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
            {"__type": "NumberCalculationPart", "mNumber": 1.0},
            {"__type": "ProductOfSubPartsCalculationPart",
             "mPart1": {"__type": "StatByNamedDataValueCalculationPart", "mDataValue": "CriticalStrikeModifier", "mStat": 8},
             "mPart2": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                 {"__type": "StatByCoefficientCalculationPart", "mCoefficient": 1.0, "mStat": 9},
                 {"__type": "NumberCalculationPart", "mNumber": -1.0}]}},
        ]},
    }},
}

HEADSHOT = {
    "values": {},
    "calculations": {
        "Bonus": {"__type": "GameCalculation", "mFormulaParts": [
            {"__type": "ByCharLevelBreakpointsCalculationPart", "mLevel1Value": 0.6,
             "mBreakpoints": [{"__type": "Breakpoint", "mLevel": 7, "mAdditionalBonusAtThisLevel": 0.1},
                              {"__type": "Breakpoint", "mLevel": 13, "mAdditionalBonusAtThisLevel": 0.1}]}]},
        "Alias": {"__type": "GameCalculationModified", "mModifiedGameCalculation": "Bonus",
                  "mMultiplier": {"__type": "NumberCalculationPart", "mNumber": 2.0}},
        "ByKey": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "{f3cbe7b2}", "mSpellCalculationKey": "Bonus"}]},
        "Odd": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "SomeUnknownCalculationPart"}]},
    },
}


class EvaluatorTests(unittest.TestCase):
    def test_caitlyn_r_by_hand(self):
        stats = {"bonus_ad": 100, "crit_chance": 1.0, "crit_damage": 1.75}
        result, missing = evaluate(CAITLYN_R, "RTotalDamage", rank=3, stats=stats)
        self.assertEqual(missing, [])
        self.assertAlmostEqual(result, (650 + 100) * (1 + 0.3 * 1.0 * 0.75))
        no_crit, _ = evaluate(CAITLYN_R, "RTotalDamage", rank=1, stats={**stats, "crit_chance": 0})
        self.assertAlmostEqual(no_crit, 400.0)

    def test_missing_inputs_are_named_never_guessed(self):
        result, missing = evaluate(CAITLYN_R, "RTotalDamage", rank=3, stats={"bonus_ad": 100})
        self.assertIsNone(result)
        self.assertEqual(missing, ["input crit_chance", "input crit_damage"])
        result, missing = evaluate(HEADSHOT, "Odd", stats={"level": 1})
        self.assertIsNone(result)
        self.assertEqual(missing, ["part type SomeUnknownCalculationPart"])
        result, missing = evaluate({"calculations": {"X": {"__type": "StatByCoefficientCalculationPart",
                                                           "mCoefficient": 1, "mStat": 77}}}, "X")
        self.assertEqual(missing, ["stat code 77"])

    def test_a_null_coefficient_is_named_not_a_crash(self):
        calc = {"calculations": {"X": {"__type": "StatByCoefficientCalculationPart",
                                       "mCoefficient": None, "mStat": 12, "mStatFormula": 2}}}
        self.assertEqual(evaluate(calc, "X", stats={"bonus_health": 1000}), (None, ["mCoefficient null"]))

    def test_stat_codes_pinned_by_riot_names(self):
        calc = {"calculations": {"Shield": {"__type": "StatByCoefficientCalculationPart",
                                            "mCoefficient": 0.1, "mStat": 12, "mStatFormula": 2},
                                 "AS": {"__type": "StatByCoefficientCalculationPart",
                                        "mCoefficient": -0.4, "mStat": 4}}}
        self.assertEqual(evaluate(calc, "Shield", stats={"bonus_health": 1000}), (100.0, []))
        # Kai'Sa E cast time: stat 4 with formula 0 (total); only bonus attack speed is pinned
        self.assertEqual(evaluate(calc, "AS", stats={"attack_speed": 0.5}), (None, ["stat code 4 formula 0"]))

    def test_a_fieldless_breakpoint_stops_the_per_level_bonus(self):
        # Camille Q 26.22: 40% + 4% per level with a bare {mLevel: 17} = the wiki's "40% - 100% (based on level)"
        camille = {"calculations": {"Conversion": {"__type": "GameCalculation", "mFormulaParts": [
            {"__type": "ByCharLevelBreakpointsCalculationPart", "mLevel1Value": 0.4, "mInitialBonusPerLevel": 0.04,
             "mBreakpoints": [{"__type": "Breakpoint", "mLevel": 17}]}]}}}
        for level, expected in ((1, 0.4), (16, 1.0), (17, 1.0), (18, 1.0)):
            self.assertAlmostEqual(evaluate(camille, "Conversion", stats={"level": level})[0], expected)

    def test_level_breakpoints_references_and_modified(self):
        for level, expected in ((1, 0.6), (6, 0.6), (7, 0.7), (13, 0.8), (18, 0.8)):
            self.assertAlmostEqual(evaluate(HEADSHOT, "Bonus", stats={"level": level})[0], expected)
        self.assertAlmostEqual(evaluate(HEADSHOT, "Alias", stats={"level": 13})[0], 1.6)
        self.assertAlmostEqual(evaluate(HEADSHOT, "ByKey", stats={"level": 7})[0], 0.7)

    def test_default_stat_is_ap_and_hashed_names_resolve(self):
        ryze = {"values": {"APAmp": 0.15},
                "calculations": {"{92bc0080}": {"__type": "GameCalculation", "mFormulaParts": [
                    {"__type": "StatByCoefficientCalculationPart", "mCoefficient": 0.05}]},
                    "Amp": {"__type": "GameCalculation", "mFormulaParts": [
                        {"__type": "NamedDataValueCalculationPart", "mDataValue": "{61ced9e2}"}]}}}
        self.assertAlmostEqual(evaluate(ryze, "{92bc0080}", stats={"ap": 200})[0], 10.0)
        self.assertAlmostEqual(evaluate(ryze, "Amp")[0], 0.15)   # {61ced9e2} = fnv1a("APAmp")


class MorePartTests(unittest.TestCase):
    def test_stacks_per_level_tables_and_clamps(self):
        spell = {"values": {"PerStack": 5.0}, "calculations": {
            "Feast": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "BuffCounterByNamedDataValueCalculationPart", "mBuffName": "Feast", "mDataValue": "PerStack"}]},
            "Jax": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "BuffCounterByCoefficientCalculationPart", "mBuffName": "JaxPassive", "mCoefficient": 0.1}]},
            "Clamp": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "ClampSubPartsCalculationPart", "mFloor": 0.0, "mCeiling": 1.0,
                 "mSubparts": [{"__type": "NumberCalculationPart", "mNumber": 1.4}]}]},
        }}
        self.assertEqual(evaluate(spell, "Feast", stats={"stacks.Feast": 6}), (30.0, []))
        self.assertEqual(evaluate(spell, "Feast"), (None, ["input stacks.Feast"]))
        self.assertAlmostEqual(evaluate(spell, "Jax", stats={"stacks": 8})[0], 0.8)
        self.assertEqual(evaluate(spell, "Clamp")[0], 1.0)

    def test_buff_elapsed_is_an_input_fraction(self):
        # Udyr E {aedeb4cc}, cut from the 26.22 bin: clamp(1 - 2 x elapsed(UdyrEActivation), 0.3, 1).
        # The wiki's "decays to 30% effectiveness" is the floor this reaches when the buff runs out.
        udyr = {"calculations": {"{aedeb4cc}": {"__type": "GameCalculation", "mFormulaParts": [
            {"__type": "ClampSubPartsCalculationPart", "mCeiling": 1.0, "mFloor": 0.30000001192092896, "mSubparts": [
                {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                    {"__type": "NumberCalculationPart", "mNumber": 1.0},
                    {"__type": "ProductOfSubPartsCalculationPart",
                     "mPart1": {"__type": "NumberCalculationPart", "mNumber": -1.0},
                     "mPart2": {"__type": "PercentageOfBuffNameElapsed", "buffName": "{c295b00e}",
                                "Coefficient": 2.0}}]}]}]}}}
        self.assertEqual(evaluate(udyr, "{aedeb4cc}", stats={"elapsed.{c295b00e}": 0}), (1.0, []))
        self.assertAlmostEqual(evaluate(udyr, "{aedeb4cc}", stats={"elapsed.{c295b00e}": 0.25})[0], 0.5)
        self.assertAlmostEqual(evaluate(udyr, "{aedeb4cc}", stats={"elapsed": 1})[0], 0.3)
        self.assertEqual(evaluate(udyr, "{aedeb4cc}"), (None, ["input elapsed.{c295b00e}"]))

    def test_interpolation_curves_from_real_trees(self):
        # Cut from the 26.22 bins via the adapter. Yasuo passive ShieldValue is flagged: the wiki's
        # "125+((600-125)/17*(x-1)*(0.7025+0.0175*(x-1)))" at every level. Rek'Sai passive HealAmount
        # (named part, 0.09 - 0.2 of max health) is the wiki's "9 + (20-9)/17*(x-1)" % at every level.
        yasuo = {"calculations": {"ShieldValue": {"__type": "GameCalculation", "mFormulaParts": [
            {"__type": "ByCharLevelInterpolationCalculationPart", "mEndValue": 600.0,
             "mScaleByStatProgressionMultiplier": True, "mStartValue": 125.0}]}}}
        reksai = {"values": {"HealPercentStartValue": 0.09, "HealPercentEndValue": 0.2}, "calculations": {
            "HealAmount": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "StatBySubPartCalculationPart", "mStat": 12, "mSubpart": {
                    "EndDataValue": "HealPercentEndValue", "StartDataValue": "HealPercentStartValue",
                    "__type": "{ee18a47b}"}}]}}}
        for x in range(1, 19):
            self.assertAlmostEqual(evaluate(yasuo, "ShieldValue", stats={"level": x})[0],
                                   125 + ((600 - 125) / 17 * (x - 1) * (0.7025 + 0.0175 * (x - 1))))
            self.assertAlmostEqual(evaluate(reksai, "HealAmount", stats={"level": x, "health": 1000})[0],
                                   10 * (9 + (20 - 9) / 17 * (x - 1)))

    def test_cooldown_multiplier_is_haste(self):
        # Taric passive CDR, cut from the 26.22 bin via the adapter: 1 + (1 + CooldownMultiplier x -1). The wiki's Bravado
        # table reads "1 + ( Haste / ( Haste + 100 ) )" seconds at 0, 10, ... 100 ability haste.
        taric = {"calculations": {"CDR": {"__type": "GameCalculation",
            "mFormulaParts": [{"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                {"__type": "NumberCalculationPart", "mNumber": 1.0},
                {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                    {"__type": "NumberCalculationPart", "mNumber": 1.0},
                    {"__type": "ProductOfSubPartsCalculationPart",
                     "mPart1": {"__type": "CooldownMultiplierCalculationPart"},
                     "mPart2": {"__type": "NumberCalculationPart", "mNumber": -1.0}}]}]}]}}}
        for haste in range(0, 101, 10):
            self.assertAlmostEqual(evaluate(taric, "CDR", stats={"ability_haste": haste})[0],
                                   1 + haste / (haste + 100))
        self.assertEqual(evaluate(taric, "CDR"), (None, ["input ability_haste"]))

    def test_rare_fields_pinned_by_published_numbers(self):
        # Cut from the 26.22 Kiwi augment bin. OutputType 2 leaves the number as it is: the wiki's ARAM: Mayhem
        # augment data gives Don't Change the Channel "50 to 200 (+ 50% AD) (+ 25% AP) (+ 10% bonus health)"
        # with OutputType on the AD part, and Sap Magic "80 to 300 (+ 5% bonus health)" with it on the only part.
        channel = {"calculations": {"Calc_Shield": calc(
            {"__type": "ByCharLevelInterpolationCalculationPart", "mEndValue": 200.0, "mStartValue": 50.0},
            {"OutputType": 2, "__type": SC, "mCoefficient": 0.5, "mStat": 2}, {"__type": SC, "mCoefficient": 0.25},
            {"__type": SC, "mCoefficient": 0.1, "mStat": 12, "mStatFormula": 2})}}
        self.assertEqual(evaluate(channel, "Calc_Shield", stats={"level": 1, "ad": 100, "ap": 100, "bonus_health": 1000}),
                         (50.0 + 50 + 25 + 100, []))
        # Only value 2 on the coefficient part is pinned: Titan's Pulse (named-data-value part) has no wiki number.
        titan = {"values": {"bHealth_Ratio": 0.03}, "calculations": {"{02cf8f9f}": calc(
            {"OutputType": 2, "__type": SV, "mDataValue": "bHealth_Ratio", "mStat": 12})}}
        self.assertEqual(evaluate(titan, "{02cf8f9f}", stats={"health": 2000}),
                         (None, ["field OutputType on StatByNamedDataValueCalculationPart"]))
        other = {"calculations": {"X": calc({"OutputType": 1, "__type": SC, "mCoefficient": 0.5, "mStat": 2})}}
        self.assertEqual(evaluate(other, "X", stats={"ad": 100}), (None, ["OutputType 1"]))
        # Stat 22 is not pinned: Totentanz Calc_Heal 250 - 1000 + 10 x stat 29 + 10 x stat 22 matches the wiki's
        # A Dance with Death "(+ 10 per 1 flat magic penetration)", but the wiki may have read the same bin, and
        # no one has measured it in game. It stays a named gap until then.
        dance = {"calculations": {"Calc_Heal": calc(
            {"__type": "ByCharLevelInterpolationCalculationPart", "mEndValue": 1000.0, "mStartValue": 250.0},
            {"__type": SC, "mCoefficient": 10.0, "mStat": 29}, {"__type": SC, "mCoefficient": 10.0, "mStat": 22})}}
        self.assertEqual(evaluate(dance, "Calc_Heal", stats={"level": 18, "lethality": 10, "flat_magic_penetration": 15}),
                         (None, ["stat code 22"]))
        # Stat 31 is attack range. Sterak's Gage (items bin, 15.20 - 26.22) names its only stat-31 calc ChampRange:
        # clamp(0.01 x base stat 31, 2, 3), which on every champion record's attackRangeModifiable gives 2 for
        # all 89 melee ranges (125 - 175) and 3 for every range of 300 and up (Nilah's 225 alone falls between).
        sterak = {"calculations": {"ChampRange": calc({"__type": "ClampSubPartsCalculationPart", "mCeiling": 3.0, "mFloor": 2.0,
            "mSubparts": [{"__type": SS, "mStat": 31, "mStatFormula": 1, "mSubpart": {"__type": N, "mNumber": 0.009999999776482582}}]})}}
        self.assertEqual(evaluate(sterak, "ChampRange", stats={"base_attack_range": 125}), (2.0, []))
        self.assertEqual(evaluate(sterak, "ChampRange", stats={"base_attack_range": 550}), (3.0, []))
        # The bonus formula is Urgot's: CastRange 700 + bonus stat 31, wiki "scales with bonus attack range".
        self.assertEqual(evaluate(STATS, "UrgotPassive.CastRange", stats={"bonus_attack_range": 50}), (750.0, []))

    def test_rank_override_and_conditional_flag(self):
        # Akali Q MinionDamage (26.22): Damage x BonusDamageToMinions (1.0) with mOverrideSpellLevel 5. Her patch
        # history: "At rank 5, deals 33.3% bonus damage to minions and monsters", later 25%, now removed (1.0).
        # At rank 5 every reading of the field gives Damage at rank 5; at other ranks nothing says which applies.
        akali = {"values": {"BaseDamageNamed": [20.0, 45.0, 70.0, 95.0, 120.0, 145.0, 170.0], "tADRatio": 0.65,
                            "BonusDamageToMinions": 1.0, "APRatio": 0.6}, "calculations": {
            "Damage": calc({"__type": NV, "mDataValue": "BaseDamageNamed"}, {"__type": SV, "mDataValue": "tADRatio", "mStat": 2},
                           {"__type": SV, "mDataValue": "APRatio"}),
            "MinionDamage": {"__type": "GameCalculationModified", "mModifiedGameCalculation": "Damage", "mMultiplier": {
                "__type": NV, "mDataValue": "BonusDamageToMinions"}, "mOverrideSpellLevel": 5}}}
        stats = {"ad": 100, "ap": 100}
        self.assertAlmostEqual(evaluate(akali, "MinionDamage", rank=5, stats=stats, mode=None)[0], 145 + 65 + 60)  # "45 to 145"
        self.assertEqual(evaluate(akali, "MinionDamage", rank=1, stats=stats, mode=None),
                         (None, ["mOverrideSpellLevel 5 at rank 1"]))
        # Zed passive FinalDamage carries {353099b0} and no default. Its true branch is the wiki's "5 to 10 for 3"
        # (levels 1, 7, 17) % of the target's maximum health; the false branch still has no number.
        zed = {"values": {"CurrentHealthThreshold": 0.5, "ShenZedQuestBonus": 0.02}, "calculations": {
            "FinalDamage": {"DamageType": 1, "__type": "GameCalculationConditional", "mConditionalCalculationRequirements": {
                "__type": "HasAllSubRequirementsCastRequirement", "mSubRequirements": [
                    {"__type": "HasBuffCastRequirement", "mBuffName": "{0f6b8c16}", "mInvertResult": True},
                    {"DataValue": "CurrentHealthThreshold", "__type": "AboveHealthPercentCastRequirement", "mInvertResult": True}]},
                "mConditionalGameCalculation": "TotalDamage", "{353099b0}": True},
            "MaxHPDamage": {"__type": "GameCalculationConditional", "mConditionalCalculationRequirements": {
                "__type": "HasBuffCastRequirement", "mBuffName": "{ecbd8e2e}"}, "mConditionalGameCalculation": "{ad3d785f}",
                "mDefaultGameCalculation": "{6a1a62e9}"},
            "TotalDamage": calc({"__type": SS, "mStat": 12, "mSubpart": {"__type": "{f3cbe7b2}", "mSpellCalculationKey": "MaxHPDamage"},
                                 "{a8cb9c14}": True}),
            "{6a1a62e9}": calc({"__type": "ByCharLevelBreakpointsCalculationPart", "mBreakpoints": [
                {"__type": "Breakpoint", "mAdditionalBonusAtThisLevel": 0.025, "mLevel": lv} for lv in (7, 17, 25)],
                "mLevel1Value": 0.05}),
            "{ad3d785f}": calc({"__type": "{f3cbe7b2}", "mSpellCalculationKey": "{6a1a62e9}"},
                               {"__type": NV, "mDataValue": "ShenZedQuestBonus"})}}
        for level, share in ((1, 0.05), (6, 0.05), (7, 0.075), (16, 0.075), (17, 0.1), (18, 0.1)):
            self.assertAlmostEqual(evaluate(zed, "FinalDamage", stats={
                "level": level, "target_health": 1000, "condition.FinalDamage": 1, "condition.MaxHPDamage": 0})[0], 1000 * share)
        self.assertEqual(evaluate(zed, "FinalDamage", stats={"level": 1, "target_health": 1000, "condition.FinalDamage": 0}),
                         (None, ["condition.FinalDamage = 0 has no default calculation"]))
        zed["calculations"]["FinalDamage"]["{353099b0}"] = False  # only the value seen (true) is pinned
        self.assertEqual(evaluate(zed, "FinalDamage", stats={"level": 1, "target_health": 1000, "condition.FinalDamage": 1,
                                                              "condition.MaxHPDamage": 0}), (None, ["{353099b0} False"]))


# Cut from the live CommunityDragon bins (latest = 26.22, read 2026-11-15) through
# cdragon_entity_adapters; each expected number is Riot's own (wiki tooltip or a data value).
N, NV, SC, SV, SS = ("NumberCalculationPart", "NamedDataValueCalculationPart", "StatByCoefficientCalculationPart",
                     "StatByNamedDataValueCalculationPart", "StatBySubPartCalculationPart")
GC = "GameCalculation"


def calc(*parts, **extra):
    return {"__type": GC, "mFormulaParts": list(parts), **extra}


KATARINA_R = {"calculations": {"ADDamageCalc": calc(
    {"__type": SS, "mStat": 2, "mStatFormula": 2, "mSubpart": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
        {"__type": "ProductOfSubPartsCalculationPart", "mPart1": {"__type": N, "mNumber": 0.16},
         "mPart2": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
             {"__type": N, "mNumber": 1.0}, {"__type": SC, "mCoefficient": 3.125, "mStat": 4, "mStatFormula": 2}]}}]}})}}
KAISA_E = {"effects": [[0.55, 0.55, 0.6, 0.65, 0.7, 0.75, 0.75], 4.0, 1.2, 0.5], "calculations": {
    "TotalMovespeed": calc({"__type": "ClampSubPartsCalculationPart", "mCeiling": 2.0, "mFloor": 1.0, "mSubparts": [
        {"__type": SC, "mCoefficient": 1.0, "mStat": 4, "mStatFormula": 2}, {"__type": N, "mNumber": 1.0}]},
        mMultiplier={"__type": "EffectValueCalculationPart", "mEffectIndex": 1}),
    "TotalCastTime": calc({"__type": "ClampSubPartsCalculationPart", "mCeiling": None, "mFloor": 0.6, "mSubparts": [
        {"__type": "EffectValueCalculationPart", "mEffectIndex": 3}, {"__type": SC, "mCoefficient": -0.4, "mStat": 4}]})}}
STATS = {
    "values": {"BaseMoveSpeed": 45.0, "Omnivamp": [0.125, 0.15, 0.175, 0.2, 0.225, 0.25, 0.275],
               "Omnivamp_LifeStealScaling": 0.5, "ShieldPercMissingHP": 0.175,
               "BaseShield": [-20.0, 10.0, 40.0, 70.0, 100.0, 130.0, 160.0], "HPCost": 0.08,
               "CloneBasePercentDamage": 0.015, "ClonePercentDamagePerBounty": 0.01, "BaseOnHitDamage": 3.0},
    "calculations": {
        "PykeW.MoveSpeed": calc({"__type": NV, "mDataValue": "BaseMoveSpeed"}, {"__type": SC, "mCoefficient": 2.0, "mStat": 29}),
        "AmbessaR.Calc_Omnivamp": calc({"__type": NV, "mDataValue": "Omnivamp"},
                                       {"__type": SV, "mDataValue": "Omnivamp_LifeStealScaling", "mStat": 18}),
        "UrgotPassive.CastRange": calc({"__type": N, "mNumber": 700.0}, {"__type": SC, "mCoefficient": 1.0, "mStat": 31, "mStatFormula": 2}),
        "OlafW.ShieldCalc": calc({"__type": NV, "mDataValue": "BaseShield"}, {"__type": SS, "mStat": 16, "mSubpart": {
            "__type": SV, "mDataValue": "ShieldPercMissingHP", "mStat": 12}}),
        "ZacQ.HealthCostTooltip": calc({"__type": "ProductOfSubPartsCalculationPart", "mPart1": {"__type": NV, "mDataValue": "HPCost"},
                                        "mPart2": {"__type": "ProductOfSubPartsCalculationPart",
                                                   "mPart1": {"__type": SC, "mCoefficient": 1.0, "mStat": 12},
                                                   "mPart2": {"__type": SC, "mCoefficient": 1.0, "mStat": 14}}}),
        "PercentWolfDamage": calc({"__type": NV, "mDataValue": "CloneBasePercentDamage"}, {
            "__type": "BuffCounterByNamedDataValueCalculationPart", "mBuffName": "{64290302}",
            "mDataValue": "ClonePercentDamagePerBounty", "mIconKey": "%i:kindredPassiveIcon%"}),
        "KindredW.{fe248f68}": {"DamageType": 1, "__type": "GameCalculationModified", "mModifiedGameCalculation": "PercentWolfDamage",
                                "mMultiplier": {"__type": SS, "mStat": 13, "mSubpart": {"__type": N, "mNumber": 1.0}, "{a8cb9c14}": True}},
        "MissingHealthPercent": calc({"__type": NV, "mDataValue": "BaseOnHitDamage"}, {"__type": SC, "mCoefficient": 0.03},
                                     mMultiplier={"__type": N, "mNumber": 0.01}),
        "EkkoW.{79b6144b}": {"DamageType": 1, "__type": "GameCalculationModified", "mModifiedGameCalculation": "MissingHealthPercent",
                             "mMultiplier": {"__type": SC, "mCoefficient": 1.0, "mStat": 15, "{a8cb9c14}": True}},
    }}
LEVELS = {
    "values": {"OnHitBaseDamage": 10.0, "OnHitPerLevel": 3.0, "Level1Value": 12.0, "AdditionalBonusAtThisLevel": -2.0,
               "BonusPerLevelAtAndAfter": 0.0, "KaynAssMinValue": 0.2, "KaynAssMaxValue": 0.4, "ModesBonusMaxTraps": 0.0,
               "ShieldBADRatio": 0.35},
    "calculations": {
        "IreliaP.OnHitBonus": calc({"__type": "{b22609db}", "{91d404a5}": "OnHitBaseDamage", "{b2cd0eb0}": "OnHitPerLevel"},
                                   {"__type": SC, "mCoefficient": 0.2, "mStat": 2, "mStatFormula": 2}),
        "GragasP.HealCooldown": calc({"__type": "{4ce08984}", "{91d404a5}": "Level1Value", "{9823b29a}": [
            {"__type": "{0333530c}", "level": lv, "{ae9b464d}": "AdditionalBonusAtThisLevel",
             "{b0d8b2ac}": "BonusPerLevelAtAndAfter"} for lv in (6, 11, 16)], "{bbd778a2}": "BonusPerLevelAtAndAfter"}),
        "KaynP.KaynAssBonusDamage": calc({"EndDataValue": "KaynAssMaxValue", "StartDataValue": "KaynAssMinValue", "__type": "{ee18a47b}"}),
        "AkshanP.TotalShieldAmount": calc({"__type": "ByCharLevelInterpolationCalculationPart", "mEndValue": 280.0,
                                           "mScaleByStatProgressionMultiplier": True, "mStartValue": 40.0},
                                          {"__type": SV, "mDataValue": "ShieldBADRatio", "mStat": 2, "mStatFormula": 2}),
        "NidaleeW.MaxTraps": calc({"__type": "ByCharLevelBreakpointsCalculationPart", "mBreakpoints": [
            {"__type": "Breakpoint", "mAdditionalBonusAtThisLevel": 2.0, "mLevel": lv} for lv in (6, 11, 16)], "mLevel1Value": 4.0},
            {"__type": NV, "mDataValue": "ModesBonusMaxTraps"}),
        "IreliaP.SingleStackAS": calc({"__type": "ByCharLevelInterpolationCalculationPart", "mEndValue": 25.0, "mStartValue": 10.0}),
        "HweiQE.{a8f705ac}": calc({"__type": "ByCharLevelInterpolationCalculationPart", "mEndValue": 30.0,
                                   "mScalePastDefaultMaxLevel": False, "mStartValue": 15.0}),
        "KatarinaP.TotalDamage": calc({"__type": "ByCharLevelFormulaCalculationPart", "values": [
            0.0, 68.1846, 72.1385, 76.8615, 82.3538, 88.6154, 95.6462, 103.446, 112.015, 121.354, 131.462, 142.338, 153.985,
            166.4, 179.585, 193.538, 208.262, 223.754, 240.015, 257.046, 274.846, 293.415, 312.754, 332.862, 353.738, 375.385,
            397.8, 420.985, 444.938, 469.662, 495.154]}),
    }}
MISC = {
    "values": {"Damage": [15.0, 50.0, 85.0, 120.0, 155.0, 190.0, 225.0], "bADRatio": [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15],
               "BaseHealing": [20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0], "BonusHealPerFury": [0.05, 0.5, 0.95, 1.4, 1.85, 2.3, 2.75],
               "APRatio": 0.3, "APRatioPerFury": 0.012, "ManaPercentDamagePercent": 0.07, "StartingRadius": 275.0, "PI": 3.14159,
               "OuterRadiusAreaPerStack": 900.0, "InversePI": 0.31831},
    "effects": [[80.0, 80.0, 130.0, 180.0, 230.0, 280.0, 280.0], [1.6, 1.6, 1.7, 1.8, 1.9, 2.0, 2.0]],
    "calculations": {
        "ChoGathW.TotalDamageTooltip": calc({"__type": "EffectValueCalculationPart", "mEffectIndex": 1}, {"__type": SC, "mCoefficient": 0.7}),
        "FioraQ.BonusPart": calc({"__type": SS, "mStat": 2, "mStatFormula": 2, "mSubpart": {"__type": NV, "mDataValue": "BADRatio"}}),
        "TotalDamage": calc({"__type": NV, "mDataValue": "Damage"}, {"__type": SC, "mCoefficient": 0.6}),
        "FinalDamage": {"__type": "GameCalculationConditional", "mConditionalCalculationRequirements": {
            "__type": "HasBuffCastRequirement", "mBuffName": "{12395d09}"}, "mConditionalGameCalculation": "TotalDamage"},
        "TryndamereQ.MaximumHeal": calc({"__type": NV, "mDataValue": "BaseHealing"}, {"__type": SV, "mDataValue": "APRatio"},
                                        {"__type": "ProductOfSubPartsCalculationPart", "mPart1": {
                                            "__type": "AbilityResourceByCoefficientCalculationPart", "mAbilityResource": 4, "mCoefficient": 1.0},
                                         "mPart2": {"__type": "SumOfSubPartsCalculationPart", "mSubparts": [
                                             {"__type": NV, "mDataValue": "BonusHealPerFury"}, {"__type": SV, "mDataValue": "APRatioPerFury"}]}}),
        "Juiced.Calc_Damage": {"__type": "{e9a3c91d}", "mFormulaParts": [{"DataValue": "ManaPercentDamagePercent", "__type": "{2b25a73a}"}],
                               "mRangedMultiplier": {"__type": N, "mNumber": 0.8}},
        "Scopier.RangeIncrease": {"__type": "{e9a3c91d}", "mFormulaParts": [{"__type": N, "mNumber": 150.0}],
                                  "mRangedMultiplier": {"__type": N, "mNumber": 0.667}},
        "DeathDance.RangeMeleeSplitTT": {"__type": "{e9a3c91d}", "mFormulaParts": [{"__type": N, "mNumber": 0.4}],
                                         "mRangedMultiplier": {"__type": N, "mNumber": 0.375}},
        "AurelionSolE.{5dfac189}": calc({"__type": "ProductOfSubPartsCalculationPart", "mPart1": {"__type": NV, "mDataValue": "StartingRadius"},
                                         "mPart2": {"__type": "ProductOfSubPartsCalculationPart", "mPart1": {
                                             "__type": NV, "mDataValue": "StartingRadius"}, "mPart2": {"__type": NV, "mDataValue": "PI"}}},
                                        {"__type": "BuffCounterByNamedDataValueCalculationPart", "mBuffName": "{c9372c6b}",
                                         "mDataValue": "OuterRadiusAreaPerStack", "mIconKey": "%i:asolStackIcon%"},
                                        ResultModifier=1, mMultiplier={"__type": NV, "mDataValue": "InversePI"}),
    }}
ELISE = {  # Elise R reads a data value that lives in another spell of the same bin
    "spells": {"EliseSpiderEInitial": {"values": {"PBonusIncrease": 10.0}}},
    "calculations": {"Bonus": calc({"__type": "{9e9e2e5c}", "DataValue": "PBonusIncrease",
                                    "SourceObject": "Characters/Elise/Spells/EliseSpiderEAbility/EliseSpiderEInitial"})}}


class PinnedByRiotDataTests(unittest.TestCase):
    def test_attack_speed_bonus_is_a_fraction(self):
        # Katarina R wiki: "16% (+ 50% per 100% bonus attack speed) bonus AD"
        self.assertAlmostEqual(evaluate(KATARINA_R, "ADDamageCalc", stats={"bonus_ad": 100, "bonus_attack_speed": 1.0})[0], 66.0)
        # Kai'Sa E wiki: move speed 55% - 110% (rank 1), "0% - 100% based on bonus attack speed"
        for bonus_as, expected in ((0.0, 0.55), (1.0, 1.1), (1.5, 1.1)):
            self.assertAlmostEqual(evaluate(KAISA_E, "TotalMovespeed", rank=1, stats={"bonus_attack_speed": bonus_as})[0], expected)
        # total attack speed (formula 0) is not pinned, and a null ceiling must not crash
        self.assertEqual(evaluate(KAISA_E, "TotalCastTime", rank=1, stats={"attack_speed": 1.0}),
                         (None, ["stat code 4 formula 0"]))

    def test_stat_codes_pinned_by_wiki_numbers(self):
        cases = [
            ("PykeW.MoveSpeed", 1, {"lethality": 10}, 65.0),          # "45% (+2% per 1 Lethality)"
            ("AmbessaR.Calc_Omnivamp", 1, {"life_steal": 0.1}, 0.2),  # "15/17.5/20% (+50% life steal)"
            ("OlafW.ShieldCalc", 1, {"health": 2000, "missing_health_percent": 0.5}, 185.0),  # 10 (+17.5% missing health)
            ("ZacQ.HealthCostTooltip", 1, {"health": 2000, "current_health_percent": 0.5}, 80.0),  # 8% of current health
            ("KindredW.{fe248f68}", 1, {"stacks.{64290302}": 2, "target_current_health": 1000}, 35.0),  # 1.5% (+1% per mark)
            ("EkkoW.{79b6144b}", 1, {"ap": 100, "target_missing_health": 1000}, 60.0),  # 3% (+3% per 100 AP) missing health
        ]
        for name, rank, stats, expected in cases:
            result, missing = evaluate(STATS, name, rank=rank, stats=stats)
            self.assertEqual(missing, [], name)
            self.assertAlmostEqual(result, expected, msg=name)
        # UseTargetStats parts never fall back to the caster's own stat
        self.assertEqual(evaluate(STATS, "EkkoW.{79b6144b}", stats={"ap": 100, "missing_health": 1000}),
                         (None, ["input target_missing_health"]))
        # stat 31 is pinned for the base (Sterak's) and bonus (Urgot's) formulas only; the total is named
        self.assertEqual(evaluate({"calculations": {"X": calc({"__type": SC, "mCoefficient": 1.0, "mStat": 31})}},
                                  "X", stats={"attack_range": 125}), (None, ["stat code 31 formula 0"]))

    def test_level_parts(self):
        lv = lambda name, level, **s: evaluate(LEVELS, name, stats={"level": level, **s})
        self.assertEqual([lv("IreliaP.OnHitBonus", n, bonus_ad=0)[0] for n in (1, 2, 18)], [10.0, 13.0, 61.0])  # 10 - 61
        self.assertEqual([lv("GragasP.HealCooldown", n)[0] for n in (1, 6, 11, 16, 18)], [12.0, 10.0, 8.0, 6.0, 6.0])
        self.assertEqual([lv("NidaleeW.MaxTraps", n)[0] for n in (1, 6, 11, 16)], [4.0, 6.0, 8.0, 10.0])  # 4/6/8/10
        self.assertEqual([lv("KatarinaP.TotalDamage", n)[0] for n in (1, 18)], [68.1846, 240.015])  # "68 - 240"
        self.assertAlmostEqual(lv("KaynP.KaynAssBonusDamage", 1)[0], 0.2)
        self.assertAlmostEqual(lv("KaynP.KaynAssBonusDamage", 18)[0], 0.4)
        # mScaleByStatProgressionMultiplier picks Riot's stat-growth curve: Akshan's flagged shield is the
        # wiki's "40+(240/17)*(x-1)*(0.7025+0.0175*(x-1))", his unflagged move speed beside it "20 to 75"
        growth = lambda s, e, n: s + (e - s) / 17 * (n - 1) * (0.7025 + 0.0175 * (n - 1))
        for n in range(1, 19):
            self.assertAlmostEqual(lv("AkshanP.TotalShieldAmount", n, bonus_ad=0)[0], growth(40, 280, n))
        # the named part carries no flag and is linear like the unflagged plain part (Kayn 20% - 40%)
        self.assertAlmostEqual(lv("KaynP.KaynAssBonusDamage", 11)[0], 0.2 + 0.2 * 10 / 17)
        self.assertEqual(lv("AkshanP.TotalShieldAmount", 18, bonus_ad=0)[0], 280.0)
        # the plain part is linear (Irelia passive 10 - 25% attack speed: wiki 10.88 at level 2)
        self.assertAlmostEqual(lv("IreliaP.SingleStackAS", 2)[0], 10.88, places=2)
        # past level 18 nothing pins the curve, with or without mScalePastDefaultMaxLevel
        self.assertEqual(lv("IreliaP.SingleStackAS", 19), (None, ["level 19 outside interpolation end points"]))
        self.assertEqual(lv("HweiQE.{a8f705ac}", 19), (None, ["level 19 outside interpolation end points"]))
        self.assertEqual(lv("HweiQE.{a8f705ac}", 18), (30.0, []))

    def test_effects_names_resources_and_ranged_split(self):
        ev = lambda name, **kw: evaluate(MISC, name, **kw)
        self.assertEqual(ev("ChoGathW.TotalDamageTooltip", rank=3, stats={"ap": 100}), (250.0, []))  # 180 (+70% AP)
        self.assertEqual(ev("FioraQ.BonusPart", rank=1, stats={"bonus_ad": 100}), (90.0, []))  # BADRatio = bADRatio rank 1
        self.assertEqual(ev("TryndamereQ.MaximumHeal", rank=1, stats={"ap": 0, "fury": 100}), (80.0, []))
        self.assertEqual(ev("TryndamereQ.MaximumHeal", rank=1, stats={"ap": 0, "mana": 100}), (None, ["input fury"]))
        self.assertAlmostEqual(ev("Scopier.RangeIncrease", stats={"ranged": 1})[0], 100.05)  # RangedRangeIncrease 100
        self.assertEqual(ev("Scopier.RangeIncrease", stats={"ranged": 0}), (150.0, []))      # MeleeRangeIncrease 150
        self.assertAlmostEqual(ev("DeathDance.RangeMeleeSplitTT", stats={"ranged": 1})[0], 0.15)
        self.assertEqual(ev("Scopier.RangeIncrease"), (None, ["input ranged"]))
        self.assertAlmostEqual(ev("Juiced.Calc_Damage", stats={"ranged": 0, "mana": 1000})[0], 70.0)
        self.assertAlmostEqual(ev("AurelionSolE.{5dfac189}", stats={"stacks": 0})[0], 275.0, places=2)  # = StartingRadius

    def test_conditions_are_inputs(self):
        self.assertEqual(evaluate(MISC, "FinalDamage", rank=1, stats={"ap": 0, "condition.FinalDamage": 1}), (50.0, []))
        self.assertEqual(evaluate(MISC, "FinalDamage", rank=1, stats={"ap": 0}), (None, ["input condition.FinalDamage"]))
        self.assertEqual(evaluate(MISC, "FinalDamage", rank=1, stats={"ap": 0, "condition.FinalDamage": 0}),
                         (None, ["condition.FinalDamage = 0 has no default calculation"]))

    def test_a_ranged_cast_requirement_is_the_ranged_input(self):
        # Sterak's Gage / Iceborn Gauntlet 26.22: GameCalculationConditional with IsRangedCastRequirement
        item = {"calculations": {
            "Melee": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 10}]},
            "Ranged": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 6}]},
            "Split": {"__type": "GameCalculationConditional", "mDefaultGameCalculation": "Melee",
                      "mConditionalGameCalculation": "Ranged",
                      "mConditionalCalculationRequirements": {"__type": "IsRangedCastRequirement"}}}}
        self.assertEqual(evaluate(item, "Split"), (None, ["input ranged"]))
        self.assertEqual(evaluate(item, "Split", stats={"ranged": 0}), (10.0, []))
        self.assertEqual(evaluate(item, "Split", stats={"ranged": 1}), (6.0, []))

    def test_external_data_value_reads_the_named_spell(self):
        self.assertEqual(evaluate(ELISE, "Bonus", spells=ELISE["spells"]), (10.0, []))
        self.assertEqual(evaluate(ELISE, "Bonus"), (None, ["spell EliseSpiderEInitial"]))

    def test_another_spells_rank_list_is_named(self):
        # Elise R's real source, 26.22: PBonusIncrease 0.25 - 1.15 by rank. Which rank R reads (its own, Spider E's,
        # or the human E's) is not in the bins and has not been measured in game, so no rank is picked.
        spells = {"EliseSpiderEInitial": {"values": {"PBonusIncrease": [0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.15]}}}
        for rank in (1, 3):
            self.assertEqual(evaluate(ELISE, "Bonus", rank=rank, spells=spells),
                             (None, ["rank of another spell's data value EliseSpiderEInitial.PBonusIncrease"]))
        same = {"EliseSpiderEInitial": {"values": {"PBonusIncrease": [0.5] * 7}}}  # every rank one number
        self.assertEqual(evaluate(ELISE, "Bonus", rank=2, spells=same), (0.5, []))


def _override(mode_rows):
    return {"DataValuesModeOverride": {m: {"SpellDataValues": [{"name": n, "values": v, "__type": "SpellDataValue"}
                                                             for n, v in rows.items()], "__type": "SpellDataValueVector"}
                                       for m, rows in mode_rows.items()}}


def _bin(name, spell):
    return {f"Characters/X/Spells/{name}": {"__type": "SpellObject", "ObjectName": name, "mSpell": spell}}


# 26.22 champion bins, cut down to the spell (values in full). Riot's ARAM: Mayhem 26.20 notes give the
# Mayhem numbers: Lee Sin "Q2 Damage: 60-180 => 80-240", Garen "Passive Regen: 1.5%-10.1% => 2%-12%".
LEE_Q = _bin("LeeSinQOne", {"DataValues": [{"name": "Q2BaseDamage", "values": [30.0, 60.0, 90.0, 120.0, 150.0, 180.0, 210.0]},
                                           {"name": "Q2ADRatio", "values": [0.9] * 7}],
                            "mSpellCalculations": {"RecastDamage": {"__type": "GameCalculation", "mFormulaParts": [
                                {"__type": "NamedDataValueCalculationPart", "mDataValue": "Q2BaseDamage"},
                                {"__type": "StatByNamedDataValueCalculationPart", "mDataValue": "Q2ADRatio", "mStat": 2,
                                 "mStatFormula": 2}]}},
                            **_override({"Kiwi": {"Q2BaseDamage": [80.0, 80.0, 120.0, 160.0, 200.0, 240.0, 280.0]},
                                         "cherry": {"Q2BaseDamage": [1.0] * 7}})})
GAREN_P = _bin("GarenPassive", {"mSpellCalculations": {"RegenCalc": {
    "__type": "GameCalculation", "mMultiplier": {"__type": "NumberCalculationPart", "mNumber": 0.01},
    "mFormulaParts": [{"__type": "ByCharLevelBreakpointsCalculationPart", "mLevel1Value": 1.5, "mInitialBonusPerLevel": 0.2,
                       "mBreakpoints": [{"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 0.8, "mLevel": 7},
                                        {"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 0.4, "mLevel": 14}]}]}},
    "{66185ec4}": {"Kiwi": {"__type": "{4acf67d2}", "Calculations": {"RegenCalc": {
        "__type": "GameCalculation", "mMultiplier": {"__type": "NumberCalculationPart", "mNumber": 0.01},
        "mFormulaParts": [{"__type": "ByCharLevelBreakpointsCalculationPart", "mLevel1Value": 2.0,
                           "mInitialBonusPerLevel": 0.232558,
                           "mBreakpoints": [{"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 0.930233, "mLevel": 7},
                                            {"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 0.465116, "mLevel": 14}]}]}}}}})
# Sona W has an ARAM override and no Kiwi one; nothing published says whether Mayhem reads it.
# Sona W (26.22): base HealRatio 0.3, ARAM row 0.2, no Kiwi row. The wiki's ARAM: Mayhem override table
# gives Mayhem "Heal AP ratio increased to 30% from 20%": the base value, not the ARAM row.
SONA_W = _bin("SonaW", {"DataValues": [{"name": "BaseHeal", "values": [15.0, 30.0, 45.0, 60.0, 75.0, 90.0, 105.0]},
                                       {"name": "HealRatio", "values": [0.3] * 7}],
                        "mSpellCalculations": {"TotalHeal": {"__type": "GameCalculation", "mFormulaParts": [
                            {"__type": "NamedDataValueCalculationPart", "mDataValue": "BaseHeal"},
                            {"__type": "StatByNamedDataValueCalculationPart", "mDataValue": "HealRatio"}]}},
                        **_override({"ARAM": {"HealRatio": [0.2] * 7}})})
# CDragon 16.19 printed the Kiwi key as its hash: Thresh's {bffdf499} (= fnv1a "Kiwi") held 2 souls, the
# Mayhem notes' "Passive Soul Drop: 2 => 3"; 16.20 names it Kiwi with 3.
THRESH_1619 = _bin("ThreshPassiveSouls", {"DataValues": [{"name": "SoulsToGainOnPickUp", "values": [1.0] * 7}],
                                          "mSpellCalculations": {"Souls": {"__type": "GameCalculation", "mFormulaParts": [
                                              {"__type": "NamedDataValueCalculationPart", "mDataValue": "SoulsToGainOnPickUp"}]}},
                                          **_override({"ARAM": {"SoulsToGainOnPickUp": [2.0] * 7},
                                                       "{bffdf499}": {"SoulsToGainOnPickUp": [2.0] * 7}})})


def _spell(payload, name):
    return champion_spell_numbers(payload)["spells"][name]


class ModeOverrideTests(unittest.TestCase):
    def test_mayhem_reads_the_kiwi_override(self):
        lee, stats = _spell(LEE_Q, "LeeSinQOne"), {"bonus_ad": 0}
        self.assertEqual([evaluate(lee, "RecastDamage", rank=r, stats=stats)[0] for r in (1, 5)], [80.0, 240.0])
        self.assertEqual([evaluate(lee, "RecastDamage", rank=r, stats=stats, mode=None)[0] for r in (1, 5)],
                         [60.0, 180.0])  # Summoner's Rift
        self.assertEqual(run(lee, "RecastDamage", stats=stats).from_mode, ["Q2BaseDamage"])
        self.assertEqual(run(lee, "RecastDamage", stats=stats, mode=None).from_mode, [])

    def test_calculation_overrides_replace_the_tree(self):
        garen = _spell(GAREN_P, "GarenPassive")
        regen = [evaluate(garen, "RegenCalc", stats={"level": n})[0] for n in (1, 18)]
        self.assertAlmostEqual(regen[0], 0.02)
        self.assertAlmostEqual(regen[1], 0.12, places=5)
        base = [evaluate(garen, "RegenCalc", stats={"level": n}, mode=None)[0] for n in (1, 18)]
        self.assertAlmostEqual(base[0], 0.015)
        self.assertAlmostEqual(base[1], 0.101)
        self.assertEqual(run(garen, "RegenCalc", stats={"level": 1}).from_mode, ["RegenCalc"])

    def test_an_aram_only_row_does_not_apply_in_mayhem(self):
        sona = _spell(SONA_W, "SonaW")
        self.assertEqual(evaluate(sona, "TotalHeal", stats={"ap": 100}), (60.0, []))  # rank 1: 30 + 30% AP
        self.assertEqual(run(sona, "TotalHeal", stats={"ap": 100}).from_mode, [])
        self.assertEqual(evaluate(sona, "TotalHeal", stats={"ap": 100}, mode="ARAM"), (50.0, []))

    def test_a_hashed_mode_key_is_the_same_mode(self):
        thresh = _spell(THRESH_1619, "ThreshPassiveSouls")
        self.assertEqual(evaluate(thresh, "Souls"), (2.0, []))
        self.assertEqual(evaluate(thresh, "Souls", mode=None), (1.0, []))


class ModeCliTests(unittest.TestCase):
    def _cli(self, *extra):
        lee = _spell(LEE_Q, "LeeSinQOne")
        out = io.StringIO()
        with mock.patch.object(spell_formula, "load_spell", return_value=(lee, {"LeeSinQOne": lee})), \
                contextlib.redirect_stdout(out):
            code = spell_formula.main(["champion", "leesin", "Q", "RecastDamage", "--rank", "5",
                                       "--stat", "bonus_ad=0", *extra])
        return code, json.loads(out.getvalue())

    def test_cli_defaults_to_mayhem_and_names_override_values(self):
        code, report = self._cli()
        self.assertEqual((code, report["mode"], report["result"], report["from_mode"]),
                         (0, "Kiwi", 240.0, ["Q2BaseDamage"]))

    def test_cli_base_mode_reads_summoners_rift_values(self):
        code, report = self._cli("--mode", "base")
        self.assertEqual((code, report["mode"], report["result"], report["from_mode"]), (0, None, 180.0, []))

    def test_cli_listing_shows_the_requested_mode(self):
        lee = _spell(LEE_Q, "LeeSinQOne")

        def listing(*extra):
            out = io.StringIO()
            with mock.patch.object(spell_formula, "load_spell", return_value=(lee, {"LeeSinQOne": lee})), \
                    contextlib.redirect_stdout(out):
                spell_formula.main(["champion", "leesin", "Q", *extra])
            return json.loads(out.getvalue())["values"]["Q2BaseDamage"]

        self.assertEqual(listing()[1], 80.0)                    # Kiwi row
        self.assertEqual(listing("--mode", "base")[1], 60.0)    # Summoner's Rift
        self.assertEqual(listing("--mode", "cherry"), 1.0)      # the same value at every rank is one number


# Cut from the 26.22 bins (champion-spell-numbers.json). Yone W's first breakpoint has no mLevel: the only one
# in the snapshot, and nothing says which level it starts at.
YONE_W = {"calculations": {"MinimumDamageMinions": calc({"__type": "ByCharLevelBreakpointsCalculationPart", "mBreakpoints": [
    {"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 10.0},
    {"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 20.0, "mLevel": 9},
    {"__type": "Breakpoint", "mBonusPerLevelAtAndAfter": 40.0, "mLevel": 14}], "mLevel1Value": 30.0})}}
# K'Sante Q {9c9367bc}: one part per resist buff counter.
KSANTE_Q = {"calculations": {"{9c9367bc}": calc(
    {"__type": "BuffCounterByCoefficientCalculationPart", "mBuffName": "{6244221a}", "mCoefficient": 1.0, "mIconKey": "%i:scaleArmor%"},
    {"__type": "BuffCounterByCoefficientCalculationPart", "mBuffName": "{e3b83f84}", "mCoefficient": 1.0, "mIconKey": "%i:scaleMR%"})}}


class NoGuessTests(unittest.TestCase):
    """What nothing pins is named as missing, and a bad input is an error, never a number."""

    def test_a_breakpoint_without_a_level_is_named(self):
        for level in (1, 8, 18):
            self.assertEqual(evaluate(YONE_W, "MinimumDamageMinions", stats={"level": level}),
                             (None, ["breakpoint without a level on ByCharLevelBreakpointsCalculationPart"]))
        named = {"values": {"One": 1.0}, "calculations": {"X": calc({
            "__type": "ByCharLevelNamedDataValueBreakpointsCalculationPart", "Level1DataValue": "One",
            "DataValueBreakpoints": [{"__type": "NamedDataValueBreakpoint", "BonusPerLevelAtAndAfterDataValue": "One"}]})}}
        self.assertEqual(evaluate(named, "X", stats={"level": 5}),
                         (None, ["breakpoint without a level on ByCharLevelNamedDataValueBreakpointsCalculationPart"]))

    def test_unpinned_defaults_are_named(self):
        cases = [
            (calc(mFormulaParts={"__type": N, "mNumber": 1.0}), {}, "mFormulaParts not a list on GameCalculation"),
            (calc({"__type": "SumOfSubPartsCalculationPart", "mSubparts": None}), {},
             "mSubparts not a list on SumOfSubPartsCalculationPart"),
            (calc({"__type": SC, "mStat": 2}), {"ad": 100}, "no mCoefficient on StatByCoefficientCalculationPart"),
            (calc({"__type": "AbilityResourceByCoefficientCalculationPart", "mAbilityResource": 0}), {"mana": 100},
             "no mCoefficient on AbilityResourceByCoefficientCalculationPart"),
            (calc({"__type": "BuffCounterByCoefficientCalculationPart", "mBuffName": "B"}), {"stacks.B": 3},
             "no mCoefficient on BuffCounterByCoefficientCalculationPart"),
            (calc({"__type": "PercentageOfBuffNameElapsed", "buffName": "B"}), {"elapsed.B": 0.5},
             "no Coefficient on PercentageOfBuffNameElapsed"),
        ]
        for tree, stats, miss in cases:
            self.assertEqual(evaluate({"calculations": {"X": tree}}, "X", stats=stats), (None, [miss]), miss)

    def test_a_rank_past_the_list_is_named(self):
        stats = {"bonus_ad": 0, "crit_chance": 0, "crit_damage": 1}
        self.assertEqual(evaluate(CAITLYN_R, "RTotalDamage", rank=6, stats=stats)[0], 1175.0)
        self.assertEqual(evaluate(CAITLYN_R, "RTotalDamage", rank=7, stats=stats),
                         (None, ["rank 7 past data value RBaseDamage (7 entries)"]))
        self.assertEqual(evaluate(KAISA_E, "TotalMovespeed", rank=9, stats={"bonus_attack_speed": 0}),
                         (None, ["rank 9 past effect value 1 (7 entries)"]))

    def test_bad_inputs_are_errors(self):
        stats = {"bonus_ad": 0, "crit_chance": 0, "crit_damage": 1}
        for rank in (-1, 1.5, True):
            with self.assertRaises(ValueError, msg=repr(rank)):
                evaluate(CAITLYN_R, "RTotalDamage", rank=rank, stats=stats)
        for bad in ({"bonus_ad": math.nan}, {"bonus_ad": math.inf}, {"level": 9.9}, {"ability_haste": -100},
                    {"ability_haste": -150}):
            with self.assertRaises(ValueError, msg=repr(bad)):
                evaluate(CAITLYN_R, "RTotalDamage", rank=1, stats={**stats, **bad})
        self.assertEqual(evaluate(HEADSHOT, "Bonus", stats={"level": 7.0}), (0.7, []))  # a whole float is a level

    def test_generic_stacks_never_fill_two_buffs(self):
        self.assertEqual(evaluate(KSANTE_Q, "{9c9367bc}", stats={"stacks": 100}),
                         (None, ["input stacks fills buffs {6244221a}, {e3b83f84}: give stacks.<buff>"]))
        self.assertEqual(evaluate(KSANTE_Q, "{9c9367bc}", stats={"stacks.{6244221a}": 10, "stacks.{e3b83f84}": 20}),
                         (30.0, []))
        self.assertEqual(evaluate(KSANTE_Q, "{9c9367bc}", stats={"stacks.{6244221a}": 10, "stacks": 5}), (15.0, []))

    def test_a_mode_given_as_its_hash_is_that_mode(self):
        lee, stats = _spell(LEE_Q, "LeeSinQOne"), {"bonus_ad": 0}
        for mode in ("{bffdf499}", "{BFFDF499}"):  # fnv1a("Kiwi")
            self.assertEqual(evaluate(lee, "RecastDamage", rank=1, stats=stats, mode=mode), (80.0, []), mode)


class SameNameTests(unittest.TestCase):
    """Riot looks every name up by fnv1a of the lowercased name: a hash, a name and its case are one name."""

    def test_an_override_spelled_as_a_hash_replaces_the_named_base(self):
        lee, stats = _spell(LEE_Q, "LeeSinQOne"), {"bonus_ad": 0}
        lee["modes"]["Kiwi"]["values"] = {"{ac1126c6}": lee["modes"]["Kiwi"]["values"]["Q2BaseDamage"]}  # fnv1a
        self.assertEqual(evaluate(lee, "RecastDamage", rank=1, stats=stats), (80.0, []))
        self.assertEqual(run(lee, "RecastDamage", stats=stats).from_mode, ["Q2BaseDamage"])
        hashed_base = _spell(LEE_Q, "LeeSinQOne")
        hashed_base["values"]["{ac1126c6}"] = hashed_base["values"].pop("Q2BaseDamage")
        self.assertEqual(evaluate(hashed_base, "RecastDamage", rank=1, stats=stats), (80.0, []))
        self.assertEqual(evaluate(hashed_base, "RecastDamage", rank=1, stats=stats, mode=None), (60.0, []))
        lee["modes"]["Kiwi"]["values"]["q2basedamage"] = [0.0] * 7  # two rows for one name: which one is a guess
        self.assertEqual(evaluate(lee, "RecastDamage", rank=1, stats=stats),
                         (None, ["override names Q2BaseDamage twice: q2basedamage, {ac1126c6}"]))

    def test_calculation_names_and_buff_inputs_ignore_case_and_hashing(self):
        lee, stats = _spell(LEE_Q, "LeeSinQOne"), {"bonus_ad": 0}
        for name in ("recastdamage", "{75fcff8e}"):
            self.assertEqual(evaluate(lee, name, rank=1, stats=stats), (80.0, []), name)
        udyr = {"calculations": {"E": calc({"__type": "PercentageOfBuffNameElapsed", "buffName": "{c295b00e}",
                                            "Coefficient": 2.0})}}
        for key in ("elapsed.{c295b00e}", "elapsed.UdyrEActivation", "elapsed.udyreactivation"):
            self.assertEqual(evaluate(udyr, "E", stats={key: 0.25}), (0.5, []), key)
        self.assertEqual(evaluate(udyr, "E", stats={"elapsed.UdyrEActivation": 0.25, "elapsed.{c295b00e}": 0.5}),
                         (None, ["input elapsed.{c295b00e} given twice: elapsed.UdyrEActivation, elapsed.{c295b00e}"]))
        self.assertEqual(evaluate(KSANTE_Q, "{9c9367bc}", stats={"stacks.{6244221a}": 10, "stacks.{E3B83F84}": 20}),
                         (30.0, []))
        pick = {"calculations": {"Pick": {"__type": "GameCalculationConditional", "mConditionalGameCalculation": "A",
                                          "mDefaultGameCalculation": "B"},
                                 "A": calc({"__type": N, "mNumber": 1.0}), "B": calc({"__type": N, "mNumber": 2.0})}}
        for key in ("condition.Pick", "condition.pick", f"condition.{{{spell_formula.fnv1a('Pick')}}}"):
            self.assertEqual(evaluate(pick, "Pick", stats={key: 0}), (2.0, []), key)


class GuardTests(unittest.TestCase):
    """Reference nodes and breakpoint records pass the same unknown-type / unknown-field guard as any part."""

    def _with(self, part):
        return {**HEADSHOT, "calculations": {**HEADSHOT["calculations"], "X": calc(part)}}

    def test_only_the_real_reference_shape_is_followed(self):
        # All 22 reference nodes in the 26.22 snapshot are {f3cbe7b2} with mSpellCalculationKey alone.
        self.assertAlmostEqual(evaluate(self._with({"__type": "{f3cbe7b2}", "mSpellCalculationKey": "Bonus"}), "X",
                                        stats={"level": 7})[0], 0.7)
        cases = [({"__type": "{f00dbabe}", "mSpellCalculationKey": "Bonus"}, "part type {f00dbabe}"),
                 ({"__type": N, "mNumber": 5.0, "mSpellCalculationKey": "Bonus"},
                  "field mSpellCalculationKey on NumberCalculationPart"),
                 ({"__type": "{f3cbe7b2}", "mSpellCalculationKey": "Bonus", "mMultiplier": {"__type": N, "mNumber": 2.0}},
                  "field mMultiplier on {f3cbe7b2}"),
                 ({"mSpellCalculationKey": "Bonus"}, "part type (none)")]
        for part, miss in cases:
            self.assertEqual(evaluate(self._with(part), "X", stats={"level": 7}), (None, [miss]), miss)

    def test_breakpoint_records_are_field_checked(self):
        bp = "ByCharLevelBreakpointsCalculationPart"
        cases = [([{"__type": "Breakpoint", "mLevel": 7, "mAdditionalBonusAtThisLevel": 0.1, "mFoo": 1}],
                  "field mFoo on Breakpoint"),
                 ([{"mLevel": 7, "mAdditionalBonusAtThisLevel": 0.1}], "breakpoint type (none) on " + bp),
                 ([7], "malformed breakpoint on " + bp)]
        for points, miss in cases:
            tree = {"__type": bp, "mLevel1Value": 0.6, "mBreakpoints": points}
            self.assertEqual(evaluate(self._with(tree), "X", stats={"level": 9}), (None, [miss]), miss)
        self.assertEqual(evaluate(self._with({"__type": bp, "mLevel1Value": 0.6, "mBreakpoints": {}}), "X",
                                  stats={"level": 9}), (None, ["mBreakpoints not a list on " + bp]))
        named = {"values": {"One": 1.0}, "calculations": {"X": calc({
            "__type": "ByCharLevelNamedDataValueBreakpointsCalculationPart", "Level1DataValue": "One",
            "DataValueBreakpoints": [{"__type": "NamedDataValueBreakpoint", "level": 3, "{12345678}": "One"}]})}}
        self.assertEqual(evaluate(named, "X", stats={"level": 5}), (None, ["field {12345678} on NamedDataValueBreakpoint"]))


if __name__ == "__main__":
    unittest.main()
