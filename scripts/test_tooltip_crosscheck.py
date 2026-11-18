import unittest

from tooltip_crosscheck import _norm, champion_batch, same

SPELL = {
    "mSpell": {
        "DataValues": [{"name": "Damage", "values": [0, 80, 120, 160, 200, 240, 280], "__type": "SpellDataValue"}],
        "cooldownTime": [8, 8, 7, 6, 5, 4, 4],
        "{f9c2333e}": {"Kiwi": {"value": [9, 9, 8, 7, 6, 5, 5]}},
        "{66185ec4}": {"Kiwi": {"Calculations": {}}},
        "mClientData": {"mTooltipData": {
            "mLocKeys": {"keyTooltip": "tip_q", "keyTooltipExtendedBelowLine": "tip_q_below"},
            "mLists": {"LevelUp": {"levelCount": 5, "Elements": [
                {"type": "Damage", "nameOverride": "lu_damage"},
                {"type": "CastRange"},  # no label in Riot's table: the page leaves the row out
                {"type": "Cooldown"}]}}}},
    },
}
RECORD = {"Characters/Test/CharacterRecords/Root": {"__type": "CharacterRecord", "spellNames": ["TestQ"]}}
STRINGS = {"tip_q": "Deals @Damage@ damage.", "tip_q_below": "Refunds @Refund*100@%.", "lu_damage": "Damage",
           "spell_listtype_cooldown": "Cooldown"}


class ChampionBatchTest(unittest.TestCase):
    def test_a_task_carries_the_text_the_line_below_and_only_the_labelled_level_up_rows(self):
        tasks = champion_batch({"Characters/Test/Spells/TestQAbility/TestQ": SPELL}, RECORD, "test", STRINGS)["tasks"]
        task = tasks["spell:test.Q"]
        self.assertEqual(task["ranks"], [1, 2, 3, 4, 5])
        self.assertEqual(task["template_en"], "Deals @Damage@ damage.")
        self.assertEqual(task["template_below_en"], "Refunds @Refund*100@%.")
        self.assertEqual([row["type"] for row in task["level_up"]], ["Damage", "Cooldown"])
        self.assertNotIn("LevelUp", task["spells"][task["root"]])

    def test_the_checker_is_handed_mayhems_hashed_override_fields_under_their_names(self):
        tasks = champion_batch({"Characters/Test/Spells/TestQAbility/TestQ": SPELL}, RECORD, "test", STRINGS)["tasks"]
        spell = tasks["spell:test.Q"]["spells"]["TestQ"]
        self.assertEqual(spell["cooldownTimeModeOverride"], {"Kiwi": {"value": [9, 9, 8, 7, 6, 5, 5]}})
        self.assertIn("SpellCalculationsModeOverride", spell)


class SameTest(unittest.TestCase):
    def test_level_steps_are_compared_not_skipped(self):
        steps = {"steps": [[1, 16], [6, 12]], "ratios": [], "percent": False}
        self.assertTrue(same(steps, {"steps": [[1, 16.0], [6, 12.0]], "ratios": [], "percent": False}))
        self.assertFalse(same(steps, {"steps": [[1, 16], [6, 10]], "ratios": [], "percent": False}))
        self.assertFalse(same(steps, {"base": [16], "ratios": [], "percent": False}))

    def test_a_percent_step_value_is_read_back_as_its_fraction(self):
        self.assertEqual(_norm({"st": [[1, 55.0], [6, 60.0]], "pct": True, "n": "X"})["steps"], [[1, 0.55], [6, 0.6]])


if __name__ == "__main__":
    unittest.main()
