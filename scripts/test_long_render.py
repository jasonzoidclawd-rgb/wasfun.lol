import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import long_render as lr


class LongRenderTest(unittest.TestCase):
    def test_a_voiced_scene_lasts_its_line_unless_seconds_is_longer(self):
        self.assertEqual(lr.scene_length({"seconds": 2}, 4.0), 4.35)
        self.assertEqual(lr.scene_length({"seconds": 6}, 4.0), 6.0)
        self.assertEqual(lr.scene_length({"seconds": 3}, None), 3.0)

    def test_the_zoom_starts_on_the_whole_frame_and_stays_inside_it(self):
        self.assertIsNone(lr.zoom_expr(None))
        z, x, y = lr.zoom_expr({"at": 1.5, "scale": 3.0, "focus": [0.5, 0.219]})
        self.assertIn("(t-1.500)/0.3", z)
        self.assertTrue(x.startswith("min(max("))

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_the_zoom_lands_on_its_focus_in_a_real_render(self):
        # 2026-11-28: crop read the frame size from before the push in, so every zoom showed the top-left
        # corner and the kill banner (focus x 0.5) sat cut off at the right edge.
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "f.png"
            box = f"drawbox=x={int(0.5 * lr.W) - 40}:y={int(0.219 * lr.H) - 40}:w=80:h=80:c=white:t=fill"
            graph = f"[0:v]{box}[v0];" + lr.zoom_graph({"at": 0.2, "scale": 2.0, "focus": [0.5, 0.219]}, "v0", "vz")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color=black:s={lr.W}x{lr.H}:r=30:d=1",
                            "-filter_complex", graph, "-map", "[vz]", "-ss", "0.8", "-frames:v", "1", str(out)], check=True)
            from PIL import Image
            picture = Image.open(out).convert("L")
            xs = [x for x in range(picture.width) if picture.getpixel((x, int(0.219 * 2 * lr.H))) > 200]
            self.assertEqual(picture.size, (lr.W, lr.H))
            self.assertTrue(xs, "the focus square is not in the frame")
            self.assertLess(abs((xs[0] + xs[-1]) / 2 - lr.W / 2), 20)

    def test_a_voiced_scene_is_captioned_with_its_line_unless_it_has_its_own_sub(self):
        # Jason 2026-11-28: the long cut needs subtitles; only titles carried text before
        self.assertEqual(lr.caption_text({"kind": "clip", "say": "A"}), "A")
        # the first try paged the raw line and put "[[c:g1-talon-kills-qua" on screen (2026-11-28)
        self.assertEqual(lr.caption_text({"kind": "clip", "say": "塔隆 *四連殺* [[c:g1-x]]。"}), "塔隆 四連殺。")
        self.assertEqual(lr.caption_text({"kind": "clip", "say": "A", "sub": "B"}), "B")
        self.assertIsNone(lr.caption_text({"kind": "clip"}))
        self.assertIsNone(lr.caption_text({"kind": "title", "title": "T", "sub": "B", "say": "A"}))  # the title card shows it

    def test_sound_effects_land_at_their_time_in_the_scene_sound(self):
        filters, labels = lr.sfx_filters([{"at": 1.2, "sound": "a.wav", "volume": 0.5}, {"sound": "b.wav"}], 3)
        self.assertEqual(filters[0], "[3:a]aresample=48000,volume=0.500,adelay=1200:all=1[x0]")
        self.assertEqual(filters[1], "[4:a]aresample=48000,volume=1.000,adelay=0:all=1[x1]")
        self.assertEqual(labels, ["x0", "x1"])
        self.assertEqual(lr.mix_filter(["ga", "va", "x0"]), "[ga][va][x0]amix=inputs=3:normalize=0:duration=first[a]")
        self.assertEqual(lr.mix_filter(["ga"]), "[ga]anull[a]")

    def test_the_voice_bed_and_game_balance_matches_the_shorts(self):
        # 2026-11-28: the long cut boosted the voice 6 dB over the Shorts' mix, so after loudness
        # normalisation its music bed sat 6 dB lower; Jason asked for music on the long cut only
        self.assertEqual(lr.VOICE_DB, 0)
        self.assertAlmostEqual(10 ** (lr.UNDER_VOICE_DB / 20), lr.sr.GAME_UNDER_VOICE, delta=0.01)

    def test_panel_text_wraps_between_characters_but_keeps_numbers_whole(self):
        lines = lr.panel_lines("900 生命、100% 基礎生命回復；每有1000最大生命，體型變大3%。", len, 9)
        self.assertEqual("".join(lines), "900 生命、100% 基礎生命回復；每有1000最大生命，體型變大3%。")
        self.assertIn("100% 基礎生命", lines[1])  # the stat line no longer breaks at its spaces
        for line in lines:
            self.assertNotIn(line[0], lr.sr.CLOSERS + " ")
        self.assertTrue(any("1000" in line for line in lines))

    def test_an_overlay_is_drawn_at_its_own_pixel_size_where_the_board_puts_it(self):
        # true size at 1920x1080 is the game's own 1080p size: the card image is never scaled
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            card = Image.new("RGBA", (484, 706), (0, 0, 0, 0))
            card.paste((200, 150, 60, 255), (10, 10, 474, 696))
            card.save(Path(tmp) / "card.png")
            out = lr.overlay_image({"image": "card.png", "x": 120, "y": 60}, Path(tmp), Path(tmp), Path(tmp) / "o.png")
            frame = Image.open(out)
            self.assertEqual(frame.size, (lr.W, lr.H))
            self.assertEqual(frame.getbbox(), (130, 70, 594, 756))
            with self.assertRaises(ValueError):
                lr.overlay_image({"image": "card.png", "x": 1500, "y": 60}, Path(tmp), Path(tmp), Path(tmp) / "p.png")

    def test_a_panel_too_tall_for_the_frame_is_refused(self):
        font = Path("/System/Library/Fonts/STHeiti Medium.ttc")
        if not font.exists():
            self.skipTest("no CJK font")
        long = {"name": "X", "text": "很長的道具說明文字。" * 30}
        with self.assertRaises(ValueError):
            lr.panel_height({"title": "T", "items": [long, long]}, font)
        self.assertLess(lr.panel_height({"title": "T", "items": [{"name": "X", "text": "短"}]}, font), lr.PANEL_ROOM)

    def test_every_line_a_viewer_reads_goes_through_the_ledger_check(self):
        board = {"scenes": [
            {"kind": "title", "title": "A", "sub": "B"},
            {"kind": "clip", "say": "C", "panel": {"title": "D", "items": [{"name": "E", "text": "F"}]}},
        ]}
        self.assertEqual(lr.check_lines(board), ["B", "A", "C", "D", "E", "F"])

    def test_the_music_bed_dips_under_each_voice_line_and_fades_at_the_end(self):
        board = {"music": {"file": "m.wav", "volume": 0.3, "under_voice": 0.5},
                 "scenes": [{"say": "A"}, {}]}
        graph = lr.music_filter(board, [4.0, 6.0])
        self.assertIn("atrim=0:10.000", graph)
        self.assertIn("0.150", graph)  # 0.3 x 0.5 under the voice line
        self.assertIn("afade=t=out:st=8.500", graph)
        self.assertTrue(graph.endswith("[a]"))


if __name__ == "__main__":
    unittest.main()
