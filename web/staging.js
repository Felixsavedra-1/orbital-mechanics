'use strict';

const DOCK = 0.6;
const PARK_KM = 200;
const ASCENT_END_RATE = 45;   // profile seconds per screen second
const BERTH = 1.42;   // hull diameters

class Staging {
  constructor({ root, center, surfaceR, orbitR, tilt, scale, omega, craft, tanker }) {
    Object.assign(this, { root, center, surfaceR, orbitR, tilt, scale, omega, craft, tanker });
    this.booster = makeBooster();
    this.line = makeTransferLine();
    this.booster.visible = false;
    root.add(this.booster, this.line);
    const p = FLIGHT_PROFILES.earthAscent, n = p.t.length - 1;
    this.sepT = flight.event('earthAscent', 'Hot staging');
    this.sweep = omega / ((p.spd[n] / p.range[n]) * ASCENT_END_RATE);
    this.rangeEnd = p.range[n];
    this.up = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
  }
  static playback(secs) { return easedPlayback(0, flight.duration('earthAscent'), secs, ASCENT_END_RATE); }

  radial(a, out) { return out.set(Math.cos(a), 0, -Math.sin(a)).applyAxisAngle(_XAXIS, this.tilt); }
  tangent(a, out) { return out.set(-Math.sin(a), 0, -Math.cos(a)).applyAxisAngle(_XAXIS, this.tilt); }
  point(a, out) { return this.radial(a, out).multiplyScalar(this.orbitR).add(this.center); }
  angleToward(dx, dz) { return Math.atan2(-dz / Math.cos(this.tilt), dx); }
  _frame(a) { this.radial(a, this.up); this.tangent(a, this.fwd); }

  coast(a) {
    this._frame(a);
    this.craft.position.copy(this.up).multiplyScalar(this.orbitR).add(this.center);
    pitchQuat(0, this.fwd, this.up, this.craft.quaternion);
  }

  ascent(t, a1) {
    const { craft, booster, scale: s } = this, f = this.sample = flight.at('earthAscent', t, this.sample);
    this._frame(a1 - this.sweep * (1 - f.range / this.rangeEnd));
    const pad = this.surfaceR + (BOOSTER_LEN + SHIP_BASE) * s;
    craft.position.copy(this.up).multiplyScalar(pad + (this.orbitR - pad) * Math.pow(Math.max(f.alt, 0) / (PARK_KM * 1000), 0.55)).add(this.center);
    pitchQuat(f.pitch, this.fwd, this.up, craft.quaternion);
    const thin = smooth01(f.alt / 60000);
    if (t < this.sepT) {
      if (booster.parent !== craft) craft.add(booster);
      booster.visible = true;
      booster.position.set(0, -SHIP_BASE, 0);
      booster.quaternion.identity();
      booster.scale.setScalar(1);
      setBurn(booster.userData.plume, f.thr, thin);
      craft.userData.throttle(0);
      this._sep = null;
      return;
    }
    if (!this._sep) {
      craft.updateMatrixWorld(true);
      this.root.attach(booster);
      this._sep = { rel: booster.position.clone().sub(this.center), q: booster.quaternion.clone(), up: this.up.clone(), fwd: this.fwd.clone() };
    }
    const q = (t - this.sepT) / 110, sp = this._sep;
    booster.visible = q < 1;
    booster.position.copy(this.center).add(sp.rel).addScaledVector(sp.fwd, s * 9 * q * (1 - 0.6 * q)).addScaledVector(sp.up, s * (3 * q - 11 * q * q));
    booster.quaternion.copy(_qa.setFromAxisAngle(_v5.crossVectors(sp.up, sp.fwd).normalize(), -2.6 * smooth01(q / 0.45))).multiply(sp.q);
    setBurn(booster.userData.plume, 0.4 * smooth01((q - 0.32) / 0.05) * (1 - smooth01((q - 0.75) / 0.1)), 1);
    craft.userData.throttle(f.thr * smooth01((t - this.sepT) / 4), 1);
  }

  dock(p, a) {
    this.coast(a);
    const d = easeInOut(clamp01(p / DOCK));
    this.placeTanker(a - 0.12 * (1 - d) * (6 * this.scale), BERTH + 3.4 * (1 - d));
    this.connect(p);
  }
  placeTanker(a, gap) {
    const t = this.tanker;
    t.visible = true;
    this.radial(a, _v3);
    t.position.copy(_v3).multiplyScalar(this.orbitR + gap * this.scale).add(this.center);
    pitchQuat(0, this.tangent(a, _v4), _v3.negate(), t.quaternion);
  }
  connect(p) {
    const port = (ship, out) => out.set(0, 0.9, 0.52).multiplyScalar(this.scale).applyQuaternion(ship.quaternion).add(ship.position);
    extendLine(this.line, port(this.tanker, _v1), port(this.craft, _v2), this.scale, smooth01((p - DOCK) / 0.08));
  }
  hide() { this.booster.visible = this.line.visible = this.tanker.visible = false; }
}
