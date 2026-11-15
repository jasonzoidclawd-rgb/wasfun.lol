"""Offline checks for the spell formula evaluator (trees shaped like CommunityDragon's)."""
import unittest

from spell_formula import evaluate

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
             "mBreakpoints": [{"mLevel": 7, "mAdditionalBonusAtThisLevel": 0.1},
                              {"mLevel": 13, "mAdditionalBonusAtThisLevel": 0.1}]}]},
        "Alias": {"__type": "GameCalculationModified", "mModifiedGameCalculation": "Bonus",
                  "mMultiplier": {"__type": "NumberCalculationPart", "mNumber": 2.0}},
        "ByKey": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "{f00dbabe}", "mSpellCalculationKey": "Bonus"}]},
        "Odd": {"__type": "GameCalculation", "mFormulaParts": [{"__type": "GameCalculationConditional"}]},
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
        self.assertEqual(missing, ["part type GameCalculationConditional"])
        result, missing = evaluate({"calculations": {"X": {"__type": "StatByCoefficientCalculationPart",
                                                           "mCoefficient": 1, "mStat": 77}}}, "X")
        self.assertEqual(missing, ["stat code 77"])

    def test_stat_codes_pinned_by_riot_names(self):
        calc = {"calculations": {"Shield": {"__type": "StatByCoefficientCalculationPart",
                                            "mCoefficient": 0.1, "mStat": 12, "mStatFormula": 2},
                                 "AS": {"__type": "StatByCoefficientCalculationPart",
                                        "mCoefficient": -0.4, "mStat": 4}}}
        self.assertEqual(evaluate(calc, "Shield", stats={"bonus_health": 1000}), (100.0, []))
        self.assertEqual(evaluate(calc, "AS", stats={"attack_speed": 0.5}), (None, ["stat code 4"]))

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
            "Kat": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "ByCharLevelFormulaCalculationPart", "mValues": [float(v) for v in range(68, 86)]}]},
            "Clamp": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "ClampSubPartsCalculationPart", "mFloor": 0.0, "mCeiling": 1.0,
                 "mSubparts": [{"__type": "NumberCalculationPart", "mNumber": 1.4}]}]},
        }}
        self.assertEqual(evaluate(spell, "Feast", stats={"stacks.Feast": 6}), (30.0, []))
        self.assertEqual(evaluate(spell, "Feast"), (None, ["input stacks.Feast"]))
        self.assertAlmostEqual(evaluate(spell, "Jax", stats={"stacks": 8})[0], 0.8)
        self.assertEqual(evaluate(spell, "Kat", stats={"level": 11})[0], 78.0)
        self.assertEqual(evaluate(spell, "Clamp")[0], 1.0)


if __name__ == "__main__":
    unittest.main()
