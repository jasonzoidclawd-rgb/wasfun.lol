import unittest

from shorts_taste_check import check, multikill_chains


def clip(name, **extra):
    return {"kind": "clip", "clip": name, **extra}


NO_KILLS = {"kills": {"claim": "x-kill-timeline", "times": []}}
# Katarina, game 465776478 (ledger kt-kill-timeline): a quadra from 717.4 to 742.1.
KT = {"kills": {"claim": "kt-kill-timeline", "times": [669.1, 717.4, 725.8, 732.4, 742.1, 815.8]},
      "clip_starts": {"katarina-704.webm": 704.0, "katarina-710.webm": 710.0}}


class TasteCheckTest(unittest.TestCase):
    def levels(self, board):
        return [level for level, _ in check(board)]

    def test_synthesized_sounds_and_music_fail(self):
        board = {**NO_KILLS, "music": {"file": "sounds/music.wav"},
                 "scenes": [clip("en-1436-1480.mp4", sfx=[{"sound": "sounds/whoosh.wav"}])]}
        self.assertEqual(self.levels(board), ["FAIL", "FAIL"])

    def test_kenney_sound_warns_and_game_sounds_pass(self):
        board = {**NO_KILLS, "scenes": [clip("a-100.webm", sfx=[{"sound": "sounds/lib/impactPunch_heavy_000.wav"},
                                                    {"sound": "sounds/lib/error_003.wav"},
                                                    {"sound": "sounds/lib/ann_TripleKill.wav"},
                                                    {"sound": "sounds/lib/tk_yummy.wav"}])]}
        self.assertEqual(self.levels(board), ["WARN", "WARN"])

    def test_pronouns_over_limit_fail_and_citations_are_ignored(self):
        board = {**NO_KILLS, "scenes": [clip("a-100.webm", say="我我 [[c:我我我]]"), clip("a-100.webm", say="我…")]}
        self.assertEqual(self.levels(board), ["FAIL"])
        self.assertEqual(self.levels({**NO_KILLS, "scenes": [clip("a-100.webm", say="其他其他其他")]}), [])

    def test_game_clock_times_and_elapsed_seconds_fail_but_cooldowns_pass(self):
        for text in ("14:30 起，5 殺", "12 分多，衝進去", "不到四分半", "前 6 分鐘死 4 次", "at minute 12, 12 minutes in", "12분 만에",
                     "31 秒內 5 殺", "五殺只花 13.2 秒", "三秒內兩殺", "a penta in 13 seconds", "13초 만에"):
            board = {**NO_KILLS, "scenes": [clip("a-100.webm", sub=text)]}
            self.assertEqual(self.levels(board), ["FAIL"], text)
        for text in ("冷卻 4.5 秒", "Q 的 CD 短到只有 1.2 秒", "十分誇張", "三分之一的血", "第 5 殺 [[c:x-12:30]]"):
            board = {**NO_KILLS, "scenes": [clip("a-100.webm", sub=text, say=text)]}
            self.assertEqual(self.levels(board), [], text)

    def test_card_opener_and_untransitioned_switch_warn(self):
        board = {**NO_KILLS, "scenes": [{"kind": "cards"}, clip("a-100.webm"), clip("a-100.webm", hook={"name": "x"}, transition="zoom")]}
        self.assertEqual(self.levels(board), ["WARN", "WARN"])

    def test_rewind_after_opener_is_allowed_but_later_backward_jump_warns(self):
        forward = {**NO_KILLS, "scenes": [clip("en-1436-1480.mp4"), clip("en-94-118.mp4"), clip("en-600-635.mp4")]}
        self.assertEqual(self.levels(forward), [])
        backward = {**NO_KILLS, "scenes": [clip("en-1436-1480.mp4"), clip("en-600-635.mp4"), clip("en-94-118.mp4")]}
        self.assertEqual(self.levels(backward), ["WARN"])

    # Jason 2026-11-25: "Many of the scenes were cut short of the development of multi kill".
    def test_multikill_chains_follow_the_ten_second_window(self):
        # Lillia 465464899 (li-kills): 1506.9 then 1534.4, 1540.8 -> the game announced only a double.
        self.assertEqual(multikill_chains([1506.9, 1534.4, 1540.8, 1650.4]), [[1534.4, 1540.8]])
        self.assertEqual(multikill_chains(KT["kills"]["times"]), [[717.4, 725.8, 732.4, 742.1]])

    def test_scene_that_joins_a_multikill_late_fails(self):
        # Katarina v5's opener: katarina-704 from 27.8 s for 12.1 s shows only the last two kills.
        board = {**KT, "scenes": [clip("katarina-704.webm", **{"from": 27.8, "seconds": 12.1})]}
        findings = check(board)
        self.assertEqual([level for level, _ in findings], ["FAIL"])
        self.assertIn("2 of 4", findings[0][1])

    def test_scene_that_cuts_before_the_last_banner_fails(self):
        board = {**KT, "scenes": [clip("katarina-704.webm", **{"from": 10.0, "seconds": 39.9 - 10.0})]}
        findings = check(board)
        self.assertEqual([level for level, _ in findings], ["FAIL"])
        self.assertIn("after the last kill", findings[0][1])

    def test_whole_multikill_across_back_to_back_scenes_passes(self):
        # 710 + 3.0 = 713.0 (4.4 s before 717.4) ... 710 + 38.0 = 748.0 (5.9 s after 742.1)
        board = {**KT, "scenes": [clip("katarina-710.webm", **{"from": 3.0, "seconds": 15.0}),
                                  clip("katarina-710.webm", **{"from": 18.0, "seconds": 20.0})]}
        self.assertEqual(self.levels(board), [])

    def test_a_multikill_may_carry_on_into_the_next_recording(self):
        # katarina-704 ends at 704 + 20 = 724; katarina-710 picks up at 710 + 14 = 724.
        board = {**KT, "scenes": [clip("katarina-704.webm", **{"from": 9.0, "seconds": 11.0}),
                                  clip("katarina-710.webm", **{"from": 14.0, "seconds": 24.0})]}
        self.assertEqual(self.levels(board), [])

    def test_b_roll_inside_a_multikill_breaks_it(self):
        board = {**KT, "scenes": [clip("katarina-710.webm", **{"from": 3.0, "seconds": 15.0}),
                                  {"kind": "cards"},
                                  clip("katarina-710.webm", **{"from": 18.0, "seconds": 20.0})]}
        self.assertIn("FAIL", self.levels(board))

    def test_missing_kill_times_or_clip_start_is_a_gap_not_a_pass(self):
        self.assertIn("FAIL", self.levels({"scenes": [clip("katarina-704.webm")]}))
        board = {"kills": KT["kills"], "scenes": [clip("katarina-704.webm", **{"from": 0, "seconds": 5})]}
        self.assertIn("FAIL", self.levels(board))


    def test_multikill_missing_from_every_gameplay_span_fails(self):
        # A board can currently pass by omitting the whole chain, not just by showing it partially.
        board = {**KT, "scenes": [clip("katarina-710.webm", **{"from": 40.0, "seconds": 5.0})]}
        findings = check(board)
        self.assertEqual([level for level, _ in findings], ["FAIL"])
        self.assertIn("not shown in any uninterrupted gameplay span", findings[0][1])

        findings = check({**KT, "scenes": []})
        self.assertEqual([level for level, _ in findings], ["FAIL"])
        self.assertIn("not shown in any uninterrupted gameplay span", findings[0][1])


if __name__ == "__main__":
    unittest.main()
