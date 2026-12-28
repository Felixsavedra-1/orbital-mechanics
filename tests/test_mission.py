import datetime
import json
import math
import pathlib
import unittest

import numpy as np

from astrodynamics.ephemeris import (
    datetime_to_jd,
    jd_to_datetime,
    J2000_JD,
    planet_state,
)
from astrodynamics.lambert import solve_lambert
from astrodynamics.mission_design import hyperbolic_burn
from astrodynamics.porkchop import best_transfer, solve_transfer
from astrodynamics.state import OrbitalElements, elements_to_state, propagate_kepler
from constants import AU, EARTH_RADIUS, MU_EARTH
from generate_mission_arc import build_mission_arc
from report import SECTION_ORDER, VALID_SECTIONS, collect_records, render_report

_ROOT = pathlib.Path(__file__).parent.parent
_UTC = datetime.timezone.utc

_MU_EARTH_CURTIS = 398600e9  # km^3/s^2 -> SI, the textbook value


class TestLambertTextbook(unittest.TestCase):
    def test_curtis_example_5_2(self):
        # Curtis, Orbital Mechanics for Engineering Students, Example 5.2.
        r1 = np.array([5000.0, 10000.0, 2100.0]) * 1000.0
        r2 = np.array([-14600.0, 2500.0, 7000.0]) * 1000.0
        v1, v2 = solve_lambert(r1, r2, 3600.0, _MU_EARTH_CURTIS, prograde=True)

        v1_expected = np.array([-5.9925, 1.9254, 3.2456]) * 1000.0
        v2_expected = np.array([-3.3125, -4.1966, -0.38529]) * 1000.0
        np.testing.assert_allclose(v1, v1_expected, rtol=0, atol=1.0)
        np.testing.assert_allclose(v2, v2_expected, rtol=0, atol=1.0)

    def test_recovers_propagated_orbits(self):
        rng = np.random.default_rng(7)
        mu = _MU_EARTH_CURTIS
        for _ in range(500):
            start = OrbitalElements(a=rng.uniform(7e6, 4e7), e=rng.uniform(0.0, 0.7), i=rng.uniform(0.0, 1.4),
                                    raan=rng.uniform(0.0, 6.0), argp=rng.uniform(0.0, 6.0), nu=rng.uniform(0.0, 6.0))
            tof = rng.uniform(0.05, 0.95) * 2.0 * math.pi * math.sqrt(start.a**3 / mu)
            end = propagate_kepler(start, tof, mu)
            if abs(math.sin(end.nu - start.nu)) < 0.02:
                continue
            s1, s2 = elements_to_state(start, mu), elements_to_state(end, mu)
            v1, v2 = solve_lambert(s1.r, s2.r, tof, mu)
            np.testing.assert_allclose(v1, s1.v, atol=0.1)
            np.testing.assert_allclose(v2, s2.v, atol=0.1)

    def test_rejects_unresolvably_fast_transfer(self):
        with self.assertRaises(ValueError):
            solve_lambert([7000e3, 0.0, 0.0], [-5000e3, -6000e3, 0.0], 1e-3, _MU_EARTH_CURTIS)

    def test_singular_geometry_raises(self):
        r1 = np.array([7000e3, 0.0, 0.0])
        with self.assertRaises(ValueError):
            solve_lambert(r1, -r1, 2000.0, _MU_EARTH_CURTIS)

    def test_rejects_bad_tof(self):
        r1 = np.array([7000e3, 0.0, 0.0])
        r2 = np.array([0.0, 8000e3, 0.0])
        with self.assertRaises(ValueError):
            solve_lambert(r1, r2, 0.0, _MU_EARTH_CURTIS)


class TestEphemeris(unittest.TestCase):
    def test_julian_date_j2000(self):
        self.assertAlmostEqual(
            datetime_to_jd(datetime.datetime(2000, 1, 1, 12, 0, 0)), J2000_JD, places=6
        )

    def test_jd_datetime_round_trip(self):
        for dt in (
            datetime.datetime(2020, 7, 30, 11, 50, tzinfo=_UTC),
            datetime.datetime(1999, 12, 31, 23, 59, tzinfo=_UTC),
            datetime.datetime(2035, 6, 15, 6, 0, tzinfo=_UTC),
        ):
            recovered = jd_to_datetime(datetime_to_jd(dt))
            self.assertLess(abs((recovered - dt).total_seconds()), 2.0)

    def test_julian_date_respects_time_zones(self):
        eastern = datetime.timezone(datetime.timedelta(hours=-5))
        self.assertAlmostEqual(datetime_to_jd(datetime.datetime(2000, 1, 1, 7, tzinfo=eastern)), J2000_JD, places=6)

    def test_earth_heliocentric_distance(self):
        for year in range(2000, 2031, 3):
            jd = datetime_to_jd(datetime.datetime(year, 4, 1))
            r_au = planet_state("Earth", jd).r_mag / AU
            self.assertTrue(0.98 < r_au < 1.02, f"Earth r = {r_au} AU in {year}")

    def test_earth_near_perihelion_at_j2000(self):
        r_au = planet_state("Earth", J2000_JD).r_mag / AU
        self.assertAlmostEqual(r_au, 0.9833, delta=0.001)

    def test_earth_orbital_speed(self):
        v_km_s = planet_state("Earth", J2000_JD).v_mag / 1000.0
        self.assertAlmostEqual(v_km_s, 29.8, delta=0.5)

    def test_mars_heliocentric_distance(self):
        for year in range(2000, 2031, 2):
            jd = datetime_to_jd(datetime.datetime(year, 1, 1))
            r_au = planet_state("Mars", jd).r_mag / AU
            self.assertTrue(1.35 < r_au < 1.70, f"Mars r = {r_au} AU in {year}")


class TestPorkchop(unittest.TestCase):
    def test_earth_mars_window_is_physical(self):
        start = datetime_to_jd(datetime.datetime(2024, 1, 1))
        departure_jds = [start + 15.0 * k for k in range(75)]
        tof_grid = [120.0 + 15.0 * k for k in range(17)]
        best = best_transfer("Earth", "Mars", departure_jds, tof_grid)

        self.assertTrue(7.0 < best.c3_km2_s2 < 25.0, f"C3 = {best.c3_km2_s2}")
        self.assertTrue(2.5 < best.v_inf_depart_km_s < 5.0, f"v_inf_dep = {best.v_inf_depart_km_s}")
        self.assertTrue(2.0 < best.v_inf_arrive_km_s < 4.0, f"v_inf_arr = {best.v_inf_arrive_km_s}")
        self.assertTrue(120.0 <= best.tof_days <= 360.0)

    def test_accepts_generators(self):
        jds, tofs = [2461341.5, 2461351.5], [300.0, 310.0]
        self.assertEqual(best_transfer("Earth", "Mars", iter(jds), iter(tofs)), best_transfer("Earth", "Mars", jds, tofs))

    def test_unknown_planet_is_named(self):
        with self.assertRaisesRegex(ValueError, "Vulcan"):
            best_transfer("Earth", "Vulcan", [J2000_JD], [200.0])

    def test_solve_transfer_rejects_bad_tof(self):
        with self.assertRaises(ValueError):
            solve_transfer("Earth", "Mars", J2000_JD, -5.0)


class TestMissionReportSection(unittest.TestCase):
    def test_section_is_valid_but_excluded_from_all(self):
        self.assertIn("mission", VALID_SECTIONS)
        self.assertNotIn("mission", SECTION_ORDER)

    def test_collect_records_count_and_physicality(self):
        records = collect_records("mission")
        self.assertEqual(len(records), 10)
        by_label = {r.label: r for r in records}
        self.assertTrue(7.0 < by_label["Departure C3"].value_num < 25.0)
        self.assertTrue(3.0 < by_label["Injection delta-v"].value_num < 5.0)
        self.assertTrue(1.0 < by_label["Capture delta-v"].value_num < 4.0)

    def test_renders_in_all_formats(self):
        self.assertIn("Departure C3", render_report("mission", "text"))
        payload = json.loads(render_report("mission", "json"))
        self.assertFalse(any("Circular" in a for a in payload["assumptions"]))
        self.assertEqual(render_report("mission", "csv").count("\n"), 10)


class TestMissionDeltaV(unittest.TestCase):
    def test_leo_injection(self):
        # Curtis Earth-Mars departure: v_inf 2.943 km/s from a 300 km orbit needs about 3.6 km/s.
        self.assertAlmostEqual(hyperbolic_burn(2943.0, MU_EARTH, EARTH_RADIUS + 300e3), 3590.0, delta=20.0)

    def test_zero_excess_speed_is_escape(self):
        self.assertAlmostEqual(hyperbolic_burn(0.0, 1.0, 1.0), math.sqrt(2.0) - 1.0, places=12)


class TestGeneratedArc(unittest.TestCase):
    def test_committed_js_matches_the_solver(self):
        text = (_ROOT / "mission_arc.js").read_text(encoding="utf-8")
        self.assertEqual(json.loads(text.split("const MISSION_ARC = ", 1)[1].rstrip().rstrip(";")), build_mission_arc())


if __name__ == "__main__":
    unittest.main()
