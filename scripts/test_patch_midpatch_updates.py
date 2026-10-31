#!/usr/bin/env python3
"""Riot's Mid-Patch Updates are read as dated entries of names and "old ⇒ new" lines.

The fixture copies the markup of Riot's 26.21 article as edited on 2026-10-22 (header
h2 with a fixed id, a dated h3 whose id spells the English date in every language, an
h4 per champion, a designer-note blockquote, a list of changes); the designer note is
invented text and is never kept.
"""

from __future__ import annotations

import unittest

import check_upstream_change as watch
import scrape_patch_notes as scraper
from patch_event_projection import build_patch_notes_projection


def midpatch_section(title: str, date_title: str, lines: list[str], *, extra_entry: str = "") -> str:
    items = "".join(f"<li>{line}</li>" for line in lines)
    return (
        f'<header class="header-primary"><h2 id="patch-midpatch-updates">{title}</h2></header>'
        '<div class="content-border"><div class="white-stone accent-before"><div>'
        f'<h3 class="change-detail-title" id="patch-october-22,-2026-updates">{date_title}</h3>'
        '<h4 class="change-detail-title">Varus</h4>'
        '<blockquote class="blockquote context"><p>An invented designer note.</p></blockquote>'
        f"<ul>{items}</ul>"
        f"{extra_entry}"
        "</div></div></div>"
    )


EN_LINES = [
    "Passive Bonus AD and AP on Kill/Takedown: (1.1 per 10% AS) as bonus AD and AP ⇒ 1.4 per 10% AS",
    "Q Minimum Damage: 50 - 230 ⇒ 50 - 250",
]
DE_LINES = [
    "Zusätzlicher Angriffsschaden des Passivs: (1,1 pro 10 % Angriffstempo) ⇒ 1,4 pro 10 % Angriffstempo",
    "Mindestschaden von Q: 50–230 ⇒ 50–250",
]


def article(section: str = "") -> str:
    return (
        '<html><body><h1 data-testid="title">League of Legends Patch 26.21 Notes</h1>'
        '<time dateTime="2026-10-20T18:00:00.000Z"></time>'
        f"{section}"
        '<header class="header-primary"><h2 id="patch-patch-highlights">Patch Highlights</h2></header>'
        "<div><h4>Not a mid-patch change</h4><ul><li>Q: 1 ⇒ 2</li></ul></div>"
        # The page also carries the section JSON-escaped in __NEXT_DATA__, which is never read.
        '<script id="__NEXT_DATA__">{"html":"\\u003ch2 id=\\"patch-midpatch-updates\\"\\u003e"}</script>'
        "</body></html>"
    )


EN_PATH = "/en-us/news/game-updates/league-of-legends-patch-26-21-notes"


class ExtractTest(unittest.TestCase):
    def test_reads_dated_entries_without_the_designer_note(self) -> None:
        updates = scraper.extract_midpatch_updates(article(midpatch_section("Mid-Patch Updates", "October 22, 2026 Updates", EN_LINES)))
        self.assertEqual(updates["source"], "riot-notes")
        self.assertEqual(updates["anchor"], "patch-midpatch-updates")
        self.assertEqual(
            updates["entries"],
            [{"id": "october-22,-2026", "date": "2026-10-22", "changes": [{"name": "Varus", "lines": {"en": EN_LINES}}]}],
        )
        self.assertNotIn("designer", repr(updates))

    def test_no_section_means_none(self) -> None:
        self.assertIsNone(scraper.extract_midpatch_updates(article()))
        self.assertNotIn("midPatchUpdates", scraper.extract_article_metadata(article(), EN_PATH))

    def test_digest_moves_when_riot_edits_the_section(self) -> None:
        first = scraper.extract_midpatch_updates(article(midpatch_section("Mid-Patch Updates", "x", EN_LINES)))
        same = scraper.extract_midpatch_updates(article(midpatch_section("Mid-Patch Updates", "x", list(EN_LINES))))
        edited = scraper.extract_midpatch_updates(article(midpatch_section("Mid-Patch Updates", "x", [*EN_LINES, "W Cooldown: 10 ⇒ 9"])))
        self.assertEqual(first["digest"], same["digest"])
        self.assertNotEqual(first["digest"], edited["digest"])

    def test_a_second_date_is_its_own_entry(self) -> None:
        second = (
            '<h3 class="change-detail-title" id="patch-october-24,-2026-updates">October 24, 2026 Updates</h3>'
            '<h4 class="change-detail-title">Infinity Edge</h4><ul><li>Cost: 3400 ⇒ 3300</li></ul>'
        )
        updates = scraper.extract_midpatch_updates(
            article(midpatch_section("Mid-Patch Updates", "October 22, 2026 Updates", EN_LINES, extra_entry=second))
        )
        self.assertEqual([entry["date"] for entry in updates["entries"]], ["2026-10-22", "2026-10-24"])
        self.assertEqual(updates["entries"][1]["changes"], [{"name": "Infinity Edge", "lines": {"en": ["Cost: 3400 ⇒ 3300"]}}])


class LocaleTest(unittest.TestCase):
    def build(self, pages: dict[str, str]) -> dict:
        def fetcher(path: str) -> str:
            for locale, html in pages.items():
                if f"/{locale}/" in path:
                    return html
            raise OSError("no article")

        document = scraper.build_metadata_document([EN_PATH], fetcher=fetcher)
        return document["patches"][0]["midPatchUpdates"]

    def test_a_language_joins_when_its_numbers_match(self) -> None:
        updates = self.build({
            "en-us": article(midpatch_section("Mid-Patch Updates", "October 22, 2026 Updates", EN_LINES)),
            "de-de": article(midpatch_section("Patch-Aktualisierungen", "Aktualisierungen vom 22. Oktober 2026", DE_LINES)),
        })
        self.assertEqual(updates["entries"][0]["changes"][0]["lines"], {"en": EN_LINES, "de-de": DE_LINES})

    def test_a_language_with_other_numbers_or_no_section_stays_english(self) -> None:
        wrong = [DE_LINES[0], "Mindestschaden von Q: 50–230 ⇒ 50–240"]
        updates = self.build({
            "en-us": article(midpatch_section("Mid-Patch Updates", "October 22, 2026 Updates", EN_LINES)),
            "de-de": article(midpatch_section("Patch-Aktualisierungen", "x", wrong)),
            "zh-tw": article(),
        })
        self.assertEqual(updates["entries"][0]["changes"][0]["lines"], {"en": EN_LINES})


class ProjectionTest(unittest.TestCase):
    def test_the_card_carries_riots_updates(self) -> None:
        metadata = scraper.build_metadata_document(
            [EN_PATH],
            fetcher=lambda path: article(midpatch_section("Mid-Patch Updates", "x", EN_LINES)) if "/en-us/" in path else "",
        )
        projection = build_patch_notes_projection({"current_open_cycle": "26.21", "events": []}, metadata)
        self.assertEqual(projection["patches"][0]["midPatchUpdates"]["entries"][0]["changes"][0]["name"], "Varus")


class WatchTest(unittest.TestCase):
    def test_an_edit_inside_the_published_patch_starts_a_refresh(self) -> None:
        verdict = watch.decide(
            published="26.21", builds={"b"}, riot_patch="26.21", cdragon_build="b",
            riot_updates="new", published_updates="old",
        )
        self.assertTrue(verdict["refresh"])
        self.assertEqual(verdict["signature"], "riot 26.21 mid-patch new")

    def test_the_same_section_or_none_starts_nothing(self) -> None:
        for upstream, published in (("same", "same"), (None, None), (None, "old")):
            verdict = watch.decide(
                published="26.21", builds={"b"}, riot_patch="26.21", cdragon_build="b",
                riot_updates=upstream, published_updates=published,
            )
            self.assertFalse(verdict["refresh"], (upstream, published))

    def test_a_new_patch_is_one_signal_not_two(self) -> None:
        verdict = watch.decide(
            published="26.21", builds={"b"}, riot_patch="26.22", cdragon_build="b",
            riot_updates="x", published_updates=None,
        )
        self.assertEqual(verdict["signature"], "riot 26.22")

    def test_published_digest_is_read_from_the_card_for_that_patch(self) -> None:
        import json
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "patch-notes.json").write_text(json.dumps({"patches": [
                {"version": "26.21", "midPatchUpdates": {"digest": "abc"}},
                {"version": "26.20"},
            ]}), encoding="utf-8")
            self.assertEqual(watch.published_midpatch("26.21", Path(folder)), "abc")
            self.assertIsNone(watch.published_midpatch("26.20", Path(folder)))


if __name__ == "__main__":
    unittest.main()
