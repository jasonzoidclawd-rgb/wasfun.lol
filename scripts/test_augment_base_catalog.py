#!/usr/bin/env python3

import unittest

from scrape_mayhem_augments_cdragon import (
    build_base_catalog,
    build_tooltip_index,
    extract_augments,
    kiwi_pool_roster_ids,
)


class AugmentBaseCatalogTests(unittest.TestCase):
    def test_builds_rich_cdragon_rows_and_stringtable_bridged_rows(self):
        roster = [
            {
                "id": 1205,
                "augmentNameId": "ARAM_ADAPt",
                "nameTRA": "ADAPt",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/ADAPt_small.png",
                "rarity": "kSilver",
            },
            {
                "id": 1499,
                "augmentNameId": "ARAM_DivineDomain",
                "nameTRA": "Divine Domain",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/DivineDomain_small.png",
                "rarity": "kPrismatic",
            },
            {
                "id": 1500,
                "augmentNameId": "ADAPt",
                "nameTRA": "ADAPt Duplicate",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/ADAPt_duplicate_small.png",
                "rarity": "kGold",
            },
            {
                "id": 1424,
                "augmentNameId": "ARAM_MissingPingAugment",
                "nameTRA": "???",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/MissingPing_small.png",
                "rarity": "kPrismatic",
            },
            {
                "id": 1601,
                "augmentNameId": "ChainReaction",
                "nameTRA": "",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/ChainReaction_small.png",
                "rarity": "kGold",
            },
            {
                "id": 1602,
                "augmentNameId": "ARAM_UnrelatedArenaRow",
                "nameTRA": "Unrelated Arena Row",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Unrelated_small.png",
                "rarity": "kSilver",
            },
            {
                "id": 1603,
                "augmentNameId": "ArcaneCometRecharge",
                "nameTRA": "Arcane Comet Recharge",
                "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/ArcaneCometRecharge_small.png",
                "rarity": "kSilver",
            },
        ]
        arena_by_locale = {
            "en": {
                "augments": [
                    {
                        "id": 205,
                        "apiName": "ADAPt",
                        "name": "ADAPt",
                        "rarity": 0,
                        "iconSmall": "assets/ux/cherry/augments/icons/adapt_small.png",
                        "iconLarge": "assets/ux/cherry/augments/icons/adapt_large.png",
                        "desc": "Convert AD to AP.",
                        "tooltip": "Arena ADAPt tooltip",
                        "dataValues": {"APAmp": [0.15]},
                        "calculations": {"APAmpCalcTooltip": {"__type": "GameCalculation"}},
                    },
                    {
                        "id": 333,
                        "apiName": "RiteOfAscension",
                        "name": "Rite of Ascension",
                        "rarity": 2,
                        "iconSmall": "assets/ux/kiwi/augments/icons/divinedomain_small.png",
                        "iconLarge": "assets/ux/kiwi/augments/icons/divinedomain_large.png",
                        "desc": "Consume essences.",
                        "tooltip": "Arena Rite tooltip",
                        "dataValues": {"Soul_Duration": [8.0]},
                        "calculations": {},
                    },
                ]
            },
            "zh_cn": {"augments": [{"apiName": "ADAPt", "name": "物理转魔法"}]},
            "zh_tw": {"augments": [{"apiName": "ADAPt", "name": "靈活轉換"}]},
            "ja": {"augments": [{"apiName": "ADAPt", "name": "変力装置"}]},
            "ko": {"augments": [{"apiName": "ADAPt", "name": "적응형 능력치"}]},
        }
        stringtables_by_locale = {
            "en": {
                "entries": {
                    "cherry_adapt_tooltip": "Cherry ADAPt tooltip",
                    "kiwi_adapt_name": "ADAPt",
                    "kiwi_adapt_tooltip": "Kiwi ADAPt tooltip",
                    "kiwi_augment_divinedomain_name": "Rite of Ascension",
                    "kiwi_augment_divinedomain_summary": "Essence summary.",
                    "kiwi_augment_divinedomain_tooltip": "Essence tooltip.",
                    "kiwi_aram_missingpingaugment_name": "???",
                    "kiwi_chainreaction_name": "Chain Reaction",
                    "kiwi_chainreaction_summary": "React in a chain.",
                    "kiwi_chainreaction_tooltip": "Chain Reaction tooltip.",
                    "kiwi_arcanecomet_recharge": "Comet recharge status text.",
                }
            },
            "zh_cn": {"entries": {"kiwi_augment_divinedomain_name": "飞升仪式"}},
            "zh_tw": {
                "entries": {
                    "kiwi_augment_divinedomain_name": "飛昇儀式",
                    "kiwi_augment_divinedomain_summary": "精華摘要。",
                    "kiwi_augment_divinedomain_tooltip": "精華提示。",
                }
            },
            "ja": {"entries": {"kiwi_augment_divinedomain_name": "昇天の儀式"}},
            "ko": {"entries": {"kiwi_augment_divinedomain_name": "승천 의식"}},
        }

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale=arena_by_locale,
            stringtables_by_locale=stringtables_by_locale,
            fetched_at="2026-06-22T00:00:00+00:00",
        )

        by_id = {augment["augmentId"]: augment for augment in catalog["augments"]}
        self.assertEqual(set(by_id), {
            "ARAM_ADAPt",
            "ARAM_DivineDomain",
            "ARAM_MissingPingAugment",
            "ChainReaction",
        })

        adapt = by_id["ARAM_ADAPt"]
        self.assertEqual(adapt["rarity"], "silver")
        self.assertEqual(adapt["names"]["zh_cn"], "物理转魔法")
        self.assertEqual(adapt["icon"]["large"], "assets/ux/cherry/augments/icons/adapt_large.png")
        self.assertEqual(adapt["effectText"]["desc"], "Convert AD to AP.")
        self.assertEqual(adapt["effectText"]["tooltip"], "Kiwi ADAPt tooltip")
        self.assertEqual(adapt["dataValues"], {"APAmp": [0.15]})
        self.assertEqual(adapt["calculations"], {"APAmpCalcTooltip": {"__type": "GameCalculation"}})
        self.assertEqual(adapt["provenance"]["definition"], "cdragon")

        bridged = by_id["ARAM_DivineDomain"]
        self.assertEqual(bridged["cdragon"]["arenaApiName"], "RiteOfAscension")
        self.assertEqual(bridged["names"]["en"], "Rite of Ascension")
        self.assertEqual(bridged["names"]["ko"], "승천 의식")
        self.assertEqual(bridged["effectTextByLocale"]["zh_tw"]["desc"], "精華摘要。")
        self.assertEqual(bridged["effectTextByLocale"]["zh_tw"]["tooltip"], "精華提示。")
        self.assertEqual(bridged["dataValues"], {"Soul_Duration": [8.0]})
        self.assertFalse(bridged["definitionPlaceholder"])

        missing = by_id["ARAM_MissingPingAugment"]
        self.assertTrue(missing["definitionPlaceholder"])
        self.assertEqual(missing["name"], "???")
        self.assertEqual(missing["dataValues"], {})
        self.assertNotIn("availability", missing)

        codename = by_id["ChainReaction"]
        self.assertEqual(codename["name"], "Chain Reaction")
        self.assertEqual(codename["slug"], "chain-reaction")
        self.assertEqual(codename["rarity"], "gold")
        self.assertEqual(codename["effectText"]["desc"], "React in a chain.")
        self.assertEqual(codename["effectText"]["tooltip"], "Chain Reaction tooltip.")
        self.assertTrue(codename["cdragon"]["kiwi"]["present"])
        self.assertIn("kiwi_chainreaction_name", codename["cdragon"]["kiwi"]["keys"])

    def test_wiki_named_registry_rows_join_without_a_readable_kiwi_key(self):
        # 26.20: CDragon had not unhashed the kiwi name keys of augments added
        # since ~26.17, so Ultra Hydra and 20 others never reached the catalog.
        roster = [
            {"id": 2123, "augmentNameId": "Overloaded", "nameTRA": "Overloaded", "rarity": "kPrismatic"},
            {"id": 2141, "augmentNameId": "Quest_UltraHydra", "nameTRA": "Ultra Hydra", "rarity": "kPrismatic",
             "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/UltraHydra_small.png"},
            # internal ids lie: PinCushion is Porcupine, Overkill is Pin Cushion
            {"id": 2139, "augmentNameId": "PinCushion", "nameTRA": "Porcupine", "rarity": "kGold"},
            {"id": 2135, "augmentNameId": "Overkill", "nameTRA": "Pin Cushion", "rarity": "kPrismatic"},
            {"id": 2108, "augmentNameId": "SupportMain", "nameTRA": "Support Main", "rarity": "kSilver"},
            {"id": 15, "augmentNameId": "CircleofDeath", "nameTRA": "Circle of Death", "rarity": "kPrismatic"},
            {"id": 1015, "augmentNameId": "CircleofDeath", "nameTRA": "Circle of Death", "rarity": "kPrismatic"},
            {"id": 2065, "augmentNameId": "ARAM_Terror", "nameTRA": "Terror", "rarity": "kSilver"},
            {"id": 1424, "augmentNameId": "ARAM_MissingPingAugment", "nameTRA": "???", "rarity": "kPrismatic"},
        ]
        stringtables_by_locale = {"en": {"entries": {"kiwi_overloaded_name": "Overloaded"}}}
        rosters_by_locale = {
            "zh_tw": [
                {"augmentNameId": "Quest_UltraHydra", "nameTRA": "究極九頭蛇"},
                {"augmentNameId": "Overkill", "nameTRA": "針插"},
            ],
        }
        wiki_rows = [
            {"name": "Overloaded", "wikiRarity": "prismatic"},
            {"name": "Ultra Hydra", "wikiRarity": "prismatic"},
            {"name": "Pin Cushion", "wikiRarity": "prismatic"},
            {"name": "Porcupine", "wikiRarity": "gold"},
            {"name": "Circle of Death", "wikiRarity": "prismatic"},
            {"name": "Terror", "wikiRarity": "gold"},
            {"name": "Not In The Registry", "wikiRarity": "silver"},
            {"name": "???", "wikiRarity": "prismatic"},
        ]

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale=stringtables_by_locale,
            fetched_at="2026-10-11T00:00:00+00:00",
            wiki_rows=wiki_rows,
            rosters_by_locale=rosters_by_locale,
        )

        by_id = {augment["augmentId"]: augment for augment in catalog["augments"]}
        self.assertEqual(set(by_id), {"Overloaded", "Quest_UltraHydra", "PinCushion", "Overkill"})
        self.assertEqual(catalog["counts"]["wikiCorroboratedRows"], 3)
        self.assertNotIn("membership", by_id["Overloaded"]["cdragon"])

        hydra = by_id["Quest_UltraHydra"]
        self.assertEqual(hydra["name"], "Ultra Hydra")
        self.assertEqual(hydra["rarity"], "prismatic")
        self.assertEqual(hydra["names"]["zh_tw"], "究極九頭蛇")
        self.assertEqual(hydra["provenance"]["names"]["zh_tw"], "cdragon:cherry-augments:zh_tw.nameTRA")
        self.assertEqual(hydra["names"]["ko"], "Ultra Hydra")
        self.assertFalse(hydra["cdragon"]["kiwi"]["present"])
        self.assertEqual(hydra["cdragon"]["membership"], {"source": "lol_wiki", "wikiName": "Ultra Hydra"})
        self.assertFalse(hydra["definitionPlaceholder"])
        self.assertTrue(hydra["icon"]["small"].endswith("UltraHydra_small.png"))

        self.assertEqual(by_id["Overkill"]["name"], "Pin Cushion")
        self.assertEqual(by_id["PinCushion"]["name"], "Porcupine")

        report = catalog["reports"]["wikiMembership"]
        self.assertEqual(report["ambiguous"], [
            {"wikiName": "Circle of Death", "augmentNameIds": ["CircleofDeath", "CircleofDeath"]},
        ])
        self.assertEqual(report["rarityMismatch"][0]["augmentNameId"], "ARAM_Terror")
        self.assertEqual(report["noRegistryRow"], [{"wikiName": "Not In The Registry"}])

    def test_augment_bin_keys_fill_localized_effect_text(self):
        # 26.21: 77 live augments had their text only under the keys their game-bin
        # AugmentData row names, half of them hashed in the stringtable, so every
        # non-English page showed the English wiki text instead.
        roster = [
            {"id": 3123, "augmentNameId": "JeweledBracelet", "nameTRA": "Jeweled Bracelet", "rarity": "kGold"},
            {"id": 2132, "augmentNameId": "WarlockJuicebox", "nameTRA": "Warlock Juicebox", "rarity": "kGold"},
        ]
        bins = [
            {
                "{bf14bda8}": {
                    "__type": "AugmentData",
                    "AugmentNameId": "JeweledBracelet",
                    "AugmentPlatformId": 3123,
                    "NameTra": "Kiwi_Augment_JeweledBracelet_Name",
                    "DescriptionTra": "Kiwi_Augment_JeweledBracelet_Description",
                    "AugmentTooltipTra": "Kiwi_Augment_JeweledBracelet_Tooltip",
                },
                "{8e4dc695}": {"__type": "SpellObject"},
            },
            {
                "Maps/ModeSpecificData/Augments/WarlockJuicebox": {
                    "__type": "AugmentData",
                    "AugmentPlatformId": 2132,
                    "DescriptionTra": "Augment_WarlockJuicebox_Summary",
                    "AugmentTooltipTra": "Augment_WarlockJuicebox_Tooltip",
                },
                # a repeat in a later bin never overrides the first
                "Maps/ModeSpecificData/Augments/JeweledBracelet": {
                    "__type": "AugmentData",
                    "AugmentPlatformId": 3123,
                    "DescriptionTra": "Wrong_Key",
                },
            },
        ]
        stringtables_by_locale = {
            "en": {"entries": {}},
            "ko": {"entries": {
                # hashed keys: xxh3-64 of the lower-cased key, low 38 bits
                "{128c13b714}": "{{SpellName}} 스킬에 <crit>치명타</crit>가 적용됩니다.",
                "{024ba82c76}": "{{SpellName}} 스킬에 <crit>치명타</crit>가 적용되어 @CritDamageTooltip@% 증가한 피해를 입힐 수 있습니다.",
                # readable keys outside the kiwi_/cherry_ shapes
                "augment_warlockjuicebox_summary": "흑마법사 주스 상자 요약",
                "augment_warlockjuicebox_tooltip": "흑마법사 주스 상자 툴팁",
            }},
            "zh_tw": {"entries": {"{128c13b714}": "{{SpellName}}可以造成暴擊。"}},
        }
        wiki_rows = [
            {"name": "Jeweled Bracelet", "wikiRarity": "gold"},
            {"name": "Warlock Juicebox", "wikiRarity": "gold"},
        ]

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale=stringtables_by_locale,
            fetched_at="2026-10-26T00:00:00+00:00",
            wiki_rows=wiki_rows,
            augment_bins=bins,
        )

        by_id = {augment["augmentId"]: augment for augment in catalog["augments"]}
        bracelet = by_id["JeweledBracelet"]
        self.assertEqual(bracelet["effectTextByLocale"]["ko"]["desc"], "{{SpellName}} 스킬에 <crit>치명타</crit>가 적용됩니다.")
        self.assertIn("@CritDamageTooltip@", bracelet["effectTextByLocale"]["ko"]["tooltip"])
        self.assertEqual(
            bracelet["provenance"]["effectTextByLocale"]["ko"]["desc"],
            "cdragon:stringtable:Kiwi_Augment_JeweledBracelet_Description(augment-bin)",
        )
        self.assertEqual(bracelet["effectTextByLocale"]["zh_tw"]["desc"], "{{SpellName}}可以造成暴擊。")
        # a locale without the entry stays empty rather than borrowing another language
        self.assertEqual(bracelet["effectTextByLocale"]["ja"], {"desc": "", "tooltip": ""})
        # English keeps its own sources (wiki text on the page, kit tags from effectText)
        self.assertEqual(bracelet["effectTextByLocale"]["en"], {"desc": "", "tooltip": ""})

        juicebox = by_id["WarlockJuicebox"]
        self.assertEqual(juicebox["effectTextByLocale"]["ko"]["desc"], "흑마법사 주스 상자 요약")
        self.assertEqual(juicebox["effectTextByLocale"]["ko"]["tooltip"], "흑마법사 주스 상자 툴팁")

    def test_an_augment_with_no_english_text_takes_it_from_its_bin_keys(self):
        # 26.23: Fortified's English strings sit only under the hashed form of the keys its
        # AugmentData row names ({339cd63df0} / {0821504773} in the live 16.23 table), so the
        # English page had no effect text while twelve other languages did.
        roster = [{"id": 3265, "augmentNameId": "Fortified", "nameTRA": "Fortified", "rarity": "kSilver"}]
        bins = [{
            "Maps/ModeSpecificData/Augments/Fortified": {
                "__type": "AugmentData",
                "AugmentPlatformId": 3265,
                "DescriptionTra": "Fortified_Description",
                "AugmentTooltipTra": "Fortified_Tooltip",
            },
        }]
        desc = "Gain <scaleArmor>@Calc_FlatArmor@ Armor</scaleArmor>, then increase your bonus Armor by @Calc_BonusArmorPercent@."
        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {"{339cd63df0}": desc, "{0821504773}": desc + "<br><rules>x</rules>"}}},
            fetched_at="2026-11-19T00:00:00+00:00",
            wiki_rows=[{"name": "Fortified", "wikiRarity": "silver"}],
            augment_bins=bins,
        )
        fortified = catalog["augments"][0]
        self.assertEqual(fortified["effectTextByLocale"]["en"]["desc"], desc)
        self.assertEqual(
            fortified["provenance"]["effectTextByLocale"]["en"]["desc"],
            "cdragon:stringtable:Fortified_Description(augment-bin)",
        )
        # kit tags read the top-level effect text, which keeps its own sources
        self.assertEqual(fortified["effectText"], {"desc": "", "tooltip": ""})

    def test_kiwi_pool_admits_hashed_key_rows_and_reports_keyed_rows_outside_it(self):
        # 26.23 PBE: Fortified's stringtable keys are hashed only, so no kiwi_ token
        # sees it; SharkTempest left kiwi.bin's AugmentList but kept kiwi_ keys.
        def augment(name_id, platform_id):
            return {"__type": "AugmentData", "AugmentNameId": name_id, "AugmentPlatformId": platform_id}

        kiwi_bin = {
            "{51c6c2b4}": {"__type": "{eb5adb26}", "AugmentList": [
                "Maps/ModeSpecificData/Augments/Fortified",
                "Maps/ModeSpecificData/Augments/Overloaded",
                "{a6c26eaf}",
            ]},
            "Maps/ModeSpecificData/Augments/Fortified": augment("Fortified", 3265),
            "Maps/ModeSpecificData/Augments/Overloaded": augment("Overloaded", 2123),
            "{a6c26eaf}": augment("GoH_PentakillAug_Q", 3170),
        }
        pool = kiwi_pool_roster_ids(kiwi_bin)
        self.assertEqual(pool, {"3265", "2123", "3170"})

        roster = [
            {"id": 3265, "augmentNameId": "Fortified", "nameTRA": "Fortified", "rarity": "kSilver"},
            {"id": 2123, "augmentNameId": "Overloaded", "nameTRA": "Overloaded", "rarity": "kPrismatic"},
            {"id": 2034, "augmentNameId": "SharkTempest", "nameTRA": "Shark Tempest", "rarity": "kGold"},
            {"id": 3170, "augmentNameId": "GoH_PentakillAug_Q", "nameTRA": "HEAVY", "rarity": "kGold"},
            {"id": 3999, "augmentNameId": "Unlisted", "nameTRA": "Unlisted", "rarity": "kGold"},
        ]
        stringtables = {"en": {"entries": {
            "kiwi_overloaded_name": "Overloaded",
            "kiwi_augment_sharktempest_name": "Shark Tempest",
        }}}
        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale=stringtables,
            fetched_at="2026-11-11T00:00:00+00:00",
            kiwi_pool=pool,
        )
        by_id = {row["augmentId"]: row for row in catalog["augments"]}
        # the Pentakill upgrade is in the pool but is never a card; Unlisted has no signal
        self.assertEqual(sorted(by_id), ["Fortified", "Overloaded", "SharkTempest"])
        self.assertEqual(by_id["Fortified"]["cdragon"]["membership"], {"source": "kiwi_pool"})
        self.assertEqual(by_id["Fortified"]["cdragon"]["kiwi"]["present"], True)
        self.assertEqual(by_id["Fortified"]["cdragon"]["kiwi"]["pool"], True)
        # outside the pool is reported, never demoted: removals are Riot's to announce
        self.assertEqual(by_id["SharkTempest"]["cdragon"]["kiwi"]["present"], True)
        self.assertEqual(by_id["SharkTempest"]["cdragon"]["kiwi"]["pool"], False)
        report = catalog["reports"]["kiwiPool"]
        self.assertEqual(report["admitted"], ["Fortified"])
        self.assertEqual(report["keyedButNotInPool"], ["SharkTempest"])
        self.assertEqual(catalog["counts"]["kiwiPoolRows"], 1)

        # without a pool nothing changes
        plain = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale=stringtables,
            fetched_at="2026-11-11T00:00:00+00:00",
        )
        self.assertEqual(sorted(row["augmentId"] for row in plain["augments"]), ["Overloaded", "SharkTempest"])
        self.assertEqual(plain["reports"]["kiwiPool"], {"available": False})

    def test_kiwi_pool_is_none_unless_exactly_one_list_resolves_every_row(self):
        def augment(platform_id):
            return {"__type": "AugmentData", "AugmentPlatformId": platform_id}

        rows = {"A": augment(1), "B": augment(2)}
        ok = {**rows, "{p}": {"__type": "{eb5adb26}", "AugmentList": ["A", "B"]}}
        self.assertEqual(kiwi_pool_roster_ids(ok), {"1", "2"})
        # an entry that does not resolve, a list short of the AugmentData count, two lists
        self.assertIsNone(kiwi_pool_roster_ids({**rows, "{p}": {"AugmentList": ["A", "C"]}}))
        self.assertIsNone(kiwi_pool_roster_ids({**rows, "{p}": {"AugmentList": ["A"]}}))
        self.assertIsNone(kiwi_pool_roster_ids({**ok, "{q}": {"AugmentList": ["B", "A"]}}))
        self.assertIsNone(kiwi_pool_roster_ids({**rows, "{p}": {"AugmentList": ["A", "B"]}, "B": {"__type": "AugmentData"}}))
        # a row switched off in the game is not in the pool
        off = {**ok, "B": {**augment(2), "Enabled": False}}
        self.assertEqual(kiwi_pool_roster_ids(off), {"1"})
        self.assertIsNone(kiwi_pool_roster_ids(None))
        self.assertIsNone(kiwi_pool_roster_ids([]))


    def test_pentakill_headliner_upgrades_never_enter_the_catalog(self):
        # 26.21: Pentakill's HEAVY/POWER/THRASH/DOOM screen lives in the augment registry
        # (ids 3170-3173, blank 3176) but offers ability upgrades, not cards. Neither a kiwi
        # name key nor a wiki row may admit them.
        roster = [
            {"id": 3170, "augmentNameId": "GoH_PentakillAug_Q", "nameTRA": "HEAVY", "rarity": "kGold"},
            {"id": 3171, "augmentNameId": "GoH_PentakillAug_W", "nameTRA": "POWER", "rarity": "kGold"},
            {"id": 3176, "augmentNameId": "Renamed_Later", "nameTRA": "THRASH", "rarity": "kGold"},
            {"id": 2123, "augmentNameId": "Overloaded", "nameTRA": "Overloaded", "rarity": "kPrismatic"},
        ]
        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {
                "kiwi_GoH_PentakillAug_Q_name": "HEAVY",
                "kiwi_overloaded_name": "Overloaded",
            }}},
            fetched_at="2026-10-21T00:00:00+00:00",
            wiki_rows=[{"name": "POWER", "wikiRarity": "gold"}, {"name": "THRASH", "wikiRarity": "gold"}],
        )

        self.assertEqual([augment["augmentId"] for augment in catalog["augments"]], ["Overloaded"])
        self.assertEqual(
            [row["nameId"] for row in extract_augments(roster, {}, {}, stringtable={"entries": {
                "kiwi_GoH_PentakillAug_Q_name": "HEAVY",
            }})],
            [],
        )

    def test_release_manifest_listed_registry_rows_join_by_id_name_and_rarity(self):
        # 26.21: Riot's notes added 35 augments; CDragon had no kiwi key for any
        # and the wiki named none, so a reviewed manifest lists them. The registry
        # also carries unshipped rows (7001-7015) that no list names.
        roster = [
            {"id": 3118, "augmentNameId": "ArcaneAxiom", "nameTRA": "Arcane Axiom", "rarity": "kGold",
             "augmentSmallIconPath": "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/ArcaneAxiom_small.png"},
            {"id": 3051, "augmentNameId": "BlueBarrier", "nameTRA": "Blue Barrier", "rarity": "kSilver"},
            {"id": 3150, "augmentNameId": "Upgrade_Stormsurge", "nameTRA": "Upgrade Stormsurge", "rarity": "kGold"},
            {"id": 7014, "augmentNameId": "DipDiveDodge", "nameTRA": "Ragebait", "rarity": "kSilver"},
            {"id": 3170, "augmentNameId": "GoH_PentakillAug_Q", "nameTRA": "HEAVY", "rarity": "kGold"},
            {"id": 2141, "augmentNameId": "Quest_UltraHydra", "nameTRA": "Ultra Hydra", "rarity": "kPrismatic"},
        ]
        manifest = {
            "patch": "26.21",
            "additions": {
                "listedAt": "2026-10-21",
                "rows": [
                    {"augmentId": "ArcaneAxiom", "rosterId": 3118, "name": "Arcane Axiom", "rarity": "gold"},
                    {"augmentId": "BlueBarrier", "rosterId": 3051, "name": "Blue Barrier", "rarity": "prismatic"},
                    {"augmentId": "Upgrade_Stormsurge", "rosterId": 3150, "name": "Upgrade: Stormsurge", "rarity": "gold"},
                    {"augmentId": "GoH_PentakillAug_Q", "rosterId": 3170, "name": "HEAVY", "rarity": "gold"},
                    {"augmentId": "Quest_UltraHydra", "rosterId": 2141, "name": "Ultra Hydra", "rarity": "prismatic"},
                    {"augmentId": "NotInRegistry", "rosterId": 9999, "name": "Not In Registry", "rarity": "gold"},
                ],
            },
        }
        rosters_by_locale = {"zh_tw": [{"augmentNameId": "ArcaneAxiom", "nameTRA": "奧術公理"}]}

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {}}},
            fetched_at="2026-10-21T00:00:00+00:00",
            wiki_rows=[{"name": "Ultra Hydra", "wikiRarity": "prismatic"}],
            rosters_by_locale=rosters_by_locale,
            release_manifest=manifest,
        )

        by_id = {augment["augmentId"]: augment for augment in catalog["augments"]}
        # Riot's punctuation differs from the registry's; the normalized name still matches
        self.assertEqual(sorted(by_id), ["ArcaneAxiom", "Quest_UltraHydra", "Upgrade_Stormsurge"])
        axiom = by_id["ArcaneAxiom"]
        self.assertEqual(axiom["cdragon"]["membership"], {"source": "release_manifest", "patch": "26.21", "listedName": "Arcane Axiom"})
        self.assertEqual(axiom["provenance"]["membership"], "release_manifest:augment-release-manifest.json")
        self.assertEqual(axiom["names"]["zh_tw"], "奧術公理")
        self.assertEqual(axiom["rarity"], "gold")
        self.assertFalse(axiom["cdragon"]["kiwi"]["present"])
        # the wiki admitted Ultra Hydra first; the manifest does not re-admit it
        self.assertEqual(by_id["Quest_UltraHydra"]["cdragon"]["membership"]["source"], "lol_wiki")
        report = catalog["reports"]["releaseManifest"]
        self.assertEqual([row["augmentNameId"] for row in report["admitted"]], ["ArcaneAxiom", "Upgrade_Stormsurge"])
        self.assertEqual(report["rarityMismatch"][0]["augmentNameId"], "BlueBarrier")
        self.assertEqual(report["noRegistryRow"], [{"augmentNameId": "GoH_PentakillAug_Q"}, {"augmentNameId": "NotInRegistry"}])
        self.assertEqual(report["alreadyAdmitted"], ["Quest_UltraHydra"])
        self.assertEqual(catalog["counts"]["manifestListedRows"], 2)
        self.assertNotIn("DipDiveDodge", by_id)

    def test_manifest_rows_whose_registry_name_differs_are_not_admitted(self):
        roster = [{"id": 3118, "augmentNameId": "ArcaneAxiom", "nameTRA": "Something Else", "rarity": "kGold"}]
        manifest = {"patch": "26.21", "additions": {"rows": [
            {"augmentId": "ArcaneAxiom", "rosterId": 3118, "name": "Arcane Axiom", "rarity": "gold"},
        ]}}
        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {}}},
            fetched_at="2026-10-21T00:00:00+00:00",
            release_manifest=manifest,
        )
        self.assertEqual(catalog["augments"], [])
        self.assertEqual(catalog["reports"]["releaseManifest"]["nameMismatch"][0]["augmentNameId"], "ArcaneAxiom")

    def test_without_wiki_rows_the_kiwi_gate_alone_decides(self):
        catalog = build_base_catalog(
            roster=[{"augmentNameId": "Quest_UltraHydra", "nameTRA": "Ultra Hydra", "rarity": "kPrismatic"}],
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": {"entries": {}}},
            fetched_at="2026-10-11T00:00:00+00:00",
        )

        self.assertEqual(catalog["augments"], [])
        self.assertEqual(catalog["counts"]["wikiCorroboratedRows"], 0)

    def test_hotfix_snapshot_uses_same_kiwi_definition_set_as_base_catalog(self):
        roster = [
            {
                "augmentNameId": "ChainReaction",
                "nameTRA": "",
                "rarity": "kGold",
            },
            {
                "augmentNameId": "ARAM_UnrelatedArenaRow",
                "nameTRA": "Unrelated Arena Row",
                "rarity": "kSilver",
            },
        ]
        stringtable = {
            "entries": {
                "kiwi_chainreaction_name": "Chain Reaction",
                "kiwi_chainreaction_tooltip": "Chain Reaction tooltip.",
            }
        }

        snapshot = extract_augments(
            roster,
            build_tooltip_index(stringtable),
            names_idx={},
            stringtable=stringtable,
        )

        self.assertEqual([augment["nameId"] for augment in snapshot], ["ChainReaction"])
        self.assertEqual(snapshot[0]["name"], "Chain Reaction")
        self.assertEqual(snapshot[0]["slug"], "chain-reaction")
        self.assertEqual(snapshot[0]["tooltip"], "Chain Reaction tooltip.")

    def test_reviewed_registry_token_aliases_bridge_codename_drift(self):
        roster = [
            {
                "augmentNameId": "BloodMoneyBurn",
                "nameTRA": "Combusting Interest",
                "rarity": "kGold",
            }
        ]
        stringtables_by_locale = {
            "en": {"entries": {"kiwi_bloodmoney_name": "Combusting Interest"}},
            "zh_cn": {"entries": {"kiwi_bloodmoney_name": "Combusting Interest zh-CN"}},
            "zh_tw": {"entries": {"kiwi_bloodmoney_name": "Combusting Interest zh-TW"}},
            "ja": {"entries": {"kiwi_bloodmoney_name": "Combusting Interest ja"}},
            "ko": {"entries": {"kiwi_bloodmoney_name": "Combusting Interest ko"}},
        }

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale=stringtables_by_locale,
            registry_token_aliases={"bloodmoney": "BloodMoneyBurn"},
            fetched_at="2026-06-22T00:00:00+00:00",
        )

        by_id = {augment["augmentId"]: augment for augment in catalog["augments"]}

        self.assertIn("BloodMoneyBurn", by_id)
        self.assertEqual(by_id["BloodMoneyBurn"]["name"], "Combusting Interest")
        self.assertEqual(catalog["reports"]["kiwiDefinitions"]["aliasedTokens"][0]["token"], "bloodmoney")

    def test_explicit_name_key_beats_bare_key_holding_rules_text(self):
        # 26.20: Riot's bare kiwi_aram_sonicboom key holds the effect text, not the
        # name, and it is longer than kiwi_aram_sonicboom_name, so it used to win.
        tooltip = (
            "Buffing, <healing>healing</healing>, or <shield>Shielding</shield> your ally deals "
            "<trueDamage>@Damage@ true damage</trueDamage>.<br><br>Damage Dealt: @f2@"
        )
        roster = [{"augmentNameId": "ARAM_SonicBoom", "nameTRA": "", "rarity": "kSilver"}]
        stringtables_by_locale = {
            locale: {
                "entries": {
                    "kiwi_aram_sonicboom": f"{tooltip} {locale}",
                    "kiwi_aram_sonicboom_name": f"Sonic Boom {locale}",
                }
            }
            for locale in ("en", "zh_cn", "zh_tw", "ja", "ko")
        }

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale=stringtables_by_locale,
            fetched_at="2026-10-10T00:00:00+00:00",
        )

        sonic = {a["augmentId"]: a for a in catalog["augments"]}["ARAM_SonicBoom"]
        self.assertEqual(sonic["name"], "Sonic Boom en")
        self.assertEqual(sonic["names"]["zh_tw"], "Sonic Boom zh_tw")
        self.assertEqual(sonic["provenance"]["names"]["en"], "cdragon:stringtable:kiwi_aram_sonicboom_name")

        snapshot = extract_augments(
            roster, {}, names_idx={}, stringtable=stringtables_by_locale["en"]
        )
        self.assertEqual(snapshot[0]["name"], "Sonic Boom en")

    def test_snapshot_does_not_reuse_poisoned_names_from_previous_catalog(self):
        roster = [{"augmentNameId": "ARAM_SonicBoom", "nameTRA": "Sonic Boom", "rarity": "kSilver"}]
        old = {
            "sonicboom": {
                "en": "Buffing <healing>healing</healing> deals @Damage@ damage",
                "zh-TW": "治療<healing>效果</healing>造成@Damage@傷害",
                "ja": "ソニックブーム",
            }
        }
        stringtable = {"entries": {"kiwi_aram_sonicboom_name": "Sonic Boom"}}
        snapshot = extract_augments(roster, {}, old, stringtable=stringtable)
        self.assertEqual(snapshot[0]["names"]["en"], "Sonic Boom")
        self.assertNotIn("zh-TW", snapshot[0]["names"])
        self.assertEqual(snapshot[0]["names"]["ja"], "ソニックブーム")

    def test_rules_text_is_never_taken_as_a_name(self):
        roster = [{"augmentNameId": "ARAM_SonicBoom", "nameTRA": "Sonic Boom", "rarity": "kSilver"}]
        stringtable = {"entries": {"kiwi_aram_sonicboom": "Deals <trueDamage>@Damage@ true damage</trueDamage>."}}

        catalog = build_base_catalog(
            roster=roster,
            arena_by_locale={"en": {"augments": []}},
            stringtables_by_locale={"en": stringtable},
            fetched_at="2026-10-10T00:00:00+00:00",
        )

        sonic = {a["augmentId"]: a for a in catalog["augments"]}["ARAM_SonicBoom"]
        self.assertEqual(sonic["name"], "Sonic Boom")
        self.assertEqual(sonic["names"]["zh_tw"], "Sonic Boom")


if __name__ == "__main__":
    unittest.main()
