"""Single-revolution universal-variable Lambert solver (Curtis Algorithm 5.2)."""

from __future__ import annotations

import math

import numpy as np
import numpy.typing as npt
from scipy.optimize import brentq

_TWO_PI = 2.0 * math.pi
_Z_MAX = _TWO_PI**2 - 1e-6   # z = 4 pi^2 is the single-revolution limit
_Z_MIN = -2e3                # cancellation ruins faster hyperbolas


class SingularTransferError(ValueError):
    """The endpoints are collinear with the focus, so they define no transfer plane."""


def _stumpff_c(z: float) -> float:
    if z > 1e-6:
        sz = math.sqrt(z)
        return (1.0 - math.cos(sz)) / z
    if z < -1e-6:
        sz = math.sqrt(-z)
        return (math.cosh(sz) - 1.0) / (-z)
    return 0.5 - z / 24.0 + z * z / 720.0


def _stumpff_s(z: float) -> float:
    if z > 1e-6:
        sz = math.sqrt(z)
        return (sz - math.sin(sz)) / sz**3
    if z < -1e-6:
        sz = math.sqrt(-z)
        return (math.sinh(sz) - sz) / sz**3
    return 1.0 / 6.0 - z / 120.0 + z * z / 5040.0


def solve_lambert(
    r1: npt.ArrayLike,
    r2: npt.ArrayLike,
    tof: float,
    mu: float,
    prograde: bool = True,
) -> tuple[np.ndarray, np.ndarray]:
    """Return (v1, v2) in m/s; raise ValueError when no transfer exists."""
    r1 = np.asarray(r1, dtype=float).reshape(3)
    r2 = np.asarray(r2, dtype=float).reshape(3)
    if not math.isfinite(tof) or tof <= 0.0:
        raise ValueError("tof must be a finite positive number")
    if not math.isfinite(mu) or mu <= 0.0:
        raise ValueError("mu must be a finite positive number")

    R1 = float(np.linalg.norm(r1))
    R2 = float(np.linalg.norm(r2))
    if R1 == 0.0 or R2 == 0.0:
        raise ValueError("position vectors must be non-zero")

    cross = np.cross(r1, r2)
    cos_dnu = max(-1.0, min(1.0, float(np.dot(r1, r2)) / (R1 * R2)))
    dnu = math.acos(cos_dnu)
    if prograde == (cross[2] < 0.0):
        dnu = _TWO_PI - dnu

    sin_dnu = math.sin(dnu)
    if abs(sin_dnu) < 1e-8:
        raise SingularTransferError("transfer angle is ~0 or 180 degrees; Lambert geometry is singular")
    A = sin_dnu * math.sqrt(R1 * R2 / (1.0 - cos_dnu))

    def y_of(z: float) -> float:
        return R1 + R2 + A * (z * _stumpff_s(z) - 1.0) / math.sqrt(_stumpff_c(z))

    def tof_error(z: float) -> float:
        y = max(y_of(z), 0.0)
        return (y / _stumpff_c(z)) ** 1.5 * _stumpff_s(z) + A * math.sqrt(y) - math.sqrt(mu) * tof

    low = -1.0
    while tof_error(low) > 0.0:
        low *= 2.0
        if low < _Z_MIN:
            raise ValueError("tof is too short for this geometry")
    if tof_error(_Z_MAX) < 0.0:
        raise ValueError("tof is too long for a single-revolution transfer")

    y = y_of(brentq(tof_error, low, _Z_MAX, xtol=1e-12))
    f = 1.0 - y / R1
    g = A * math.sqrt(y / mu)
    g_dot = 1.0 - y / R2

    v1 = (r2 - f * r1) / g
    v2 = (g_dot * r2 - r1) / g
    return v1, v2
