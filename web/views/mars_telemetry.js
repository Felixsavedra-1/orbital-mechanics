'use strict';

const DAY = 86400;
const MARS_TIMELINE = { launch: -10 * DAY, tlc: -9.5 * DAY, moon: -6 * DAY, lunarAscent: 600, tmi: 600, depotStay: 6 * 3600, deorbitCoast: 1800 };   // s from TMI ignition

function marsFlightModel() {
  const P = PHYS, m = MISSION_ARC.meta, tof = m.tof_days * DAY, vA = m.v_inf_arrive_km_s, vD = m.v_inf_depart_km_s;
  const rEI = P.R_MARS + 125, rp = P.R_MARS + 30, rLEO = P.R_EARTH + PARK_KM, rLMO = P.R_MARS + 200, L = FLIGHT_PROFILES.marsOrbital.mass;
  const F = {
    tof, rEI, rLMO, tHyp: (r) => hyperTime(P.MU_MARS, rp, vA, r), ascent: flight.duration('earthAscent'),
    vMoon: circV(P.MU_EARTH, P.MOON_DIST), vDep: hypV(P.MU_EARTH, P.MOON_DIST, vD), vEsc: Math.sqrt(2 * P.MU_MOON / P.R_MOON),
    leoDv: hypV(P.MU_EARTH, rLEO, vD) - circV(P.MU_EARTH, rLEO), vEI: hypV(P.MU_MARS, rEI, vA), vLMO: circV(P.MU_MARS, rLMO),
    hohDays: hohmann(P.MU_SUN, P.AU, 1.523679 * P.AU).tof / DAY, landDv: P.ISP_LANDING * P.G0 * Math.log(L[0] / L[L.length - 1]),
  };
  F.tmiDv = F.vDep - F.vMoon;
  F.capDv = hypV(P.MU_MARS, rLMO, vA) - F.vLMO;
  F.tApp = F.tHyp(P.SOI_MARS) - F.tHyp(rEI);
  F.tSOI = tof - F.tApp;
  const A = MISSION_ARC, n = A.craft.length, dt = tof / (n - 1);
  const vel = A.craft.map((_, i) => {
    const lo = Math.max(i - 1, 0), hi = Math.min(i + 1, n - 1);
    return Math.hypot(...A.craft[hi].map((x, k) => x - A.craft[lo][k])) * P.AU / (dt * (hi - lo));
  });
  F.at = (key, tau) => {
    const f = clamp01(tau / tof) * (n - 1), i = Math.min(Math.floor(f), n - 2), w = f - i;
    return key === 'vel' ? vel[i] + (vel[i + 1] - vel[i]) * w : A[key][i].map((x, j) => x + (A[key][i + 1][j] - x) * w);
  };
  return F;
}

function marsSteps(F) {
  const m = MISSION_ARC.meta, f2 = (x) => x.toFixed(2), tof = Math.round(m.tof_days);
  return [
    ['Departure', 'Lunar liftoff & Trans-Mars Injection', 'Refuelled at the Moon, Starship lifts off and burns onto the transfer arc.', `TMI Δv ${f2(F.tmiDv)} km/s · v∞ ${f2(m.v_inf_depart_km_s)} km/s`,
      `C3 = v∞² = ${m.c3_km2_s2.toFixed(2)} km²/s²<br>Δv = √(v∞² + 2μ⊕/r) − v☾ = ${f2(F.vDep)} − ${f2(F.vMoon)} = ${f2(F.tmiDv)} km/s; from low Earth orbit it would take ${f2(F.leoDv)} km/s.`],
    ['Cruise', `${tof}-day coast`, 'Ballistic Lambert arc around the Sun. Engines off the whole way.', '',
      `Lambert’s problem: r₁ (Earth, ${m.departure}), r₂ (Mars, ${m.arrival}) and Δt = ${tof} d fix a single conic. An ideal Hohmann transfer would take ${Math.round(F.hohDays)} d.`],
    ['Landing', 'Entry, descent & landing', 'The thin CO₂ atmosphere sheds most of the arrival speed; a flip and landing burn set Starship down.', `v∞ ${f2(m.v_inf_arrive_km_s)} km/s · entry ${f2(F.vEI)} km/s`,
      `v<sub>entry</sub> = √(v∞² + 2μ♂/r) = √(${f2(m.v_inf_arrive_km_s)}² + 2·42,828/${fmtNum(F.rEI)}) = ${f2(F.vEI)} km/s at 125 km. The descent integrates gravity, drag, lift and thrust.`],
  ];
}

function marsTelemetry(F, view, idx, p) {
  const P = PHYS, T = MARS_TIMELINE, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * P.AU, delay = (km) => ['Radio delay', fmtDelay(km / P.C)];
  const marsRange = () => dist(F.at('mars', F.tof), F.at('earth', F.tof));
  if (idx === 0) {
    const f = flight.at('earthAscent', view.ascentPlay.at(p));
    return { ...profileState('earthAscent', f, T.launch + f.t), spdLabel: 'Speed · ground', note: f.t < view.kit.sepT ? 'Super Heavy · gravity turn' : 'Starship · linear-tangent steering' };
  }
  if (idx === 1) {
    const from = T.launch + F.ascent;
    return { met: from + p * (T.tlc - from), source: 'model', alt: PARK_KM * 1000, spd: circV(P.MU_EARTH, P.R_EARTH + PARK_KM) * 1000, note: p < DOCK ? 'Rendezvous in the same orbit' : 'Docked · cryogenic transfer',
      extra: [['Propellant transfer', p < DOCK ? 'Closing' : `${Math.round(100 * smooth01((p - DOCK) / (1 - DOCK)))} %`]] };
  }
  if (idx === 2) return { met: T.tlc + p * (T.moon - T.tlc), source: 'model', note: p < 0.24 ? 'Trans-lunar injection' : p < 0.7 ? 'Coasting to the Moon' : 'Landing and refuelling', extra: [delay(P.MOON_DIST)] };
  if (idx === 3) {
    const k = smooth01(p);
    return { met: -T.lunarAscent * (1 - p), source: 'model', altLabel: 'Altitude · lunar', alt: 1e5 * k, spdLabel: 'Speed · Moon-relative', spd: F.vEsc * k * 1000, note: 'Lunar ascent to escape', extra: [delay(P.MOON_DIST)] };
  }
  if (idx === 4) {
    return { met: p * T.tmi, source: 'model', altLabel: 'Earth distance', alt: P.MOON_DIST * 1000, spdLabel: 'Speed · Earth-relative', spd: (F.vMoon + F.tmiDv * smooth01(p)) * 1000,
      note: 'Trans-Mars injection from lunar distance', extra: [delay(P.MOON_DIST)] };
  }
  if (idx === 5) {
    const prog = view._cruiseProg(p), tau = clamp01(prog / 0.92) * F.tSOI, craft = F.at('craft', tau), earth = Math.hypot(dist(craft, F.at('earth', tau)), P.MOON_DIST);
    return { met: Math.max(tau, T.tmi), source: 'eph', spdLabel: 'Speed · heliocentric', spd: F.at('vel', tau) * 1000, note: 'On the solved Lambert arc · heliocentric J2000',
      extra: [['Sun distance', `${Math.hypot(...craft).toFixed(3)} AU`], ['Earth distance', fmtKm(earth)], ['Mars distance', fmtKm(dist(craft, F.at('mars', tau)))], delay(earth)] };
  }
  const labels = { altLabel: 'Altitude · Mars', spdLabel: 'Speed · Mars-relative' }, far = marsRange(), entryMet = F.tSOI + F.tApp;
  const hyperbola = (x) => {
    const r = Math.exp(Math.log(P.SOI_MARS) + (Math.log(F.rEI) - Math.log(P.SOI_MARS)) * smooth01(x));
    return { met: entryMet - (F.tHyp(r) - F.tHyp(F.rEI)), alt: (r - P.R_MARS) * 1000, spd: hypV(P.MU_MARS, r, MISSION_ARC.meta.v_inf_arrive_km_s) * 1000 };
  };
  const LMO = { source: 'model', ...labels, alt: 200e3, spd: F.vLMO * 1000, extra: [delay(far)] };
  if (idx === 6) {
    if (p < 0.3) return { ...hyperbola(p / 0.3), source: 'model', ...labels, note: 'Hyperbolic approach inside Mars’s sphere of influence', extra: [delay(far)] };
    const k = smooth01(window01(p, 0.3, 0.9));
    return { ...LMO, met: entryMet + k * 3600, alt: 125e3 + 75e3 * k, spd: (F.vEI + (F.vLMO - F.vEI) * k) * 1000, note: 'Aerocapture and trim burn' };
  }
  const captured = entryMet + 3600, undock = captured + T.depotStay;
  if (idx === 7) return { ...LMO, met: captured + p * T.depotStay, note: p < DOCK ? 'Closing on the depot' : 'Berthed · propellant transfer' };

  const s = p * view.planPhases[8].dur, orbital = view.profile === 'marsOrbital', name = view.profile, start = orbital ? undock + T.deorbitCoast : entryMet;
  if (s < EDL.deorbit) {
    const x = s / EDL.deorbit;
    if (!orbital) return { ...hyperbola(x), source: 'model', ...labels, note: 'Hyperbolic approach inside Mars’s sphere of influence', extra: [delay(far)] };
    const k = smooth01(x);
    return { ...LMO, met: undock + x * T.deorbitCoast, alt: 200e3 - 75e3 * k, spd: F.vLMO * 1000 + (FLIGHT_PROFILES.marsOrbital.spd[0] - F.vLMO * 1000) * k, note: x < 0.5 ? 'Deorbit burn' : 'Coasting to the entry interface' };
  }
  const land = s - EDL.deorbit - EDL.entry, after = Math.max(0, land - EDL.landing);
  const t = land < 0 ? (s - EDL.deorbit) * (flight.duration(name) - EDL.window) / EDL.entry : view.landPlay[name].at(clamp01(land / EDL.landing));
  const f = flight.at(name, t), down = land >= EDL.landing, burning = f.t >= flight.event(name, 'Flip & landing burn');
  return { ...profileState(name, f, start + f.t + after), ...labels, ...(down ? { alt: 0, spd: 0, thr: 0, acc: 3.72, q: 0 } : {}),
    note: down ? 'Touchdown · Starship on Mars' : burning ? 'Flip and landing burn · three Raptors' : 'Lifting entry, belly-first' };
}
