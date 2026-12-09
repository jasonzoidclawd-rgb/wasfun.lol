#!/usr/bin/env python3
"""Per-champion ARAM + Mayhem balance: wiki parsing and the Mayhem override layer."""

import unittest
from pathlib import Path

import scrape_mode_balance as m

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "mode_balance"
MODULE = (FIXTURES / "championdata_excerpt.lua").read_text(encoding="utf-8")
MAYHEM = (FIXTURES / "mayhem_overrides.wikitext").read_text(encoding="utf-8")
CHAMPIONS = [
    {"slug": "chogath", "id": "31"},
    {"slug": "kled", "id": "240"},
    {"slug": "malphite", "id": "54"},
    {"slug": "teemo", "id": "17"},
    {"slug": "monkeyking", "id": "62"},
    {"slug": "xayah", "id": "498"},
]


class ParseModule(unittest.TestCase):
    def test_reads_aram_tables_and_ids(self):
        rows = m.parse_module(MODULE)
        self.assertEqual(rows["Teemo"], {
            "id": "17", "apiname": "Teemo",
            "aram": {"dmg_dealt": 0.95, "dmg_taken": 1.1, "ability_haste": -15.0},
        })
        self.assertEqual(rows["Malphite"]["aram"], {})
        # Nested stats tables never leak into the aram row.
        self.assertNotIn("hp_base", rows["Cho'Gath"]["aram"])


class ParseMayhem(unittest.TestCase):
    def setUp(self):
        self.rows = m.parse_mayhem_table(MAYHEM)

    def test_modifier_overrides_use_the_mayhem_value(self):
        self.assertEqual(self.rows["Cho'Gath"]["overrides"], {"dmg_taken": 0.95})
        self.assertEqual(self.rows["Teemo"]["overrides"], {"ability_haste": 0.0})
        self.assertEqual(self.rows["Xayah"]["overrides"], {"dmg_dealt": 1.0, "total_as": 1.0})
        self.assertEqual(self.rows["Ziggs"]["overrides"], {"dmg_dealt": 0.9})

    def test_ability_changes_are_grouped_and_rendered(self):
        garen = self.rows["Garen"]["abilities"]
        self.assertEqual([a["ref"] for a in garen], ["I", "W"])
        self.assertIn({"text": "Cooldown changed to 18–12 seconds.", "depth": 1}, garen[1]["changes"])
        lee = {a["ref"]: a["changes"] for a in self.rows["Lee Sin"]["abilities"]}
        self.assertEqual(lee["Resonating Strike"][1], {"text": "Maximum base damage changed to 160–480.", "depth": 2})
        self.assertEqual(self.rows["Ziggs"]["abilities"][0]["ref"], "General")
        kled = self.rows["Kled"]["abilities"][0]["changes"][0]["text"]
        self.assertEqual(kled, "While at the allied fountain, Kled generates 25 Courage every 0.25 seconds.")

    def test_every_row_is_read(self):
        self.assertEqual(len(self.rows), 70)
        for name, row in self.rows.items():
            with self.subTest(name=name):
                self.assertTrue(row["overrides"] or row["abilities"])
                self.assertEqual(row["unread"], [])


class BuildBalance(unittest.TestCase):
    def setUp(self):
        self.result = m.build_balance(m.parse_module(MODULE), m.parse_mayhem_table(MAYHEM), CHAMPIONS)
        self.champions = self.result["champions"]

    def test_mayhem_layers_on_top_of_aram(self):
        self.assertEqual(self.champions["teemo"]["aram"], {"dmg_dealt": 0.95, "dmg_taken": 1.1, "ability_haste": -15.0})
        self.assertEqual(self.champions["teemo"]["mayhem"], {"dmg_dealt": 0.95, "dmg_taken": 1.1, "ability_haste": 0.0})
        self.assertEqual(self.champions["teemo"]["overridden"], ["ability_haste"])
        self.assertEqual(self.champions["chogath"]["mayhem"], {"dmg_taken": 0.95})

    def test_neutral_champions_and_sub_forms_are_dropped(self):
        self.assertNotIn("malphite", self.champions)
        self.assertNotIn("monkeyking", self.champions)
        self.assertEqual(self.champions["kled"]["aram"], {"dmg_dealt": 1.05})

    def test_mayhem_rows_without_a_module_entry_are_reported(self):
        self.assertIn("mayhem:Garen", self.result["unmatched"])

    def test_validation_rejects_thin_or_out_of_range_data(self):
        problems = m.validate(self.result)
        self.assertTrue(any("ARAM modifiers" in p for p in problems))
        bad = {"champions": {"x": {"aram": {"dmg_dealt": 3.0}, "mayhem": {}, "overridden": [], "abilities": []}}}
        self.assertTrue(any("outside" in p for p in m.validate(bad)))


def _table(*rows: str) -> str:
    return "Champions=\n{|\n!Champion\n! General changes\n! Abilities changes\n" + "".join(
        f"|-\n| {{{{ci|{name}}}}}\n| Special modifiers\n{general}\n| \n" for name, general in rows
    ) + "|}"


class WikiLinesAreReadOrMasked(unittest.TestCase):
    """26.23: the wiki wrote Yasuo's line with a template and a new label; it was skipped in silence."""

    def test_templated_attack_speed_line_is_read(self):
        rows = m.parse_mayhem_table(_table(("Yasuo", "* Total attack speed increase changed to 0% from +{{fd|2.5}}%.")))
        self.assertEqual(rows["Yasuo"]["overrides"], {"total_as": 1.0})
        self.assertEqual(rows["Yasuo"]["unread"], [])

    def test_an_unreadable_line_masks_the_champion(self):
        mayhem = m.parse_mayhem_table(_table(("Teemo", "* Shroom bounciness changed to 9% from 3%.")))
        self.assertEqual(mayhem["Teemo"]["unread"], ["Shroom bounciness changed to 9% from 3%."])
        result = m.build_balance(m.parse_module(MODULE), mayhem, CHAMPIONS)
        self.assertEqual(result["champions"]["teemo"]["masked"], sorted(m.KEYS))
        self.assertEqual(result["gaps"][0]["champion"], "teemo")


class RiotNotes(unittest.TestCase):
    def test_reading_riot_values(self):
        self.assertEqual(m.riot_value("dmg_dealt", "105%"), 1.05)
        self.assertEqual(m.riot_value("tenacity", "20%"), 1.2)
        self.assertEqual(m.riot_value("total_as", "2.5%"), 1.025)
        self.assertEqual(m.riot_value("ability_haste", "-20"), -20.0)
        # 26.15 writes damage taken as a reduction: "Corki 10% ⇒ 5%" is 0.90 ⇒ 0.95.
        self.assertEqual(m.riot_value("dmg_taken", "5%"), 0.95)
        self.assertEqual(m.riot_value("dmg_taken", "110%"), 1.1)
        self.assertIsNone(m.riot_value("dmg_dealt", "10-68 + 4%"))

    def _line(self, patch, layer, champion, key, old, new):
        return {"patch": patch, "layer": layer, "champion": champion, "key": key, "label": key, "old": old, "new": new}

    def test_a_value_riot_states_differently_is_masked_not_replaced(self):
        result = m.build_balance(m.parse_module(MODULE), m.parse_mayhem_table(MAYHEM), CHAMPIONS)
        lines = [
            self._line("26.15", "mayhem", "chogath", "dmg_taken", "100%", "95%"),  # agrees
            self._line("26.20", "mayhem", "teemo", "dmg_dealt", "95%", "100%"),  # we say 0.95
        ]
        check = m.crosscheck_riot(result, lines)
        self.assertEqual((check["pairs"], check["agree"]), (2, 1))
        self.assertEqual(result["champions"]["teemo"]["mayhem"]["dmg_dealt"], 0.95)
        self.assertIn("dmg_dealt", result["champions"]["teemo"]["masked"])
        self.assertEqual(result["champions"]["chogath"]["masked"], [])

    def test_aram_changes_after_the_fork_leave_the_mayhem_value_unknown(self):
        result = m.build_balance(m.parse_module(MODULE), m.parse_mayhem_table(MAYHEM), CHAMPIONS)
        lines = [
            self._line("25.07", "aram", "kled", "dmg_dealt", "100%", "105%"),  # before the fork: inherited
            self._line("26.11", "aram", "teemo", "dmg_dealt", "100%", "95%"),
            self._line("26.11", "aram", "teemo", "ability_haste", "-10", "-15"),  # Mayhem overrides it
            self._line("26.11", "aram", "malphite", "tenacity", "100%", "110%"),
            self._line("26.11", "mayhem", "malphite", "tenacity", "100%", "110%"),  # Riot said it for Mayhem too
        ]
        check = m.crosscheck_riot(result, lines)
        self.assertEqual(check["stale"], [{"champion": "teemo", "key": "dmg_dealt", "patch": "26.11"}])
        self.assertEqual(result["champions"]["kled"]["masked"], [])
        self.assertEqual(result["champions"]["teemo"]["masked"], ["dmg_dealt"])

    def test_the_frozen_sweep_reads_cleanly(self):
        ledger = m.load_riot_lines(CHAMPIONS, patch_metadata=Path("/nonexistent"))
        self.assertGreater(len(ledger), 150)
        for line in ledger:
            with self.subTest(line=line):
                self.assertIn(line["key"], m.KEYS)
                self.assertIsNotNone(m.riot_value(line["key"], line["new"]))
                self.assertIsNotNone(m.riot_value(line["key"], line["old"]))
        yasuo = [l for l in ledger if l["champion"] == "yasuo"]
        self.assertEqual([(l["patch"], l["new"]) for l in yasuo], [("26.23", "0%")])


class FuturePatches(unittest.TestCase):
    def test_lines_scrape_patch_notes_reads_each_patch_join_the_check(self):
        import json, tempfile
        with tempfile.TemporaryDirectory() as tmp:
            meta = Path(tmp) / "patch-metadata.json"
            meta.write_text(json.dumps({"patches": [{"version": "26.24", "sourceUrl": "u", "mayhemChampionChanges": [
                {"name": "Teemo", "label": "Damage Dealt", "old": "95%", "new": "100%"},
                {"name": "Teemo", "label": "Q Cooldown", "old": "8", "new": "7"},
                {"name": "Nobody", "label": "Damage Dealt", "old": "95%", "new": "100%"},
            ]}]}), encoding="utf-8")
            lines = m.load_riot_lines([{"slug": "teemo", "name": "Teemo"}], path=Path(tmp) / "none.json", patch_metadata=meta)
        self.assertEqual([(l["patch"], l["champion"], l["key"], l["new"]) for l in lines], [("26.24", "teemo", "dmg_dealt", "100%")])


class ExpandWikitext(unittest.TestCase):
    def test_templates(self):
        self.assertEqual(m.expand_wikitext("{{as|{{fd|7.5}}% per 100 AP}}"), "7.5% per 100 AP")
        self.assertEqual(m.expand_wikitext("{{ap|40 to 220 4}}"), "40–220")
        self.assertEqual(m.expand_wikitext("{{pp|3 to 6|key=%|color=health}}"), "3–6%")
        self.assertEqual(m.expand_wikitext("{{as|14% of his '''maximum''' health}}"), "14% of his maximum health")
        self.assertEqual(m.expand_wikitext("[[Spawn|fountain]] {{bug|2}}"), "fountain")


if __name__ == "__main__":
    unittest.main()
