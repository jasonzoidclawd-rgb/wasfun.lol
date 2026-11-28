"""Offline script checks, using the same entry point as the production kit."""
import contextlib
import io
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import shorts_ledger as ledger

ROOT = Path(__file__).resolve().parent.parent


class ShortsLedgerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.claims = [{"id": "heat", "text": "每招 20 熱能", "source_kind": "wiki",
                        "source_ref": "local evidence", "checked_at": "2026-11-05", "patch": "26.21"}]

    def check(self, body, current="26.21"):
        script = self.root / "short.md"
        script.write_text(body, encoding="utf-8")
        return ledger.check_script(body, ledger.validate_ledger(self.claims), current, ["綜上所述", "owner"])

    def test_valid_and_future_patch(self):
        self.assertEqual(self.check("每招 20 熱能 [[c:heat]]"), [])
        self.claims[0]["patch"] = "26.22"
        self.assertEqual(self.check("每招 20 熱能 [[c:heat]]"), [])

    def test_unknown_claim(self):
        self.assertIn("unknown", " ".join(self.check("熱能 [[c:missing]]")))

    def test_stale_including_hotfix_and_numeric_order(self):
        for current in ("26.22", "26.21.1", "27.1"):
            self.assertIn("stale", " ".join(self.check("[[c:heat]]", current)))
        self.claims[0]["patch"] = "26.9"
        self.assertIn("stale", " ".join(self.check("[[c:heat]]", "26.10")))

    def test_digits_require_same_line_citation(self):
        for body in ("20 熱能", "２０ 熱能", "² 次", "[[c:heat]]\n20 熱能", "# 1", "<!-- 20 -->"):
            self.assertIn("digit", " ".join(self.check(body)))

    def test_banned_even_with_citation_case_insensitive(self):
        for body in ("綜上所述 [[c:heat]]", "OWNER"):
            self.assertIn("banned", " ".join(self.check(body)))

    def test_hanzi_numbers_require_same_line_citation(self):
        for body in ("七招", "十五秒", "三層", "兩倍", "一百次", "百分之四十",
                     "十一級", "零點", "〇趴", "二成", "四個", "五單位", "六分鐘", "八%",
                     "九秒", "千次", "萬次", "億次",
                     "再七招就過熱,這招冷卻十五秒,吃滿三層兩倍傷害。"):
            with self.subTest(body=body):
                self.assertTrue(self.check(body))
                self.assertTrue(self.check("[[c:heat]]\n" + body))
                self.assertEqual(self.check(body + " [[c:heat]]"), [])

    def test_non_numeric_hanzi_and_lone_one_are_allowed(self):
        for body in ("一招", "一下", "三思", "千萬別", "十分好笑"):
            with self.subTest(body=body):
                self.assertEqual(self.check(body), [])

    def test_win_rate_banned_by_voice_even_with_citation(self):
        bans = ledger.load_banned(ROOT / "docs/shorts/voice.zh-TW.md")
        for body in ("這增幅勝率超高", "这增幅胜率超高", "high win rate", "WIN RATE"):
            for suffix in ("", " [[c:heat]]"):
                with self.subTest(body=body, suffix=suffix):
                    errors = ledger.check_script(body + suffix, ledger.validate_ledger(self.claims), "26.21", bans)
                    self.assertIn("banned", " ".join(errors))

    def test_wasfun_product_is_a_source(self):
        # what wasfun.app does is cited from the site's own overlay page copy (messages/*.json)
        with patch.dict(self.claims[0], {"source_kind": "wasfun_product"}):
            self.assertIn("heat", ledger.validate_ledger(self.claims))

    def test_malformed_citation(self):
        self.assertTrue(self.check("[[c:heat"))

    def test_invalid_ledger(self):
        for field, value in (("checked_at", "2026-02-30"), ("patch", "latest"),
                             ("source_kind", "guess"), ("source_ref", "")):
            with self.subTest(field=field), patch.dict(self.claims[0], {field: value}):
                with self.assertRaises(ValueError):
                    ledger.validate_ledger(self.claims)
        with self.assertRaises(ValueError):
            ledger.validate_ledger(self.claims * 2)

    def test_voice_contains_every_guide_ban(self):
        bans = ledger.load_banned(ROOT / "docs/shorts/voice.zh-TW.md")
        cases = ["practice tool", "practice mode", "test dummy", "target dummy", "not in riot",
                 "riots text does not", "riot's text does not", "unverified", "we could not verify",
                 "owner", "confirmed in play", "練習模式", "练习模式", "練習工具", "木樁", "木桩",
                 "實戰已確認", "实战已确认", "Riot 的說明", "Riot 的说明", "連習", "연습 모드",
                 "練習ツール", "トレーニングモード", "훈련 도구"]
        for phrase in cases:
            self.assertTrue(ledger.check_script(phrase, {}, "26.21", bans), phrase)

    def test_seed_and_quotes(self):
        claims = ledger.validate_ledger(json.loads((ROOT / "data/shorts/ledger.json").read_text()))
        self.assertGreater(len(claims), 2)
        voice = (ROOT / "docs/shorts/voice.zh-TW.md").read_text()
        guide = (ROOT / "src/content/guides/rumble-bees-combo.ts").read_text().split('"zh-TW":')[1]
        quotes = [line[2:] for line in voice.splitlines() if line.startswith("> ")]
        self.assertEqual(len(quotes), 3)
        for quote in quotes:
            self.assertIn(quote, guide)

    def test_cli_fails_on_stale_claim(self):
        for directory in ("data/shorts", "public/data", "docs/shorts"):
            (self.root / directory).mkdir(parents=True)
        (self.root / "data/shorts/ledger.json").write_text(json.dumps(self.claims))
        (self.root / "public/data/pipeline-status.json").write_text('{"structural":{"patch":"26.22"}}')
        (self.root / "docs/shorts/voice.zh-TW.md").write_text(
            "<!-- banned-phrases:start -->\n- owner\n<!-- banned-phrases:end -->")
        script = self.root / "short.md"
        script.write_text("20 [[c:heat]]")
        with patch.object(ledger, "ROOT", self.root), patch.object(sys, "argv", ["shorts_ledger.py", "check", str(script)]):
            with contextlib.redirect_stderr(io.StringIO()) as errors:
                self.assertEqual(ledger.main(), 1)
            self.assertIn("stale", errors.getvalue())

    def test_cli_exit_codes(self):
        script = self.root / "short.md"
        for body, success in (("蜂巢留著。", True), ("20 熱能", False),
                              ("七招", False), ("一招", True), ("這增幅勝率超高", False),
                              ("[[c:missing]]", False), ("綜上所述", False)):
            script.write_text(body, encoding="utf-8")
            result = subprocess.run([sys.executable, str(ROOT / "scripts/shorts_ledger.py"),
                                     "check", str(script)], capture_output=True, text=True, cwd=self.root)
            self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()


class CardNameTests(unittest.TestCase):
    """2026-11-28: three uploaded zh Shorts showed item cards named 公理圓弧, 黑炎火炬 and 絕望之境; Riot's
    zh-TW names are 公理弧刃, 黑焰火炬 and 無盡絕望. Every icon card a board shows must carry a name the
    site's Riot data has for an item, augment or champion in the board's language."""

    FIELD = {"en": "name", "zh-TW": "name_zh_TW", "zh-CN": "name_zh_CN", "ko": "name_ko"}
    # Items a quest turns into are not in public/data/items.json. Names from CommunityDragon 16.23 items.json
    # (default, zh_tw, zh_cn, ko_kr), ids 3042 Muramana, 3040 Seraph's Embrace, 3121 Fimbulwinter; read 2026-11-28.
    TRANSFORMED = {"en": {"Muramana", "Seraph's Embrace", "Fimbulwinter"},
                   "zh-TW": {"終極魔劍", "熾天使的擁抱", "芬布爾之冬"},
                   "zh-CN": {"魔切", "炽天使之拥", "末日寒冬"},
                   "ko": {"무라마나", "대천사의 포옹", "종말의 겨울"}}

    def riot_names(self, field):
        names = set()
        for file, key in (("items.json", "items"), ("augments.json", "augments"), ("champions.json", "champions")):
            data = json.loads((ROOT / "public/data" / file).read_text())
            names |= {row.get(field) for row in (data[key] if isinstance(data, dict) else data) if row.get(field)}
        return names

    def cards(self, node):
        if isinstance(node, dict):
            if "image" in node and "name" in node:
                yield re.sub(r"\s*\[\[c:[^\]]+\]\]", "", node["name"]).strip()
            for value in node.values():
                yield from self.cards(value)
        elif isinstance(node, list):
            for value in node:
                yield from self.cards(value)

    def test_every_card_name_is_a_riot_name(self):
        wrong = []
        for board in sorted((ROOT / "data/shorts/boards").glob("*.json")):
            lang = board.name.rsplit(".", 2)[-2]
            names = self.riot_names(self.FIELD[lang]) | self.TRANSFORMED[lang]
            wrong += [f"{board.name}: {name}" for name in self.cards(json.loads(board.read_text())) if name not in names]
        self.maxDiff = None
        self.assertEqual(wrong, [])
