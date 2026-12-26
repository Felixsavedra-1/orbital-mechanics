'use strict';

const PDI_COAST = 3400;   // s

function lunarFlightModel() {
  const P = PHYS, rP = P.R_EARTH + PARK_KM, rA = P.MOON_DIST, h = hohmann(P.MU_EARTH, rP, rA), nMoon = Math.sqrt(P.MU_EARTH / rA ** 3);
  const rel = (t) => {
    const st = ellipseState(P.MU_EARTH, h.a, h.e, t), th = Math.PI - nMoon * (h.tof - t);
    const cx = st.r * Math.cos(st.nu), cy = st.r * Math.sin(st.nu), mx = rA * Math.cos(th), my = rA * Math.sin(th);
    const vx = st.vr * Math.cos(st.nu) - st.vt * Math.sin(st.nu), vy = st.vr * Math.sin(st.nu) + st.vt * Math.cos(st.nu), vm = nMoon * rA;
    return { st, d: Math.hypot(cx - mx, cy - my), v: Math.hypot(vx + vm * Math.sin(th), vy - vm * Math.cos(th)) };
  };
  let lo = 0, hi = h.tof;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (rel(mid).d > P.SOI_MOON) lo = mid; else hi = mid; }
  const soi = rel(lo), vinf = Math.sqrt(soi.v ** 2 - (2 * P.MU_MOON) / P.SOI_MOON);
  const rLLO = P.R_MOON + 100, vLLO = circV(P.MU_MOON, rLLO), vPeri = hypV(P.MU_MOON, rLLO, vinf);
  const F = {
    rP, h, rel, tSOI: lo, vinf, rLLO, vLLO, vPeri, dvLOI: vPeri - vLLO, ascent: flight.duration('earthAscent'),
    vLEO: circV(P.MU_EARTH, rP), vTLI: visViva(P.MU_EARTH, rP, h.a), period: 2 * Math.PI * Math.sqrt(rP ** 3 / P.MU_EARTH),
    tApp: hyperTime(P.MU_MOON, rLLO, vinf, P.SOI_MOON), tTLI: 6 * 3600, burn: 360,
  };
  F.dvTLI = F.vTLI - F.vLEO;
  F.dvTotal = F.dvTLI + F.dvLOI + F.vLLO;
  return F;
}

function lunarSteps(F) {
  const f2 = (x) => x.toFixed(2), mr = massRatio(F.dvTotal, PHYS.ISP_RVAC), min = fmtNum(F.period / 60, 1);
  return [
    ['Parking Orbit', '200 km low Earth orbit', `Starship circles Earth every ${min} minutes while a tanker launches to meet it.`, '',
      `v = √(μ/r) = √(398,600 / ${fmtNum(F.rP)}) = ${f2(F.vLEO)} km/s<br>T = 2π√(r³/μ) = ${min} min`],
    ['Orbital Refueling', 'Tanker rendezvous & transfer', 'Tankers top off Starship’s ~1,200 t propellant load: the keystone of the lunar architecture.', '',
      `Rocket equation, Isp ${PHYS.ISP_RVAC} s: m₀/m<sub>f</sub> = e<sup>Δv/(Isp·g₀)</sup> = e<sup>${f2(F.dvTotal)}/${f2(PHYS.ISP_RVAC * PHYS.G0)}</sup> = ${f2(mr)}, so ${Math.round(100 * (1 - 1 / mr))}% of the departing ship must be propellant.`],
    ['Trans-Lunar Injection', 'Departure burn & coast', `Raises apogee to the Moon’s orbit; the ship coasts ${fmtNum(F.tSOI / 86400, 1)} days to the Moon’s sphere of influence.`, `Δv ${f2(F.dvTLI)} km/s`,
      `Δv = √(μ(2/r − 1/a)) − √(μ/r) = ${f2(F.vTLI)} − ${f2(F.vLEO)} = ${f2(F.dvTLI)} km/s`],
    ['Lunar Landing', 'Orbit insertion & powered descent', 'No atmosphere to brake against: capture into 100 km lunar orbit and touchdown are fully propulsive.', `Δv ${f2(F.dvLOI + F.vLLO)} km/s (ideal)`,
      `LOI = √(v∞² + 2μ☾/r) − √(μ☾/r) = ${f2(F.vPeri)} − ${f2(F.vLLO)} = ${f2(F.dvLOI)} km/s; descent flies ZEM/ZEV feedback guidance, a = 6·ZEM/t² − 2·ZEV/t.`],
  ];
}

function lunarTelemetry(F, view, idx, p) {
  const P = PHYS, delay = (km) => ['Radio delay', fmtDelay(km / P.C)];
  if (idx === 0) {
    const f = flight.at('earthAscent', view.ascentPlay.at(p));
    return { ...profileState('earthAscent', f, f.t), spdLabel: 'Speed · ground', note: f.t < view.kit.sepT ? 'Super Heavy · gravity turn' : 'Starship · linear-tangent steering' };
  }
  if (idx <= 2) {
    const met = idx === 1 ? F.ascent + p * F.period : F.ascent + F.period + p * (F.tTLI - F.ascent - F.period), moved = smooth01((p - DOCK) / (1 - DOCK));
    return { met, source: 'model', alt: PARK_KM * 1000, spd: F.vLEO * 1000, note: idx === 1 ? 'Circular orbit · vis-viva' : p < DOCK ? 'Rendezvous in the same orbit' : 'Docked · cryogenic transfer',
      extra: [idx === 1 ? ['Orbital period', `${fmtNum(F.period / 60, 1)} min`] : ['Propellant transfer', p < DOCK ? 'Closing' : `${Math.round(moved * 100)} %`]] };
  }
  if (idx === 3) {
    const k = smooth01(window01(p, 0.05, 0.9));
    return { met: F.tTLI + p * F.burn, source: 'model', alt: PARK_KM * 1000, spd: (F.vLEO + k * F.dvTLI) * 1000, note: 'TLI burn · Raptor Vacuum',
      extra: [['Distance to Moon', fmtKm(F.rel(0).d)], delay(F.rP)] };
  }
  const coasting = F.tTLI + F.burn;
  if (idx === 4) {
    const t = p * F.tSOI, s = F.rel(t);
    return { met: coasting + t, source: 'model', altLabel: 'Altitude · Earth', alt: (s.st.r - P.R_EARTH) * 1000, spdLabel: 'Speed · Earth-relative', spd: Math.hypot(s.st.vr, s.st.vt) * 1000,
      note: 'Coasting on the transfer ellipse · Kepler', extra: [['Distance to Moon', fmtKm(s.d)], delay(s.st.r)] };
  }
  const s = p * view.planPhases[5].dur, arrive = coasting + F.tSOI, labels = { altLabel: 'Altitude · lunar', spdLabel: 'Speed · Moon-relative' };
  if (s < LUNAR.approach) {
    const x = s / LUNAR.approach, r = Math.exp(Math.log(P.SOI_MOON) + (Math.log(F.rLLO) - Math.log(P.SOI_MOON)) * smooth01(x));
    const v = hypV(P.MU_MOON, r, F.vinf) + (F.vLLO - F.vPeri) * smooth01((x - 0.7) / 0.27);
    return { met: arrive + F.tApp - hyperTime(P.MU_MOON, F.rLLO, F.vinf, r), source: 'model', ...labels, alt: (r - P.R_MOON) * 1000, spd: v * 1000, extra: [delay(P.MOON_DIST)],
      note: x < 0.7 ? 'Hyperbolic approach inside the Moon’s sphere of influence' : 'Lunar orbit insertion burn' };
  }
  const u = (s - LUNAR.approach) / LUNAR.descent, f = flight.at('lunarDescent', view.descentPlay.at(clamp01(u)));
  const down = u >= 1, state = profileState('lunarDescent', f, arrive + F.tApp + PDI_COAST + f.t + Math.max(0, s - LUNAR.approach - LUNAR.descent));
  return { ...state, ...labels, ...(down ? { alt: 0, spd: 0, thr: 0, acc: 1.62 } : {}), note: down ? 'Touchdown · on the surface' : 'Powered descent · ZEM/ZEV guidance' };
}
