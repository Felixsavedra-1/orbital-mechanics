'use strict';

// km and seconds; mirrors constants.py.
const PHYS = {
  MU_SUN: 1.32712440018e11, MU_EARTH: 398600.4418, MU_MOON: 4902.8, MU_MARS: 42828.37,
  R_EARTH: 6371, R_MOON: 1737.4, R_MARS: 3389.5,
  AU: 149597870.7, C: 299792.458, G0: 9.80665e-3,
  MOON_DIST: 384400, SOI_MOON: 66100, SOI_MARS: 577000,
  ISP_RVAC: 380, ISP_BOOSTER: 335, ISP_SHIP: 365, ISP_LANDING: 350,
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

function ellipseState(mu, a, e, t) {
  const E = solveKepler(Math.sqrt(mu / a ** 3) * t, e);
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const k = Math.sqrt(mu / (a * (1 - e * e)));
  return { r: a * (1 - e * Math.cos(E)), nu, vr: k * e * Math.sin(nu), vt: k * (1 + e * Math.cos(nu)) };
}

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

const SOURCES = { sim: 'Simulated · DOP853 powered flight', eph: 'Ephemeris · solved Lambert arc', model: 'Model · patched conics' };
const fmtAlt = (m) => m < 10000 ? `${fmtNum(m, m < 100 ? 1 : 0)} m` : fmtKm(m / 1000);

function profileState(name, f, met) {
  const { mass } = FLIGHT_PROFILES[name];
  return { met, source: 'sim', profile: name, t: f.t, alt: f.alt, spd: f.spd, acc: f.acc, thr: f.thr, q: f.q, mass: f.mass, burned: name === 'earthAscent' ? null : mass[0] - f.mass };
}
function ascentTelemetry(view, p, t0) {
  const f = flight.at('earthAscent', view.ascentPlay.at(p));
  return { ...profileState('earthAscent', f, t0 + f.t), spdLabel: 'Speed · ground', note: f.t < view.kit.sepT ? 'Super Heavy · gravity turn' : 'Starship · linear-tangent steering' };
}
const radioDelay = (km) => ['Radio delay', fmtDelay(km / PHYS.C)];
function stateRows(s) {
  const rows = [['Mission time', fmtMET(s.met)]];
  if (s.alt != null) rows.push([s.altLabel || 'Altitude', fmtAlt(s.alt)]);
  if (s.spd != null) rows.push([s.spdLabel || 'Speed', fmtKms(s.spd / 1000)]);
  if (s.profile) {
    rows.push(['Felt acceleration', `${(s.acc / 9.80665).toFixed(2)} g`], ['Throttle', `${Math.round(s.thr * 100)} %`], ['Vehicle mass', `${fmtNum(s.mass)} t`]);
    if (s.burned != null) rows.push(['Propellant burned', `${fmtNum(s.burned, 1)} t`]);
    if (s.profile !== 'lunarDescent') rows.push(['Dynamic pressure', `${s.q.toFixed(s.q < 1 ? 2 : 1)} kPa`]);
  }
  return rows.concat(s.extra || []);
}

const telemetryCard = {
  el: document.querySelector('#telemetry'), keys: '', last: -1e9,
  update(state) {
    const now = performance.now();
    if (now - this.last < 100) return;
    this.last = now;
    const rows = stateRows(state), keys = rows.map((r) => r[0]).join() + state.source;
    if (keys !== this.keys) {
      this.keys = keys;
      this.el.innerHTML = '<div class="t-head"><i></i>Live telemetry</div>' +
        rows.map(([k]) => `<div class="t-row"><span>${k}</span><b></b></div>`).join('') +
        `<canvas width="440" height="120"${state.profile ? '' : ' hidden'}></canvas><div class="t-note"></div><div class="t-src">${SOURCES[state.source]}</div>`;
      this.vals = [...this.el.querySelectorAll('b')];
      this.note = this.el.querySelector('.t-note');
      this.ctx = this.el.querySelector('canvas').getContext('2d');
    }
    rows.forEach(([, v], i) => { if (this.vals[i].textContent !== v) this.vals[i].textContent = v; });
    if (this.note.textContent !== state.note) this.note.textContent = state.note || '';
    if (state.profile) this._trace(state);
    this.el.classList.add('on');
  },
  _trace({ profile, t }) {
    const x = this.ctx, p = FLIGHT_PROFILES[profile], n = p.t.length, T = p.t[n - 1], W = 440, H = 120;
    x.clearRect(0, 0, W, H);
    const line = (arr, color) => {
      const top = Math.max(...arr);
      const xy = (i) => [(p.t[i] / T) * W, H - 6 - (arr[i] / top) * (H - 26)];
      for (const [end, alpha] of [[T, 0.28], [t, 1]]) {
        x.beginPath();
        for (let i = 0; i < n && p.t[i] <= end; i += 3) x.lineTo(...xy(i));
        x.strokeStyle = color; x.globalAlpha = alpha; x.lineWidth = 2.5; x.stroke();
      }
      x.globalAlpha = 1;
    };
    line(p.alt, '#D8B27C');
    line(p.spd, '#8fc7ff');
    x.fillStyle = 'rgba(255,255,255,0.5)';
    x.fillRect((t / T) * W - 0.75, 14, 1.5, H - 14);
    x.font = '500 17px "IBM Plex Mono", monospace';
    x.fillStyle = '#D8B27C'; x.fillText('altitude', 0, 14);
    x.fillStyle = '#8fc7ff'; x.fillText('speed', 96, 14);
  },
  hide() { this.el.classList.remove('on'); this.keys = ''; },
};
