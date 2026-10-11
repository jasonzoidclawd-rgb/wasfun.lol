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


class ExpandWikitext(unittest.TestCase):
    def test_templates(self):
        self.assertEqual(m.expand_wikitext("{{as|{{fd|7.5}}% per 100 AP}}"), "7.5% per 100 AP")
        self.assertEqual(m.expand_wikitext("{{ap|40 to 220 4}}"), "40–220")
        self.assertEqual(m.expand_wikitext("{{pp|3 to 6|key=%|color=health}}"), "3–6%")
        self.assertEqual(m.expand_wikitext("{{as|14% of his '''maximum''' health}}"), "14% of his maximum health")
        self.assertEqual(m.expand_wikitext("[[Spawn|fountain]] {{bug|2}}"), "fountain")


if __name__ == "__main__":
    unittest.main()
