"""Storyboard checks and the subtitle helpers of the shorts renderer (no rendering)."""
import importlib.util
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import shorts_ledger
import shorts_render as render

ROOT = Path(__file__).resolve().parent.parent
CJK_FONT = "/System/Library/Fonts/STHeiti Medium.ttc"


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

    def test_a_site_address_is_never_split_at_its_dot(self):
        self.assertEqual(render.chunks("wasfun.lol 選擇畫面：葛雷夫"), ["wasfun.lol", "選擇畫面：葛雷夫"])

    def test_two_latin_pages_split_near_the_middle_not_before_the_last_word(self):
        pages = render.chunks("His trick is that he trades attack speed for crit damage.", 40)
        self.assertEqual(len(pages), 2)
        self.assertGreaterEqual(min(len(page) for page in pages), 16)

    def test_a_wrapped_caption_leaves_no_word_or_character_alone(self):
        # the first renders showed 「…越來越大 / 隻。」 and "This Tahm Kench got 37 / kills"
        # a full stop never starts a line: it hangs on the one before
        self.assertEqual(render.greedy("坦克引擎每層讓他越來越大隻。", len, 13), ["坦克引擎每層讓他越來越大隻。"])
        self.assertEqual(render.balanced("參與擊殺就疊一層，每層讓他越來越大隻。", len, 13), ["參與擊殺就疊一層，", "每層讓他越來越大隻。"])
        self.assertEqual(render.balanced("This Tahm Kench got 37 kills", len, 24), ["This Tahm Kench", "got 37 kills"])
        self.assertEqual(render.balanced("fits on one line", len, 24), ["fits on one line"])

    def test_a_long_item_name_wraps_under_its_icon_instead_of_running_into_the_next(self):
        # the Singed v1 build row printed 「黎安卓的折磨」 and 「瑞萊的冰晶節杖」 over each other
        self.assertEqual(render.item_label("時光之杖", len, 4), ["時光之杖"])
        self.assertEqual(render.item_label("黎安卓的折磨", len, 4), ["黎安卓", "的折磨"])
        lines = render.item_label("瑞萊的冰晶節杖", len, 4)
        self.assertEqual("".join(lines), "瑞萊的冰晶節杖")
        self.assertTrue(len(lines) == 2 and all(len(line) <= 4 for line in lines), lines)

    def test_an_english_item_name_wraps_between_words(self):
        # the English Ezreal build row cut 「Muramana」 into 「Mura」「mana」 and 「Berserker's」 mid-word
        self.assertEqual(render.item_label("Overlord's Bloodmail", len, 12), ["Overlord's", "Bloodmail"])
        self.assertEqual(render.item_label("Gift of the Drowned", len, 12), ["Gift of the", "Drowned"])
        self.assertEqual(render.item_label("Muramana", len, 6), ["Muramana"])

    def test_two_lines_break_after_punctuation_and_never_after_a_number(self):
        # from the second render review
        self.assertEqual(render.balanced("暴擊換攻速，攻速再換暴擊傷害。", len, 13), ["暴擊換攻速，", "攻速再換暴擊傷害。"])
        self.assertEqual(render.balanced("This Wukong got 31 kills in one game.", len, 24), ["This Wukong got", "31 kills in one game."])
        self.assertEqual(render.balanced("So what's her number one? BEES!!! Again.", len, 26), ["So what's her number one?", "BEES!!! Again."])
        # a break far from the middle is not worth its comma
        self.assertGreaterEqual(min(map(len, render.balanced("贏了，不代表你真的選到最好的那張。", len, 13))), 8)

    def test_chinese_text_with_a_latin_word_breaks_at_the_space(self):
        # the third render showed 「wasfun.lol 選 / 擇畫面：葛雷夫」: Latin letters are narrow, so the even split fell inside 選擇
        pixels = lambda value: sum(1.0 if ord(ch) > 0x2E7F else 0.55 for ch in value)  # noqa: E731
        self.assertEqual(render.balanced("wasfun.lol 選擇畫面：葛雷夫", pixels, 13), ["wasfun.lol", "選擇畫面：葛雷夫"])
        # the seam before a number is fine, the one after it is not
        self.assertFalse(render.balanced("他這一場一個人就殺了 37 個敵人。", pixels, 13)[0].endswith("37"))

    def test_a_card_line_keeps_a_number_with_the_word_before_it(self):
        self.assertEqual(render.balanced("體型變小，跑速多 20%；打比你大隻的英雄，傷害多 10%～30%", len, 26),
                         ["體型變小，跑速多 20%；", "打比你大隻的英雄，傷害多 10%～30%"])

    def test_a_line_break_written_in_the_text_is_kept(self):
        self.assertEqual(render.balanced("wasfun.lol\nPick screen: Wukong", len, 24), ["wasfun.lol", "Pick screen: Wukong"])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_a_long_pause_inside_a_voiced_line_is_shortened(self):
        with tempfile.TemporaryDirectory() as folder:
            raw = Path(folder) / "raw.wav"
            # half a second of silence, a tone, 1.2 s of silence, a tone, half a second of silence
            tone = "sine=frequency=440:duration=0.5"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", tone, "-f", "lavfi", "-i", tone, "-filter_complex",
                            "[0]adelay=500[a];[1]adelay=1200,apad=pad_dur=0.5[b];[a][b]concat=n=2:v=0:a=1", str(raw)], check=True)
            self.assertAlmostEqual(render.length(raw), 3.2, delta=0.1)
            spoken = render.length(render.tidy(raw, Path(folder) / "tidy.wav"))
        self.assertAlmostEqual(spoken, 0.5 + render.PAUSE + 0.5, delta=0.12)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_a_line_voiced_before_is_not_sent_to_the_voice_service_again(self):
        # the voice service refused most requests for 20 minutes (2026-11-21); a rerun keeps what it already got
        with tempfile.TemporaryDirectory() as folder:
            cache, original = Path(folder) / "cache", render.VOICE_CACHE
            render.VOICE_CACHE = cache
            real_run = subprocess.run

            def no_service(command, *args, **kwargs):
                if command[0] == "edge-tts":
                    raise AssertionError("asked the voice service for a cached line")
                return real_run(command, *args, **kwargs)
            try:
                cached = render.voice_cache_file("你好。", "zh-TW-YunJheNeural", "+15%")
                cached.parent.mkdir(parents=True)
                real_run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", str(cached)], check=True)
                self.assertNotEqual(cached, render.voice_cache_file("你好。", "zh-TW-HsiaoChenNeural", "+15%"))
                render.subprocess.run = no_service
                spoken = render.voice("你好。", "zh-TW-YunJheNeural", "+15%", Path(folder) / "line.wav")
            finally:
                render.subprocess.run, render.VOICE_CACHE = real_run, original
            self.assertAlmostEqual(render.length(spoken), 1.0, delta=0.1)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_a_kokoro_voice_runs_the_local_model_at_the_board_rate(self):
        # Jason picked from Kokoro samples for the English cut (2026-11-22); "kokoro:<voice>" runs it on the Mini
        with tempfile.TemporaryDirectory() as folder:
            original, real_run, seen = render.VOICE_CACHE, subprocess.run, []
            render.VOICE_CACHE = Path(folder) / "cache"

            def fake_model(command, *args, **kwargs):
                if command[0] == "uv":
                    seen.append(command)
                    return real_run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
                                     command[-1]], check=True)
                return real_run(command, *args, **kwargs)
            try:
                render.subprocess.run = fake_model
                spoken = render.voice("No ult.", "kokoro:am_puck", "+10%", Path(folder) / "line.wav")
            finally:
                render.subprocess.run, render.VOICE_CACHE = real_run, original
            self.assertEqual(len(seen), 1)
            self.assertEqual(seen[0][-5:-1], [str(render.KOKORO_SCRIPT), "am_puck", "1.1", "No ult."])
            self.assertAlmostEqual(render.length(spoken), 1.0, delta=0.1)

    def test_timed_shares_follow_length_and_fill_the_scene(self):
        out = render.timed(["一二", "三四五六"], 3.0)
        self.assertAlmostEqual(out[0][1], 1.0)
        self.assertAlmostEqual(out[-1][1], 3.0)

    def test_every_line_is_checked_including_cards_chips_and_end_card(self):
        board = {"scenes": [{"say": "a", "title": "b", "sub": "c", "badge": "g", "labels": ["l"], "chips": ["h"],
                             "cards": [{"name": "n", "image": "x.png"}], "card": {"name": "k", "text": "t", "image": "x.png"},
                             "banners": [{"at": 1.0, "text": "q"}], "graphic": {"image": "x.png", "text": "r"}}],
                 "end": {"say": "d", "title": "e", "line": "f"}}
        self.assertEqual(render.check_lines(board), ["a", "b", "c", "g", "l", "h", "n", "k", "t", "q", "r", "d", "e", "f"])

    def test_a_header_and_a_hook_card_are_checked_and_the_end_card_is_optional(self):
        board = {"header": ["當杰西拿到", "老練狙擊手"],
                 "scenes": [{"kind": "clip", "clip": "a.webm", "hook": {"image": "x.png", "name": "n", "text": "t", "claim": "c"}}]}
        self.assertEqual(render.check_lines(board), ["當杰西拿到", "老練狙擊手", "n", "t", "c"])

    def test_a_zoom_pushes_into_the_footage_from_its_moment_and_stays_inside_it(self):
        zoom = {"at": 2.0, "scale": 2.0, "focus": [0.5, 0.3]}
        self.assertEqual(render.zoom_box(1.9, zoom, 1000, 1000), (0, 0, 1000, 1000))
        self.assertEqual(render.zoom_box(9.0, zoom, 1000, 1000), (250, 50, 750, 550))
        left, top, right, bottom = render.zoom_box(2.15, zoom, 1000, 1000)  # halfway through the push
        self.assertTrue(0 < left < 250 and 500 < right - left < 1000)
        # a focus near the edge never shows anything outside the footage
        self.assertEqual(render.zoom_box(9.0, {"at": 0, "scale": 2.0, "focus": [0.0, 1.0]}, 1000, 1000), (0, 500, 500, 1000))

    def test_a_punch_bumps_into_the_footage_and_comes_back(self):
        # Jason 2026-11-24: the editing itself can be playful; a punch is a quick bump-in with a small shake on a kill
        punches = [{"at": 1.0, "scale": 1.3}]
        self.assertEqual(render.punch_box(0.9, punches, 1000, 1000), (0, 0, 1000, 1000))
        left, top, right, bottom = render.punch_box(1.08, punches, 1000, 1000)  # at the peak
        self.assertTrue(700 < right - left < 800 and 0 <= left and right <= 1000 and 0 <= top and bottom <= 1000)
        self.assertEqual(render.punch_box(1.6, punches, 1000, 1000), (0, 0, 1000, 1000))  # back to the whole frame

    def test_a_scene_transition_runs_only_at_its_start_and_only_when_asked(self):
        # Jason 2026-11-25: the switch between gameplay (A-roll) and the card/build overlays (B-roll) needs transitions
        self.assertIsNone(render.transition_progress({"kind": "clip"}, 0.0))  # old boards render unchanged
        self.assertEqual(render.transition_progress({"transition": "whip"}, 0.0), ("whip", 0.0))
        kind, k = render.transition_progress({"transition": {"kind": "zoom", "seconds": 0.4}}, 0.2)
        self.assertEqual((kind, round(k, 3)), ("zoom", 0.5))
        self.assertIsNone(render.transition_progress({"transition": "whip"}, render.TRANSITION_SECONDS))
        with self.assertRaises(SystemExit):
            render.transition_progress({"transition": "spin"}, 0.0)

    def test_a_transition_starts_on_the_last_frame_and_ends_on_the_new_one(self):
        from PIL import Image
        prev, new = Image.new("RGB", (40, 20), (255, 0, 0)), Image.new("RGB", (40, 20), (0, 0, 255))
        for kind in ("whip", "zoom", "flash"):
            self.assertEqual(render.transition_frame(prev, new, kind, 0.0).tobytes(), prev.tobytes(), kind)
            self.assertEqual(render.transition_frame(prev, new, kind, 1.0).tobytes(), new.tobytes(), kind)
        # a whip slides the old picture out to the left while the new one comes in from the right
        mid = render.transition_frame(prev, new, "whip", 0.5)
        self.assertGreater(mid.getpixel((2, 10))[0], mid.getpixel((2, 10))[2])
        self.assertGreater(mid.getpixel((37, 10))[2], mid.getpixel((37, 10))[0])
        # a flash dips to white halfway
        self.assertTrue(all(value > 200 for value in render.transition_frame(prev, new, "flash", 0.5).getpixel((20, 10))))

    def test_sound_effects_land_at_their_scene_time_in_the_film(self):
        # Jason 2026-11-21 docked v6 for having no sound effects or music
        scenes = [{"kind": "clip"}, {"kind": "clip", "sfx": [{"at": 0.6, "sound": "whoosh.wav", "volume": 0.8}]},
                  {"kind": "clip", "sfx": [{"sound": "hit.wav"}]}]
        self.assertEqual(render.sound_cues(scenes, [2.0, 3.0, 4.0]), [(2.6, "whoosh.wav", 0.8), (5.0, "hit.wav", 1.0)])

    def test_the_music_bed_dips_under_a_voice_and_where_a_scene_asks(self):
        scenes = [{"say": "當杰西拿到老練狙擊手"}, {}, {"bed": 0.3}]
        gains = render.bed_gains(scenes, [2.0, 3.0, 4.0], {"volume": 0.2, "under_voice": 0.5})
        self.assertEqual([(s, e) for s, e, _ in gains], [(0.0, 2.0), (2.0, 5.0), (5.0, 9.0)])
        self.assertEqual([round(g, 4) for _, _, g in gains], [0.1, 0.2, 0.06])
        expression = render.bed_expression(gains)
        # holds 0.1 until just before the first change, glides, then holds the later levels
        self.assertTrue(expression.startswith("if(lt(t,1.850),0.1000,if(lt(t,2.150),"))
        self.assertIn("0.2000", expression)
        self.assertTrue(expression.endswith("0.0600))))"))
        self.assertEqual(render.bed_expression([(0, 2, 0.2), (2, 5, 0.2)]), "0.2000")

    def test_the_music_bed_fades_out_at_the_end_unless_the_film_loops(self):
        # Jason 2026-11-27 asked for the Fiora cut as an endless loop and then for music: a fade would mark the seam
        self.assertEqual(render.bed_fade(30.0, {"file": "m.wav"}), ",afade=t=out:st=28.500:d=1.5")
        self.assertEqual(render.bed_fade(30.0, {"file": "m.wav", "fade_out": 3}), ",afade=t=out:st=27.000:d=3.0")
        self.assertEqual(render.bed_fade(30.0, {"file": "m.wav", "fade_out": 0}), "")

    def test_the_game_sound_dips_well_under_every_voice_line_and_glides_back(self):
        # Jason 2026-11-22 on the English EZ cut: "the audio is a disaster"; the game sat 7 dB under the voice
        # and stepped between levels at every scene edge
        scenes = [{"say": "Ezreal took Back To Basics."}, {"say": "In return…"}, {}, {"say": "Round three."}]
        gains = render.game_gains(scenes, [2.0, 3.0, 2.0, 4.0], {})
        self.assertEqual(gains, [(0.0, 2.0, render.GAME_UNDER_VOICE), (2.0, 5.0, render.GAME_UNDER_VOICE),
                                 (5.0, 7.0, 1.0), (7.0, 11.0, render.GAME_UNDER_VOICE)])
        self.assertLessEqual(render.GAME_UNDER_VOICE, 0.2)  # at least 14 dB under the voice
        self.assertEqual(render.game_gains(scenes[:1], [2.0], {"game_under_voice": 0.3}), [(0.0, 2.0, 0.3)])

    @unittest.skipUnless(importlib.util.find_spec("numpy"), "numpy is not installed")
    def test_our_own_music_loops_on_the_bar_and_comes_out_the_same_each_run(self):
        import numpy
        import shorts_sounds as sounds

        first = sounds.music(numpy.random.default_rng(1), bars=2)
        self.assertEqual(first.size, round(2 * 4 * 60 / 128 * sounds.RATE))  # 2 bars at 128 BPM
        self.assertTrue(numpy.array_equal(first, sounds.music(numpy.random.default_rng(1), bars=2)))
        self.assertLess(numpy.max(numpy.abs(first)), 1.0)

    def test_a_build_row_is_checked_like_every_other_line(self):
        # Jason 2026-11-21: weave the build in; item names are on screen, so they go through the ledger check
        board = {"scenes": [{"kind": "clip", "clip": "a.webm",
                             "build": {"title": "這場出裝", "items": [{"image": "a.png", "name": "終極魔劍"}, {"image": "b.png", "name": "傲慢"}]}}]}
        self.assertEqual(render.check_lines(board), ["這場出裝", "終極魔劍", "傲慢"])

    def test_game_sound_follows_the_picture_of_each_clip(self):
        # a scene with "from" restarts its clip there; one without it carries on where that clip stopped,
        # even after another clip played in between (the video decoder keeps one position per clip)
        scenes = [{"kind": "clip", "clip": "a", "from": 5.0}, {"kind": "clip", "clip": "a"}, {"kind": "cards"},
                  {"kind": "clip", "clip": "b"}, {"kind": "clip", "clip": "a"}, {"kind": "clip", "clip": "b", "from": 1.0}]
        self.assertEqual(render.audio_offsets(scenes, [2.0, 3.0, 1.0, 4.0, 1.5, 2.0]), [5.0, 7.0, None, 0.0, 10.0, 1.0])

    def test_an_illustration_pushes_in_slowly_over_its_scene(self):
        # the hook beat after the highlight is a still AI illustration; it moves so the cut never looks frozen
        self.assertEqual(render.art_zoom(0.0, 3.0), 1.0)
        self.assertAlmostEqual(render.art_zoom(3.0, 3.0), render.ART_ZOOM)
        self.assertLess(render.art_zoom(1.0, 3.0), render.art_zoom(2.0, 3.0))
        self.assertAlmostEqual(render.art_zoom(9.0, 3.0), render.ART_ZOOM)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe") and Path(CJK_FONT).exists()
                         and importlib.util.find_spec("PIL"), "needs ffmpeg, Pillow and a CJK font")
    def test_an_illustration_scene_fills_the_footage_box_and_says_it_is_ai(self):
        from PIL import Image

        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            Image.new("RGB", (64, 64), (20, 20, 20)).save(work / "bg.png")
            Image.new("RGB", (512, 768), (230, 30, 30)).save(work / "art.png")
            board = {"background": "bg.png", "scenes": [{"kind": "art", "image": "art.png", "title": "標題", "seconds": 1.5}],
                     "end": {"title": "完"}}
            out = work / "out.mp4"
            (work / "tmp").mkdir()
            render.render(board, out, Path(CJK_FONT), work / "tmp", work)
            still = work / "f.png"
            subprocess.run(["ffmpeg", "-v", "error", "-ss", "1.0", "-i", str(out), "-frames:v", "1", str(still)], check=True)
            frame = Image.open(still).convert("RGB")
            red, green, _ = frame.getpixel((540, 900))  # the middle of the footage box shows the illustration
            self.assertGreater(red, 180)
            self.assertLess(green, 80)
            # the AI tag sits on the illustration's upper-right corner (inside the Shorts player's safe area)
            corner = frame.crop((700, 312, 1000, 380))
            self.assertGreater(max(pixel[1] for pixel in corner.getdata()), 200)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe") and Path(CJK_FONT).exists()
                         and importlib.util.find_spec("PIL"), "needs ffmpeg, Pillow and a CJK font")
    def test_a_replay_screenshot_is_shown_whole_and_tagged_as_a_screenshot(self):
        from PIL import Image

        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            Image.new("RGB", (400, 200), (230, 30, 30)).save(work / "shot.png")
            board = {"header": ["一", "二"], "scenes": [{"kind": "still", "image": "shot.png", "seconds": 1.5}]}
            out = work / "out.mp4"
            (work / "tmp").mkdir()
            render.render(board, out, Path(CJK_FONT), work / "tmp", work)
            still = work / "f.png"
            subprocess.run(["ffmpeg", "-v", "error", "-ss", "1.0", "-i", str(out), "-frames:v", "1", str(still)], check=True)
            frame = Image.open(still).convert("RGB")
            red, green, _ = frame.getpixel((540, 954))  # the middle of the band shows the screenshot
            self.assertGreater(red, 180)
            self.assertLess(green, 80)
            # a 2:1 screenshot is fitted whole, not cropped to fill the band: black above it, both edges kept
            self.assertLess(max(frame.getpixel((540, 600))), 30)
            self.assertGreater(frame.getpixel((12, 954))[0], 180)
            # the 回放截圖 tag on the band's upper-right corner, never the AI tag
            corner = frame.crop((700, 542, 1000, 610))
            self.assertGreater(max(pixel[1] for pixel in corner.getdata()), 200)
        self.assertEqual(render.STILL_TAG, "回放截圖")

    @unittest.skipUnless(shutil.which("ffmpeg") and Path(CJK_FONT).exists() and importlib.util.find_spec("PIL"),
                         "needs ffmpeg, Pillow and a CJK font")
    def test_a_redrawn_offer_carries_its_source_tag(self):
        from PIL import Image

        def corner(tag):
            with tempfile.TemporaryDirectory() as folder:
                work = Path(folder)
                Image.new("RGB", (64, 64), (40, 90, 200)).save(work / "icon.png")
                cards = [{"image": "icon.png", "name": name} for name in ("甲", "乙", "丙")]
                scene = {"kind": "cards", "seconds": 1.5, "reveal": 1, "cards": cards}
                if tag:
                    scene["tag"] = tag
                out = work / "out.mp4"
                (work / "tmp").mkdir()
                render.render({"header": ["一", "二"], "scenes": [scene]}, out, Path(CJK_FONT), work / "tmp", work)
                still = work / "f.png"
                subprocess.run(["ffmpeg", "-v", "error", "-ss", "1.0", "-i", str(out), "-frames:v", "1", str(still)], check=True)
                return list(Image.open(still).convert("RGB").crop((760, 542, 1000, 590)).getdata())

        # the band's upper-right corner is empty without a tag and carries white text with one
        self.assertLess(max(max(pixel) for pixel in corner(None)), 60)
        self.assertGreater(max(min(pixel) for pixel in corner("依外掛紀錄重繪")), 200)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe") and Path(CJK_FONT).exists()
                         and importlib.util.find_spec("PIL"), "needs ffmpeg, Pillow and a CJK font")
    def test_a_header_board_plays_the_clip_sound_under_a_fixed_title(self):
        from PIL import Image

        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            Image.new("RGB", (64, 64), (40, 200, 40)).save(work / "icon.png")
            # five seconds of blue footage with a tone on its sound track
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=320x180:d=5:r=30", "-f", "lavfi",
                            "-i", "sine=frequency=440:duration=5", "-c:v", "libx264", "-c:a", "aac", "-shortest",
                            str(work / "clip.mp4")], check=True)
            board = {"header": ["當杰西拿到", "老練狙擊手"], "game_audio": True,
                     "scenes": [{"kind": "clip", "clip": "clip.mp4", "seconds": 0.8,
                                 "hook": {"image": "icon.png", "name": "老練狙擊手", "text": "說明", "claim": "一句"}},
                                {"kind": "clip", "clip": "clip.mp4", "seconds": 1.0, "sub": "字幕"},
                                {"kind": "clip", "clip": "clip.mp4", "seconds": 1.0,
                                 "build": {"title": "出裝", "at": 0.0, "items": [{"image": "icon.png", "name": "甲"}] * 6}}]}
            out = work / "out.mp4"
            (work / "tmp").mkdir()
            render.render(board, out, Path(CJK_FONT), work / "tmp", work)
            silence = subprocess.run(["ffmpeg", "-i", str(out), "-af", "silencedetect=n=-35dB:d=0.3", "-f", "null", "-"],
                                     capture_output=True, text=True).stderr
            self.assertNotIn("silence_start", silence)  # the clip's tone plays through both scenes
            still = work / "f.png"
            subprocess.run(["ffmpeg", "-v", "error", "-ss", "1.4", "-i", str(out), "-frames:v", "1", str(still)], check=True)
            frame = Image.open(still).convert("RGB")
            self.assertGreater(frame.getpixel((540, 600))[2], 150)  # footage in the band
            self.assertEqual(frame.getpixel((540, 1800)), (0, 0, 0))  # black under it, no background art
            title = frame.crop((0, 0, 1080, 380))
            self.assertGreater(max(r + g for r, g, b in title.getdata()), 400)  # the header is drawn
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "3.0", "-i", str(out), "-frames:v", "1", str(still)], check=True)
            row = Image.open(still).convert("RGB").crop((0, 384, 1080, 760))
            # the six green item icons sit over the top of the footage band
            self.assertGreater(sum(1 for r, g, b in row.getdata() if g > 150 and r < 120 and b < 120), 6 * 60 * 60)

    def test_an_opening_sticker_pops_in_and_stays(self):
        # owner 2026-11-22: an opening sticker beside the hook card (二等饼干's 比讚); it overshoots, then settles
        self.assertIsNone(render.sticker_look(0.1, at=0.2))
        scale, alpha = render.sticker_look(0.3, at=0.2)
        self.assertGreater(scale, 1.0)
        self.assertGreater(alpha, 0.5)
        self.assertEqual(render.sticker_look(0.8, at=0.2), (1.0, 1.0))
        self.assertEqual(render.sticker_look(30.0, at=0.2), (1.0, 1.0))

    @unittest.skipUnless(shutil.which("ffmpeg") and Path(CJK_FONT).exists() and importlib.util.find_spec("PIL"),
                         "needs ffmpeg, Pillow and a CJK font")
    def test_a_sticker_sits_on_the_hook_cards_upper_right_corner(self):
        from PIL import Image

        def corner(sticker):
            with tempfile.TemporaryDirectory() as folder:
                work = Path(folder)
                Image.new("RGB", (64, 64), (40, 90, 200)).save(work / "icon.png")
                Image.new("RGBA", (64, 64), (255, 0, 255, 255)).save(work / "sticker.png")
                subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=320x180:d=2:r=30",
                                "-c:v", "libx264", str(work / "clip.mp4")], check=True)
                scene = {"kind": "clip", "clip": "clip.mp4", "seconds": 1.2,
                         "hook": {"image": "icon.png", "name": "名", "text": "說明", "claim": "一句"}}
                if sticker:
                    scene["sticker"] = {"image": "sticker.png", "at": 0.1}
                out = work / "out.mp4"
                (work / "tmp").mkdir()
                render.render({"header": ["一", "二"], "scenes": [scene]}, out, Path(CJK_FONT), work / "tmp", work)
                still = work / "f.png"
                subprocess.run(["ffmpeg", "-v", "error", "-ss", "1.0", "-i", str(out), "-frames:v", "1", str(still)], check=True)
                box = Image.open(still).convert("RGB").crop((700, 384, 1080, 700))
                return sum(1 for r, g, b in box.getdata() if r > 200 and b > 200 and g < 80)

        self.assertEqual(corner(False), 0)
        self.assertGreater(corner(True), 150 * 150)  # a magenta sticker over the card's upper-right corner

    def test_a_conversion_graphic_eases_in_and_stays(self):
        # the reference short explains an effect with icon → arrow → result over the footage, staying while narrated
        self.assertIsNone(render.graphic_look(0.5, at=0.6))
        self.assertLess(render.graphic_look(0.7, at=0.6), 1.0)
        self.assertEqual(render.graphic_look(1.2, at=0.6), 1.0)
        self.assertEqual(render.graphic_look(30.0, at=0.6), 1.0)

    def test_a_row_of_four_cards_fits_the_width(self):
        for count in (3, 4):
            width, xs = render.card_row(count)
            self.assertEqual(len(xs), count)
            self.assertGreaterEqual(xs[0], 0)
            self.assertLessEqual(xs[-1] + width, render.W)
            self.assertTrue(all(b - a >= width for a, b in zip(xs, xs[1:])))
        self.assertEqual(render.card_row(2)[0], 310)  # two cards keep their size; three fit the safe width (2026-11-30)

    def test_a_card_name_fits_its_card(self):
        # 2026-11-28 EN cut: five cards in a row clipped "Blunt Force" and "Get Excited!" at both edges;
        # the first fix sized each card on its own and the row came out ragged (30 px next to 50 px)
        from PIL import ImageFont
        faces = [ImageFont.truetype(CJK_FONT, size) for size in render.CARD_NAME_SIZES]
        width = render.card_row(5)[0] - 20  # the margin card_image leaves
        for row in (["Blunt Force", "Get Excited!", "The Collector", "Axiom Arc", "Infinity Edge"],
                    ["Group Hug", "Twin Fire", "Bread and Cheese", "Infernal Conduit", "Blackfire Torch"],
                    ["Apex Inventor", "Heartsteel", "Unending Despair", "Spirit Visage", "Thornmail"]):
            face, wrapped = render.card_names(row, faces, width)
            for name, lines in zip(row, wrapped):
                self.assertEqual(" ".join(lines), name)  # breaks only between words
                self.assertTrue(all(face.getlength(line) <= width for line in lines), (name, lines))
                self.assertLessEqual(len(lines), 2)
        face, wrapped = render.card_names(["斷頭台", "超級大腦", "聚寶盆"], faces, render.card_row(3)[0] - 20)
        self.assertEqual((face, wrapped), (faces[0], [["斷頭台"], ["超級大腦"], ["聚寶盆"]]))  # three cards: unchanged

    def test_a_build_of_six_items_fits_the_width_and_clears_the_caption(self):
        self.assertEqual(render.icon_grid(2)[0], 300)  # a pair keeps the large icons
        for count in (1, 2, 3, 4, 6):
            side, slots = render.icon_grid(count)
            self.assertEqual(len(slots), count)
            for x, dy in slots:
                self.assertGreaterEqual(x, 0)
                self.assertLessEqual(x + side, render.W)
                self.assertLess(620 + dy + side + 45 + 30, 1330)  # label bottom stays above the headline caption

    def test_riot_card_text_keeps_the_games_colours_icons_and_breaks(self):
        # owner 2026-11-22: the cards should look identical to the game's; the text colours are Riot's stylesheet
        pieces = render.riot_markup("增加%i:scaleAP% <scaleAP>20魔攻</scaleAP>。<br>"
                                    "體型變大(增加<font color = '#8347ff'>適性之力</font>)<unknownTag>x</unknownTag>")
        self.assertEqual(pieces[0], ("text", "增加", render.RIOT_INK))
        self.assertEqual(pieces[1], ("icon", "scaleap"))
        self.assertIn(("text", "20魔攻", render.RIOT_STYLES["scaleap"]), pieces)
        self.assertIn(("br",), pieces)
        self.assertIn(("text", "適性之力", (0x83, 0x47, 0xFF)), pieces)
        self.assertEqual(pieces[-1], ("text", "x", render.RIOT_INK))  # a tag with no style keeps the plain colour

    def test_riot_card_colours_and_spacing_match_a_recorded_pick_screen(self):
        # game/ux/fonts.cdtb.bin.json stores colours as B,G,R; these strips are a real 1920x1080 pick screen
        from PIL import Image
        strips = ROOT / "overlay/corpus/card-layout"
        plain = Image.open(strips / "three-cards-e.png").convert("RGB")
        count, ink = max(c for c in plain.crop((298, 0, 540, 12)).getcolors(1 << 16) if sum(c[1]) > 600)  # text, not bg
        self.assertTrue(all(abs(a - b) <= 6 for a, b in zip(ink, render.RIOT_INK)), (ink, render.RIOT_INK))
        rows = [sum(plain.getpixel((x, y))[0] > 150 for x in range(270, 530)) for y in range(30)]
        bottoms = [y for y in range(29) if rows[y] > 2 and rows[y + 1] <= 2]
        self.assertEqual(bottoms[1] - bottoms[0], round(render.RIOT_LINE * 0.9))  # line pitch at 1080p (slot x 0.9)
        keyed = Image.open(strips / "three-cards-c.png").convert("RGB")
        for tag, box in (("keywordmajor", (1180, 0, 1240, 12)), ("shield", (352, 45, 390, 58))):
            seen = max(keyed.crop(box).getdata(), key=lambda p: max(p) - min(p))  # the most saturated pixel
            want = render.RIOT_STYLES[tag][:3]
            order = lambda c: sorted(range(3), key=lambda i: c[i])  # noqa: E731
            self.assertEqual(order(seen)[0], order(want)[0], (tag, seen, want))  # same darkest channel

    def test_riot_card_font_is_the_games_font_for_that_language(self):
        # the game draws ko_KR in Uttum Dotum and zh_CN in FZDaHei (game/ux/fonts.cdtb.bin.json); FZXHYSZK has no Hangul
        self.assertEqual(render.riot_font_kind("마나 없음, 상관없음"), "ko")
        self.assertEqual(render.riot_font_kind("沒有魔力也沒問題"), "cjk")
        self.assertEqual(render.riot_font_kind("没法力，没问题", "zh-CN"), "zh-CN")
        self.assertEqual(render.riot_font_kind("No Mana, No Problem", "zh-CN"), "latin")
        self.assertTrue(render.RIOT_FONTS["ko"].endswith("uttumdotum.ttf"))
        self.assertTrue(render.RIOT_FONTS["zh-CN"].endswith("fzdhtk.ttf"))

    def test_riot_armor_icon_uses_the_file_communitydragon_has(self):
        # 守護面紗 says %i:scaleAR%; CommunityDragon has statsicon/scalearmor.png, scalear.png is a 404
        self.assertEqual(render.riot_markup("%i:scaleAR%"), [("icon", "scalearmor")])

    def test_riot_card_text_wraps_like_the_game(self):
        measure = lambda text: 10 * len(text)  # noqa: E731
        lines = render.riot_wrap(render.riot_markup("增加最大生命，增加量為魔力的一半。"), measure, 12, 100)
        self.assertEqual(["".join(p[1] for p in line if p[0] == "text") for line in lines],
                         ["增加最大生命，增加量", "為魔力的一半。"])
        # a closing mark never starts a line
        lines = render.riot_wrap(render.riot_markup("一二三四五六七八九十。"), measure, 12, 100)
        self.assertEqual(["".join(p[1] for p in line) for line in lines], ["一二三四五六七八九十。"])
        lines = render.riot_wrap(render.riot_markup("Gain Ability Power now<br>ok"), measure, 12, 100)
        self.assertEqual(["".join(p[1] for p in line).strip() for line in lines], ["Gain", "Ability", "Power now", "ok"])

    def test_riot_card_rarity_and_layout_come_from_the_game(self):
        self.assertEqual(render.riot_card_files("prismatic"), (
            render.RIOT_CARD_FILES.format("bg"), render.RIOT_CARD_FILES.format("frame_prismatic"),
            render.RIOT_CARD_FILES.format("sheenglow_prismatic"), 0.75))
        self.assertIsNone(render.riot_card_files("silver")[2])  # silver cards have no sheen in the game's effect
        with self.assertRaises(ValueError):
            render.riot_card_files("bronze")
        width, xs = render.riot_row(3)
        self.assertEqual(len(xs), 3)
        self.assertGreaterEqual(xs[0], 0)
        self.assertLessEqual(xs[-1] + width, render.W)

    def test_wasfun_app_badges_use_the_overlays_tier_colours(self):
        # overlay/src/overlay/overlay.css .badge.g-splus … default (C)
        self.assertEqual(render.app_tier_look("S+")["ring"], ((255, 211, 107), (255, 70, 85), (138, 16, 32)))
        self.assertEqual(render.app_tier_look("C")["ink"], (156, 163, 175))
        with self.assertRaises(ValueError):
            render.app_tier_look("D")

    def test_card_faces_tags_and_the_app_note_are_checked(self):
        board = {"scenes": [{"kind": "cards", "tag": "t", "cards": [
            {"name": "n", "image": "x.png", "text": "y", "tags": ["一般"], "rarity": "silver"}],
            "app": {"tiers": ["S+"], "note": "z"}}]}
        self.assertEqual(render.check_lines(board), ["n", "y", "一般", "t", "z"])

    def test_a_kill_banner_pops_in_at_its_time_and_fades_out(self):
        # owner 2026-11-21: the replay hides the game's own 四殺/五殺 announcements, so the short draws its own
        self.assertIsNone(render.banner_look(0.9, at=1.0))
        scale, alpha = render.banner_look(1.0, at=1.0)
        self.assertGreater(scale, 1.2)
        settled, solid = render.banner_look(1.5, at=1.0)
        self.assertAlmostEqual(settled, 1.0)
        self.assertAlmostEqual(solid, 1.0)
        self.assertLess(render.banner_look(1.0 + render.BANNER_SECONDS - 0.05, at=1.0)[1], 0.5)
        self.assertIsNone(render.banner_look(1.0 + render.BANNER_SECONDS + 0.01, at=1.0))

    def test_screen_scene_holds_on_the_verdict_after_three_taps(self):
        taps, verdict, shortest = render.screen_timeline(3)
        self.assertEqual(len(taps), 3)
        self.assertTrue(all(b - a >= 0.8 for a, b in zip(taps, taps[1:])))
        self.assertGreater(verdict, taps[-1])
        self.assertAlmostEqual(shortest - verdict, render.VERDICT_HOLD)

    def test_ease_is_clamped(self):
        self.assertEqual((render.ease(-1), render.ease(0.5), render.ease(2)), (0.0, 0.5, 1.0))

    def test_checked_in_storyboards_pass_the_ledger(self):
        # Checked against the patch of the claims they cite, not the live one: a
        # new game patch makes every board stale for rendering (render.check
        # still refuses it), and must not fail the Update Data run that
        # publishes that patch (run 44196475261, 26.23, 2026-11-17).
        # Each board is checked against the newest patch among the claims it cites,
        # so a board written for a later patch does not make the older ones stale.
        claims = {claim["id"]: claim for claim in json.loads((ROOT / "data/shorts/ledger.json").read_text(encoding="utf-8"))}
        boards = sorted((ROOT / "data/shorts/boards").glob("*.json"))
        self.assertTrue(boards)
        for path in boards:
            with self.subTest(path.name):
                text = path.read_text(encoding="utf-8")
                cited = [claims[i]["patch"] for i in shorts_ledger.CITATION.findall(text) if i in claims]
                written_for = max(cited, key=lambda p: tuple(map(int, p.split("."))))
                self.assertEqual(render.check(json.loads(text), current=written_for), [])

    def test_gameplay_fills_the_width_and_most_of_the_height(self):
        # owner feedback 2026-11-20: a small framed clip left the lower third empty
        x, y, width, height = render.CLIP_BOX
        self.assertEqual((x, width), (0, render.W))
        self.assertGreaterEqual(height, 0.6 * render.H)
        self.assertLessEqual(y + height, render.H - 250)  # the bottom band stays clear of the Shorts title overlay

    @unittest.skipUnless(Path(CJK_FONT).exists(), "needs the CJK font")
    def test_graphic_text_wraps_instead_of_running_past_the_panel(self):
        from PIL import Image, ImageDraw, ImageFont
        faces = tuple(ImageFont.truetype(CJK_FONT, size) for size in (72, 50, 38))
        measure = ImageDraw.Draw(Image.new("RGB", (8, 8)))
        room = 476
        for text in ("Bloodmail: 2.5% bonus Health as AD", "狂霸血甲：額外生命 2.5% 變攻擊",
                     "Outer edge heals 18% Missing Health", "Damaged enemy dies within 3 s: stats grow"):
            face, lines = render.fit_lines(text, faces, measure, room)
            self.assertLessEqual(len(lines), 2, text)
            self.assertEqual("".join(lines).replace(" ", ""), text.replace(" ", ""), text)
            for line in lines:
                self.assertLessEqual(measure.textlength(line, font=face), room, text)
        self.assertEqual(render.fit_lines("Goliath", faces, measure, room)[1], ["Goliath"])
        with self.assertRaises(ValueError):
            render.fit_lines("word " * 60, faces, measure, room)
        side = render.icon_grid(3)[0]  # an item name under its icon stays within its own column
        face, lines = render.fit_lines("Lord Dominik's Regards", (faces[1], faces[2], faces[2]), measure, side + 60)
        self.assertTrue(all(measure.textlength(line, font=face) <= side + 60 for line in lines))

    def test_everything_drawn_stays_clear_of_the_shorts_player(self):
        # Jason 2026-11-30 (iPhone screenshot of a published Short): the title sat under the back/search buttons, the
        # watermark was cut off at the left edge and the caption ran into the share button
        top, right, rail_top, bottom = 265, 1032, 1030, 1530  # covered edges measured on that screenshot
        self.assertGreater(render.SAFE_TOP, top)
        self.assertGreaterEqual(render.SAFE_LEFT, 50 + 20)
        self.assertLess(render.SAFE_RIGHT, right)
        self.assertLess(render.RAIL_TOP, rail_top)
        self.assertLess(render.RAIL_LEFT, 905)
        self.assertLess(render.SAFE_BOTTOM, bottom)
        for box in (render.CLIP_BOX, render.BAND_BOX):
            self.assertLessEqual(box[1] + box[3], bottom)  # footage ends above the channel and description
        self.assertEqual(render.text_span(300, 900), (render.SAFE_LEFT, render.SAFE_RIGHT))
        self.assertEqual(render.text_span(900, 1100), (render.SAFE_LEFT, render.RAIL_LEFT))  # beside the like column
        for count in (1, 2, 3, 4, 5):
            for width, xs in (render.card_row(count), render.riot_row(count)):
                self.assertGreaterEqual(xs[0], render.SAFE_LEFT)
                self.assertLessEqual(xs[-1] + width, render.SAFE_RIGHT)
            side, slots = render.icon_grid(count)
            self.assertTrue(all(render.SAFE_LEFT <= x and x + side <= render.SAFE_RIGHT for x, _ in slots))

    def test_an_overlay_keeps_its_pixel_size_and_its_visible_part_stays_in_the_safe_area(self):
        # a Riot card drawn at true size (sona 2026-12-10: 774 x 1129 with glow, card body 582 wide) is placed as is
        from PIL import Image
        image = Image.new("RGBA", (774, 1129), (0, 0, 0, 0))
        image.paste((200, 150, 60, 255), (21, 20, 753, 1097))
        x, y = render.overlay_spot(image)
        self.assertEqual((x + 21, y + 20), (render.SAFE_LEFT, render.SAFE_TOP))
        self.assertLessEqual(y + 1097, render.SAFE_BOTTOM)
        self.assertLessEqual(x + 753, render.RAIL_LEFT)  # it reaches below RAIL_TOP, so it stays left of the like column
        with self.assertRaises(ValueError):
            render.overlay_spot(Image.new("RGBA", (900, 1300), (255, 255, 255, 255)))

    def test_a_board_is_stale_once_the_game_patch_moves_past_its_claims(self):
        board = json.loads(sorted((ROOT / "data/shorts/boards").glob("*.json"))[0].read_text(encoding="utf-8"))
        self.assertTrue(any("stale claim" in error for error in render.check(board, current="99.1")))


if __name__ == "__main__":
    unittest.main()
