"""Impulsive injection and capture delta-v from v-infinity (Curtis Ch. 8), SI units."""

from __future__ import annotations

import math
from dataclasses import dataclass

from constants import (
    EARTH_PARKING_ALTITUDE,
    EARTH_RADIUS,
    MARS_CAPTURE_ALTITUDE,
    MARS_RADIUS,
    MU_EARTH,
    MU_MARS,
)
from astrodynamics.porkchop import TransferOpportunity


def hyperbolic_burn(v_inf: float, mu: float, radius: float) -> float:
    """Burn (m/s) between a circular orbit and a hyperbola with its periapsis there (Curtis Eq. 8.41)."""
    if mu <= 0.0 or radius <= 0.0:
        raise ValueError("mu and radius must be positive")
    return math.sqrt(v_inf * v_inf + 2.0 * mu / radius) - math.sqrt(mu / radius)


@dataclass
class DeltaVBudget:
    injection_m_s: float
    capture_m_s: float

    @property
    def total_m_s(self) -> float:
        return self.injection_m_s + self.capture_m_s


def mission_delta_v(opportunity: TransferOpportunity) -> DeltaVBudget:
    """Earth parking orbit to low Mars orbit."""
    return DeltaVBudget(
        hyperbolic_burn(opportunity.v_inf_depart_km_s * 1000.0, MU_EARTH, EARTH_RADIUS + EARTH_PARKING_ALTITUDE),
        hyperbolic_burn(opportunity.v_inf_arrive_km_s * 1000.0, MU_MARS, MARS_RADIUS + MARS_CAPTURE_ALTITUDE),
    )
