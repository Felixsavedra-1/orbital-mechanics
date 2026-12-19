'use strict';

// Flight physics for the readouts, in km and seconds; constants mirror constants.py.
const PHYS = {
  MU_SUN: 1.32712440018e11, MU_EARTH: 398600.4418, MU_MOON: 4902.8, MU_MARS: 42828.37,
  R_EARTH: 6371, R_MOON: 1737.4, R_MARS: 3389.5,
  AU: 149597870.7, C: 299792.458, G0: 9.80665e-3,
  MOON_DIST: 384400, SOI_MOON: 66100, SOI_MARS: 577000,
  ISP_RVAC: 380,
};

const circV = (mu, r) => Math.sqrt(mu / r);
const visViva = (mu, r, a) => Math.sqrt(mu * (2 / r - 1 / a));
const hypV = (mu, r, vinf) => Math.sqrt(vinf * vinf + (2 * mu) / r);
const massRatio = (dv, isp) => Math.exp(dv / (isp * PHYS.G0));

function hohmann(mu, r1, r2) {
  const a = (r1 + r2) / 2;
  return { a, e: Math.abs(r2 - r1) / (r1 + r2), dv1: visViva(mu, r1, a) - circV(mu, r1),
    dv2: circV(mu, r2) - visViva(mu, r2, a), tof: Math.PI * Math.sqrt(a ** 3 / mu) };
}

// State on an ellipse t seconds after periapsis: radius, true anomaly, radial and transverse speed.
function ellipseState(mu, a, e, t) {
  const E = solveKepler(Math.sqrt(mu / a ** 3) * t, e);
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const k = Math.sqrt(mu / (a * (1 - e * e)));
  return { r: a * (1 - e * Math.cos(E)), nu, vr: k * e * Math.sin(nu), vt: k * (1 + e * Math.cos(nu)) };
}

// Seconds from radius r to periapsis rp on a hyperbola with excess speed vinf.
function hyperTime(mu, rp, vinf, r) {
  const a = mu / (vinf * vinf), e = 1 + rp / a;
  const F = Math.acosh(Math.max(1, (r / a + 1) / e));
  return (e * Math.sinh(F) - F) / Math.sqrt(mu / a ** 3);
}

const fmtNum = (x, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtKm = (x) => x >= 1e6 ? `${fmtNum(x / 1e6, 2)} million km` : `${fmtNum(x, x < 100 ? 1 : 0)} km`;
const fmtKms = (v) => v < 1 ? `${fmtNum(v * 1000)} m/s` : `${v.toFixed(2)} km/s`;
const fmtDelay = (s) => s < 60 ? `${s.toFixed(2)} s` : `${(s / 60).toFixed(1)} min`;
function fmtMET(sec) {
  const s = Math.floor(Math.abs(sec)), d = Math.floor(s / 86400);
  const hms = [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  return `${sec < 0 ? 'T−' : 'T+'} ${d ? `${d} d ` : ''}${hms}`;
}

const telemBlock = (rows) =>
  '<div class="telem"><div class="t-head"><i></i>Live telemetry</div>' +
  rows.map(([k, label]) => `<div class="t-row"><span data-k="${k}:l">${label}</span><b data-k="${k}">—</b></div>`).join('') +
  '<div class="t-note" data-k="note"></div></div>';

// Writes readouts into [data-k] slots at ~8 Hz; values are built only when due.
const live = {
  _t: new WeakMap(),
  fill(root, make, force = false) {
    const now = performance.now();
    if (!force && now - (this._t.get(root) ?? -1e9) < 120) return;
    this._t.set(root, now);
    const vals = make();
    for (const el of root.querySelectorAll('[data-k]')) {
      const v = vals[el.dataset.k];
      if (v != null && el.textContent !== v) el.textContent = v;
    }
  },
};
