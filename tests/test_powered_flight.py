import json
import math
import os
import unittest

import numpy as np

from astrodynamics import powered_flight as pf
from constants import MU_EARTH, STANDARD_GRAVITY
from generate_flight_profiles import build_flight_profiles

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_VACUUM_EARTH = pf.Body(MU_EARTH, pf.EARTH.radius, lambda _h: 0.0)


def _coast(_f):
    return pf.Control(0.0)


class TestAnalyticLimits(unittest.TestCase):
    def test_vacuum_free_fall_matches_energy(self):
        h = 1_000.0
        rec = pf._Recorder("fall", _VACUUM_EARTH, [pf.EARTH.radius + h, 0.0, 0.0, 0.0, 1.0])
        rec.fly(_coast, 300.0, 0.5, until=lambda f: f.altitude)
        r0, r1 = pf.EARTH.radius + h, pf.EARTH.radius
        expected = math.sqrt(2.0 * MU_EARTH * (1.0 / r1 - 1.0 / r0))
        self.assertAlmostEqual(rec.profile().speed[-1], expected, places=4)

    def test_vacuum_coast_conserves_energy(self):
        r = pf.EARTH.radius + 300e3
        rec = pf._Recorder("orbit", _VACUUM_EARTH, [r, 0.0, 50.0, 7_900.0, 1.0])
        energy = lambda y: 0.5 * (y[2] ** 2 + y[3] ** 2) - MU_EARTH / y[0]
        before = energy(rec.y)
        rec.fly(_coast, 300.0, 10.0, 3_000.0)
        self.assertLess(abs(energy(rec.y) / before - 1.0), 1e-8)

    def test_burn_obeys_the_rocket_equation(self):
        empty = pf.Body(1e-6, 1e6, lambda _h: 0.0)
        rec = pf._Recorder("burn", empty, [1e9, 0.0, 0.0, 0.0, 1_000.0])
        rec.fly(lambda _f: pf.Control(math.pi / 2, 10_000.0), 350.0, 1.0, 120.0)
        ideal = 350.0 * STANDARD_GRAVITY * math.log(1_000.0 / rec.y[4])
        self.assertAlmostEqual(rec.y[2], ideal, places=4)


class TestEarthAscent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = pf.earth_ascent()

    def test_reaches_circular_parking_orbit(self):
        circular = math.sqrt(MU_EARTH / (pf.EARTH.radius + 200e3))
        ground = pf.EARTH.surface_speed * (1.0 + 200e3 / pf.EARTH.radius)
        self.assertAlmostEqual(self.p.altitude[-1], 200e3, delta=100.0)
        self.assertAlmostEqual(self.p.speed[-1] + ground, circular, delta=1.0)
        self.assertAlmostEqual(math.degrees(self.p.path_angle[-1]), 0.0, delta=0.05)

    def test_loads_are_plausible(self):
        self.assertLessEqual(self.p.acceleration.max(), 3.6 * STANDARD_GRAVITY)
        self.assertTrue(20e3 < self.p.dynamic_pressure.max() < 40e3)

    def test_events_in_flight_order(self):
        self.assertEqual([name for _, name in self.p.events], ["Liftoff", "Max-Q", "Hot staging", "Orbit insertion"])

    def test_ship_keeps_propellant_margin(self):
        self.assertGreater(self.p.mass[-1], pf.SHIP_DRY + pf.ASCENT_PAYLOAD)


class TestLandings(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lunar = pf.lunar_descent()
        cls.direct = pf.mars_landing(5_520.0, -11.5)
        cls.orbital = pf.mars_landing(3_560.0, -2.5)
        cls.all = (cls.lunar, cls.direct, cls.orbital)

    def test_soft_upright_touchdown(self):
        for p in self.all:
            self.assertAlmostEqual(p.speed[-1], pf.TOUCHDOWN_SPEED, delta=0.2)
            self.assertAlmostEqual(p.altitude[-1], 0.0, delta=0.05)
            self.assertAlmostEqual(math.degrees(p.pitch[-1]), 90.0, delta=1.5)
            self.assertGreater(p.altitude.min(), 0.0)

    def test_attitude_is_continuous(self):
        for p in (*self.all, pf.earth_ascent()):
            self.assertLess(np.degrees(np.abs(np.diff(p.pitch) / np.diff(p.t))).max(), 35.0, p.name)

    def test_time_and_mass_are_monotonic(self):
        for p in self.all:
            self.assertTrue(np.all(np.diff(p.t) > 0.0))
            self.assertTrue(np.all(np.diff(p.mass) <= 1e-6))
            self.assertGreater(p.mass[-1], pf.SHIP_DRY)

    def test_mars_loads_and_burn_are_plausible(self):
        for p in (self.direct, self.orbital):
            self.assertLess(p.acceleration.max(), 5.0 * STANDARD_GRAVITY)
            self.assertLess(p.dynamic_pressure.max(), 20e3)
            self.assertTrue(30.0 < p.t[-1] - p.event_time("Flip & landing burn") < 80.0)
            self.assertLessEqual(p.throttle.max(), 1.0)

    def test_atmosphere_sheds_most_of_the_entry_speed(self):
        k = np.searchsorted(self.direct.t, self.direct.event_time("Flip & landing burn"))
        self.assertGreater(1.0 - (self.direct.speed[k] / self.direct.speed[0]) ** 2, 0.98)


class TestGeneratedProfiles(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(_ROOT, "flight_profiles.js"), encoding="utf-8") as fh:
            cls.data = json.loads(fh.read().split("const FLIGHT_PROFILES = ", 1)[1].rstrip().rstrip(";"))

    def test_committed_js_matches_the_solver(self):
        fresh = build_flight_profiles()
        self.assertEqual(fresh.keys(), self.data.keys())
        self.assertEqual(fresh.pop("assumptions"), self.data["assumptions"])
        for name, profile in fresh.items():
            stored = self.data[name]
            self.assertEqual([label for _, label in profile["events"]], [label for _, label in stored["events"]])
            for key in profile.keys() - {"events"}:
                self.assertEqual(len(profile[key]), len(stored[key]))
                np.testing.assert_allclose(profile[key], stored[key], atol=0.05, rtol=1e-4, err_msg=f"{name}.{key}")

    def test_events_are_in_time_order(self):
        for name, profile in self.data.items():
            if name != "assumptions":
                times = [t for t, _ in profile["events"]]
                self.assertEqual(times, sorted(times), name)

    def test_columns_have_equal_length(self):
        for name, profile in self.data.items():
            if name != "assumptions":
                self.assertEqual(len({len(v) for k, v in profile.items() if k != "events"}), 1, name)


if __name__ == "__main__":
    unittest.main()
