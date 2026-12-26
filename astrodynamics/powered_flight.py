"""Planar powered flight: Earth ascent, lunar descent and Mars landing. SI units, angles from the local horizontal."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable

import numpy as np
from scipy.integrate import solve_ivp
from scipy.optimize import least_squares

from astrodynamics.forces import atmospheric_density
from constants import (
    EARTH_ANGULAR_VELOCITY,
    EARTH_RADIUS,
    MARS_RADIUS,
    MU_EARTH,
    MU_MARS,
    MU_MOON,
    STANDARD_GRAVITY,
)

MOON_RADIUS = 1_737_400.0  # m, NASA Moon fact sheet
LAUNCH_LATITUDE = math.radians(25.997)  # Starbase, Texas

VEHICLE_ASSUMPTIONS = (
    "Super Heavy: 3,400 t propellant, 275 t dry, 33 Raptors at 2.26 MN (SL) (public, approximate)",
    "Starship: 1,200 t propellant, 120 t dry (public, approximate); 6 Raptors, 14.4 MN vacuum",
    "Isp: Super Heavy 335 s mean, Starship 365 s mean, landing 350 s (estimated)",
    "Aerodynamics: constant Cd per attitude, belly-first L/D 0.35 (estimated)",
    "Mars atmosphere: 0.020 kg/m^3 at the datum, 11.1 km scale height (NASA Mars fact sheet)",
    "Lunar terminal descent runs below Raptor's minimum throttle, standing in for landing thrusters",
    "Planar flight, no winds, instantaneous engine transients",
)

# State vector: radius, downrange angle, radial speed, transverse speed (inertial), mass.
_R, _TH, _VR, _VT, _M = range(5)


@dataclass(frozen=True)
class Body:
    mu: float
    radius: float
    density: Callable[[float], float]
    surface_speed: float = 0.0


def mars_density(altitude: float) -> float:
    return 0.020 * math.exp(-max(altitude, 0.0) / 11_100.0)


EARTH = Body(MU_EARTH, EARTH_RADIUS, atmospheric_density,
             EARTH_ANGULAR_VELOCITY * EARTH_RADIUS * math.cos(LAUNCH_LATITUDE))
MARS = Body(MU_MARS, MARS_RADIUS, mars_density)
MOON = Body(MU_MOON, MOON_RADIUS, lambda _h: 0.0)


@dataclass(frozen=True)
class Control:
    """What the guidance commands at an instant."""

    pitch: float
    thrust: float = 0.0
    drag_area: float = 0.0     # Cd * A, m^2
    lift_area: float = 0.0     # signed Cl * A, m^2; positive lifts away from the planet
    throttle: float = 0.0


@dataclass(frozen=True)
class Flight:
    """Relative-to-ground flight state handed to the guidance laws."""

    t: float
    altitude: float
    downrange_angle: float
    climb: float
    ground_speed: float
    mass: float
    gravity: float             # net of the centrifugal term, m/s^2

    @property
    def speed(self) -> float:
        return math.hypot(self.climb, self.ground_speed)

    @property
    def path_angle(self) -> float:
        return math.atan2(self.climb, self.ground_speed) if self.speed > 0.01 else math.pi / 2


Guidance = Callable[[Flight], Control]


@dataclass
class Profile:
    """Sampled flight. Every array has one entry per time sample."""

    name: str
    t: np.ndarray
    altitude: np.ndarray
    downrange: np.ndarray
    speed: np.ndarray
    path_angle: np.ndarray
    pitch: np.ndarray
    acceleration: np.ndarray   # felt (non-gravitational), m/s^2
    throttle: np.ndarray
    mass: np.ndarray
    dynamic_pressure: np.ndarray
    events: list[tuple[float, str]] = field(default_factory=list)

    def event_time(self, label: str) -> float:
        return next(t for t, name in self.events if name == label)


def _flight(t: float, y: np.ndarray, body: Body) -> Flight:
    r, vt = y[_R], y[_VT]
    return Flight(t, r - body.radius, y[_TH], y[_VR], vt - body.surface_speed * r / body.radius,
                  y[_M], body.mu / r**2 - vt**2 / r)


def _non_gravitational(f: Flight, u: Control, body: Body) -> tuple[float, float]:
    """Specific (radial, transverse) force from thrust, drag and lift."""
    q = 0.5 * body.density(f.altitude) * f.speed**2
    c, s = (f.ground_speed / f.speed, f.climb / f.speed) if f.speed > 1e-6 else (1.0, 0.0)
    drag, lift = q * u.drag_area, q * u.lift_area
    radial = u.thrust * math.sin(u.pitch) - drag * s + lift * c
    transverse = u.thrust * math.cos(u.pitch) - drag * c - lift * s
    return radial / f.mass, transverse / f.mass


class _Recorder:
    """Integrates consecutive guidance segments and samples them into one Profile."""

    def __init__(self, name: str, body: Body, y0: list[float]):
        self.name, self.body = name, body
        self.t, self.y = 0.0, np.array(y0, dtype=float)
        self.rows: list[tuple[float, ...]] = []
        self.events: list[tuple[float, str]] = []

    def mark(self, label: str) -> None:
        self.events.append((self.t, label))

    def fly(self, guide: Guidance, isp: float, dt: float, duration: float = 1500.0,
            until: Callable[[Flight], float] | None = None) -> None:
        body, t0 = self.body, self.t

        def rhs(t: float, y: np.ndarray) -> list[float]:
            f = _flight(t, y, body)
            u = guide(f)
            ar, at = _non_gravitational(f, u, body)
            r = y[_R]
            return [y[_VR], y[_VT] / r, ar - body.mu / r**2 + y[_VT]**2 / r,
                    at - y[_VR] * y[_VT] / r, -u.thrust / (isp * STANDARD_GRAVITY)]

        def stop(t: float, y: np.ndarray) -> float:
            return until(_flight(t, y, body))
        stop.terminal, stop.direction = True, -1

        sol = solve_ivp(rhs, (t0, t0 + duration), self.y, method="DOP853", events=stop if until else None,
                        dense_output=True, rtol=1e-8, atol=1e-6, max_step=5.0)
        if not sol.success or (until is not None and sol.status != 1):
            raise RuntimeError(f"{self.name}: segment from t={t0:.1f}s never reached its end condition")
        t1 = float(sol.t[-1])
        samples = np.linspace(t0, t1, max(2, math.ceil((t1 - t0) / dt) + 1))
        for t in samples if not self.rows else samples[1:]:
            self._record(float(t), sol.sol(t), guide)
        self.t, self.y = t1, sol.y[:, -1].copy()

    def _record(self, t: float, y: np.ndarray, guide: Guidance) -> None:
        f = _flight(t, y, self.body)
        u = guide(f)
        q = 0.5 * self.body.density(f.altitude) * f.speed**2
        self.rows.append((t, f.altitude, y[_TH] * self.body.radius, f.speed, f.path_angle, u.pitch,
                          math.hypot(*_non_gravitational(f, u, self.body)), u.throttle, f.mass, q))

    def profile(self) -> Profile:
        columns = np.array(self.rows).T
        pitch = np.unwrap(columns[5])
        columns[5] = pitch - 2.0 * math.pi * round(pitch[-1] / (2.0 * math.pi))
        return Profile(self.name, *columns, events=self.events)


BOOSTER_THRUST, BOOSTER_ISP = 33 * 2.26e6, 335.0
BOOSTER_DRY, BOOSTER_PROPELLANT, BOOSTER_RESERVE = 275e3, 3.4e6, 300e3
SHIP_THRUST, SHIP_ISP = 14.4e6, 365.0
SHIP_DRY, SHIP_PROPELLANT, ASCENT_PAYLOAD = 120e3, 1.2e6, 50e3
STACK_DRAG_AREA = 0.45 * math.pi * 4.5**2
G_LIMIT = 3.5 * STANDARD_GRAVITY
KICK = math.radians(7.0)
Q_LIMIT = 32e3  # Pa; throttle bucket through max-Q


def _smoothstep(x: float) -> float:
    x = min(max(x, 0.0), 1.0)
    return x * x * (3.0 - 2.0 * x)


def _handoff(previous: float, command: float, elapsed: float, duration: float) -> float:
    """Smoothly rotate from the previous guidance law's pitch to the new command."""
    return previous + (command - previous) * _smoothstep(elapsed / duration)


def earth_ascent(target_altitude: float = 200e3) -> Profile:
    """Liftoff to a circular parking orbit: gravity turn, hot staging, linear-tangent steering."""
    r_target = EARTH.radius + target_altitude
    v_target = math.sqrt(EARTH.mu / r_target)
    ship_mass = SHIP_DRY + SHIP_PROPELLANT + ASCENT_PAYLOAD
    booster_burnout = ship_mass + BOOSTER_DRY + BOOSTER_RESERVE

    def fly(kick: float, tan0: float, rate: float, burn: float) -> _Recorder:
        rec = _Recorder("earthAscent", EARTH,
                        [EARTH.radius + 0.1, 0.0, 0.0, EARTH.surface_speed, booster_burnout + BOOSTER_PROPELLANT - BOOSTER_RESERVE])

        def booster(pitch: Callable[[Flight], float]) -> Guidance:
            def guide(f: Flight) -> Control:
                q = 0.5 * EARTH.density(f.altitude) * f.speed**2
                throttle = min(1.0, G_LIMIT * f.mass / BOOSTER_THRUST, max(0.6, 1.0 - (q - Q_LIMIT) / 20e3))
                return Control(pitch(f), throttle * BOOSTER_THRUST, STACK_DRAG_AREA, throttle=throttle)
            return guide

        def upper(f: Flight) -> Control:
            throttle = min(1.0, G_LIMIT * f.mass / SHIP_THRUST)
            pitch = _handoff(staging_pitch, math.atan(tan0 - rate * (f.t - staging)), f.t - staging, 15.0)
            return Control(pitch, throttle * SHIP_THRUST, STACK_DRAG_AREA, throttle=throttle)

        rec.mark("Liftoff")
        rec.fly(booster(lambda f: math.pi / 2), BOOSTER_ISP, 0.5, 12.0)
        t_kick = rec.t
        rec.fly(booster(lambda f: math.pi / 2 - kick * min(1.0, (f.t - t_kick) / 8.0)), BOOSTER_ISP, 0.5, 12.0)
        rec.fly(booster(lambda f: f.path_angle), BOOSTER_ISP, 1.0, until=lambda f: f.mass - booster_burnout)
        staging, staging_pitch = rec.t, rec.rows[-1][5]
        rec.mark("Hot staging")
        rec.y[_M] = ship_mass
        rec.fly(upper, SHIP_ISP, 1.0, burn)
        rec.mark("Orbit insertion")
        return rec

    def miss(x: np.ndarray) -> list[float]:
        y = fly(KICK, *(x * scale)).y
        return [(y[_R] - r_target) / 1e3, y[_VR] / 10.0, (y[_VT] - v_target) / 10.0]

    scale = np.array([1.0, 1e-3, 100.0])
    solution = least_squares(miss, [0.5, 1.6, 3.2], xtol=1e-10, ftol=1e-10)
    if np.max(np.abs(solution.fun)) > 0.05:
        raise RuntimeError(f"ascent did not reach orbit: residuals {solution.fun}")
    profile = fly(KICK, *(solution.x * scale)).profile()
    peak = profile.t < profile.event_time("Hot staging")
    max_q = float(profile.t[peak][np.argmax(profile.dynamic_pressure[peak])])
    profile.events.append((max_q, "Max-Q"))
    profile.events.sort()
    return profile


TOUCHDOWN_SPEED = 1.5
LANDING_ISP = 350.0


def _landing_force(f: Flight) -> tuple[float, float]:
    """(radial, transverse) force that arrives upright at TOUCHDOWN_SPEED with no drift."""
    height, sink = max(f.altitude, 0.05), max(-f.climb, 0.0)
    up = max(0.0, (sink**2 - TOUCHDOWN_SPEED**2) / (2.0 * height)) + f.gravity
    time_to_go = 2.0 * height / (sink + TOUCHDOWN_SPEED)
    return f.mass * up, -f.mass * 1.8 * f.ground_speed / max(time_to_go, 0.5)


LUNAR_THRUST = 2 * 2.53e6
LUNAR_MASS = 330e3
LUNAR_GATE = (400.0, -32.0)   # altitude and climb rate handed to the vertical terminal descent


def lunar_descent(start_altitude: float = 15_000.0, orbit_altitude: float = 100_000.0) -> Profile:
    """Perilune to touchdown with ZEM/ZEV guidance (Guo, Hawkins & Wie, JGCD 36(3), 2013)."""
    rp, ra = MOON.radius + start_altitude, MOON.radius + orbit_altitude
    v0 = math.sqrt(MOON.mu * (2.0 / rp - 2.0 / (rp + ra)))
    burn = 195.0
    gate_altitude, gate_climb = LUNAR_GATE
    x_gate = v0 * burn * 0.47

    def braking(f: Flight) -> Control:
        go = max(burn - f.t, 10.0)
        dx, dz = x_gate - f.downrange_angle * MOON.radius, gate_altitude - f.altitude
        ax = 6.0 * (dx - f.ground_speed * go) / go**2 - 2.0 * (0.0 - f.ground_speed) / go
        az = 6.0 * (dz - f.climb * go) / go**2 - 2.0 * (gate_climb - f.climb) / go + f.gravity
        thrust = min(f.mass * math.hypot(ax, az), LUNAR_THRUST)
        return Control(math.atan2(az, ax), thrust, throttle=thrust / LUNAR_THRUST)

    def terminal(f: Flight) -> Control:
        up, across = _landing_force(f)
        thrust = min(math.hypot(up, across), LUNAR_THRUST)
        pitch = _handoff(gate_pitch, math.atan2(up, across), f.t - gate, 6.0)
        return Control(pitch, thrust, throttle=thrust / LUNAR_THRUST)

    rec = _Recorder("lunarDescent", MOON, [rp, 0.0, 0.0, v0, LUNAR_MASS])
    rec.mark("Powered descent")
    rec.fly(braking, SHIP_ISP, 1.0, burn - 3.0)
    gate, gate_pitch = rec.t, rec.rows[-1][5]
    rec.mark("Terminal descent")
    rec.fly(terminal, SHIP_ISP, 0.2, until=lambda f: f.altitude - 0.02)
    rec.mark("Touchdown")
    return rec.profile()


MARS_ENTRY_ALTITUDE = 125_000.0
MARS_ENTRY_MASS = 265e3
MARS_LANDING_THRUST = 3 * 2.4e6
BELLY_DRAG_AREA, BELLY_LD = 1.55 * 520.0, 0.35
TAIL_DRAG_AREA = 1.1 * math.pi * 4.5**2
BELLY_PITCH = math.radians(12.0)
GLIDE_END_SPEED = 550.0
FLIP_SECONDS = 7.0
IGNITION_THROTTLE = 0.90


def mars_landing(entry_speed: float, entry_angle_deg: float, cruise_altitude: float = 5_000.0) -> Profile:
    """Belly-first lifting entry, flip and landing burn from the 125 km interface."""
    angle = math.radians(entry_angle_deg)

    def belly(f: Flight) -> Control:
        sink_goal = -min(120.0, max(5.0, (f.altitude - cruise_altitude) / 60.0)) if f.speed > GLIDE_END_SPEED else -400.0
        bank = max(-1.0, min(1.0, (sink_goal - f.climb) / 60.0))
        return Control(BELLY_PITCH, 0.0, BELLY_DRAG_AREA, bank * BELLY_LD * BELLY_DRAG_AREA)

    def landing(f: Flight) -> Control:
        w = _smoothstep((f.t - t_flip) / FLIP_SECONDS)
        up, across = _landing_force(f)
        throttle = min(1.0, max(0.12, math.hypot(up, across) / MARS_LANDING_THRUST))
        pitch = BELLY_PITCH + (math.atan2(up, across) - BELLY_PITCH) * w
        area = BELLY_DRAG_AREA + (TAIL_DRAG_AREA - BELLY_DRAG_AREA) * w
        return Control(pitch, throttle * MARS_LANDING_THRUST, area, throttle=throttle)

    rec = _Recorder("marsLanding", MARS, [MARS.radius + MARS_ENTRY_ALTITUDE, 0.0, entry_speed * math.sin(angle),
                                 entry_speed * math.cos(angle), MARS_ENTRY_MASS])
    rec.mark("Entry interface")
    rec.fly(belly, LANDING_ISP, 1.0,
            until=lambda f: 1.0 if f.speed > GLIDE_END_SPEED else IGNITION_THROTTLE - math.hypot(*_landing_force(f)) / MARS_LANDING_THRUST)
    t_flip = rec.t
    rec.mark("Flip & landing burn")
    rec.fly(landing, LANDING_ISP, 0.2, until=lambda f: f.altitude - 0.02)
    rec.mark("Touchdown")
    profile = rec.profile()
    profile.events.insert(1, (float(profile.t[np.argmax(profile.acceleration)]), "Peak deceleration"))
    return profile
