"""What the game files changed that Riot's notes did not say (intel stage 2)."""
import unittest

import intel_undocumented as U

CATALOG = {"augments": [
    {"augmentId": "ARAM_Firefox", "name": "FireFox", "slug": "firefox", "name_zh_TW": "火狐"},
    {"augmentId": "GroupHug", "name": "Group Hug", "slug": "group-hug", "name_zh_TW": "大家來抱抱"},
    {"augmentId": "Salvation", "name": "Salvation", "slug": "salvation"},
    {"augmentId": "BouncingBees", "name": "Bouncing Bees", "slug": "bouncing-bees"},
    {"augmentId": "TheBoomAndTheBass", "name": "The Boom and the Bass", "slug": "the-boom-and-the-bass"},
    {"augmentId": "Fortified", "name": "Fortified", "slug": "fortified"},
]}


def event(augment_id, kind="numeric", patch="26.23", **extra):
    return {"entity_type": "augment", "canonical_id": augment_id, "change_kind": kind, "branch": "latest",
            "source_patch_label": patch, "fields_changed": ["values.X"], "before": {"values.X": 1},
            "after": {"values.X": 2}, "detected_at": "2026-11-18T10:31:54Z", **extra}


def entry(changed, unmatched=(), section=True, lines=None):
    return {"sources": {"patchNotesMayhemSection": section,
                        "patchNotes": "https://example.test/notes"},
            "changed": [{"augmentId": a, "evidence": ev} for a, ev in changed],
            "unmatchedNames": [{"augmentId": None, "name": n, "evidence": "patch-notes:balance"} for n in unmatched],
            "riotLines": lines or {}}


# 26.23 as it shipped (Riot's article, 2026-11-17; CommunityDragon 16.22 → 16.23)
EVENTS = {"events": [event("ARAM_Firefox"), event("GroupHug"), event("Salvation"), event("Fortified", "added")]}
ENTRY = entry([("ARAM_Firefox", ["patch-notes:bugfix", "cdragon-diff:numeric"]),
               ("Salvation", ["patch-notes:balance", "cdragon-diff:numeric"]),
               ("BouncingBees", ["patch-notes:balance"])],
              lines={"ARAM_Firefox": ["Fixed a bug where Fire Fox has incorrect damage tooltips."]})
METADATA = {"patches": [{"version": "26.23", "modeNotes": {"mayhem": {"newAugments": [{"name": "Fortified"}]}}}]}


class CrossCheckTests(unittest.TestCase):
    def setUp(self):
        self.out = U.cross_check("26.23", ENTRY, EVENTS, CATALOG, METADATA)
        self.riot = {r["augmentId"]: r["riot"] for r in self.out["rows"]}

    def test_each_file_change_says_what_riot_said_about_it(self):
        self.assertEqual(self.riot, {"ARAM_Firefox": "bugfix", "GroupHug": "not-listed",
                                     "Salvation": "listed", "Fortified": "listed"})
        firefox = next(r for r in self.out["rows"] if r["augmentId"] == "ARAM_Firefox")
        self.assertEqual(firefox["riotLines"], ["Fixed a bug where Fire Fox has incorrect damage tooltips."])
        self.assertEqual((firefox["nameZhTW"], firefox["before"], firefox["after"]), ("火狐", {"values.X": 1}, {"values.X": 2}))

    def test_no_row_claims_the_game_measured_it(self):
        self.assertEqual({r["inGame"] for r in self.out["rows"]}, {"untested"})

    def test_riot_listed_numbers_with_no_file_change_are_kept(self):
        self.assertEqual([r["augmentId"] for r in self.out["listedNotInFiles"]], ["BouncingBees"])

    def test_unread_notes_never_read_as_not_listed(self):
        out = U.cross_check("26.23", entry([], section=False), EVENTS, CATALOG, METADATA)
        self.assertEqual({r["riot"] for r in out["rows"]} - {"listed"}, {"unknown"})
        out = U.cross_check("26.23", None, EVENTS, CATALOG, METADATA)
        self.assertIn("Riot's notes for this patch have not been parsed", out["gaps"])

    def test_a_riot_name_we_could_not_match_holds_back_the_augment_it_may_be(self):
        # before the fix, Riot's "Boom and the Bass" matched nothing
        events = {"events": [event("TheBoomAndTheBass"), event("GroupHug")]}
        out = U.cross_check("26.23", entry([], unmatched=["Boom and the Bass"]), events, CATALOG, METADATA)
        self.assertEqual({r["augmentId"]: r["riot"] for r in out["rows"]},
                         {"TheBoomAndTheBass": "unknown", "GroupHug": "not-listed"})
        self.assertTrue(any("Boom and the Bass" in g for g in out["gaps"]))

    def test_a_mid_patch_update_counts_as_listed_by_riot(self):
        meta = {"patches": [{"version": "26.23", "midPatchUpdates": {"entries": [{"changes": [{"name": "Group Hug"}]}]}}]}
        out = U.cross_check("26.23", ENTRY, {"events": [event("GroupHug")]}, CATALOG, meta)
        self.assertEqual(out["rows"][0]["riot"], "mid-patch")

    def test_before_values_were_tracked_a_missing_file_change_is_our_gap(self):
        out = U.cross_check("26.22", entry([("BouncingBees", ["patch-notes:balance"])]), {"events": []}, CATALOG, {})
        self.assertEqual(out["listedNotInFiles"], [])
        self.assertFalse(out["valuesTracked"])
        self.assertTrue(any("before 26.23" in g for g in out["gaps"]))

    def test_the_patch_page_index_holds_only_what_riot_left_out(self):
        doc = {"patches": {"26.23": self.out}}
        self.assertEqual(U.riot_status_index(doc), {("26.23", "firefox", "numeric"): "bugfix", ("26.23", "group-hug", "numeric"): "not-listed"})
        self.assertEqual(U.validate(doc), [])
        bad = {"patches": {"26.23": {**self.out, "riotNotes": "unread"}}}
        self.assertTrue(U.validate(bad))
        self.assertEqual(U.riot_status_index(bad), {})  # an invalid file labels nothing


if __name__ == "__main__":
    unittest.main()
