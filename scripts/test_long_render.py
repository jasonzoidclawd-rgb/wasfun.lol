import unittest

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
        self.assertTrue(x.startswith("min(max(") and x.endswith(f"iw-{lr.W})"))
        self.assertTrue(y.endswith(f"ih-{lr.H})"))

    def test_every_line_a_viewer_reads_goes_through_the_ledger_check(self):
        board = {"scenes": [
            {"kind": "title", "title": "A", "sub": "B"},
            {"kind": "clip", "say": "C", "panel": {"title": "D", "items": [{"name": "E", "text": "F"}]}},
        ]}
        self.assertEqual(lr.check_lines(board), ["B", "A", "C", "D", "E", "F"])


if __name__ == "__main__":
    unittest.main()
