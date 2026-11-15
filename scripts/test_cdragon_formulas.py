"""Offline checks for champion spell numbers and {hash} naming (no network)."""
import unittest

import cdragon_formulas as cf
from cdragon_entity_adapters import augment_calculation_trees, augment_numbers, champion_spell_numbers

RYZE_BIN = {
    "Characters/Ryze/CharacterRecords/Root": {
        "__type": "CharacterRecord",
        "mCharacterPassiveSpell": "Characters/Ryze/Spells/RyzePassiveAbility/RyzePassive",
        "spellNames": ["RyzeQWrapper", "RyzeW", "RyzeE", "RyzeR"],
    },
    "Characters/Ryze/Spells/RyzePassiveAbility/RyzePassive": {
        "__type": "SpellObject", "ObjectName": "RyzePassive", "mSpell": {
            "DataValues": [{"name": "BonusManaDamage", "values": [0.030000001192092896] * 7},
                           {"name": "APToMana", "values": [0.1] * 7}],
            "mSpellCalculations": {"{6ab2c0c4}": {"__type": "GameCalculation", "mDisplayAsPercent": True,
                                                  "mFormulaParts": [{"mDataValue": "BonusManaDamage"}]}},
        }},
    "Characters/Ryze/Spells/RyzeQWrapper": {"__type": "SpellObject", "ObjectName": "RyzeQWrapper", "mSpell": {
        "DataValues": [{"name": "QBaseDamage", "values": [70.0, 90.0, 110.0, 130.0, 150.0, 170.0, 190.0]}]}},
    "Characters/Ryze/Spells/RyzeW": {"__type": "SpellObject", "ObjectName": "RyzeW", "mSpell": {}},
    "Characters/Ryze/Spells/Helper": {"__type": "SpellObject", "ObjectName": "RyzeHelper", "mSpell": {
        "DataValues": [{"name": "Radius", "values": [300.0] * 7}]}},
}


class SpellNumberTests(unittest.TestCase):
    def test_passive_and_slots_come_from_the_character_record(self):
        out = champion_spell_numbers(RYZE_BIN)
        self.assertEqual(out["slots"], {"P": "RyzePassive", "Q": "RyzeQWrapper", "W": "RyzeW"})
        self.assertEqual(out["spells"]["RyzePassive"]["values"], {"BonusManaDamage": 0.03, "APToMana": 0.1})
        self.assertEqual(out["spells"]["RyzeQWrapper"]["values"]["QBaseDamage"][0], 70.0)
        calc = out["spells"]["RyzePassive"]["calculations"]["{6ab2c0c4}"]
        self.assertEqual(calc, {"__type": "GameCalculation", "mFormulaParts": [{"mDataValue": "BonusManaDamage"}]})
        self.assertIn("RyzeHelper", out["spells"])          # helper spells kept: passives live there too
        self.assertNotIn("RyzeW", out["spells"])            # no numbers, nothing kept
        self.assertEqual(champion_spell_numbers({"x": {"__type": "CharacterRecord"}}), {})

    def test_valueless_data_values_and_effect_amounts_are_kept_for_computing(self):
        # Cut from nidalee.bin (Bushwhack) and chogath.bin (FeralScream), 26.22. A SpellDataValue
        # with no `values` is Riot's default, 0: Nidalee MaxTraps = 4 (+2 at 6/11/16) + ModesBonusMaxTraps
        # reproduces the wiki's "4 / 6 / 8 / 10 (based on level)" only with 0.
        payload = {
            "Characters/Nidalee/Spells/Bushwhack": {"__type": "SpellObject", "ObjectName": "Bushwhack", "mSpell": {
                "DataValues": [{"name": "ModesBonusMaxTraps", "__type": "SpellDataValue"},
                               {"name": "TrapDuration", "values": [120.0] * 7, "__type": "SpellDataValue"}]}},
            "Characters/Chogath/Spells/FeralScream": {"__type": "SpellObject", "ObjectName": "FeralScream", "mSpell": {
                "mEffectAmount": [{"value": [80.0, 80.0, 130.0, 180.0, 230.0, 280.0, 280.0], "__type": "SpellEffectAmount"},
                                  {"value": [1.600000023841858] * 7, "__type": "SpellEffectAmount"},
                                  {"__type": "SpellEffectAmount"}],
                "mSpellCalculations": {"TotalDamageTooltip": {"__type": "GameCalculation", "mFormulaParts": [
                    {"__type": "EffectValueCalculationPart", "mEffectIndex": 1}]}}}},
        }
        spells = champion_spell_numbers(payload)["spells"]
        self.assertEqual(spells["Bushwhack"]["values"], {"ModesBonusMaxTraps": 0.0, "TrapDuration": 120.0})
        self.assertEqual(spells["FeralScream"]["effects"], [[80.0, 80.0, 130.0, 180.0, 230.0, 280.0, 280.0], 1.6, None])


    def test_mode_overrides_are_kept_by_mode(self):
        row = {"__type": "SpellObject", "ObjectName": "LeeSinWOne", "mSpell": {
            "DataValues": [{"name": "ShieldValue", "values": [15.0, 60.0, 105.0, 150.0, 195.0, 240.0, 285.0]}],
            "mSpellCalculations": {"ShieldAmount": {"__type": "GameCalculation", "mFormulaParts": [
                {"__type": "NamedDataValueCalculationPart", "mDataValue": "ShieldValue"}]}},
            "DataValuesModeOverride": {"Kiwi": {"__type": "SpellDataValueVector", "SpellDataValues": [
                {"__type": "SpellDataValue", "name": "ShieldValue", "values": [80.0, 140.0, 200.0, 260.0, 320.0, 380.0, 440.0]}]}},
            "{66185ec4}": {"ARAM": {"__type": "{4acf67d2}", "Calculations": {"ShieldAmount": {
                "__type": "GameCalculation", "mDisplayAsPercent": True, "mFormulaParts": []}}}}}}
        spell = champion_spell_numbers({"Characters/LeeSin/Spells/LeeSinWOne": row})["spells"]["LeeSinWOne"]
        self.assertEqual(spell["modes"], {
            "Kiwi": {"values": {"ShieldValue": [80.0, 140.0, 200.0, 260.0, 320.0, 380.0, 440.0]}},
            "ARAM": {"calculations": {"ShieldAmount": {"__type": "GameCalculation", "mFormulaParts": []}}}})
        self.assertEqual(spell["values"], {"ShieldValue": [15.0, 60.0, 105.0, 150.0, 195.0, 240.0, 285.0]})


class AugmentTreeTests(unittest.TestCase):
    def test_trees_keep_types_and_additional_spell_values(self):
        kiwi = {
            "aug": {"__type": "AugmentData", "AugmentNameId": "NoManaNoProblem", "RootSpell": "root",
                    "AdditionalSpells": ["extra"]},
            "root": {"__type": "SpellObject", "mSpell": {
                "DataValues": [{"name": "APAmp", "values": [0.15] * 7}],
                "mSpellCalculations": {"Calc_ManaToAP": {"__type": "GameCalculation", "mPrecision": 1,
                                                         "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 10.0}]}}}},
            "extra": {"__type": "SpellObject", "ObjectName": "Buff", "mSpell": {
                "DataValues": [{"name": "Stacks", "values": [3.0] * 7}]}},
        }
        out = augment_calculation_trees(kiwi)["NoManaNoProblem"]
        self.assertEqual(out["calculations"]["Calc_ManaToAP"],
                         {"__type": "GameCalculation", "mFormulaParts": [{"__type": "NumberCalculationPart", "mNumber": 10.0}]})
        self.assertEqual(out["values"], {"APAmp": 0.15, "Stacks": 3.0, "Buff.Stacks": 3.0})
        self.assertEqual(augment_calculation_trees(None), {})

    def test_valueless_data_values_stay_out_of_the_published_numbers(self):
        kiwi = {"aug": {"__type": "AugmentData", "AugmentNameId": "A", "RootSpell": "root"},
                "root": {"__type": "SpellObject", "mSpell": {"DataValues": [
                    {"name": "Empty", "__type": "SpellDataValue"}, {"name": "Amp", "values": [0.1] * 7}]}}}
        self.assertEqual(augment_numbers(kiwi)["A"]["values"], {"Amp": 0.1})            # snapshot unchanged
        self.assertEqual(augment_calculation_trees(kiwi)["A"]["values"], {"Empty": 0.0, "Amp": 0.1})


class HashNameTests(unittest.TestCase):
    def test_fnv1a_matches_communitydragon(self):
        # names read back from the 26.22 snapshot: tooltip @Calc_ManaToAP@ = {8e5ab46a}
        self.assertEqual(cf.fnv1a("Calc_ManaToAP"), "8e5ab46a")
        self.assertEqual(cf.fnv1a("MaxButterfly"), "96606d80")

    def test_name_hashes_renames_only_matches(self):
        groups = {"formulas": {"{8e5ab46a}.0.Number": 10.0, "{deadbeef}.0.Number": 1.0}}
        named = cf.name_hashes(groups, cf.tokens_of("(@Calc_ManaToAP@ Mana)"))
        self.assertEqual(named["formulas"], {"Calc_ManaToAP.0.Number": 10.0, "{deadbeef}.0.Number": 1.0})


if __name__ == "__main__":
    unittest.main()
