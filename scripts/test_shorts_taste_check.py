import unittest

from shorts_taste_check import check


def clip(name, **extra):
    return {"kind": "clip", "clip": name, **extra}


class TasteCheckTest(unittest.TestCase):
    def levels(self, board):
        return [level for level, _ in check(board)]

    def test_synthesized_sounds_and_music_fail(self):
        board = {"music": {"file": "sounds/music.wav"},
                 "scenes": [clip("en-1436-1480.mp4", sfx=[{"sound": "sounds/whoosh.wav"}])]}
        self.assertEqual(self.levels(board), ["FAIL", "FAIL"])

    def test_kenney_sound_warns_and_game_sounds_pass(self):
        board = {"scenes": [clip("a-100.webm", sfx=[{"sound": "sounds/lib/impactPunch_heavy_000.wav"},
                                                    {"sound": "sounds/lib/error_003.wav"},
                                                    {"sound": "sounds/lib/ann_TripleKill.wav"},
                                                    {"sound": "sounds/lib/tk_yummy.wav"}])]}
        self.assertEqual(self.levels(board), ["WARN", "WARN"])

    def test_pronouns_over_limit_fail_and_citations_are_ignored(self):
        board = {"scenes": [clip("a-100.webm", say="我我 [[c:我我我]]"), clip("a-100.webm", say="我…")]}
        self.assertEqual(self.levels(board), ["FAIL"])
        self.assertEqual(self.levels({"scenes": [clip("a-100.webm", say="其他其他其他")]}), [])

    def test_card_opener_and_untransitioned_switch_warn(self):
        board = {"scenes": [{"kind": "cards"}, clip("a-100.webm"), clip("a-100.webm", hook={"name": "x"}, transition="zoom")]}
        self.assertEqual(self.levels(board), ["WARN", "WARN"])

    def test_rewind_after_opener_is_allowed_but_later_backward_jump_warns(self):
        forward = {"scenes": [clip("en-1436-1480.mp4"), clip("en-94-118.mp4"), clip("en-600-635.mp4")]}
        self.assertEqual(self.levels(forward), [])
        backward = {"scenes": [clip("en-1436-1480.mp4"), clip("en-600-635.mp4"), clip("en-94-118.mp4")]}
        self.assertEqual(self.levels(backward), ["WARN"])


if __name__ == "__main__":
    unittest.main()
