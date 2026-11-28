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

    def test_a_moved_scan_camera_puts_the_ground_point_at_screen_centre(self):
        to_ground = rf.np.linalg.inv(rf.np.array([[0.08, 0.01, 950.0], [0.0, -0.07, 800.0], [0.0, 0.00001, 1.0]]))
        ox, oz = rf.centre_origin(to_ground, (2500.0, 2600.0))
        gx, gz = rf.apply_h(to_ground, *rf.CENTRE)
        self.assertAlmostEqual(gx + ox, 2500.0, delta=0.01)
        self.assertAlmostEqual(gz + oz, 2600.0, delta=0.01)

    def test_window_fights_are_the_champions_own_kills_deaths_and_assists(self):
        ev = lambda ms, k, v, a, x: {"type": "CHAMPION_KILL", "timestamp": ms, "killerId": k, "victimId": v,
                                     "assistingParticipantIds": a, "position": {"x": x, "y": x}}
        timeline = {"frames": [{"events": [ev(9000, 3, 7, [], 100), ev(12000, 6, 3, [], 200), ev(13000, 1, 8, [3], 300),
                                           ev(14000, 1, 8, [], 900), ev(40000, 3, 8, [], 999)]}]}
        self.assertEqual(rf.fight_points(timeline, 3, 10.0, 20.0), [(200.0, 200.0), (300.0, 300.0)])

    def test_the_flight_keeps_height_rotation_and_offset(self):
        body = rf.flight([5.0, 5.1], [1000.0, 1010.0], [2000.0, 2000.0], offset=(0.0, -1130.0),
                         rotation={"x": 0.0, "y": 56.0, "z": 0.0})
        self.assertEqual([k["time"] for k in body["cameraPosition"]], [5.0, 5.1])
        self.assertEqual(body["cameraPosition"][1]["value"], {"x": 1010.0, "y": rf.CAM_Y, "z": 870.0})
        self.assertEqual(body["fieldOfView"][0]["value"], rf.FOV)
        self.assertEqual(body["cameraRotation"][-1]["value"]["y"], 56.0)


if __name__ == "__main__":
    unittest.main()
