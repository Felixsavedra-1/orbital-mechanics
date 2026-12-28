import math
import unittest

from calculations import (
    calculate_escape_velocity,
    calculate_hohmann_delta_v,
    calculate_orbital_period,
    calculate_orbital_velocity,
    calculate_vis_viva_velocity,
    meters_to_km,
)
from constants import EARTH_MASS, EARTH_RADIUS, G, SUN_MASS
from data import EARTH_ORBITAL_RADIUS, MARS_ORBITAL_RADIUS, MOON_ORBITAL_RADIUS


class TestOrbitalVelocity(unittest.TestCase):
    def test_earth_around_sun(self):
        # NASA Earth fact sheet: 29.78 km/s
        velocity_km = calculate_orbital_velocity(EARTH_ORBITAL_RADIUS, SUN_MASS)
        self.assertAlmostEqual(velocity_km, 29.78, places=2)

    def test_moon_around_earth(self):
        # ~1.022 km/s (NASA Moon fact sheet)
        velocity_km = calculate_orbital_velocity(MOON_ORBITAL_RADIUS, EARTH_MASS)
        self.assertAlmostEqual(velocity_km, 1.022, places=2)

    def test_custom_gravitational_constant(self):
        v1 = calculate_orbital_velocity(EARTH_ORBITAL_RADIUS, SUN_MASS, G)
        v2 = calculate_orbital_velocity(EARTH_ORBITAL_RADIUS, SUN_MASS, G * 2)
        self.assertAlmostEqual(v2 / v1, math.sqrt(2), places=5)


class TestOrbitalPeriod(unittest.TestCase):
    def test_earth_around_sun(self):
        period_hours = calculate_orbital_period(EARTH_ORBITAL_RADIUS, SUN_MASS)
        self.assertAlmostEqual(period_hours, 8766, delta=50)

    def test_moon_around_earth(self):
        period_hours = calculate_orbital_period(MOON_ORBITAL_RADIUS, EARTH_MASS)
        self.assertAlmostEqual(period_hours, 655, delta=10)


class TestEscapeVelocity(unittest.TestCase):
    def test_earth_surface(self):
        # ~11.186 km/s (NASA Earth fact sheet)
        v_esc = calculate_escape_velocity(EARTH_RADIUS, EARTH_MASS)
        self.assertAlmostEqual(v_esc, 11.19, places=1)

    def test_equals_sqrt2_times_orbital_velocity(self):
        v_orb = calculate_orbital_velocity(MOON_ORBITAL_RADIUS, EARTH_MASS)
        v_esc = calculate_escape_velocity(MOON_ORBITAL_RADIUS, EARTH_MASS)
        self.assertAlmostEqual(v_esc / v_orb, math.sqrt(2), places=5)


class TestMetersToKm(unittest.TestCase):
    def test_basic(self):
        self.assertAlmostEqual(meters_to_km(1000.0), 1.0)

    def test_fractional(self):
        self.assertAlmostEqual(meters_to_km(500.0), 0.5)

    def test_zero(self):
        self.assertEqual(meters_to_km(0.0), 0.0)


class TestVisVivaVelocity(unittest.TestCase):
    def test_circular_orbit_matches_orbital_velocity(self):
        r = EARTH_RADIUS + 408_000.0
        self.assertAlmostEqual(
            calculate_vis_viva_velocity(r, r, EARTH_MASS),
            calculate_orbital_velocity(r, EARTH_MASS),
            places=8,
        )

    def test_known_elliptical_value(self):
        v = calculate_vis_viva_velocity(2.0 * EARTH_RADIUS, 3.0 * EARTH_RADIUS, EARTH_MASS)
        self.assertAlmostEqual(v, 6.46, places=1)

    def test_unphysical_discriminant_raises(self):
        with self.assertRaises(ValueError):
            calculate_vis_viva_velocity(3.0 * EARTH_RADIUS, EARTH_RADIUS, EARTH_MASS)


class TestHohmannDeltaV(unittest.TestCase):
    def test_earth_to_mars_departure(self):
        dv1, _ = calculate_hohmann_delta_v(EARTH_ORBITAL_RADIUS, MARS_ORBITAL_RADIUS, SUN_MASS)
        self.assertAlmostEqual(dv1, 2.9, delta=0.1)

    def test_earth_to_mars_arrival(self):
        _, dv2 = calculate_hohmann_delta_v(EARTH_ORBITAL_RADIUS, MARS_ORBITAL_RADIUS, SUN_MASS)
        self.assertAlmostEqual(dv2, 2.6, delta=0.1)

    def test_ascending_transfer_both_positive(self):
        dv1, dv2 = calculate_hohmann_delta_v(EARTH_ORBITAL_RADIUS, MARS_ORBITAL_RADIUS, SUN_MASS)
        self.assertGreater(dv1, 0.0)
        self.assertGreater(dv2, 0.0)

    def test_equal_radii_zero_delta_v(self):
        dv1, dv2 = calculate_hohmann_delta_v(EARTH_ORBITAL_RADIUS, EARTH_ORBITAL_RADIUS, SUN_MASS)
        self.assertAlmostEqual(dv1, 0.0, places=8)
        self.assertAlmostEqual(dv2, 0.0, places=8)

    def test_descending_transfer_both_negative(self):
        dv1, dv2 = calculate_hohmann_delta_v(MARS_ORBITAL_RADIUS, EARTH_ORBITAL_RADIUS, SUN_MASS)
        self.assertLess(dv1, 0.0)
        self.assertLess(dv2, 0.0)


class TestInputValidation(unittest.TestCase):
    def test_every_formula_rejects_non_physical_inputs(self):
        formulas = (
            (calculate_orbital_velocity, (EARTH_RADIUS, EARTH_MASS)),
            (calculate_orbital_period, (EARTH_RADIUS, EARTH_MASS)),
            (calculate_escape_velocity, (EARTH_RADIUS, EARTH_MASS)),
            (calculate_vis_viva_velocity, (EARTH_RADIUS, EARTH_RADIUS, EARTH_MASS)),
            (calculate_hohmann_delta_v, (EARTH_RADIUS, MOON_ORBITAL_RADIUS, EARTH_MASS)),
        )
        for formula, valid in formulas:
            for position in range(len(valid)):
                for bad in (0.0, -1.0, math.nan, math.inf):
                    args = [*valid[:position], bad, *valid[position + 1:]]
                    with self.subTest(formula=formula.__name__, args=args), self.assertRaises(ValueError):
                        formula(*args)


if __name__ == "__main__":
    unittest.main()
