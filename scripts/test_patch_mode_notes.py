#!/usr/bin/env python3
"""Riot's ARAM: Mayhem section is read for names and counts, never for its prose.

The fixture copies the markup of Riot's 26.21 article (section wrapper, divider
rules, h4 titles, one <p><strong> per augment with the rarity as an extra
<strong> on the first of each group); every prose node is invented text.
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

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

    def test_keeps_no_riot_prose_beyond_the_lead(self):
        notes = self.notes(article(mayhem_section()))
        encoded = json.dumps(notes, ensure_ascii=False)

        # Owner decision 2026-10-22: the first two sentences of the section may be quoted; nothing else.
        self.assertEqual(notes["lead"], {"en": "An invented lead."})
        for prose in ("Invented rule", "Invented description", "STAGE CREW", "More invented prose", "more to come"):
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

    def test_champion_modifier_lines_keep_riots_numbers_with_the_champion_above_them(self):
        # 26.23 markup; 26.6 separates champions with divider rules, which must not end the list.
        champions = (
            '<hr class="divider"><h4 class="change-detail-title"><strong>Champions</strong></h4>'
            "<p><strong>Brand</strong></p><ul><li><strong>Damage Taken</strong>: 110% ⇒ <strong>105%</strong></li></ul>"
            '<hr class="divider"><p><strong>Yasuo</strong></p>'
            "<ul><li><strong>Total Attack Speed Increase</strong>: 2.5% ⇒ <strong>0%</strong></li>"
            "<li>Invented prose without an arrow.</li></ul>"
        )
        lines = scraper.extract_mayhem_champion_changes(article(mayhem_section(extra=champions)))

        self.assertEqual(
            lines,
            [
                {"name": "Brand", "label": "Damage Taken", "old": "110%", "new": "105%"},
                {"name": "Yasuo", "label": "Total Attack Speed Increase", "old": "2.5%", "new": "0%"},
            ],
        )
        self.assertEqual(scraper.extract_mayhem_champion_changes(article(mayhem_section())), [])
        self.assertNotIn("championChanges", json.dumps(self.notes(article(mayhem_section(extra=champions)))))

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


def lead_section(paragraphs: str, *, after: str = "") -> str:
    """A Mayhem section whose opening blockquote holds `paragraphs` (markup), then the Headliners list."""
    return (
        '<header class="header-primary"><h2 id="patch-aram:-mayhem">ARAM: Mayhem</h2></header>'
        '<div class="content-border"><div class="white-stone accent-before"><div>'
        f'<blockquote class="blockquote context">{paragraphs}</blockquote>'
        '<hr class="divider"><h4 class="change-detail-title">Headliners</h4>'
        "<ul><li><strong>K/DA</strong> Invented rule.</li></ul>" + after + "</div></div></div>"
    )


class MayhemLeadTests(unittest.TestCase):
    """The first two sentences of Riot's Mayhem section may be quoted (owner decision 2026-10-22)."""

    def lead(self, paragraphs: str, **kwargs):
        return scraper.extract_mayhem_lead(article(lead_section(paragraphs, **kwargs)))

    def test_takes_the_first_two_sentences_of_the_first_paragraph(self):
        lead = self.lead(
            "<p>Welcome to the invented release - “Test Tour”. Every match has a Headliner that bends the rules. "
            "Turn your sound up!<br><br><strong>STAGE CREW</strong> A later paragraph.</p>"
        )

        self.assertEqual(
            lead,
            "Welcome to the invented release - “Test Tour”. Every match has a Headliner that bends the rules.",
        )

    def test_a_one_sentence_paragraph_is_quoted_whole(self):
        self.assertEqual(self.lead("<p>Only one invented sentence.<br><br>Second paragraph.</p>"), "Only one invented sentence.")

    def test_separate_paragraph_elements_count_as_paragraphs(self):
        lead = self.lead("<p>First invented one. Second invented one. Third.</p><p>Another paragraph. More.</p>")

        self.assertEqual(lead, "First invented one. Second invented one.")

    def test_a_single_line_break_is_a_space_not_a_paragraph(self):
        self.assertEqual(self.lead("<p>One invented<br>sentence broken by a tag. Two.</p>"), "One invented sentence broken by a tag. Two.")

    def test_abbreviations_and_decimals_do_not_end_a_sentence(self):
        lead = self.lead("<p>Patch 26.21 adds bands, e.g. a new one. Costs 3.5 gold. Third.</p>")

        self.assertEqual(lead, "Patch 26.21 adds bands, e.g. a new one. Costs 3.5 gold.")

    def test_a_closing_quote_after_the_full_stop_stays_with_its_sentence(self):
        lead = self.lead("<p>She said “go on.” Then it began. Third.</p>")

        self.assertEqual(lead, "She said “go on.” Then it began.")

    def test_chinese_and_japanese_full_stops_end_sentences_without_a_space(self):
        lead = self.lead("<p>歡迎來到最新的版本。每場對局都有主秀英雄！第三句。</p>")

        self.assertEqual(lead, "歡迎來到最新的版本。每場對局都有主秀英雄！")

    def test_html_entities_are_decoded_and_tags_dropped(self):
        lead = self.lead("<p>Bees &amp; <strong>bands</strong> arrive. Two.</p>")

        self.assertEqual(lead, "Bees & bands arrive. Two.")

    def test_no_blockquote_before_the_first_list_means_no_lead(self):
        section = (
            '<header class="header-primary"><h2 id="patch-aram:-mayhem">ARAM: Mayhem</h2></header>'
            '<div class="content-border"><div class="white-stone"><div>'
            '<hr class="divider"><h4 class="change-detail-title">Headliners</h4>'
            '<blockquote class="blockquote context"><p>Quote after a list. Two.</p></blockquote>'
            "</div></div></div>"
        )

        self.assertIsNone(scraper.extract_mayhem_lead(article(section)))

    def test_the_summoners_rift_intro_is_never_the_lead(self):
        self.assertIsNone(scraper.extract_mayhem_lead(article()))

    def test_a_first_sentence_too_long_to_quote_gives_no_lead(self):
        self.assertIsNone(self.lead("<p>" + "word " * 120 + "end.</p>"))

    def test_a_second_sentence_that_would_run_past_the_cap_is_left_out(self):
        long_second = "Word " * 70 + "end."
        lead = self.lead(f"<p>Short invented opener. {long_second}</p>")

        self.assertEqual(lead, "Short invented opener.")

    def test_a_language_whose_heading_has_no_id_is_found_by_its_title(self):
        # Riot's zh-TW article prints the section title as a plain <h2> with no id (checked on the live page).
        section = (
            "<h2>隨機單中：大混戰</h2>"
            '<div class="content-border"><div class="white-stone"><div>'
            '<blockquote class="blockquote context"><p>歡迎來到測試版本。第二句。第三句。</p></blockquote>'
            '<hr class="divider"><h4 class="change-detail-title">主秀英雄</h4><ul><li>K/DA</li></ul>'
            "</div></div></div>"
        )

        self.assertEqual(scraper.extract_mayhem_lead(article(section)), "歡迎來到測試版本。第二句。")

    def test_a_plain_heading_with_another_title_is_not_the_mayhem_section(self):
        section = (
            "<h2>經典模式</h2>"
            '<div class="content-border"><div><blockquote class="blockquote context"><p>第一句。第二句。</p></blockquote></div></div>'
        )

        self.assertIsNone(scraper.extract_mayhem_lead(article(section)))

    def test_a_passage_with_a_broken_character_is_not_quoted(self):
        # Riot's Turkish article carries U+FFFD where its quote marks broke; a garbled quote is worse than none.
        self.assertIsNone(self.lead("<p>Merhaba \ufffdTest Tur\ufffd yayında. İkinci cümle.</p>"))

    def test_a_broken_character_after_the_quoted_sentences_does_not_matter(self):
        lead = self.lead("<p>Bir. İki. Üç \ufffd kırık.</p>")

        self.assertEqual(lead, "Bir. İki.")

    def test_the_lead_travels_with_the_notes_by_language(self):
        notes = scraper.extract_mayhem_notes(article(lead_section("<p>Hello invented world. Two.</p>")))

        self.assertEqual(notes["lead"], {"en": "Hello invented world. Two."})

    def test_notes_without_a_lead_have_no_lead_key(self):
        notes = scraper.extract_mayhem_notes(article(lead_section("<div>no paragraph text at all</div>").replace("no paragraph text at all", "")))

        self.assertNotIn("lead", notes)


class LocalizedLeadTests(unittest.TestCase):
    PATH = "/en-us/news/game-updates/league-of-legends-patch-26-21-notes"

    def run_build(self, pages: dict[str, str]):
        calls: list[str] = []

        def fetcher(path: str) -> str:
            calls.append(path)
            if path not in pages:
                raise OSError(f"HTTP 404 for {path}")
            page = pages[path]
            if isinstance(page, Exception):
                raise page
            return page

        document = scraper.build_metadata_document([self.PATH], fetcher=fetcher)
        return document["patches"][0], calls

    def test_reads_the_same_section_from_each_language_that_has_an_article(self):
        pages = {
            self.PATH: article(lead_section("<p>English invented opener. Two. Three.</p>")),
            self.PATH.replace("/en-us/", "/zh-tw/"): article(lead_section("<p>繁中開場白。第二句。第三句。</p>")),
            self.PATH.replace("/en-us/", "/ja-jp/"): article(lead_section("<p>日本語の書き出し。二つ目。三つ目。</p>")),
        }

        patch, calls = self.run_build(pages)

        self.assertEqual(
            patch["modeNotes"]["mayhem"]["lead"],
            {"en": "English invented opener. Two.", "zh-tw": "繁中開場白。第二句。", "ja-jp": "日本語の書き出し。二つ目。"},
        )
        self.assertIn(self.PATH.replace("/en-us/", "/ko-kr/"), calls)

    def test_a_language_whose_article_is_missing_or_has_no_section_is_skipped(self):
        pages = {
            self.PATH: article(lead_section("<p>English invented opener. Two.</p>")),
            self.PATH.replace("/en-us/", "/ko-kr/"): article(),
            self.PATH.replace("/en-us/", "/de-de/"): OSError("timed out"),
        }

        patch, _ = self.run_build(pages)

        self.assertEqual(patch["modeNotes"]["mayhem"]["lead"], {"en": "English invented opener. Two."})

    def test_other_languages_are_not_fetched_for_a_patch_without_a_lead(self):
        patch, calls = self.run_build({self.PATH: article()})

        self.assertNotIn("modeNotes", patch)
        self.assertEqual(calls, [self.PATH])

    def test_the_site_never_asks_for_the_english_article_twice(self):
        pages = {self.PATH: article(lead_section("<p>English invented opener. Two.</p>"))}

        _, calls = self.run_build(pages)

        self.assertEqual(calls.count(self.PATH), 1)


FIXTURE_26_22 = Path(__file__).parent / "fixtures" / "riot_patch_26_22_mayhem.html"


class Mayhem2622LayoutTests(unittest.TestCase):
    """26.22 has no Headliners / New Augments lists: new augments carry a NEW badge under "Augments"."""

    def notes(self, html: str | None = None):
        return scraper.extract_mayhem_notes(html if html is not None else FIXTURE_26_22.read_text(encoding="utf-8"))

    def test_new_badge_entries_under_augments_are_the_new_augments(self):
        notes = self.notes()

        self.assertEqual(
            notes["newAugments"],
            [{"name": "One Hit Wonder", "rarity": None}, {"name": "RISE!", "rarity": None}],
        )
        self.assertEqual(notes["removedAugments"], [])
        self.assertEqual(notes["headliners"], [])

    def test_removed_property_badge_is_not_a_removed_or_new_augment(self):
        names = [a["name"] for a in self.notes()["newAugments"]]

        self.assertNotIn("Brass Blast", names)
        self.assertNotIn("Weapon of Destiny", names)
        self.assertEqual(self.notes()["removedAugments"], [])

    def test_counts_follow_the_names_and_tolerate_missing_rarity(self):
        self.assertEqual(
            self.notes()["counts"],
            {"headliners": 0, "newAugments": 2, "removedAugments": 0, "newByRarity": {}},
        )

    def test_lead_is_quoted(self):
        self.assertTrue(self.notes()["lead"]["en"].startswith("Hello Superstars!"))

    def test_a_section_without_any_new_badge_has_no_notes(self):
        html = FIXTURE_26_22.read_text(encoding="utf-8").replace("NEW", "BUFF")

        self.assertIsNone(self.notes(html))

    def test_the_26_21_layout_wins_when_it_is_present(self):
        notes = self.notes(article(mayhem_section()))

        self.assertEqual(len(notes["newAugments"]), 5)
        self.assertEqual(notes["newAugments"][0], {"name": "Blue Barrier", "rarity": "silver"})


FIXTURE_26_23 = Path(__file__).parent / "fixtures" / "riot_patch_26_23_mayhem.html"


class Mayhem2623LayoutTests(unittest.TestCase):
    """26.23 (Riot's page read 2026-11-19): a new augment or Headliner is a paragraph holding a NEW
    badge and the name, followed by a quote. A name followed by a list is a change to an existing one."""

    def notes(self, html: str | None = None):
        return scraper.extract_mayhem_notes(html if html is not None else FIXTURE_26_23.read_text(encoding="utf-8"))

    def test_the_four_badged_augments_are_the_new_augments(self):
        self.assertEqual(
            [a["name"] for a in self.notes()["newAugments"]],
            ["Fortified", "Mystic Guard", "Slime Time", "Steadfaster presence"],
        )
        self.assertEqual(self.notes()["removedAugments"], [])

    def test_the_four_badged_headliners_are_the_headliners(self):
        self.assertEqual(self.notes()["headliners"], ["Arcade", "Debonair", "La Ilusion", "Maestro"])

    def test_a_changed_property_of_an_existing_headliner_is_not_a_headliner(self):
        headliners = self.notes()["headliners"]
        for name in ("Prismatic Anvil", "Bonus Experience", "True Damage", "Superfans"):
            self.assertNotIn(name, headliners)

    def test_a_changed_augment_is_not_new(self):
        names = [a["name"] for a in self.notes()["newAugments"]]
        for name in ("Boom and the Bass", "Bouncing Bees", "Salvation"):
            self.assertNotIn(name, names)

    def test_counts_follow_the_names(self):
        self.assertEqual(
            self.notes()["counts"],
            {"headliners": 4, "newAugments": 4, "removedAugments": 0, "newByRarity": {}},
        )

    def test_headliner_changes_alone_name_no_headliner(self):
        html = FIXTURE_26_23.read_text(encoding="utf-8").replace("NEW", "BUFF")
        notes = self.notes(html)
        self.assertEqual((notes or {}).get("headliners", []), [])


if __name__ == "__main__":
    unittest.main()
