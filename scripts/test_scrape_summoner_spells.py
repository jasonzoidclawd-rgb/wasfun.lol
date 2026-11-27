import unittest

from scrape_summoner_spells import build_catalog


class BuildCatalog(unittest.TestCase):
    def test_names_every_locale_by_riot_key(self):
        english = [{"id": 4, "name": "Flash", "iconPath": "/lol-game-data/assets/DATA/Spells/Icons2D/Summoner_Flash.png",
                    "gameModes": ["ARAM", "CLASSIC"]},
                   {"id": 32, "name": "Mark", "gameModes": ["ARAM"]},
                   {"id": 0, "name": "Placeholder"}, {"id": 54, "name": ""}]
        localized = {"zh_tw": [{"id": 4, "name": "閃現"}, {"id": 32, "name": "標記"}],
                     "ko_kr": [{"id": 4, "name": "점멸"}], "ja_jp": "not a list"}
        spells = build_catalog(english, localized)
        self.assertEqual([s["id"] for s in spells], ["4", "32"])
        flash = spells[0]
        self.assertEqual((flash["name"], flash["name_zh_TW"], flash["name_ko"]), ("Flash", "閃現", "점멸"))
        self.assertNotIn("name_ja", flash)
        self.assertTrue(flash["icon"].endswith("/data/spells/icons2d/summoner_flash.png"))
        self.assertEqual(spells[1]["gameModes"], ["ARAM"])
        self.assertNotIn("icon", spells[1])

    def test_a_locale_that_failed_keeps_its_previous_names(self):
        english = [{"id": 4, "name": "Flash"}, {"id": 32, "name": "Mark"}]
        previous = [{"id": "4", "name": "Flash", "name_ja": "フラッシュ", "name_ko": "옛 점멸"}]
        # ja_jp did not load this run; ko_kr did, so its fresh name wins
        spells = build_catalog(english, {"ko_kr": [{"id": 4, "name": "점멸"}]}, previous)
        self.assertEqual(spells[0]["name_ja"], "フラッシュ")
        self.assertEqual(spells[0]["name_ko"], "점멸")
        self.assertNotIn("name_ja", spells[1])

    def test_a_non_list_fails(self):
        with self.assertRaises(ValueError):
            build_catalog({"spells": []}, {})


if __name__ == "__main__":
    unittest.main()
