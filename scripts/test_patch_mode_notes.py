#!/usr/bin/env python3
"""Riot's ARAM: Mayhem section is read for names and counts, never for its prose.

The fixture copies the markup of Riot's 26.21 article (section wrapper, divider
rules, h4 titles, one <p><strong> per augment with the rarity as an extra
<strong> on the first of each group); every prose node is invented text.
"""

from __future__ import annotations

import json
import unittest

import scrape_patch_notes as scraper
from patch_event_projection import build_patch_notes_projection


def augment(name: str, rarity: str | None = None) -> str:
    label = f"<strong>{rarity}</strong> " if rarity else ""
    return f"<p>{label}<strong>{name}</strong></p><ul><li>Invented description for {name}.</li></ul>"


def mayhem_section(*, removed: bool = True, extra: str = "") -> str:
    removed_block = (
        '<hr class="divider"><h4 class="change-detail-title">Removed Augments</h4>'
        "<ul><li>Crit 'n Cast</li><li>Hide on Bush</li><li>Poro Stampede</li></ul>"
        if removed
        else ""
    )
    return (
        '<header class="header-primary"><h2 id="patch-aram:-mayhem">ARAM: Mayhem</h2></header>'
        '<div class="content-border"><div class="white-stone accent-before"><div>'
        '<blockquote class="blockquote context"><p>An invented lead.<br><br>'
        "<strong>STAGE CREW</strong> More invented prose.</p></blockquote>"
        '<hr class="divider"><h4 class="change-detail-title">Headliners</h4>'
        "<ul><li><strong>K/DA</strong> Invented rule.</li>"
        "<li><strong>Disco</strong> Invented rule.</li>"
        "<li><strong>Bees</strong> Invented rule.</li>"
        "<li>And more to come????</li></ul>"
        '<hr class="divider"><h4 class="change-detail-title">New Augments</h4>'
        + augment("Blue Barrier", "Silver")
        + augment("Fruitify")
        + augment("Arcane Axiom", "Gold")
        + augment("Take’em Down Down Down")
        + augment("Big Shot", "Prismatic")
        + removed_block
        + extra
        + "</div></div></div>"
    )


def article(*sections: str) -> str:
    return (
        '<html><body><h1 data-testid="title">League of Legends Patch 26.21 Notes</h1>'
        '<time datetime="2026-10-20T12:00:00Z"></time>'
        '<div class="authors"><span>Riot Fixture</span></div>'
        '<blockquote class="blockquote context"><p>A Summoner\'s Rift intro.</p></blockquote>'
        '<header class="header-primary"><h2 id="patch-champions">Champions</h2></header>'
        "<h3>Brand</h3><p>Q damage: 80 ⇒ 90</p>"
        + "".join(sections)
        + '<header class="header-primary"><h2 id="patch-classic">Classic</h2></header>'
        '<div class="content-border"><div class="white-stone"><div>'
        '<hr class="divider"><h4 class="change-detail-title">Removed Augments</h4>'
        "<ul><li>Not A Mayhem Augment</li></ul></div></div></div>"
        "</body></html>"
    )


class MayhemNotesTests(unittest.TestCase):
    def notes(self, html: str):
        return scraper.extract_mayhem_notes(html)

    def test_reads_headliners_new_and_removed_augments_by_name(self):
        notes = self.notes(article(mayhem_section()))

        self.assertEqual(notes["headliners"], ["K/DA", "Disco", "Bees"])
        self.assertEqual(
            notes["newAugments"],
            [
                {"name": "Blue Barrier", "rarity": "silver"},
                {"name": "Fruitify", "rarity": "silver"},
                {"name": "Arcane Axiom", "rarity": "gold"},
                {"name": "Take’em Down Down Down", "rarity": "gold"},
                {"name": "Big Shot", "rarity": "prismatic"},
            ],
        )
        self.assertEqual(notes["removedAugments"], ["Crit 'n Cast", "Hide on Bush", "Poro Stampede"])

    def test_counts_are_counted_from_the_names_not_read_from_prose(self):
        notes = self.notes(article(mayhem_section()))

        self.assertEqual(
            notes["counts"],
            {
                "headliners": 3,
                "newAugments": 5,
                "removedAugments": 3,
                "newByRarity": {"silver": 2, "gold": 2, "prismatic": 1},
            },
        )

    def test_keeps_no_riot_prose(self):
        notes = self.notes(article(mayhem_section()))
        encoded = json.dumps(notes, ensure_ascii=False)

        for prose in ("invented", "Invented", "STAGE CREW", "more to come"):
            self.assertNotIn(prose, encoded)

    def test_html_entities_in_names_are_decoded(self):
        section = mayhem_section().replace("Crit 'n Cast", "Crit &#x27;n Cast").replace("Poro Stampede", "Poro &amp; Co")

        self.assertEqual(
            self.notes(article(section))["removedAugments"],
            ["Crit 'n Cast", "Hide on Bush", "Poro & Co"],
        )

    def test_only_the_mayhem_section_is_read(self):
        notes = self.notes(article(mayhem_section()))

        self.assertNotIn("Not A Mayhem Augment", notes["removedAugments"])

    def test_a_section_without_removals_has_an_empty_list_not_a_missing_one(self):
        notes = self.notes(article(mayhem_section(removed=False)))

        self.assertEqual(notes["removedAugments"], [])
        self.assertEqual(notes["counts"]["removedAugments"], 0)
        self.assertEqual(len(notes["newAugments"]), 5)

    def test_a_patch_with_no_mayhem_section_has_no_notes(self):
        self.assertIsNone(self.notes(article()))

    def test_a_section_with_none_of_the_known_lists_has_no_notes(self):
        bare = (
            '<header class="header-primary"><h2 id="patch-aram:-mayhem">ARAM: Mayhem</h2></header>'
            '<div class="content-border"><div class="white-stone"><div>'
            '<hr class="divider"><h4 class="change-detail-title">Balance</h4><ul><li>Prose only.</li></ul>'
            "</div></div></div>"
        )

        self.assertIsNone(self.notes(article(bare)))

    def test_an_augment_with_an_unknown_rarity_word_keeps_no_rarity(self):
        section = mayhem_section().replace("<strong>Gold</strong> ", "<strong>Mythic</strong> ")

        gold = self.notes(article(section))["newAugments"][2:4]
        self.assertEqual([a["rarity"] for a in gold], [None, None])
        self.assertEqual(self.notes(article(section))["counts"]["newByRarity"], {"silver": 2, "prismatic": 1})

    def test_article_metadata_carries_the_notes_only_when_the_section_exists(self):
        path = "/en-us/news/game-updates/league-of-legends-patch-26-21-notes"

        with_section = scraper.extract_article_metadata(article(mayhem_section()), path)
        without = scraper.extract_article_metadata(article(), path)

        self.assertEqual(with_section["modeNotes"]["mayhem"]["source"], "riot-notes")
        self.assertEqual(with_section["modeNotes"]["mayhem"]["counts"]["newAugments"], 5)
        self.assertNotIn("modeNotes", without)
        # the Summoner's Rift intro is still the first context blockquote
        self.assertEqual(with_section["intro"], "A Summoner's Rift intro.")

    def test_the_26_21_section_has_eight_headliners_35_new_and_13_removed(self):
        # Names as Riot's article gives them; prose invented.
        silver = ["Blue Barrier", "Flow of Spirit", "Fruitify", "Gift of the Drowned", "Hands Off The Talent",
                  "Lich Brain", "Lonely Warrior", "No Mana, No Problem", "Sound Barrier", "Ultimate Recursion"]
        gold = ["Arcane Axiom", "Armored Impact", "BEES!!!", "Brass Blast", "CRIMSON COBALT", "Double Time",
                "Enchanting Butterflies", "Get Jinxed", "Heavy Is The Crown", "Jeweled Bracelet", "Recoil",
                "Salvation", "Sap Magic", "Still Here", "Take’em Down Down Down", "The Boom and the Bass",
                "Tickle Monster", "Upgrade: Stormsurge", "Weapon Of Destiny"]
        prismatic = ["Big Shot", "Bouncing Bees", "Group Hug", "Mosh Monster", "Third Times The Harm", "Totentanz"]
        removed = ["Combusting Interest", "Crit 'n Cast", "Critical Missile", "Dimension Shift", "DropBear",
                   "Dropkick", "Fan the Hammer", "Hide on Bush", "High Roller", "Our Healing", "Poro Stampede",
                   "Spiritual Purification", "Ult Bot"]
        headliners = ["K/DA", "HEARTSTEEL", "True Damage", "Pentakill", "Disco", "Cafe Cuties", "Bees", "Command Line"]
        groups = "".join(
            "".join(augment(name, label if i == 0 else None) for i, name in enumerate(names))
            for label, names in (("Silver", silver), ("Gold", gold), ("Prismatic", prismatic))
        )
        section = (
            '<header class="header-primary"><h2 id="patch-aram:-mayhem">ARAM: Mayhem</h2></header>'
            '<div class="content-border"><div class="white-stone accent-before"><div>'
            '<blockquote class="blockquote context"><p>Invented.</p></blockquote>'
            '<hr class="divider"><h4 class="change-detail-title">Headliners</h4><ul>'
            + "".join(f"<li><strong>{name}</strong> Invented.</li>" for name in headliners)
            + "<li>And more to come????</li></ul>"
            '<hr class="divider"><h4 class="change-detail-title">New Augments</h4>' + groups
            + '<hr class="divider"><h4 class="change-detail-title">Removed Augments</h4><ul>'
            + "".join(f"<li>{name}</li>" for name in removed)
            + "</ul></div></div></div>"
        )

        notes = self.notes(article(section))

        self.assertEqual(
            notes["counts"],
            {"headliners": 8, "newAugments": 35, "removedAugments": 13,
             "newByRarity": {"silver": 10, "gold": 19, "prismatic": 6}},
        )
        self.assertEqual(notes["newAugments"][10], {"name": "Arcane Axiom", "rarity": "gold"})
        self.assertEqual(notes["newAugments"][-1], {"name": "Totentanz", "rarity": "prismatic"})

    def test_output_is_byte_stable(self):
        html = article(mayhem_section())
        self.assertEqual(
            json.dumps(self.notes(html), ensure_ascii=False, sort_keys=True),
            json.dumps(self.notes(html), ensure_ascii=False, sort_keys=True),
        )


class ProjectionTests(unittest.TestCase):
    def project(self, patches: list[dict]) -> dict:
        return build_patch_notes_projection(
            {"current_open_cycle": patches[0]["version"], "observed_at": "2026-10-21T12:00:00Z", "comparisons": [], "events": []},
            {"patches": patches},
        )

    def test_notes_are_published_on_the_patch_they_describe(self):
        path = "/en-us/news/game-updates/league-of-legends-patch-26-21-notes"
        riot = scraper.extract_article_metadata(article(mayhem_section()), path)
        plain = {"version": "26.20", "articleTitle": "Patch 26.20 Notes", "publishedAt": "2026-10-06T12:00:00Z"}

        cards = {card["version"]: card for card in self.project([riot, plain])["patches"]}

        self.assertEqual(cards["26.21"]["modeNotes"]["mayhem"]["counts"]["newAugments"], 5)
        self.assertEqual(cards["26.21"]["modeNotes"]["mayhem"]["source"], "riot-notes")
        self.assertNotIn("modeNotes", cards["26.20"])

    def test_the_notes_never_become_changes_or_counts(self):
        path = "/en-us/news/game-updates/league-of-legends-patch-26-21-notes"
        riot = scraper.extract_article_metadata(article(mayhem_section()), path)

        card = self.project([riot])["patches"][0]

        self.assertEqual(card["sections"], [])
        self.assertEqual(card["structuredDiff"], "unavailable")
        self.assertNotIn("summary", card)


if __name__ == "__main__":
    unittest.main()
