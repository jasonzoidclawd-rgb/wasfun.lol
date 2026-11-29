import importlib.util
import unittest

HAS_NUMPY = importlib.util.find_spec("numpy") is not None
if HAS_NUMPY:
    import replay_follow as rf


@unittest.skipUnless(HAS_NUMPY, "numpy is not installed")
class ReplayFollowTest(unittest.TestCase):
    def test_a_fitted_homography_maps_screen_points_back_to_the_ground(self):
        true = rf.np.array([[0.08, 0.01, 950.0], [0.0, -0.07, 800.0], [0.0, 0.00001, 1.0]])
        ground = [(x, z) for x in (-3000, -500, 1200, 4000) for z in (-2000, 300, 2500)]
        screen = [rf.apply_h(true, x, z) for x, z in ground]
        back = rf.np.linalg.inv(rf.fit_h(ground, screen))
        for (x, z), (u, v) in zip(ground, screen):
            bx, bz = rf.apply_h(back, u, v)
            self.assertAlmostEqual(bx, x, delta=0.5)
            self.assertAlmostEqual(bz, z, delta=0.5)

    def test_the_track_fills_gaps_and_smooths_on_a_tenth_second_grid(self):
        identity = rf.np.eye(3)
        rows = [(10.0, (100.0, 0.0)), (10.5, None), (11.0, (200.0, 0.0))] + [(t, (200.0, 0.0)) for t in (11.4, 11.7, 12.0)]
        grid, xs, zs, seen = rf.smooth_track(rows, identity, (0.0, 0.0), 10.0, 12.0, window=0)
        self.assertEqual(len(grid), 21)
        self.assertAlmostEqual(xs[5], 150.0)  # 10.5 s: between the two sightings
        self.assertAlmostEqual(seen, 5 / 6)
        _, smooth, _, _ = rf.smooth_track(rows, identity, (0.0, 0.0), 10.0, 12.0, window=3)
        self.assertLess(smooth[10], 200.0)  # the corner at 11 s is rounded off

    def test_too_few_sightings_is_a_gap_not_a_guess(self):
        with self.assertRaises(SystemExit):
            rf.smooth_track([(1.0, None)] * 10, rf.np.eye(3), (0.0, 0.0), 1.0, 2.0)

    def test_the_flight_keeps_height_rotation_and_offset(self):
        body = rf.flight([5.0, 5.1], [1000.0, 1010.0], [2000.0, 2000.0], offset=(0.0, -1130.0),
                         rotation={"x": 0.0, "y": 56.0, "z": 0.0})
        self.assertEqual([k["time"] for k in body["cameraPosition"]], [5.0, 5.1])
        self.assertEqual(body["cameraPosition"][1]["value"], {"x": 1010.0, "y": rf.CAM_Y, "z": 870.0})
        self.assertEqual(body["fieldOfView"][0]["value"], rf.FOV)
        self.assertEqual(body["cameraRotation"][-1]["value"]["y"], 56.0)

    def test_a_scan_is_turned_into_ground_points_for_its_own_camera_position(self):
        rows = [(1.0, (10.0, 20.0)), (1.5, None), (2.0, rf.DEAD)]
        self.assertEqual(rf.to_ground_rows(rows, rf.np.eye(3), (1000.0, 2000.0)),
                         [(1.0, (1010.0, 2020.0)), (1.5, None), (2.0, rf.DEAD)])

    def test_a_stretch_out_of_view_points_at_the_nearest_sighting(self):
        unseen = [(t / 2, None) for t in range(0, 20)]  # 0 to 9.5 s: below the frame
        seen = [(10.0 + t / 2, (100.0 + t, 50.0)) for t in range(0, 20)]
        self.assertEqual(rf.gap_edge(unseen + seen), (100.0, 50.0))
        self.assertEqual(rf.gap_edge(seen + [(20.0 + t / 2, None) for t in range(0, 20)]), (119.0, 50.0))

    def test_a_dead_champion_or_a_blink_is_not_a_gap_to_chase(self):
        seen = [(t / 2, (5.0, 5.0)) for t in range(0, 20)]
        dead = [(10.0 + t / 2, rf.DEAD) for t in range(0, 40)]
        blink = [(30.0 + t / 2, None) for t in range(0, 4)]  # 2 s unseen: Vayne's Tumble, a bush
        self.assertIsNone(rf.gap_edge(seen + dead + blink))
        self.assertIsNone(rf.gap_edge([(1.0, None)] * 30))  # never seen: nothing to aim at

    def test_a_second_scan_fills_what_the_first_could_not_see(self):
        first = [(t / 2, None) for t in range(0, 20)] + [(10.0, (1.0, 1.0))]
        second = [(t / 2, (2.0, 2.0)) for t in range(0, 20)]
        self.assertIsNone(rf.gap_edge(sorted(first + second, key=lambda r: r[0])))

    def test_the_replay_opens_in_the_locale_asked_for(self):
        from pathlib import Path
        from unittest import mock

        with mock.patch.object(rf.subprocess, "Popen") as popen, \
                mock.patch.object(rf.rc, "rofl_for", return_value=Path("/r/TW2-1.rofl")), \
                mock.patch.object(rf.rc, "wait_for", return_value=True), \
                mock.patch.object(rf.time, "sleep"):
            rf.launch("1", "en_US")
            rf.launch("1")
        self.assertIn("-Locale=en_US", popen.call_args_list[0].args[0])
        self.assertIn("-Locale=zh_TW", popen.call_args_list[1].args[0])


    def test_a_slow_answer_is_asked_again_not_treated_as_a_dead_replay(self):
        import socket
        from unittest import mock

        answer = mock.Mock(read=mock.Mock(return_value=b'{"time": 5}'))
        with mock.patch.object(rf.urllib.request, "urlopen", side_effect=[socket.timeout(), socket.timeout(), answer]) as urlopen, \
                mock.patch.object(rf.time, "sleep"):
            self.assertEqual(rf.call("/replay/playback"), {"time": 5})
        self.assertEqual(urlopen.call_count, 3)
        with mock.patch.object(rf.urllib.request, "urlopen", side_effect=socket.timeout()), \
                mock.patch.object(rf.time, "sleep"):
            with self.assertRaises(socket.timeout):  # still silent after every try: a real stop
                rf.call("/replay/playback")


if __name__ == "__main__":
    unittest.main()
