import unittest

import shorts_emotes as emotes

ROWS = [
    {"id": 1, "name": "英雄專精10+", "inventoryIcon": "/lol-game-data/assets/", "taggedChampionsIds": []},
    {"id": 2, "name": "顆顆", "inventoryIcon": "/lol-game-data/assets/ASSETS/Loadouts/SummonerEmotes/Champions/TahmKench/TahmKench_Grin_Inventory.png", "taggedChampionsIds": []},
    {"id": 3, "name": "財神爺啃奇", "inventoryIcon": "/lol-game-data/assets/ASSETS/Loadouts/SummonerEmotes/Events/X/EM_X_Inventory.png", "taggedChampionsIds": [223]},
    {"id": 4, "name": "魄羅哭哭", "inventoryIcon": "/lol-game-data/assets/ASSETS/Loadouts/SummonerEmotes/Flairs/Poro_Cry_Inventory.png", "taggedChampionsIds": []},
]


class EmoteTests(unittest.TestCase):
    def test_url_is_lowercased_cdragon_path(self):
        self.assertEqual(
            emotes.image_url(ROWS[1]["inventoryIcon"]),
            "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/loadouts/summoneremotes/champions/tahmkench/tahmkench_grin_inventory.png")
        self.assertIsNone(emotes.image_url(ROWS[0]["inventoryIcon"]))

    def test_champion_by_tag_or_file_name(self):
        found = emotes.matches(ROWS, {"id": 223, "alias": "TahmKench"})
        self.assertEqual([row["id"] for row in found], [2, 3])

    def test_grep_on_zh_name(self):
        self.assertEqual([row["id"] for row in emotes.matches(ROWS, words=["哭"])], [4])

    def test_any_word(self):
        self.assertEqual([row["id"] for row in emotes.matches(ROWS, words=["哭", "顆"], any_word=True)], [2, 4])
        self.assertEqual(emotes.matches(ROWS, words=["哭", "顆"]), [])


if __name__ == "__main__":
    unittest.main()
