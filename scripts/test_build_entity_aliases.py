"""Tests for the entity/alias matrix (build_entity_aliases.py) and the Tencent hero list reader."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import build_entity_aliases as aliases
import fetch_alias_sources as sources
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
    return aliases.build_locale(code, rows(), curated or {}, {"champions": aliases.tencent_by_hero_id(tencent)}, S2T, T2S)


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


class AliasSourcesTest(unittest.TestCase):
    def test_tencent_items_keep_names_and_keywords_but_not_bare_ids(self):
        raw = {"version": "16.21", "items": [{"itemId": "3157", "name": "中娅沙漏", "keywords": "中娅沙漏,金身,zhongyashalou"},
                                             {"itemId": "771011", "name": "巨人腰带", "keywords": "771011"}] * 150}
        out = sources.normalize_tencent_items(raw, "t")
        self.assertEqual(out["items"][0], {"itemId": "3157", "name": "中娅沙漏", "keywords": ["中娅沙漏", "金身", "zhongyashalou"]})
        self.assertEqual(out["items"][1]["keywords"], [])
        with self.assertRaises(ValueError):
            sources.normalize_tencent_items({"items": raw["items"][:5]}, "t")

    def test_tencent_augments_map_codename_to_chinese_name(self):
        raw = [{"name_en": "ARAM_Recall", "name_cn": "作弊：我能回城！", "mode": "KIWI"}] * 120
        self.assertEqual(sources.normalize_tencent_augments(raw, "t")["augments"][0],
                         {"augmentId": "ARAM_Recall", "name": "作弊：我能回城！", "mode": "KIWI"})

    def test_regional_names_strip_markup_and_refuse_a_short_list(self):
        def fetch(url):
            if url.endswith("versions.json"):
                return ["16.21.1"]
            if url.endswith("item.json"):
                return {"data": {str(i): {"name": "<rarityLegendary>Filo infinito</rarityLegendary>"} for i in range(400)}}
            if url.endswith("champion.json"):
                return {"data": {"Yasuo": {"key": "157", "name": "Yasuo"}}}
            return [{"augmentNameId": f"A{i}", "nameTRA": "Zumito de brujo"} for i in range(250)]
        out = sources.regional_names(fetch, "t")
        self.assertEqual(out["locales"]["es"]["items"]["3"], "Filo infinito")
        self.assertEqual(out["locales"]["es"]["riotLocale"], "es_ES")
        short = lambda url: [] if "cherry" in url else fetch(url)
        with self.assertRaises(ValueError):
            sources.regional_names(short, "t")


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

    def test_tencent_item_keywords_and_spain_names(self):
        items = {"items": [{"id": 3157, "name": "Zhonya's Hourglass", "name_zh_CN": "中娅沙漏", "name_es": "Reloj de Arena de Zhonya"},
                           {"id": 3031, "name": "Infinity Edge", "name_es": "Filo del Infinito"}], "mayhemExclusive": []}
        tencent = {"items": aliases.tencent_item_names({"items": [{"itemId": "3157", "name": "中娅沙漏", "keywords": ["金身", "zysl"]}]})}
        zh = aliases.build_locale("zh-CN", rows(items=items), {}, tencent, S2T, T2S)
        self.assertEqual([(a["alias"], a["show"]) for a in zh["items"]["3157"][:2]], [("金身", True), ("zysl", False)])
        regional = {"locales": {"es": {"riotLocale": "es_ES", "items": {"3031": "Filo infinito", "3157": "Reloj de arena de Zhonya"}}}}
        es = aliases.build_locale("es", rows(items=items), {}, {}, S2T, T2S, None, regional)
        self.assertEqual(es["items"]["3031"][0], {"alias": "Filo infinito", "kind": "cross-region", "source": "riot:es_ES name", "show": True})
        self.assertNotIn("Reloj de arena de Zhonya", names(es, "items", "3157"))  # differs only in case

    def test_tencent_official_names_are_cross_region_not_nicknames(self):
        # Tencent's client names are mainland China's official names: on a
        # zh-TW page they belong with the other region's names, never in the
        # title slot that nicknames hold.
        augment = {"slug": "adapt", "augmentId": "ARAM_Adapt", "name": "ADAPt", "name_zh_TW": "適應力", "name_zh_CN": "物理转魔法"}
        items = {"items": [{"id": 3157, "name": "Zhonya's Hourglass", "name_zh_TW": "時光之杖", "name_zh_CN": "中娅沙漏"}], "mayhemExclusive": []}
        tencent = {"augments": aliases.tencent_augment_names(None, {"augments": [{"augmentId": "ARAM_Adapt", "name": "物理转魔法"}]}),
                   "items": aliases.tencent_item_names({"items": [{"itemId": "3157", "name": "中娅沙漏", "keywords": ["中娅沙漏", "金身"]}]})}
        tw = aliases.build_locale("zh-TW", rows(augments=[augment], items=items), {}, tencent, S2T, T2S)
        kinds = {a["alias"]: a["kind"] for kind in ("augments", "items") for rows_ in tw[kind].values() for a in rows_}
        self.assertEqual(kinds["物理轉魔法"], "cross-region")
        self.assertEqual(kinds["中婭沙漏"], "cross-region")
        self.assertEqual(kinds["金身"], "nickname")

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
        for text, key in [("Nunu & Willump", "nunuwillump"), ("Łódź", "lodz"), ("Đỡ Đòn", "dodon"),
                          ("Straße", "strasse"), ("İstek", "istek"), ("Kılıç", "kilic"), ("Cœur", "coeur")]:
            self.assertEqual(aliases.fold(text), key)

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
