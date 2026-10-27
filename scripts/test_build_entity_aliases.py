"""Tests for the entity/alias matrix (build_entity_aliases.py) and the Tencent hero list reader."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import build_entity_aliases as aliases
from fetch_tencent_hero_list import normalize
from locale_registry import CODES

S2T = aliases._converter("s2t")
T2S = aliases._converter("t2s")

YASUO = {"slug": "yasuo", "id": 157, "name": "Yasuo", "name_zh_TW": "犽宿", "name_zh_CN": "疾风剑豪", "name_ko": "야스오", "name_de": "Yasuo"}
HERO = {"heroId": "157", "alias": "Yasuo", "name": "疾风剑豪", "title": "亚索",
        "keywords": ["疾风剑豪", "剑豪", "亚索", "Yasuo", "ys", "jfjh", "a"]}


def rows(champions=(YASUO,), augments=(), items=None):
    return aliases.entity_rows(list(champions), list(augments), items or {"items": [], "mayhemExclusive": []})


def build(code, curated=None, tencent=None):
    return aliases.build_locale(code, rows(), curated or {}, aliases.tencent_by_hero_id(tencent), S2T, T2S)


def names(payload, kind="champions", key="yasuo", shown_only=False):
    return [a["alias"] for a in payload[kind].get(key, []) if a["show"] or not shown_only]


class TencentHeroListTest(unittest.TestCase):
    def test_normalize_splits_keywords_and_rejects_a_short_list(self):
        raw = {"version": "16.21", "fileTime": "x", "hero": [
            {"heroId": "157", "alias": "Yasuo", "name": "疾风剑豪", "title": "亚索", "keywords": "疾风剑豪, 剑豪,,亚索,剑豪"}
        ] * 150}
        out = normalize(raw, "2026-10-27T00:00:00Z")
        self.assertEqual(out["heroes"][0]["keywords"], ["疾风剑豪", "剑豪", "亚索"])
        with self.assertRaises(ValueError):
            normalize({"hero": raw["hero"][:10]}, "t")


class DerivedAliasTest(unittest.TestCase):
    def test_zh_cn_gets_the_hero_name_players_say_and_the_tw_name(self):
        out = build("zh-CN", tencent={"heroes": [HERO]})
        self.assertEqual(out["champions"]["yasuo"][0], {"alias": "亚索", "kind": "hero-name", "source": "tencent:hero_list title", "show": True})
        self.assertIn("犽宿", names(out, shown_only=True))
        self.assertIn("Yasuo", names(out, shown_only=True))

    def test_zh_tw_converts_mainland_names_to_traditional(self):
        out = build("zh-TW", tencent={"heroes": [HERO]})
        shown = names(out, shown_only=True)
        self.assertEqual(shown[0], "亞索")
        self.assertIn("疾風劍豪", shown)
        self.assertIn("劍豪", shown)

    def test_pinyin_and_single_characters_are_search_only(self):
        out = build("zh-CN", tencent={"heroes": [HERO]})
        rows_by_alias = {a["alias"]: a for a in out["champions"]["yasuo"]}
        self.assertFalse(rows_by_alias["ys"]["show"])
        self.assertFalse(rows_by_alias["jfjh"]["show"])
        self.assertNotIn("a", rows_by_alias)  # one letter matches everything

    def test_a_name_from_two_sources_is_shown_if_either_shows_it(self):
        # Tencent's keyword "Yasuo" is search-only; Riot's English name shows it.
        out = build("zh-CN", tencent={"heroes": [HERO]})
        self.assertEqual(sum(1 for a in out["champions"]["yasuo"] if a["alias"] == "Yasuo"), 1)
        self.assertTrue(next(a for a in out["champions"]["yasuo"] if a["alias"] == "Yasuo")["show"])

    def test_no_alias_repeats_the_official_name(self):
        self.assertEqual(build("de")["champions"], {})  # German name is the English name
        self.assertEqual(names(build("ko")), ["Yasuo"])
        self.assertEqual(build("en")["champions"], {})


class CuratedAliasTest(unittest.TestCase):
    def test_curated_rows_come_first_and_drafts_stay_out_of_view(self):
        curated = {"champions": {"yasuo": [
            {"alias": "Yas", "kind": "abbrev", "source": "https://example.org/yas"},
            {"alias": "Windboi", "kind": "nickname", "source": "draft"},
        ]}}
        out = build("en", curated)
        self.assertEqual(names(out), ["Yas", "Windboi"])
        self.assertEqual(names(out, shown_only=True), ["Yas"])

    def test_english_short_forms_show_where_the_client_uses_english_names(self):
        english = {"champions": {"yasuo": [
            {"alias": "Yas", "kind": "abbrev", "source": "https://example.org/yas"},
            {"alias": "Windboi", "kind": "nickname", "source": "draft"},
        ]}}
        build_with = lambda code: aliases.build_locale(code, rows(), {}, {}, S2T, T2S, english)
        self.assertEqual(names(build_with("de"), shown_only=True), ["Yas"])
        self.assertEqual(names(build_with("de")), ["Yas", "Windboi"])
        self.assertEqual(names(build_with("ko"), shown_only=True), ["Yasuo"])  # Korean client names differ
        self.assertIn("Yas", names(build_with("ko")))  # still answers a search

    def test_a_sourced_row_can_stay_search_only(self):
        curated = {"champions": {"yasuo": [{"alias": "Yasou", "kind": "abbrev", "source": "https://example.org/x", "show": False}]}}
        self.assertEqual(names(build("en", curated)), ["Yasou"])
        self.assertEqual(names(build("en", curated), shown_only=True), [])
        self.assertEqual(len(aliases.validate_curated("en", {"champions": {"yasuo": [
            {"alias": "Yasou", "kind": "abbrev", "source": "draft", "show": "no"}]}})), 1)

    def test_an_item_keyed_by_english_name_covers_every_id_with_it(self):
        items = {"items": [{"id": 3157, "name": "Zhonya's Hourglass"}, {"id": 223157, "name": "Zhonya's Hourglass"}],
                 "mayhemExclusive": []}
        curated = {"items": {"Zhonya's Hourglass": [{"alias": "Zhonya", "kind": "abbrev", "source": "https://example.org/z"}]}}
        out = aliases.build_locale("en", rows(items=items), curated, {}, S2T, T2S)
        self.assertEqual(sorted(out["items"]), ["223157", "3157"])

    def test_fold_matches_site_search(self):
        self.assertEqual(aliases.fold("Señor Kai'Sa"), "senorkaisa")
        self.assertEqual(aliases.fold("ヤスオ"), aliases.fold("やすお"))

    def test_every_curated_alias_needs_kind_and_source(self):
        problems = aliases.validate_curated("en", {"champions": {"yasuo": [
            {"alias": "Yas", "kind": "abbrev"},
            {"alias": "Yas", "kind": "slang", "source": "owner:2026-10-27"},
            {"alias": "", "kind": "abbrev", "source": "draft"},
        ]}})
        self.assertEqual(len(problems), 3)


class PublishedMatrixTest(unittest.TestCase):
    def test_curated_files_cover_every_language_and_validate(self):
        for code in CODES:
            path = aliases.CURATED_DIR / f"{code}.json"
            self.assertTrue(path.exists(), path)
            self.assertEqual(aliases.validate_curated(code, json.loads(path.read_text(encoding="utf-8"))), [], code)

    def test_published_files_match_a_fresh_build(self):
        # public/data/aliases is generated: a hand edit, or a curated change
        # without a rebuild, would ship aliases nobody can trace to a source.
        fresh = aliases.build_all()
        for code, payload in fresh.items():
            published = (aliases.OUT_DIR / f"{code}.json").read_text(encoding="utf-8")
            self.assertEqual(published, aliases.render(payload), f"public/data/aliases/{code}.json is stale: run scripts/build_entity_aliases.py")

    def test_render_is_valid_json_even_when_a_kind_is_empty(self):
        payload = {"locale": "en", "champions": {}, "augments": {"x": [{"alias": "y", "kind": "english", "source": "riot:name", "show": True}]}, "items": {}}
        self.assertEqual(json.loads(aliases.render(payload)), payload)


if __name__ == "__main__":
    unittest.main()
