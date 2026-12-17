"""Offline checks for the creator watcher and subtitle reader (no network, no OCR)."""
import json
import unittest
from pathlib import Path

import creator_ocr as ocr
import creator_watch as watch

ROOT = Path(__file__).resolve().parent.parent

FEED = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
 <entry>
  <yt:videoId>X2x3WjmCmIs</yt:videoId>
  <title>当前版本的海斗4.0，必须知道的五个知识点</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=X2x3WjmCmIs"/>
  <published>2026-11-11T10:00:00+00:00</published>
 </entry>
 <entry>
  <yt:videoId>abcdefghijk</yt:videoId>
  <title>海斗3.0五套恶心玩法</title>
  <link rel="alternate" href="https://www.youtube.com/shorts/abcdefghijk"/>
  <published>2026-11-12T10:00:00+00:00</published>
 </entry>
</feed>"""

XHS = ('<html><script>window.__INITIAL_STATE__={"user":{"notes":[[{"id":"6af577b90000000009021c63",'
       '"xsecToken":"TOK","noteCard":{"type":"video","displayTitle":"火箭掉头教程来啦! ","user":undefined}},'
       '{"id":"bad","noteCard":{"type":"video"}}],[],[]]}}</script></html>')


class ListingTests(unittest.TestCase):
    def test_youtube_feed(self):
        rows = watch.parse_youtube_feed(FEED)
        self.assertEqual([r["id"] for r in rows], ["X2x3WjmCmIs", "abcdefghijk"])
        self.assertTrue(rows[1]["url"].endswith("/shorts/abcdefghijk"))

    def test_xhs_profile_and_time_from_id(self):
        rows = watch.parse_xhs_profile(XHS)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["title"], "火箭掉头教程来啦!")
        # note 6ad35287... was read live with time 1792234119000 ms
        self.assertEqual(watch.xhs_published("6ad35287000000001203fa52"), "2026-10-17T10:48:39Z")
        self.assertIn("xsec_token=TOK", rows[0]["url"])

    def test_xhs_page_without_state(self):
        with self.assertRaises(ValueError):
            watch.parse_xhs_profile("<html>captcha</html>")

    def test_skip_rules(self):
        since = "2026-11-03T19:00:00Z"
        up = {"id": "a", "title": "海斗4.1新版本杰斯", "published": "2026-11-14T00:00:00+00:00"}
        self.assertIsNone(watch.skip_reason(up, since, set()))
        self.assertEqual(watch.skip_reason(up, since, {"a"}), "seen")
        self.assertEqual(watch.skip_reason({**up, "published": "2026-10-30T00:00:00Z"}, since, set()), "before-since")
        for title in ("海斗3.0五套恶心玩法", "26.21版本最强", "大亂鬥 2.5 回顧"):
            self.assertEqual(watch.skip_reason({**up, "title": title}, since, set()), "older-version-title")
        for title in ("海斗26.22版本重磅更新", "26.23 前瞻", "海斗4.0命运之武器"):
            self.assertIsNone(watch.skip_reason({**up, "title": title}, since, set()))


class SubtitleTests(unittest.TestCase):
    def test_pick_subtitle_drops_hud_and_keeps_two_lines(self):
        frame = [
            ("但是在途中", 0.9, [0.3, 0.30, 0.4, 0.05]),
            ("随意让火箭掉头", 0.9, [0.3, 0.24, 0.4, 0.05]),
            ("1.5万", 0.9, [0.1, 0.10, 0.05, 0.01]),       # HUD: small, no CJK line height
            ("击杀了敌方英雄", 0.9, [0.6, 0.85, 0.3, 0.03]),  # kill feed: top of screen
            ("模糊", 0.2, [0.3, 0.2, 0.4, 0.05]),             # low confidence
        ]
        self.assertEqual(ocr.pick_subtitle(frame), "但是在途中随意让火箭掉头")
        self.assertEqual(ocr.pick_subtitle([]), "")

    def test_pick_subtitle_ignores_title_card(self):
        frame = [("装甲冲击卡池暗改", 0.9, [0.3, 0.45, 0.4, 0.05]),   # title card, higher up
                 ("第一个装甲冲击卡池暗改", 0.9, [0.3, 0.08, 0.4, 0.05])]
        self.assertEqual(ocr.pick_subtitle(frame), "第一个装甲冲击卡池暗改")

    def test_dedupe_lines(self):
        frames = [(0, ""), (1, "骑上一枚火箭"), (2, "骑上一枚火箭"), (3, "骑上一枚火筋"), (4, "就是英雄所朝向的方向"), (5, "")]
        self.assertEqual(ocr.dedupe_lines(frames),
                         [{"t": 1, "text": "骑上一枚火箭"}, {"t": 4, "text": "就是英雄所朝向的方向"}])


class LedgerTests(unittest.TestCase):
    def test_checked_in_ledger_is_valid(self):
        rows = json.loads((ROOT / "data" / "creators" / "claims.json").read_text(encoding="utf-8"))
        self.assertEqual(watch.validate_claims(rows), [])

    def test_ledger_rules(self):
        good = {"id": "x", "creator": "fytzjy", "video_id": "v", "t": "0:13", "claim": "c", "kind": "pool",
                "patch": "26.22", "status": "unverified", "checked_at": "2026-11-15",
                "evidence": [{"source_kind": "aramkit", "ref": "feed"}]}
        self.assertEqual(watch.validate_claims([good]), [])
        # third-party statistics are not our game measurement, even for who can roll what
        self.assertTrue(watch.validate_claims([{**good, "status": "verified"}]))
        self.assertTrue(watch.validate_claims([good, good]))                       # duplicate id
        self.assertTrue(watch.validate_claims([{**good, "evidence": []}]))         # verified without evidence
        self.assertTrue(watch.validate_claims([{**good, "kind": "winrate"}]))      # win rates are never kept
        self.assertEqual(watch.validate_claims([{**good, "kind": "winrate", "status": "dropped"}]), [])
        self.assertTrue(watch.validate_claims([{**good, "t": "13s"}]))
        self.assertTrue(watch.validate_claims([{**good, "evidence": [{"source_kind": "creator_video", "ref": "v"}]}]))

    def test_status_labels_follow_claims_rule(self):
        """Owner rule 2026-11-17, widened 2026-12-17: only a game measurement is "verified"; Riot's
        notes or Riot's live game files stating the value is "official"; the wiki, ARAMKit or our own
        inference on top of the files is "unverified"."""
        base = {"id": "x", "creator": "fytzjy", "video_id": "v", "t": "0:13", "claim": "c", "kind": "number",
                "patch": "26.22", "checked_at": "2026-11-17"}
        files = [{"source_kind": "riot_game_data", "ref": "cdragon"}, {"source_kind": "wiki", "ref": "w"}]
        self.assertTrue(watch.validate_claims([{**base, "status": "verified", "evidence": files}]))
        self.assertEqual(watch.validate_claims([{**base, "status": "unverified", "evidence": files}]), [])
        self.assertTrue(watch.validate_claims([{**base, "status": "unverified", "evidence": []}]))
        measured = files + [{"source_kind": "custom_game", "ref": "V31"}]
        self.assertEqual(watch.validate_claims([{**base, "status": "verified", "evidence": measured}]), [])
        self.assertEqual(watch.validate_claims([{**base, "status": "official", "evidence": files}]), [])
        pbe = [{"source_kind": "riot_game_data", "ref": "public/data/pbe-preview.json (pbe-cycle-16.24)"}]
        self.assertTrue(watch.validate_claims([{**base, "status": "official", "evidence": pbe}]))
        own = [{"source_kind": "riot_game_data", "ref": "data/internal/own-champion-augments.json zilean"}]
        self.assertTrue(watch.validate_claims([{**base, "status": "official", "evidence": own}]))
        wiki_only = [{"source_kind": "wiki", "ref": "w"}, {"source_kind": "aramkit", "ref": "feed"}]
        self.assertTrue(watch.validate_claims([{**base, "status": "official", "evidence": wiki_only}]))
        notes = [{"source_kind": "riot_notes", "ref": "26.20 notes"}]
        self.assertEqual(watch.validate_claims([{**base, "status": "official", "evidence": notes}]), [])

    def test_needs_test_must_be_decidable(self):
        base = {"id": "x", "creator": "fytzjy", "video_id": "v", "t": "0:13", "claim": "c",
                "kind": "interaction", "patch": "26.22", "status": "needs_test", "checked_at": "2026-11-15"}
        self.assertTrue(watch.validate_claims([base]))                                   # no prediction
        self.assertEqual(watch.validate_claims([{**base, "not_formula": "direction only"}]), [])
        add = {"hypothesis": "add", "formula": "1 + 2*(0.45+0.30)", "expected": 2.5}
        mul = {"hypothesis": "mul", "formula": "(1.45+0.30)**2", "expected": 3.0625}
        ok = {**base, "predictions": [add, mul], "measure": "實戰或回放觀測：crit / non-crit R damage"}
        self.assertEqual(watch.validate_claims([ok]), [])
        self.assertTrue(watch.validate_claims([{**ok, "predictions": [add]}]))           # one hypothesis
        self.assertTrue(watch.validate_claims([{**ok, "predictions": [add, {**mul, "expected": 2.5}]}]))
        self.assertTrue(watch.validate_claims([{**ok, "measure": ""}]))
        self.assertTrue(watch.validate_claims([{**ok, "predictions": [add, {**mul, "expected": "3"}]}]))

    def test_measure_names_a_test_that_exists(self):
        # Owner correction 2026-12-07: live servers have no custom ARAM Mayhem lobby, Howling Abyss has no
        # practice tool, dummies or bots, and a real Mayhem game cannot force a champion or an augment.
        base = {"id": "x", "creator": "fytzjy", "video_id": "v", "t": "0:13", "claim": "c",
                "kind": "interaction", "patch": "26.23", "status": "needs_test", "checked_at": "2026-12-07",
                "predictions": [{"hypothesis": "a", "formula": "1", "expected": 1},
                                {"hypothesis": "b", "formula": "1.75", "expected": 1.75}]}
        tool = {**base, "measure": "召喚峽谷練習工具：暴擊那下 ÷ 未暴擊那下"}
        seen = {**base, "measure": "實戰或回放觀測：遇到這組合時，讀 A 與 B 相除"}
        self.assertEqual(watch.validate_claims([tool]), [])
        self.assertEqual(watch.validate_claims([seen]), [])
        for bad in ("自訂大混戰：對機器人放大", "自訂遊戲：只用雪球", "訓練模式：讀面板", "對木樁放大，暴擊 ÷ 未暴擊"):
            self.assertTrue(watch.validate_claims([{**base, "measure": bad}]), bad)
        self.assertTrue(watch.validate_claims([{**base, "predictions": None, "not_formula": "自訂大混戰看有沒有變形"}]))
        self.assertTrue(watch.validate_claims([{**tool, "evidence": [
            {"source_kind": "wiki", "ref": "w", "note": "自訂遊戲：只用雪球打中英雄"}]}]))

    def test_knowledge_base_tests_exist(self):
        head = "## 8. 待驗清單\n\n| # | 待驗 | 為什麼重要 | 怎麼驗 | 誰 | 狀態 |\n| --- | --- | --- | --- | --- | --- |\n"
        good = head + "| V1 | q | w | 召喚峽谷練習工具：讀面板 | J | 開放 |\n### 已確認\n"
        bad = head + "| V2 | q | w | 自訂大混戰：對機器人放 Q | J | 開放 |\n### 已確認\n"
        self.assertEqual(watch.kb_test_errors(good), [])
        self.assertEqual(len(watch.kb_test_errors(bad)), 1)
        kb = (ROOT / "docs" / "research" / "mayhem-knowledge-base.zh-TW.md").read_text(encoding="utf-8")
        self.assertEqual(watch.kb_test_errors(kb), [])

    def test_sources_config(self):
        cfg = json.loads((ROOT / "data" / "creators" / "sources.json").read_text(encoding="utf-8"))
        self.assertEqual({c["platform"] for c in cfg["creators"]}, {"youtube", "xiaohongshu", "bilibili"})
        self.assertTrue(cfg["since"].startswith("2026-11-03"))
        for c in cfg["creators"]:
            # the Mini watcher can only list youtube/xiaohongshu; everything else is read in Chrome
            if c["platform"] == "bilibili":
                self.assertTrue(c.get("chrome_only"), c["id"])
                self.assertRegex(str(c.get("mid", "")), r"^\d+$")
            if c["platform"] == "youtube":
                self.assertRegex(c.get("channel_id", "") or "UC" + "x" * 22, r"^UC[\w-]{22}$")
            if "cap" in c:
                self.assertIn(c["cap"], (1, 2))

    def test_chrome_only_creators_are_not_polled(self):
        import tempfile
        from unittest import mock

        cfg = {"since": "2026-11-03T19:00:00Z", "creators": [
            {"id": "kr", "name": "kr", "platform": "youtube", "channel_id": "UC" + "a" * 22, "chrome_only": True},
            {"id": "bili", "name": "bili", "platform": "bilibili", "mid": "1", "chrome_only": True}]}
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "sources.json"
            src.write_text(json.dumps(cfg), encoding="utf-8")
            with mock.patch.object(watch, "SOURCES", src), mock.patch.object(watch, "HOME", Path(tmp)), \
                    mock.patch.object(watch, "list_uploads", side_effect=AssertionError("polled")) as lister:
                self.assertEqual(watch.poll(limit=5, dry_run=True), 0)
            lister.assert_not_called()


if __name__ == "__main__":
    unittest.main()
