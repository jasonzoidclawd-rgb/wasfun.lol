#!/usr/bin/env python3

from pathlib import Path
import unittest

from augment_wiki_feed import build_augment_wiki_outputs


FIXTURE = Path(__file__).parent / "fixtures" / "augment_wiki_page.html"
FETCHED_AT = "2026-06-23T00:00:00+00:00"


def base_catalog():
    return {
        "augments": [
            {"augmentId": "ARAM_ADAPt", "name": "ADAPt", "rarity": "silver"},
            {"augmentId": "ARAM_Adamant", "name": "Adamant", "rarity": "gold"},
            {"augmentId": "ARAM_ApexInventor", "name": "Apex Inventor", "rarity": "gold"},
            {"augmentId": "ARAM_BreadAndButter", "name": "Bread and Butter", "rarity": "silver"},
            {"augmentId": "ARAM_SlowCooker", "name": "Slow Cooker", "rarity": "prismatic"},
            {"augmentId": "ARAM_Quest_VoidImmolation", "name": "Icathia's Fall", "rarity": "prismatic"},
            {"augmentId": "ARAM_CDragonOnly", "name": "CDragon Only", "rarity": "silver"},
        ]
    }


def identity_map():
    return {
        "alias_entries": [
            {
                "augmentNameId": "ARAM_Quest_VoidImmolation",
                "aliases": ["Void Immolation"],
                "tokens": ["voidimmolation"],
                "applies_to": ["internal_augments", "wiki", "arammayhem_win_rate"],
                "reason": "Existing/wiki display name is the reward item; CDragon canonical display name is Icathia's Fall.",
            }
        ],
        "mappings": [
            {
                "augmentId": "ARAM_ADAPt",
                "cdragon": {"name": "ADAPt", "rarity": "silver"},
                "sources": {"wiki": [{"sourceKey": "ADAPt", "name": "ADAPt"}]},
            }
        ],
    }


class AugmentWikiFeedTests(unittest.TestCase):
    def test_builds_feed_keyed_by_augment_id_without_resolving_availability(self):
        outputs = build_augment_wiki_outputs(
            html=FIXTURE.read_text(encoding="utf-8"),
            identity_map=identity_map(),
            base_catalog=base_catalog(),
            fetched_at=FETCHED_AT,
        )

        feed = outputs["feed"]
        reports = outputs["reports"]

        self.assertEqual(
            sorted(feed["augments"]),
            [
                "ARAM_ADAPt",
                "ARAM_Adamant",
                "ARAM_ApexInventor",
                "ARAM_BreadAndButter",
                "ARAM_Quest_VoidImmolation",
                "ARAM_SlowCooker",
            ],
        )
        self.assertEqual(feed["augments"]["ARAM_Adamant"]["wikiDescription"], "Immobilizing an enemy champion grants resistances.")
        self.assertEqual(feed["augments"]["ARAM_Adamant"]["wikiAvailabilityNotes"], ["This augment is currently disabled."])
        self.assertNotIn("availability", feed["augments"]["ARAM_Adamant"])
        self.assertNotIn("flags", feed["augments"]["ARAM_Adamant"])
        self.assertEqual(feed["augments"]["ARAM_Adamant"]["wikiFetchedAt"], FETCHED_AT)

        self.assertEqual(feed["augments"]["ARAM_BreadAndButter"]["wikiNotes"], [
            'If a champion acquires all three "Bread" augments ( Bread and Butter, Bread and Cheese, Bread and Jam), they gain a buff called Bread Sandwich.'
        ])
        self.assertEqual(feed["pageNotes"], [
            "Transmuted augments will state that they are such in their title (e.g. Transmuted: Jeweled Gauntlet).",
            'If a champion acquires all three "Bread" augments ( Bread and Butter, Bread and Cheese, Bread and Jam), they gain a buff called Bread Sandwich.',
            "When a Burn stack is active, Slow Cooker can extend it.",
        ])
        self.assertEqual(feed["augments"]["ARAM_SlowCooker"]["wikiNotes"], ["When a Burn stack is active, Slow Cooker can extend it."])
        self.assertNotIn("wikiDescription", feed["augments"]["ARAM_SlowCooker"])

        self.assertEqual(reports["wiki_only"]["counts"]["wikiOnlyRows"], 1)
        self.assertEqual(reports["unmatched"]["counts"]["unmatchedWikiRows"], 1)
        self.assertEqual(reports["contradictions"]["counts"], {
            "existence": 2,
            "rarity": 1,
            "availability": 1,
        })

    def test_uses_step1_alias_entries_to_resolve_wiki_names(self):
        outputs = build_augment_wiki_outputs(
            html=FIXTURE.read_text(encoding="utf-8"),
            identity_map=identity_map(),
            base_catalog=base_catalog(),
            fetched_at=FETCHED_AT,
        )

        row = outputs["feed"]["augments"]["ARAM_Quest_VoidImmolation"]

        self.assertEqual(row["wikiDescription"], "Quest reward text from the wiki.")
        self.assertEqual(row["wikiRarity"], "prismatic")

    def test_ignores_nested_table_text_inside_effect_cells(self):
        outputs = build_augment_wiki_outputs(
            html=FIXTURE.read_text(encoding="utf-8"),
            identity_map=identity_map(),
            base_catalog=base_catalog(),
            fetched_at=FETCHED_AT,
        )

        self.assertEqual(outputs["feed"]["augments"]["ARAM_ApexInventor"]["wikiDescription"], "Grants 100 item haste.")
        self.assertNotIn("Item Cooldowns", outputs["feed"]["augments"]["ARAM_ApexInventor"]["wikiDescription"])


    def test_display_name_breaks_a_tie_with_another_augments_internal_id(self):
        # CDragon's PinCushion is Porcupine; Pin Cushion is Overkill.
        html = (
            '<table class="wikitable"><tr><th>Augment</th><th>Effect</th><th>Tier</th></tr>'
            "<tr><td>Pin Cushion</td><td>Overkill text.</td><td>Prismatic</td></tr>"
            "<tr><td>Porcupine</td><td>Porcupine text.</td><td>Gold</td></tr></table>"
        )
        outputs = build_augment_wiki_outputs(
            html=html,
            identity_map={},
            base_catalog={"augments": [
                {"augmentId": "PinCushion", "name": "Porcupine", "rarity": "gold"},
                {"augmentId": "Overkill", "name": "Pin Cushion", "rarity": "prismatic"},
            ]},
            fetched_at=FETCHED_AT,
        )

        augments = outputs["feed"]["augments"]
        self.assertEqual(augments["Overkill"]["wikiDescription"], "Overkill text.")
        self.assertEqual(augments["PinCushion"]["wikiDescription"], "Porcupine text.")
        self.assertEqual(outputs["reports"]["wiki_only"]["wikiOnly"], [])


class FetchWikiRetryTests(unittest.TestCase):
    def _response(self, body):
        import io

        response = io.BytesIO(body.encode("utf-8"))
        response.__enter__ = lambda *_: response
        response.__exit__ = lambda *_: False
        return response

    def test_retries_a_502_then_succeeds(self):
        from unittest.mock import patch
        from urllib.error import HTTPError

        import augment_wiki_feed

        bad = HTTPError(augment_wiki_feed.WIKI_API, 502, "Bad Gateway", {}, None)
        good = self._response('{"parse": {"text": "<table></table>"}}')
        with patch.object(augment_wiki_feed, "urlopen", side_effect=[bad, good]) as opened, \
                patch.object(augment_wiki_feed, "sleep") as slept:
            self.assertEqual(augment_wiki_feed.fetch_wiki_html(), "<table></table>")
        self.assertEqual(opened.call_count, 2)
        slept.assert_called_once_with(augment_wiki_feed.WIKI_RETRY_PAUSES_S[0])

    def test_gives_up_after_the_last_retry(self):
        from unittest.mock import patch
        from urllib.error import HTTPError

        import augment_wiki_feed

        bad = HTTPError(augment_wiki_feed.WIKI_API, 502, "Bad Gateway", {}, None)
        attempts = len(augment_wiki_feed.WIKI_RETRY_PAUSES_S) + 1
        with patch.object(augment_wiki_feed, "urlopen", side_effect=[bad] * attempts) as opened, \
                patch.object(augment_wiki_feed, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "failed to fetch wiki page"):
                augment_wiki_feed.fetch_wiki_html()
        self.assertEqual(opened.call_count, attempts)

    def test_a_404_fails_at_once(self):
        from unittest.mock import patch
        from urllib.error import HTTPError

        import augment_wiki_feed

        missing = HTTPError(augment_wiki_feed.WIKI_API, 404, "Not Found", {}, None)
        with patch.object(augment_wiki_feed, "urlopen", side_effect=[missing]) as opened, \
                patch.object(augment_wiki_feed, "sleep") as slept:
            with self.assertRaises(RuntimeError):
                augment_wiki_feed.fetch_wiki_html()
        self.assertEqual(opened.call_count, 1)
        slept.assert_not_called()

if __name__ == "__main__":
    unittest.main()
