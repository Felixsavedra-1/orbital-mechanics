'use strict';

const flight = {
  cursor: {},
  at(name, t, out = {}) {
    const p = FLIGHT_PROFILES[name], T = p.t, n = T.length;
    t = Math.max(T[0], Math.min(t, T[n - 1]));
    let i = this.cursor[name] || 0;
    if (T[i] > t) i = 0;
    while (i < n - 2 && T[i + 1] < t) i++;
    this.cursor[name] = i;
    const f = (t - T[i]) / (T[i + 1] - T[i]);
    for (const k in p) if (k !== 'events' && k !== 't') out[k] = p[k][i] + (p[k][i + 1] - p[k][i]) * f;
    out.t = t;
    return out;
  },
  duration: (name) => { const { t } = FLIGHT_PROFILES[name]; return t[t.length - 1]; },
  event: (name, label) => FLIGHT_PROFILES[name].events.find((e) => e[1] === label)[0],
};

function ascentDeltaV() {
  const { t, mass } = FLIGHT_PROFILES.earthAscent, staging = flight.event('earthAscent', 'Hot staging');
  let dv = 0;
  for (let i = 0; i < t.length - 1; i++) {
    const k = t[i] === staging ? i + 1 : i;   // this interval also drops the booster's mass
    dv += (t[i] < staging ? PHYS.ISP_BOOSTER : PHYS.ISP_SHIP) * PHYS.G0 * Math.log(mass[k] / mass[k + 1]);
  }
  return dv;
}

function easedPlayback(t0, t1, secs, endRate) {
  const span = t1 - t0, tail = Math.min(endRate * secs, span), pow = 2.2;
  return {
    at: (x) => t1 - tail * (1 - x) - (span - tail) * Math.pow(1 - x, pow),
    inverse(t) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.at(m) < t) lo = m; else hi = m; }
      return (lo + hi) / 2;
    },
  };
}

const _basis = new THREE.Matrix4(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
function pitchQuat(pitchDeg, fwd, up, out) {
  const c = Math.cos(pitchDeg * DEG), s = Math.sin(pitchDeg * DEG);
  _by.copy(fwd).multiplyScalar(c).addScaledVector(up, s);
  _bz.copy(fwd).multiplyScalar(-s).addScaledVector(up, c);
  _basis.makeBasis(_bx.crossVectors(_by, _bz), _by, _bz);
  return out.setFromRotationMatrix(_basis);
}

function headingQuat(dir, up, out) {
  _bz.copy(up).addScaledVector(dir, -up.dot(dir)).normalize();
  _basis.makeBasis(_bx.crossVectors(dir, _bz), dir, _bz);
  return out.setFromRotationMatrix(_basis);
}

const hermite = (p0, p1, m0, m1, x) => {
  const x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * p0 + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * p1 + (x3 - x2) * m1;
};

class ApproachPath {
  constructor({ r0, v0, plane, secs, sweep, rEnd, rEndRate = 0, wEnd }) {
    this.a = r0.clone().normalize();
    this.radius0 = r0.length();
    const vr = v0.dot(this.a);
    this.b = (plane || v0).clone();
    this.b.addScaledVector(this.a, -this.b.dot(this.a)).normalize();
    this.secs = secs;
    this.ends = { m0: vr * secs, w0: (v0.dot(this.b) / this.radius0) * secs, sweep, rEnd, m1: rEndRate * secs, w1: wEnd * secs };
  }
  basis(angle, up, fwd) {
    up.copy(this.a).multiplyScalar(Math.cos(angle)).addScaledVector(this.b, Math.sin(angle));
    fwd.copy(this.a).multiplyScalar(-Math.sin(angle)).addScaledVector(this.b, Math.cos(angle));
  }
  at(x, pos, up, fwd) {
    const e = this.ends;
    this.basis(hermite(0, e.sweep, e.w0, e.w1, x), up, fwd);
    return pos.copy(up).multiplyScalar(hermite(this.radius0, e.rEnd, e.m0, e.m1, x));
  }
}
