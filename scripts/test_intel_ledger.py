"""One ledger of exploit / bug / mechanism / meta claims (intel stage 3)."""
import json
import unittest
from pathlib import Path

import intel_ledger as L

ROOT = Path(__file__).resolve().parent.parent

CLAIMS = [
    {"id": "c-pool", "creator": "x", "video_id": "vid00001", "url": "https://www.youtube.com/watch?v=vid00001",
     "t": "0:13", "claim": "pool shrank", "kind": "pool", "patch": "26.22", "status": "verified",
     "evidence": [{"source_kind": "aramkit", "ref": "feed"}], "checked_at": "2026-11-15"},
    {"id": "c-number", "creator": "x", "video_id": "vid00001", "url": "https://www.youtube.com/watch?v=vid00001",
     "t": "0:55", "claim": "nerfed by half", "kind": "number", "patch": "26.22", "status": "partly",
     "evidence": [{"source_kind": "riot_game_data", "ref": "cdragon"}], "checked_at": "2026-11-15"},
    {"id": "c-ours", "creator": "x", "video_id": "vid00001", "url": "https://www.youtube.com/watch?v=vid00001",
     "t": "1:00", "claim": "our formula says so", "kind": "number", "patch": "26.22", "status": "unverified",
     "evidence": [{"source_kind": "riot_game_data", "ref": "spell_formula"}], "checked_at": "2026-11-15"},
    {"id": "c-trick", "creator": "x", "video_id": "vid00002", "url": "https://www.youtube.com/watch?v=vid00002",
     "t": "0:11", "claim": "snowball triggers bees", "kind": "interaction", "patch": "26.22", "status": "needs_test",
     "evidence": [{"source_kind": "wiki", "ref": "w", "note": "實戰或回放觀測：只用雪球打中英雄"}], "checked_at": "2026-11-16"},
]

KB = """## 8. 待驗清單

| # | 待驗 | 為什麼重要 | 怎麼驗 | 誰 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| V2 | type of RISE | scoring | 截圖卡面 | J | 已解（#303） |
| V23 | 雪球能不能觸發小蜜蜂（creator lead vid00002 0:11） | trigger | 實戰或回放觀測：只用雪球 | J | 開放 |

### 已確認（從待驗移過來的放這裡，寫上怎麼確認的）

| # | 結論 | 怎麼確認 · 日期 |
| --- | --- | --- |
| — | 26.22 新卡只有 2 張 | [RIOT] 26.22 公告，2026-11-03 |

## 9. next
"""

UNDOCUMENTED = {"patches": {"26.23": {
    "riotNotes": "read", "notesUrl": "https://example.test/26-23",
    "rows": [
        {"augmentId": "GroupHug", "slug": "group-hug", "name": "Group Hug", "nameZhTW": "大家來抱抱",
         "changeKind": "numeric", "fields": ["values.MinRange"], "before": {"values.MinRange": 500.0},
         "after": {"values.MinRange": 600.0}, "detectedAt": "2026-11-18T10:31:54Z", "riot": "not-listed",
         "riotLines": [], "inGame": "untested"},
        {"augmentId": "Salvation", "slug": "salvation", "name": "Salvation", "nameZhTW": "救贖",
         "changeKind": "numeric", "fields": ["values.AuraCooldown"], "before": {}, "after": {},
         "detectedAt": "2026-11-18T10:31:54Z", "riot": "listed", "riotLines": ["Cooldown: 90s ⇒ 70s"], "inGame": "untested"},
    ],
    "listedNotInFiles": [{"augmentId": "BouncingBees", "slug": "bouncing-bees", "name": "Bouncing Bees",
                          "riotLines": ["Basic Attack Damage Percent: 50 - 100% ⇒ 60%"]}],
}}}


class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.doc = L.build(CLAIMS, KB, UNDOCUMENTED, None, "2026-11-19")
        self.by_id = {r["id"]: r for r in self.doc["rows"]}

    def test_the_label_follows_the_owner_rule(self):
        labels = {i: r["label"] for i, r in self.by_id.items()}
        # ARAMKit play counts are third-party statistics, not our measurement in game
        self.assertEqual(labels["creator:c-pool"], "unverified")
        self.assertIn("aramkit", {x["kind"] for x in self.by_id["creator:c-pool"]["sources"]})
        self.assertEqual(labels["creator:c-number"], "official")     # Riot's game files say otherwise
        self.assertEqual(labels["creator:c-ours"], "unverified")     # our own computation agreeing
        self.assertEqual(labels["creator:c-trick"], "unverified")
        self.assertEqual(labels["kb:V23"], "unverified")
        self.assertEqual(self.by_id["kb:V2"]["verdict"], "answered")
        confirmed = next(r for r in self.doc["rows"] if r["id"].startswith("kb:confirmed-"))
        self.assertEqual(confirmed["label"], "official")
        self.assertEqual(L.validate(self.doc), [])

    def test_a_confirmed_row_is_in_game_only_with_an_explicit_tag(self):
        # the word 實測 appears in "尚未實測" too; only a tag naming direct game evidence counts
        def label(how):
            kb = KB.replace("[RIOT] 26.22 公告，2026-11-03", how)
            row = next(r for r in L.build([], kb, {"patches": {}}, None, "2026-12-17")["rows"]
                       if r["id"].startswith("kb:confirmed-"))
            return row["label"]
        self.assertEqual(label("wiki 說的，尚未實測"), "unverified")
        self.assertEqual(label("自訂房間的說法，沒有實測"), "unverified")
        self.assertEqual(label("[RIOT] 26.22 公告，尚未實測"), "official")
        for tag in ("[JASON]", "[實戰]", "[回放]", "[練習工具]"):
            self.assertEqual(label(f"{tag} 2026-12-17 看到"), "in_game", tag)

    def test_a_file_change_riot_left_out_is_official_but_untested_in_game(self):
        row = self.by_id["files:26.23:GroupHug:numeric:values.MinRange"]
        self.assertEqual((row["label"], row["bucket"], row["first_seen_at"]), ("official", "mechanism", "2026-11-18T10:31:54Z"))
        self.assertIn("500 → 600", row["statement"])
        self.assertIn("Riot 公告大混戰段沒寫", row["statement"])
        self.assertEqual(row["gap"], L.IN_GAME_GAP)
        self.assertIn("600 = 新值生效", row["test"])
        # no custom Mayhem lobby exists on live servers (owner correction 2026-12-07)
        self.assertTrue(row["test"].startswith("實戰或回放觀測"), row["test"])
        self.assertNotIn("files:26.23:Salvation:numeric:values.AuraCooldown", self.by_id)  # Riot listed it
        self.assertEqual(self.by_id["files:26.23:BouncingBees:listed-not-in-files"]["verdict"], "open")

    def test_a_creator_lead_links_to_its_question(self):
        self.assertEqual(self.by_id["kb:V23"]["related"], ["creator:c-trick"])
        self.assertEqual(self.by_id["creator:c-trick"]["related"], ["kb:V23"])
        queue = L.report(self.doc).split("## 等遊戲內實測")[1]
        self.assertIn("kb:V23", queue)
        self.assertNotIn("creator:c-trick", queue)  # one row per test
        self.assertIn("files:26.23:GroupHug", queue)

    def test_first_seen_is_kept_across_rebuilds(self):
        later = L.build(CLAIMS, KB, UNDOCUMENTED, self.doc, "2026-12-01")
        self.assertEqual({r["id"]: r["first_seen_at"] for r in later["rows"]},
                         {r["id"]: r["first_seen_at"] for r in self.doc["rows"]})
        self.assertEqual(self.by_id["kb:V23"]["first_seen_at"], "2026-11-19")

    def test_a_hand_set_label_fails_the_check(self):
        doc = json.loads(json.dumps(self.doc))
        next(r for r in doc["rows"] if r["id"] == "creator:c-ours")["label"] = "in_game"
        self.assertTrue(any("does not follow from its sources" in e for e in L.validate(doc)))

    def test_the_real_sources_build_a_valid_ledger(self):
        claims = json.loads((ROOT / "data" / "creators" / "claims.json").read_text(encoding="utf-8"))
        kb = (ROOT / "docs" / "research" / "mayhem-knowledge-base.zh-TW.md").read_text(encoding="utf-8")
        doc = L.build(claims, kb, {}, None, "2026-11-19")
        self.assertEqual(L.validate(doc), [])
        self.assertTrue(any(r["id"].startswith("kb:V") for r in doc["rows"]), "§8 rows were not read")
        self.assertEqual(sum(1 for r in doc["rows"] if r["id"].startswith("creator:")), len(claims))
        # every in_game row rests on a measurement we made in the client, never on statistics
        for row in doc["rows"]:
            if row["label"] == "in_game":
                self.assertTrue({x["kind"] for x in row["sources"]} & L.IN_GAME_SOURCES, row["id"])


if __name__ == "__main__":
    unittest.main()
