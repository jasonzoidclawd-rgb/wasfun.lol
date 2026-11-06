#!/usr/bin/env python3
"""A changed description is printed in a language only when that language's own
files show the same change; every doubt leaves the English text."""

from __future__ import annotations

import io
import unittest
from unittest import mock
from urllib.error import HTTPError

from patch_text_locales import (
    GUARD_VERSION,
    DDRAGON,
    CDRAGON,
    STRINGTABLE_URL,
    augment_name_requests,
    build_augment_names,
    build_document,
    build_entries,
    ddragon_version,
    number_signature,
    resolve_item_id,
    text_requests,
)

BOUNDARY = {
    "base_branch": "latest",
    "base_version": "16.20.8200000+branch.releases-16-20.content.release",
    "target_branch": "latest",
    "target_version": "16.21.8298620+branch.releases-16-21.content.release",
}
HOTFIX = {
    "base_branch": "latest",
    "base_version": "16.21.8298620+branch.releases-16-21.content.release",
    "target_branch": "latest",
    "target_version": "16.21.8301111+branch.releases-16-21.content.release",
}
VERSIONS = ["16.21.1", "16.20.1", "16.19.1"]
KEY = ("item", "2520", "description", "16.20", "16.21")

BEFORE_EN = "<mainText><stats><attention> 22</attention> Lethality</stats><br>Sabotage for 90 seconds, 3 seconds.</mainText>"
AFTER_EN = "<mainText><stats><attention> 18</attention> Lethality</stats><br>Sabotage for 25000 seconds, 3 seconds.</mainText>"


def item_event(canonical_id="2520", name="Bastionbreaker", comparison=BOUNDARY, field="description", **extra):
    return {
        "entity_type": "item",
        "canonical_id": canonical_id,
        "slug": name.lower(),
        "names": {"en": name},
        "change_kind": "text",
        "fields_changed": [field],
        "before": {field: BEFORE_EN},
        "after": {field: AFTER_EN},
        "comparison": comparison,
        **extra,
    }


def entry(description: str, name: str = "Bastionbreaker") -> dict:
    return {"name": name, "description": description}


class FakeSources:
    """Data Dragon and CommunityDragon as dictionaries; counts every read."""

    def __init__(self, tables=None, versions=None, rosters=None, failing=(), stringtables=None):
        self.tables = tables or {}
        self.stringtables = stringtables or {}
        self.versions = VERSIONS if versions is None else versions
        self.rosters = rosters or {}
        self.failing = set(failing)
        self.calls: list[str] = []

    def __call__(self, url: str):
        self.calls.append(url)
        if url in self.failing:
            raise OSError("connection reset")
        if url == f"{DDRAGON}/api/versions.json":
            return self.versions
        if url.startswith(f"{DDRAGON}/cdn/"):
            version, locale = url.removeprefix(f"{DDRAGON}/cdn/").split("/data/")
            locale = locale.removesuffix("/item.json")
            if (version, locale) not in self.tables:
                raise HTTPError(url, 404, "not found", {}, io.BytesIO())
            return {"data": self.tables[(version, locale)]}
        if url.endswith("lol.stringtable.json"):
            patch, locale = url.removeprefix(f"{CDRAGON}/").split("/game/")[0], url.split("/game/")[1].split("/")[0]
            if (patch, locale) not in self.stringtables:
                raise HTTPError(url, 404, "not found", {}, io.BytesIO())
            return {"entries": self.stringtables[(patch, locale)]}
        if url.startswith(CDRAGON):
            if url not in self.rosters:
                raise HTTPError(url, 404, "not found", {}, io.BytesIO())
            return self.rosters[url]
        raise AssertionError(url)

    def item_url(self, version: str, locale: str) -> str:
        return f"{DDRAGON}/cdn/{version}/data/{locale}/item.json"


def bastion_tables(overrides=None):
    tables = {
        ("16.20.1", "en_US"): {"2520": entry(BEFORE_EN)},
        ("16.21.1", "en_US"): {"2520": entry(AFTER_EN)},
        ("16.20.1", "zh_TW"): {"2520": entry("<mainText><stats><attention>22</attention>致命穿透</stats><br>破壞持續90秒，3秒。</mainText>")},
        ("16.21.1", "zh_TW"): {"2520": entry("<mainText><stats><attention>18</attention>致命穿透</stats><br>破壞持續25000秒，3秒。</mainText>")},
        ("16.20.1", "de_DE"): {"2520": entry("<mainText><stats><attention>22</attention> Tödlichkeit</stats><br>Sabotage für 90 Sekunden, 3 Sekunden.</mainText>")},
        ("16.21.1", "de_DE"): {"2520": entry("<mainText><stats><attention>18</attention> Tödlichkeit</stats><br>Sabotage für 25000 Sekunden, 3 Sekunden.</mainText>")},
    }
    tables.update(overrides or {})
    return tables


class TextRequestTests(unittest.TestCase):
    def test_only_item_descriptions_across_a_patch_boundary_are_requested(self):
        requests = text_requests([
            item_event(),
            item_event("3089", "Rod", comparison=HOTFIX),
            item_event("3090", "Cost", field="cost"),
            {**item_event("3091", "Tooltip"), "entity_type": "champion"},
        ])

        self.assertEqual(list(requests), [KEY])
        self.assertEqual(requests[KEY]["name"], "Bastionbreaker")

    def test_number_signature_reads_comma_decimals_and_infinity(self):
        self.assertEqual(number_signature("7,75 und 3 ∞ 18"), ["18", "3", "7.75", "∞"])

    def test_the_last_build_of_a_patch_is_the_newest_listed(self):
        self.assertEqual(ddragon_version("16.20", ["16.21.1", "16.20.2", "16.20.1"]), "16.20.2")
        self.assertIsNone(ddragon_version("16.22", VERSIONS))


class ItemIdTests(unittest.TestCase):
    table = {
        "6621": {"name": "Dawncore"},
        "2052": {"name": "Poro-Snax"},
        "3000": {"name": "Twin"},
        "3001": {"name": "Twin"},
    }

    def test_same_id_wins(self):
        self.assertEqual(resolve_item_id("6621", "Dawncore", self.table), "6621")

    def test_an_aram_copy_resolves_to_the_item_it_was_made_from(self):
        self.assertEqual(resolve_item_id("226621", "Dawncore", self.table), "6621")

    def test_a_mayhem_item_resolves_by_its_english_name(self):
        self.assertEqual(resolve_item_id("220013", "Poro-Snax", self.table), "2052")

    def test_an_ambiguous_or_unknown_name_resolves_to_nothing(self):
        self.assertIsNone(resolve_item_id("999999", "Twin", self.table))
        self.assertIsNone(resolve_item_id("999999", "Nobody", self.table))


class LocalizedItemTextTests(unittest.TestCase):
    def build(self, sources, previous=None, events=None):
        return build_entries(text_requests(events or [item_event()]), previous or [], sources)

    def test_a_change_is_stored_in_each_language_that_shows_it(self):
        sources = FakeSources(bastion_tables())

        (found,) = self.build(sources)

        self.assertTrue(found["complete"])
        self.assertEqual(sorted(found["text"]), ["de-de", "zh-tw"])
        self.assertIn("22", found["text"]["zh-tw"]["before"])
        self.assertIn("25000", found["text"]["zh-tw"]["after"])
        self.assertEqual(found["dropped"]["ja-jp"], "item missing in this language")

    def test_an_aram_copy_is_read_from_the_item_it_was_made_from(self):
        tables = {
            (version, locale): {"6621": rows["2520"]}
            for (version, locale), rows in bastion_tables().items()
        }
        sources = FakeSources(tables)

        (found,) = self.build(sources, events=[item_event("226621", "Bastionbreaker")])

        self.assertEqual(sorted(found["text"]), ["de-de", "zh-tw"])

    def test_a_language_whose_numbers_differ_keeps_english(self):
        tables = bastion_tables({
            ("16.21.1", "de_DE"): {"2520": entry("<mainText><stats><attention>16</attention> Tödlichkeit</stats><br>Sabotage für 25000 Sekunden, 3 Sekunden.</mainText>")},
        })

        (found,) = self.build(FakeSources(tables))

        self.assertEqual(sorted(found["text"]), ["zh-tw"])
        self.assertEqual(found["dropped"]["de-de"], "numbers differ from the English change")

    def test_a_file_that_still_shows_the_old_text_keeps_english(self):
        stale = entry("<mainText><stats><attention>22</attention>致命穿透</stats><br>破壞持續90秒，3秒。</mainText>")
        tables = bastion_tables({("16.21.1", "zh_TW"): {"2520": stale}})

        (found,) = self.build(FakeSources(tables))

        self.assertNotIn("zh-tw", found["text"])

    def test_data_dragons_english_must_be_the_change_that_was_recorded(self):
        other = entry("<mainText><stats><attention> 40</attention> Lethality</stats></mainText>")
        sources = FakeSources(bastion_tables({("16.21.1", "en_US"): {"2520": other}}))

        (found,) = self.build(sources)

        self.assertEqual(found["text"], {})
        self.assertTrue(found["complete"])
        self.assertEqual(found["dropped"]["*"], "English text differs from the recorded change")

    def test_an_item_data_dragon_does_not_have_is_settled_not_retried(self):
        sources = FakeSources({("16.20.1", "en_US"): {}, ("16.21.1", "en_US"): {}})

        (found,) = self.build(sources)

        self.assertEqual(found["text"], {})
        self.assertTrue(found["complete"])

    def test_a_patch_data_dragon_has_not_published_is_retried(self):
        sources = FakeSources(bastion_tables(), versions=["16.20.1"])

        (found,) = self.build(sources)

        self.assertFalse(found["complete"])
        self.assertEqual(found["text"], {})

    def test_a_failed_read_is_retried_and_finished_work_is_not_read_again(self):
        sources = FakeSources(bastion_tables(), failing={FakeSources().item_url("16.21.1", "de_DE")})

        (first,) = self.build(sources)
        self.assertFalse(first["complete"])
        self.assertEqual(sorted(first["text"]), ["zh-tw"])

        healthy = FakeSources(bastion_tables())
        (second,) = self.build(healthy, previous=[first])
        self.assertTrue(second["complete"])
        self.assertEqual(sorted(second["text"]), ["de-de", "zh-tw"])

        quiet = FakeSources(bastion_tables())
        (third,) = self.build(quiet, previous=[second])
        self.assertEqual(third, second)
        self.assertEqual(quiet.calls, [])

    def test_entries_are_ordered_so_an_unchanged_run_writes_the_same_file(self):
        events = [item_event("3089", "Rod"), item_event("2520")]
        tables = {
            **bastion_tables(),
            **{(v, l): {"3089": e["2520"]} for (v, l), e in bastion_tables().items()},
        }
        tables = {key: {**rows, **({"3089": rows["2520"]} if "2520" in rows else {})} for key, rows in tables.items()}

        found = self.build(FakeSources(tables), events=events)

        self.assertEqual([e["canonical_id"] for e in found], ["2520", "3089"])


TOOLTIP_BEFORE = "Your Abilities can <crit>Critically Strike</crit> for @CritDamage@% total damage. Gain @CritGranted@ Crit Chance in 3 seconds."
TOOLTIP_AFTER = "Your Abilities can <crit>Critically Strike</crit> for @CritDamageTooltip@% increased damage. Gain @CritGranted@ Crit Chance in 3 seconds."
TOOLTIP_KEY = "kiwi_aram_jeweledgauntlet_tooltip"


def tooltip_event(canonical_id="ARAM_JeweledGauntlet", name="Jeweled Gauntlet", base="16.20", target="16.21"):
    comparison = {
        "base_version": f"{base}.8200000+branch.releases-{base.replace('.', '-')}.content.release",
        "target_version": f"{target}.8298620+branch.releases-{target.replace('.', '-')}.content.release",
    }
    return {
        "entity_type": "augment",
        "canonical_id": canonical_id,
        "slug": name.lower().replace(" ", "-"),
        "names": {"en": name},
        "change_kind": "text",
        "fields_changed": ["tooltip"],
        "before": {"tooltip": TOOLTIP_BEFORE},
        "after": {"tooltip": TOOLTIP_AFTER},
        "comparison": {"base_branch": "latest", "target_branch": "latest", **comparison},
    }


def tooltip_tables(overrides=None):
    tables = {
        ("16.20", "en_us"): {TOOLTIP_KEY: TOOLTIP_BEFORE, "cherry_jeweledgauntlet_tooltip": TOOLTIP_BEFORE, "other": "x"},
        ("16.21", "en_us"): {TOOLTIP_KEY: TOOLTIP_AFTER, "cherry_jeweledgauntlet_tooltip": TOOLTIP_AFTER, "other": "x"},
        ("16.20", "zh_tw"): {TOOLTIP_KEY: "技能可造成暴擊，總傷害 @CritDamage@%，3 秒內獲得 @CritGranted@ 暴擊率。"},
        ("16.21", "zh_tw"): {TOOLTIP_KEY: "技能可造成暴擊，增加 @CritDamageTooltip@% 傷害，3 秒內獲得 @CritGranted@ 暴擊率。"},
        ("16.20", "de_de"): {TOOLTIP_KEY: "Deine Fähigkeiten treffen kritisch, 3 Sekunden."},
        ("16.21", "de_de"): {TOOLTIP_KEY: "Deine Fähigkeiten treffen kritisch für mehr Schaden, 3 Sekunden."},
        ("16.20", "ja_jp"): {"unrelated": "x"},
        ("16.21", "ja_jp"): {"unrelated": "x"},
    }
    tables.update(overrides or {})
    return tables


class LocalizedAugmentTooltipTests(unittest.TestCase):
    def build(self, sources, events=None, previous=None):
        return build_entries(text_requests(events or [tooltip_event()]), previous or [], sources)

    def test_a_tooltip_is_read_by_the_string_key_that_holds_its_english_text(self):
        sources = FakeSources(stringtables=tooltip_tables())

        (found,) = self.build(sources)

        self.assertTrue(found["complete"])
        self.assertEqual(sorted(found["text"]), ["de-de", "zh-tw"])
        self.assertIn("增加", found["text"]["zh-tw"]["after"])
        self.assertEqual(found["dropped"]["ja-jp"], "tooltip missing in this language")
        # A language with no folder for the patch has nothing to show either.
        self.assertEqual(found["dropped"]["ko-kr"], "tooltip missing in this language")

    def test_the_mayhem_tooltip_key_wins_over_a_shared_one(self):
        # Both keys hold the English text; only the kiwi_ key has a zh-TW string.
        tables = tooltip_tables({
            ("16.20", "zh_tw"): {"cherry_jeweledgauntlet_tooltip": "共用的舊字串", TOOLTIP_KEY: "技能可造成暴擊，3 秒。"},
            ("16.21", "zh_tw"): {"cherry_jeweledgauntlet_tooltip": "共用的新字串", TOOLTIP_KEY: "技能可造成暴擊，增加傷害，3 秒。"},
        })

        (found,) = self.build(FakeSources(stringtables=tables))

        self.assertEqual(found["text"]["zh-tw"]["before"], "技能可造成暴擊，3 秒。")

    def test_only_the_newest_boundary_is_read(self):
        sources = FakeSources(stringtables=tooltip_tables())
        older = tooltip_event("ARAM_Juiced", "Juiced", base="16.19", target="16.20")

        found = {e["canonical_id"]: e for e in self.build(sources, events=[tooltip_event(), older])}

        self.assertTrue(found["ARAM_Juiced"]["complete"])
        self.assertEqual(found["ARAM_Juiced"]["text"], {})
        self.assertEqual(found["ARAM_Juiced"]["dropped"]["*"], "older patch, not read")
        self.assertFalse(any("/16.19/" in url for url in sources.calls))

    def test_a_patch_folder_cdragon_has_not_published_yet_is_retried(self):
        tables = {key: value for key, value in tooltip_tables().items() if key[0] != "16.21"}

        (found,) = self.build(FakeSources(stringtables=tables))

        self.assertFalse(found["complete"])
        self.assertEqual(found["text"], {})

    def test_a_tooltip_the_tables_do_not_hold_stays_english(self):
        tables = tooltip_tables({("16.21", "en_us"): {TOOLTIP_KEY: "A different tooltip."}})

        (found,) = self.build(FakeSources(stringtables=tables))

        self.assertTrue(found["complete"])
        self.assertEqual(found["dropped"]["*"], "tooltip not found in the string tables")

    def test_a_failed_language_is_retried_with_the_rest_kept(self):
        failing = {STRINGTABLE_URL.format(root=CDRAGON, patch="16.21", locale="de_de")}
        sources = FakeSources(stringtables=tooltip_tables(), failing=failing)

        (first,) = self.build(sources)
        self.assertFalse(first["complete"])
        self.assertEqual(sorted(first["text"]), ["zh-tw"])

        (second,) = self.build(FakeSources(stringtables=tooltip_tables()), previous=[first])
        self.assertTrue(second["complete"])
        self.assertEqual(sorted(second["text"]), ["de-de", "zh-tw"])


class AugmentNameTests(unittest.TestCase):
    def setUp(self):
        # An unread language is logged; the tests read it from the result instead.
        patcher = mock.patch("sys.stderr", new_callable=io.StringIO)
        patcher.start()
        self.addCleanup(patcher.stop)

    def event(self, canonical_id, slug, names):
        return {"entity_type": "augment", "canonical_id": canonical_id, "slug": slug, "names": names}

    def test_only_augments_nothing_can_name_are_requested(self):
        catalog = {"name:poro stampede": {"zh-tw": "普羅衝鋒"}, "high-roller": {"zh-tw": "土豪賭客"}}
        wanted = augment_name_requests(
            [
                self.event("PoroCharge_Active", "poro-charge", {"en": "Poro Stampede"}),
                self.event("ARAM_HighRoller", "high-roller", {"en": "High Roller"}),
                self.event("RISE", "r-i-s-e", {"en": "RISE"}),
                self.event("ARAM_Dropkick", "dropkick", {"en": "Dropkick", "ja": "ドロップキック"}),
            ],
            catalog,
        )

        self.assertEqual(wanted, {"RISE": "RISE"})

    def url(self, branch, cdragon_locale):
        return f"{CDRAGON}/{branch}/plugins/rcp-be-lol-game-data/global/{cdragon_locale}/v1/cherry-augments.json"

    def test_names_come_from_each_languages_roster(self):
        sources = FakeSources(rosters={
            self.url("pbe", "zh_tw"): [{"augmentNameId": "RISE", "nameTRA": "崛起"}, {"augmentNameId": "OneHitWonder", "nameTRA": "一片歌手"}],
            self.url("pbe", "ja_jp"): [{"augmentNameId": "RISE", "nameTRA": "RISE"}],
        })

        names = build_augment_names({"pbe": {"RISE": "RISE", "OneHitWonder": "One Hit Wonder"}, "latest": {}}, sources)

        self.assertEqual(names, {"RISE": {"zh-tw": "崛起"}, "OneHitWonder": {"zh-tw": "一片歌手"}})

    def test_an_untranslated_string_key_is_never_a_name(self):
        # 26.23 PBE: zh-CN returned the raw key for three new augments.
        sources = FakeSources(rosters={
            self.url("pbe", "zh_tw"): [{"augmentNameId": "Fortified", "nameTRA": "全面強化"}],
            self.url("pbe", "zh_cn"): [{"augmentNameId": "Fortified", "nameTRA": "Fortified_Name"}],
        })

        names = build_augment_names({"pbe": {"Fortified": "Fortified"}, "latest": {}}, sources)

        self.assertEqual(names, {"Fortified": {"zh-tw": "全面強化"}})


class DocumentTests(unittest.TestCase):
    def setUp(self):
        # An unread language is logged; the tests read it from the result instead.
        patcher = mock.patch("sys.stderr", new_callable=io.StringIO)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_entries_from_an_older_rule_set_are_read_again(self):
        sources = FakeSources(bastion_tables())
        stale = {
            "guard_version": GUARD_VERSION - 1,
            "entries": [{
                "entity_type": "item", "canonical_id": "2520", "field": "description",
                "base_patch": "16.20", "target_patch": "16.21", "complete": True, "text": {},
            }],
        }

        document = build_document({"events": [item_event()]}, {}, {}, stale, sources)

        self.assertEqual(sorted(document["entries"][0]["text"]), ["de-de", "zh-tw"])

    def test_a_name_read_earlier_stays_until_the_catalog_names_the_augment(self):
        sources = FakeSources()
        previous = {"guard_version": GUARD_VERSION, "entries": [], "names": {"augment": {"RISE": {"zh-tw": "崛起"}}}}
        preview = {"events": [{"entity_type": "augment", "canonical_id": "RISE", "slug": "r-i-s-e", "names": {"en": "RISE"}}]}

        kept = build_document({}, preview, {}, previous, sources)
        self.assertEqual(kept["names"]["augment"], {"RISE": {"zh-tw": "崛起"}})

        listed = build_document({}, preview, {"r-i-s-e": {"zh-tw": "崛起"}}, previous, sources)
        self.assertEqual(listed["names"]["augment"], {})


if __name__ == "__main__":
    unittest.main()
