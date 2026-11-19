#!/usr/bin/env python3
"""Headliners reference data: Riot's band names and rules in five locales, nothing invented."""

import unittest

from build_headliners import BANDS, KEY_HASHES, build_headliners, clean, has_bands, validate
from riot_stringtable_hash import stringtable_key_hash

TITLES = {
    "Kiwi_GoH_KDA": "K/DA",
    "Kiwi_GoH_Pentakill": "Pentakill",
    "Kiwi_GoH_Heartsteel": "HEARTSTEEL",
    "Kiwi_GoH_TrueDamage": "True Damage",
    "Kiwi_GoH_CommandLine": "Command Line",
    "Kiwi_GoH_CafeCuties": "Cafe Cuties",
    "Kiwi_GoH_Disco": "Space Groove",
    "Kiwi_GoH_Bees": "The Bee Band",
}


def en_table() -> dict:
    entries = {}
    for prefix, title in TITLES.items():
        entries[f"{prefix}_Title"] = title
        entries[f"{prefix}_Short_Desc"] = f"{title} rule"
        entries[f"{prefix}_Long_Desc"] = f"{title} <scaleAD>long</scaleAD> rule %i:cooldown% text"
    entries["Kiwi_26S3_Reward_B1NameTag"] = "Pentakill Name Tag"
    entries["Kiwi_26S3_Reward_B4NameTag"] = "K/DA Name Tag"
    for track in (1, 4):
        for n in (1, 2, 3):
            entries[f"Kiwi_26S3_LCU_Progression_B{track}_AugmentReward{n}_Desc"] = f"Track {track} reward {n}."
    return {"entries": entries}


class BuildHeadlinersTests(unittest.TestCase):
    def test_every_band_carries_riot_text_and_tracks_follow_the_name_tags(self):
        zh = {"entries": {"Kiwi_GoH_KDA_Title": "K/DA", "Kiwi_GoH_KDA_Short_Desc": "收集全部 4 張卡片"}}
        data = build_headliners({"en": en_table(), "zh-TW": zh}, channel="pbe", fetched_at="2026-10-19T00:00:00Z")
        self.assertEqual(validate(data), [])
        self.assertEqual([band["id"] for band in data["bands"]], [band_id for band_id, _ in BANDS])
        kda = data["bands"][0]
        self.assertEqual(kda["rule"], {"en": "K/DA rule", "zh-TW": "收集全部 4 張卡片"})
        self.assertEqual(kda["details"]["en"], "K/DA long rule text")
        self.assertEqual(kda["track"], 4)
        self.assertEqual([r["en"] for r in kda["trackRewards"]], ["Track 4 reward 1.", "Track 4 reward 2.", "Track 4 reward 3."])
        pentakill = data["bands"][1]
        self.assertEqual(pentakill["track"], 1)
        # no name tag names HEARTSTEEL in this table, so it gets no track rather than a guessed one
        self.assertEqual(data["bands"][2]["trackRewards"], [])
        self.assertEqual(data["channel"], "pbe")

    def test_a_missing_band_fails_validation(self):
        table = en_table()
        del table["entries"]["Kiwi_GoH_Bees_Long_Desc"]
        data = build_headliners({"en": table}, channel="latest", fetched_at="x")
        self.assertIn("bee-band: no English details", validate(data))

    def test_hashed_keys_resolve_through_the_hash_map(self):
        table = en_table()
        title = table["entries"].pop("Kiwi_GoH_KDA_Title")
        hashed = KEY_HASHES.get("Kiwi_GoH_KDA_Title")
        if hashed:
            table["entries"][hashed] = title
            self.assertTrue(has_bands(table))
        else:
            self.assertFalse(has_bands(table))

    def test_a_band_a_later_patch_adds_is_published_after_the_first_eight(self):
        table = en_table()
        # hashed, as CommunityDragon prints a key it has not resolved yet
        table["entries"][stringtable_key_hash("Kiwi_GoH_Worlds_Title")] = "Superfans"
        table["entries"][stringtable_key_hash("Kiwi_GoH_Worlds_Short_Desc")] = "Extra Augment at Level 21!"
        table["entries"][stringtable_key_hash("Kiwi_GoH_Worlds_Long_Desc")] = "Reach level 21 for an extra augment."
        data = build_headliners({"en": table}, channel="pbe", fetched_at="x")
        self.assertEqual(validate(data), [])
        self.assertEqual([band["id"] for band in data["bands"]][-1], "superfans")
        self.assertEqual(data["bands"][-1]["rule"], {"en": "Extra Augment at Level 21!"})

    def test_the_four_26_23_bands_are_read_from_their_hashed_keys(self):
        # Read from the live 16.23 English table on 2026-11-19: all twelve keys are hashed.
        table = en_table()
        live = {
            "Kiwi_GoH_Arcade": ("Bit Rush", "Gain access to Revive upon dying!",
                                "Collect Tokens %i:arcadeCoin% by getting Takedowns. Cash in 4 Tokens %i:arcadeCoin% to revive while dead."),
            "Kiwi_GoH_Debonair": ("Debonair Zed", "Augments grant additional Gold!", "Augments grant additional Gold and Hats! How fancy!"),
            "Kiwi_GoH_LaIlusion": ("La Ilusión", "Allies drop a candle on death. Pick it up to shield yourself and nearby allies.",
                                   "Allies drop a candle on death. Pick it up to shield yourself and nearby allies."),
            "Kiwi_GoH_Maestro": ("Maestro Jhin", "Choose from 4 Augments!", "The Maestro has bequeathed you an additional Augment. Make a masterpiece!"),
        }
        for prefix, values in live.items():
            for suffix, value in zip(("_Title", "_Short_Desc", "_Long_Desc"), values):
                table["entries"][stringtable_key_hash(prefix + suffix)] = value
        self.assertEqual(stringtable_key_hash("Kiwi_GoH_Arcade_Title"), "{1819c483f5}")
        self.assertEqual(stringtable_key_hash("Kiwi_GoH_LaIlusion_Title"), "{0efbf03aeb}")
        data = build_headliners({"en": table}, channel="latest", fetched_at="x")
        self.assertEqual(validate(data), [])
        added = {band["id"]: band for band in data["bands"][8:]}
        self.assertEqual(list(added), ["bit-rush", "debonair", "la-ilusion", "maestro"])
        self.assertEqual(added["bit-rush"]["title"], {"en": "Bit Rush"})
        self.assertEqual(added["bit-rush"]["details"]["en"], "Collect Tokens by getting Takedowns. Cash in 4 Tokens to revive while dead.")
        self.assertEqual(added["maestro"]["rule"], {"en": "Choose from 4 Augments!"})

    def test_a_readable_band_key_the_list_does_not_name_is_picked_up(self):
        table = en_table()
        table["entries"].update({
            "Kiwi_GoH_Encore_Title": "Encore",
            "Kiwi_GoH_Encore_Short_Desc": "Play it again.",
            "Kiwi_GoH_Encore_Long_Desc": "Every band plays twice.",
            "Kiwi_GoH_Finale_Title": "Finale",
        })
        data = build_headliners({"en": table}, channel="pbe", fetched_at="x")
        self.assertEqual(len(data["bands"]), len(BANDS) + 1)
        self.assertEqual(data["bands"][-1]["id"], "encore")  # Finale has no rule text: not a band yet

    def test_without_a_later_band_the_file_keeps_the_eight(self):
        data = build_headliners({"en": en_table()}, channel="latest", fetched_at="x")
        self.assertEqual(len(data["bands"]), len(BANDS))

    def test_clean_drops_markup_and_refuses_placeholders(self):
        self.assertEqual(clean("Gain <gold>25 gold</gold>.<br>Heal"), "Gain 25 gold. Heal")
        self.assertIsNone(clean("@SrcNameWithColon@ text"))
        self.assertIsNone(clean("{{Kiwi_GoH_Pentakill_EmpowerText}}"))
        self.assertIsNone(clean(None))


if __name__ == "__main__":
    unittest.main()
