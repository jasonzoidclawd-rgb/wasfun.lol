"""Storyboard checks and the subtitle helpers of the shorts renderer (no rendering)."""
import json
import unittest
from pathlib import Path

import shorts_render as render

ROOT = Path(__file__).resolve().parent.parent


class ShortsRenderTests(unittest.TestCase):
    def test_spoken_strips_citations_and_colour_marks(self):
        self.assertEqual(render.spoken("前三輪都排*第一*。[[c:a-b]] [[c:c]]"), "前三輪都排第一。")

    def test_marked_phrases_colour_only_their_own_run(self):
        marks = render.marked("小砲拿這張，*直接變近戰*。[[c:x]]")
        self.assertEqual(marks, ["直接變近戰"])
        self.assertEqual(render.segments("直接變近戰。", marks), [("直接變近戰", True), ("。", False)])
        self.assertEqual(render.segments("小砲拿這張", marks), [("小砲拿這張", False)])

    def test_chunks_break_at_punctuation_and_keep_every_character(self):
        text = "拿了會變近戰，換來額外物攻、攻速、生命、跑速和吸血，犧牲的射程越多，加成越大。"
        pieces = render.chunks(text)
        self.assertTrue(all(len(p) <= 15 for p in pieces))
        # a page break stands in for the comma it replaces; nothing else is lost
        plain = lambda value: value.replace("，", "").replace("、", "")  # noqa: E731
        self.assertEqual(plain("".join(pieces)), plain(text))

    def test_a_caption_page_ends_at_its_comma_not_one_word_short(self):
        self.assertEqual(render.chunks("這隻貪啃奇，一場殺了 37 個。"), ["這隻貪啃奇", "一場殺了 37 個。"])
        self.assertEqual(render.chunks("每層最大生命和體型多 5%，沒有上限。"), ["每層最大生命和體型多 5%", "沒有上限。"])
        self.assertEqual(render.chunks("聽起來很猛，但 26.22 的數據裡，他有 137 張增幅。")[1], "但 26.22 的數據裡")
        pages = render.chunks("Every takedown adds a stack. Each stack is 5% more max health and size, with no cap.", 40)
        self.assertEqual(pages[0], "Every takedown adds a stack.")
        self.assertTrue(all(not page.endswith((" a", " of", " his", " the")) for page in pages), pages)

    def test_timed_shares_follow_length_and_fill_the_scene(self):
        out = render.timed(["一二", "三四五六"], 3.0)
        self.assertAlmostEqual(out[0][1], 1.0)
        self.assertAlmostEqual(out[-1][1], 3.0)

    def test_every_line_is_checked_including_cards_chips_and_end_card(self):
        board = {"scenes": [{"say": "a", "title": "b", "sub": "c", "badge": "g", "labels": ["l"], "chips": ["h"],
                             "cards": [{"name": "n", "image": "x.png"}], "card": {"name": "k", "text": "t", "image": "x.png"}}],
                 "end": {"say": "d", "title": "e", "line": "f"}}
        self.assertEqual(render.check_lines(board), ["a", "b", "c", "g", "l", "h", "n", "k", "t", "d", "e", "f"])

    def test_screen_scene_holds_on_the_verdict_after_three_taps(self):
        taps, verdict, shortest = render.screen_timeline(3)
        self.assertEqual(len(taps), 3)
        self.assertTrue(all(b - a >= 0.8 for a, b in zip(taps, taps[1:])))
        self.assertGreater(verdict, taps[-1])
        self.assertAlmostEqual(shortest - verdict, render.VERDICT_HOLD)

    def test_ease_is_clamped(self):
        self.assertEqual((render.ease(-1), render.ease(0.5), render.ease(2)), (0.0, 0.5, 1.0))

    def test_checked_in_storyboards_pass_the_ledger(self):
        boards = sorted((ROOT / "data/shorts/boards").glob("*.json"))
        self.assertTrue(boards)
        for path in boards:
            with self.subTest(path.name):
                self.assertEqual(render.check(json.loads(path.read_text(encoding="utf-8"))), [])


if __name__ == "__main__":
    unittest.main()
