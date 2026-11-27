import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import enrich_wiki
from carry_enrichment import carry


def write(path: Path, doc: dict) -> None:
    path.write_text(json.dumps(doc), encoding="utf-8")


class Carry(unittest.TestCase):
    def test_values_the_enrich_lanes_did_not_write_again_come_back_from_before_step_8(self):
        with tempfile.TemporaryDirectory() as tmp:
            before, now = Path(tmp, "before"), Path(tmp, "now")
            before.mkdir(), now.mkdir()
            write(before / "abilities.json", {"profiles": {
                "ahri": {"abilities": [{"key": "Q", "stats": {"range": 880}}, {"key": "W", "stats": {"range": 700}},
                                     {"key": "R", "stats": {"range": 500}}]},
                "zed": {"abilities": [{"key": "Q", "stats": {"range": 900}}]}}})
            write(before / "items.json", {"items": [{"id": 1, "wikiPassives": ["old"], "wikiNotes": ["n"]},
                                                    {"id": 2, "wikiPassives": ["old2"]}],
                                          "mayhemExclusive": [{"id": 9, "name": "A", "wikiPassives": ["a"]},
                                                              {"id": 9, "name": "B", "wikiPassives": ["b"]}]})
            # step 8 rebuilt both files; step 9 enriched ahri Q only, step 10 item 2 only
            write(now / "abilities.json", {"profiles": {
                "ahri": {"abilities": [{"key": "Q", "stats": {"range": 900}}, {"key": "W"}, {"key": "E"},
                                     {"key": "R", "stats": {}}]},
                "zed": {"abilities": [{"key": "Q"}]}}})
            write(now / "items.json", {"items": [{"id": 1}, {"id": 2, "wikiPassives": ["fresh"]}, {"id": 3}],
                                       "mayhemExclusive": [{"id": 9, "name": "A"}, {"id": 9, "name": "B"}]})
            counts = carry(before, now)
            abilities = json.loads((now / "abilities.json").read_text())["profiles"]
            items = json.loads((now / "items.json").read_text())
            self.assertEqual(abilities["ahri"]["abilities"][0]["stats"], {"range": 900})  # fresh wins
            self.assertEqual(abilities["ahri"]["abilities"][1]["stats"], {"range": 700})
            self.assertNotIn("stats", abilities["ahri"]["abilities"][2])  # nothing before: a gap
            self.assertEqual(abilities["ahri"]["abilities"][3]["stats"], {})  # step 9 wrote it empty
            self.assertEqual(abilities["zed"]["abilities"][0]["stats"], {"range": 900})
            self.assertEqual(items["items"][0], {"id": 1, "wikiPassives": ["old"], "wikiNotes": ["n"]})
            self.assertEqual(items["items"][1], {"id": 2, "wikiPassives": ["fresh"]})
            self.assertEqual(items["items"][2], {"id": 3})
            self.assertEqual([r["wikiPassives"] for r in items["mayhemExclusive"]], [["a"], ["b"]])
            self.assertEqual(counts, {"ability_stats": 2, "item_wiki": 3})

    def test_an_item_page_the_wiki_lane_could_not_fetch_keeps_its_previous_text(self):
        # step 10 writes [] for every item it does not fill, so emptiness cannot mark a
        # failed fetch; the lane leaves that item without wiki keys instead
        with tempfile.TemporaryDirectory() as tmp:
            before, now = Path(tmp, "before"), Path(tmp, "now")
            before.mkdir(), now.mkdir()
            write(before / "items.json", {"items": [], "mayhemExclusive": [
                {"id": 9, "name": "Up", "slug": "up", "wikiPassives": [{"label": "P", "text": "old up"}]},
                {"id": 9, "name": "Down", "slug": "down", "wikiPassives": [{"label": "P", "text": "old down"}],
                 "wikiNotes": ["note"]}]})
            write(now / "items.json", {"items": [], "mayhemExclusive": [
                {"id": 9, "name": "Up", "slug": "up"}, {"id": 9, "name": "Down", "slug": "down"}]})
            pages = {"Up": ("<html></html>", "Up"), "Down": (None, None)}  # the wiki is down for one page
            with mock.patch.object(enrich_wiki, "DATA_FILE", now / "items.json"), \
                 mock.patch.object(enrich_wiki, "fetch_item_tiers", return_value={}), \
                 mock.patch.object(enrich_wiki, "fetch_item_html", side_effect=lambda name: pages[name]), \
                 mock.patch.object(enrich_wiki.time, "sleep"), mock.patch.object(sys, "argv", ["enrich_wiki.py"]):
                enrich_wiki.main()
            carry(before, now)
            up, down = json.loads((now / "items.json").read_text())["mayhemExclusive"]
            self.assertEqual((up["wikiPassives"], up["wikiNotes"]), ([], []))  # fetched: the page has none now
            self.assertEqual(down["wikiPassives"], [{"label": "P", "text": "old down"}])
            self.assertEqual(down["wikiNotes"], ["note"])

    def test_no_snapshot_carries_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = Path(tmp)
            write(now / "abilities.json", {"profiles": {"zed": {"abilities": [{"key": "Q"}]}}})
            write(now / "items.json", {"items": [{"id": 1}]})
            self.assertEqual(carry(Path(tmp, "missing"), now), {"ability_stats": 0, "item_wiki": 0})


if __name__ == "__main__":
    unittest.main()
