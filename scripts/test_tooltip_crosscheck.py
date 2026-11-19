import unittest

import json
import re
import tempfile
from pathlib import Path

from tooltip_crosscheck import POINTS, _by_name, _norm, all_states, champion_batch, locale_differences, same
from game_tooltips import expand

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

    def test_a_level_range_and_per_level_steps_agree_when_both_ends_match(self):
        # Jax P 26.23: the generator prints "3.5 - 11 (based on level)" for a value with six jumps (more
        # than four jumps is shown as a range); a checker lists the jumps. The two printed numbers
        # are the first and the last step, so that is what must match.
        level = {"level": [3.5, 11.0], "ratios": [], "percent": False}
        steps = {"steps": [[1, 3.5], [4, 5.0], [7, 6.5], [10, 8.0], [13, 9.5], [16, 11.0]], "ratios": [], "percent": False}
        self.assertTrue(same(level, steps))
        self.assertTrue(same(steps, level))
        self.assertFalse(same(level, {**steps, "steps": steps["steps"][:-1] + [[16, 12.0]]}))
        self.assertFalse(same(level, {"steps": [[2, 3.5], [16, 11.0]], "ratios": [], "percent": False}))

    def test_a_rank_ladder_plus_levels_is_compared_on_both(self):
        gen = _norm({"b": [50.0, 65.0], "lva": [0.0, 72.0], "n": "X"})
        self.assertEqual(gen["level_added"], [0.0, 72.0])
        self.assertTrue(same(gen, {"base": [50, 65], "level_added": [0, 72], "ratios": []}))
        self.assertFalse(same(gen, {"base": [50, 65], "level_added": [0, 70], "ratios": []}))
        self.assertFalse(same(gen, {"base": [50, 65], "ratios": []}))

    def test_a_percent_sign_from_the_text_is_not_divided_back(self):
        self.assertEqual(_norm({"b": [9.0], "pct": True, "sign": True})["base"], [9.0])
        self.assertEqual(_norm({"b": [9.0], "pct": True})["base"], [0.09])


class SelectorTaskTest(unittest.TestCase):
    def test_a_selector_hands_the_checker_every_state_riot_has_text_for(self):
        table = {"E_0": "Leaps for @Damage@.", "E_1": "Evolved: resets on @Kills@ kill."}
        text = expand("{{E_@IsEvolved@}}", table, 0, all_states(table))
        self.assertEqual(text, "[[IsEvolved = 0]] Leaps for @Damage@. [[IsEvolved = 1]] Evolved: resets on @Kills@ kill. ")

    def test_a_melee_ranged_pair_is_compared_half_by_half(self):
        values = [{"split": [{"b": [9.0], "pct": True}, {"b": [6.0], "pct": True}], "n": "MeleeItemCalcValue|RangedItemCalcValue"},
                  {"b": [15.0], "n": "Cooldown"}]
        by_name = _by_name(values)
        self.assertEqual(by_name["MeleeItemCalcValue"]["base"], [0.09])
        self.assertEqual(by_name["RangedItemCalcValue"]["base"], [0.06])
        self.assertEqual(by_name["Cooldown"]["base"], [15.0])


class FormulaTreeTest(unittest.TestCase):
    # Sivir Q: (60 / 85 + 70% bonus AD) x (1 + 0.4 x crit chance x (crit damage - 1))
    TREE = {"x": {"mul": [{"b": [60.0, 85.0], "r": [{"s": "bonus_ad", "c": [0.7], "u": "pct"}]},
                          {"add": [{"b": [1.0]}, {"mul": [{"b": [0.0], "r": [{"s": "crit_chance", "c": [0.4], "u": "pct"}]},
                                                          {"b": [-1.0], "r": [{"s": "crit_damage", "c": [1.0], "u": "pct"}]}]}]}]},
            "n": "TotalDamage"}

    def test_a_formula_tree_is_compared_as_its_number_at_the_two_points(self):
        first = [(60 + 0.7 * 60) * (1 + 0.4 * 0.4 * 1.05), (85 + 0.7 * 60) * (1 + 0.4 * 0.4 * 1.05)]
        second = [(60 + 0.7 * 200) * (1 + 0.4 * 0.75 * 1.25), (85 + 0.7 * 200) * (1 + 0.4 * 0.75 * 1.25)]
        gen = _norm(self.TREE)
        self.assertTrue(same(gen, {"points": [first, second]}))
        self.assertFalse(same(gen, {"points": [first, [second[0], second[1] + 5]]}))
        self.assertFalse(same(gen, {"points": [first]}))
        self.assertFalse(same(gen, {"base": [60, 85], "ratios": [{"stat": "bonus_ad", "coef": 0.7}]}))
        self.assertFalse(same(gen, {"cannot": "crit interaction"}))

    def test_level_forms_and_stacks_inside_a_tree_read_the_points_level(self):
        tree = {"x": {"mul": [{"lv": [1.3, 1.6]}, {"st": [[1, 2.0], [6, 3.0]], "r": [{"s": "stacks.{aa}", "c": [0.5], "u": "per"}]},
                              {"b": [10.0], "lva": [0.0, 8.0], "r": [{"s": "target_health", "lv": [0.01, 0.02]}]}]}}
        self.assertTrue(same(_norm(tree), {"points": [[1.3 * (2 + 0.5 * 10) * (10 + 0.01 * 2000)],
                                                      [1.6 * (3 + 0.5 * 25) * (18 + 0.02 * 3600)]]}))

    def test_the_brief_hands_the_checker_the_same_points(self):
        brief = (Path(__file__).with_name("tooltip_crosscheck.brief.md")).read_text()
        self.assertEqual(json.loads(re.search(r"POINTS = (\[.*\])", brief).group(1)), POINTS)


class LocaleDifferencesTest(unittest.TestCase):
    def test_a_value_only_another_language_shows_is_listed_and_a_moved_percent_sign_is_not(self):
        pair = {"split": [{"b": [9.0], "pct": True, "sign": True}, {"b": [6.0], "pct": True, "sign": True}], "n": "BonusAS"}
        english = {"augments": {}, "items": {"3073": {"text": ["Gain ", pair, "."]}},
                   "spells": {"sion": {"P": {"text": ["Gains ", {"b": [50.0], "n": "Lifesteal"}, "% Lifesteal."]}}}}
        other = {"augments": {}, "items": {"3073": {"text": ["Gain ", {**pair, "split": [{"b": [9.0], "pct": True}, {"b": [6.0], "pct": True}]}, "."]}},
                 "spells": {"sion": {"P": {"text": ["Gains ", {"b": [50.0], "n": "Lifesteal"}, "%, at most ", {"b": [75.0], "n": "NonChampCap"},
                                                    " to monsters."]}}}}
        with tempfile.TemporaryDirectory() as folder:
            for name, doc in (("en", english), ("zh-TW", other)):
                (Path(folder) / f"{name}.json").write_text(json.dumps(doc))
            self.assertEqual(locale_differences(Path(folder)), [
                {"locale": "zh-TW", "entry": "spell:sion.P", "slot": "NonChampCap", "here": {"b": [75.0]}, "english": None}])


if __name__ == "__main__":
    unittest.main()
