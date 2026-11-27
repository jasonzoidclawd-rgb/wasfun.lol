#!/usr/bin/env python3

import unittest

from augment_wiki_translations import (
    SUFFIX_BY_CODE,
    TRANSLATIONS_DIR,
    build_public_wiki_text,
    check_translation,
    drift_markdown,
    drift_report,
    source_hash,
    status,
)

ENGLISH = "Scoring a takedown within 3 seconds increases stats by 200. 0.231 seconds, 15 – 75 (+ 15% AD)."


class CheckTranslationTest(unittest.TestCase):
    def test_same_numbers_pass(self):
        text = "3 秒內參與擊殺時能力值提升 200。0.231 秒，15 – 75（+ 15% 攻擊力）。"
        self.assertEqual(check_translation(ENGLISH, text), [])

    def test_decimal_comma_reads_as_the_same_number(self):
        text = "Innerhalb von 3 Sekunden: Werte +200. 0,231 Sekunden, 15 – 75 (+ 15 % AD)."
        self.assertEqual(check_translation(ENGLISH, text), [])

    def test_missing_and_extra_numbers_fail(self):
        problems = check_translation(ENGLISH, "能力值提升 200。0.231 秒，15 – 75（+ 15% 攻擊力），第1次。")
        self.assertIn("missing numbers: 3", problems)
        self.assertIn("extra numbers: 1", problems)

    def test_full_width_digits_and_empty_fail(self):
        self.assertIn("full-width digits", check_translation("3", "３"))
        self.assertEqual(check_translation(ENGLISH, "  "), ["empty translation"])


class PublicWikiTextTest(unittest.TestCase):
    def augment(self):
        return {"augmentId": "WeaponOfDestiny", "slug": "weapon-of-destiny", "wikiDescription": ENGLISH}

    def test_current_translation_is_published_by_slug_and_suffix(self):
        text = "3 秒內參與擊殺時能力值提升 200。0.231 秒，15 – 75（+ 15% 攻擊力）。"
        published = build_public_wiki_text(
            [self.augment()],
            {"zh-TW": {"WeaponOfDestiny": {"source": source_hash(ENGLISH), "text": text}}},
        )
        self.assertEqual(published, {"augments": {"weapon-of-destiny": {"zh_TW": text}}})

    def test_stale_or_imprecise_translation_is_dropped(self):
        published = build_public_wiki_text(
            [self.augment()],
            {
                "zh-TW": {"WeaponOfDestiny": {"source": source_hash("older wiki text"), "text": ENGLISH}},
                "ja": {"WeaponOfDestiny": {"source": source_hash(ENGLISH), "text": "200 だけ"}},
            },
        )
        self.assertEqual(published, {"augments": {}})


class DriftReportTest(unittest.TestCase):
    def rows(self):
        live = {"status": "confirmed_live"}
        return [
            {"augmentId": "WeaponOfDestiny", "slug": "weapon-of-destiny", "name": "Weapon of Destiny", "wikiDescription": ENGLISH, "availability": live},
            {"augmentId": "BEES", "slug": "bees", "name": "BEES!!!", "wikiDescription": "Bees 3.", "availability": live},
            {"augmentId": "OldOne", "slug": "old-one", "name": "Old One", "wikiDescription": "Gone 5.", "availability": {"status": "removed"}},
        ]

    def translations(self, wod_source):
        current = {"source": source_hash("Bees 3."), "text": "蜜蜂 3。"}
        return {
            code: {"WeaponOfDestiny": {"source": wod_source, "text": ENGLISH}, "BEES": current}
            for code in SUFFIX_BY_CODE
        }

    def test_live_augment_with_stale_or_missing_translation_is_listed(self):
        translations = self.translations(source_hash("older wiki text"))
        del translations["ja"]["WeaponOfDestiny"]
        report = drift_report(self.rows(), translations)
        self.assertEqual([row["augmentId"] for row in report["augments"]], ["WeaponOfDestiny"])
        row = report["augments"][0]
        self.assertEqual(row["missing"], ["ja"])
        self.assertEqual(sorted(row["stale"] + row["missing"]), sorted(SUFFIX_BY_CODE))
        self.assertIn("weapon-of-destiny", drift_markdown(report))
        self.assertIn(report["fingerprint"], drift_markdown(report))

    def test_nothing_to_report_when_every_live_translation_is_current(self):
        report = drift_report(self.rows(), self.translations(source_hash(ENGLISH)))
        self.assertEqual(report["augments"], [])

    def test_fingerprint_moves_only_when_the_set_moves(self):
        stale = self.translations(source_hash("older wiki text"))
        first = drift_report(self.rows(), stale)["fingerprint"]
        self.assertEqual(drift_report(self.rows(), stale)["fingerprint"], first)
        del stale["ko"]["BEES"]
        self.assertNotEqual(drift_report(self.rows(), stale)["fingerprint"], first)


class CommittedTranslationsTest(unittest.TestCase):
    def test_every_current_translation_carries_the_wiki_numbers(self):
        for code, buckets in status().items():
            self.assertEqual(buckets["imprecise"], [], code)

    def test_every_language_has_a_file(self):
        for code in SUFFIX_BY_CODE:
            self.assertTrue((TRANSLATIONS_DIR / f"{code}.json").exists(), code)


if __name__ == "__main__":
    unittest.main()
