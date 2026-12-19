'use strict';

// Moon rate during a Mars plan: a live orbit, slow enough that the Lunar Staging approach
// never chases a target sweeping >100° per phase. Keep ≤ ~0.35.
const MARS_PLAN_MOON_RATE = 0.28;
// Nose slew cap (rad/s): above any legitimate turn on the arc, low enough to hide estimator steps.
const MARS_AIM_RATE = 2.5;
const STAGE_S = 0.25;
const CRAFT_S = 0.75;
const MU_EARTH = 398600.4, MU_MARS = 42828.4, R_MARS = 3389.5, LUNAR_DIST = 384400;
const MARS_AMB_CAMS = [
  { back: 22, up: 7, tau: 0.8, cut: true, snap: true, dir: () => views.mars.sunward() },
  { back: 7, up: 2.2, az: 1.15, tau: 1.1 },
  { back: 9, up: 2.6, az: 1.3, tau: 0.9 },
  { back: 24, up: 8, az: 1.4, tau: 1 },
  { back: 10, up: 0, tau: 1.2, dir: () => views.mars.landView(0.45, 1, 0.15) },
  { back: 5.5, up: 0, tau: 1.2, dir: () => views.mars.landView(1, 0.3, -0.2) },
  { back: 4.2, up: 0, tau: 1.2, dir: () => views.mars.landView(0.9, 0.25, 0.45) },
  { back: 5.5, up: 0, tau: 1.6, dir: () => views.mars.landView(0.6, 0.32, 0.75) },
];
const AMB = { pad: 2.2, lift: 3.2, cruise: 7, land: 8.5, surface: 2.2, fade: 0.9 };
const AMB_DEPART = 3.5, AMB_CROSS = 3.5;
// Landing beats, as fractions of AMB.land: approach, entry, flip, descent to touchdown at 1.
const LAND_ENTRY = 0.3, LAND_FLIP = 0.6, LAND_BURN = 0.76;
// One lunar orbit per loop, so the Moon is back on the departure corridor every liftoff.
const MARS_AMB_MOON_RATE = 2 * Math.PI / Object.values(AMB).reduce((a, b) => a + b);
const hermite = (p0, p1, m0, m1, x) => {
  const x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * p0 + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * p1 + (x3 - x2) * m1;
};
const _basis = new THREE.Matrix4();
function basisQuat(y, z, out) {
  _basis.makeBasis(_v2.crossVectors(y, z), y, z);
  return out.setFromRotationMatrix(_basis);
}
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class MarsView extends View {
  constructor() {
    super({ pos: new THREE.Vector3(0, 95, 205), target: new THREE.Vector3(), min: 40, max: 1500 });
    const m = MISSION_ARC.meta, tof = Math.round(m.tof_days);
    this.hud = `<b>Earth → Mars</b><span>${m.departure.slice(0, 4)} window · ${tof} days</span>`;

    this.craftPts = MISSION_ARC.craft.map((p) => auVecToUnits(p));
    this.earthPts = MISSION_ARC.earth.map((p) => auVecToUnits(p));
    this.marsPts = MISSION_ARC.mars.map((p) => auVecToUnits(p));
    this.E = this.earthPts[0].clone();
    this.marsShellR = 8;
    this.earthShellR = 7.5;
    this._holdLen = 15.2;
    const last = this.craftPts.length - 1;
    let j = last;
    for (let i = 1; i <= last; i++)
      if (this.craftPts[i].distanceTo(this.earthPts[i]) > this._holdLen + 6) { j = i; break; }
    this._joinProg = j / last;
    // Depart along the bearing the transfer has when it clears Earth, so the climb-out is a straight line.
    this._escDir = this.craftPts[j].clone().sub(this.earthPts[j]).normalize();

    // Impulsive Δv from the solved v∞: TMI from lunar distance (riding the Moon's 1.02 km/s),
    // and an all-propulsive capture into a 200 km Mars orbit.
    const vMoon = Math.sqrt(MU_EARTH / LUNAR_DIST);
    const tmiDv = Math.sqrt(m.v_inf_depart_km_s ** 2 + 2 * MU_EARTH / LUNAR_DIST) - vMoon;
    const rLmo = R_MARS + 200;
    const capDv = Math.sqrt(m.v_inf_arrive_km_s ** 2 + 2 * MU_MARS / rLmo) - Math.sqrt(MU_MARS / rLmo);
    const cutP = invEaseInOut((this._joinProg - 0.02) / 0.9);

    this.director = new MissionDirector(this);
    this.planTitle = 'Earth → Moon → Mars';
    this.planSub = 'Crewed Mars campaign · Starship';
    this.planDone = `Berthed at the Mars depot · arrived ${m.arrival}`;
    this.planZoom = { min: 2, max: 600 };
    this.planPhases = [
      { title: 'Ascent to LEO', sub: 'Super Heavy ascent', dur: 4.5, cam: [6, 1.6, 1.15, 0.6],
        burns: [[0, 1, 9.4]], dvLabel: 'Δv to orbit ≈ 9.4 km/s incl. losses',
        detail: 'Super Heavy lifts the stack and hot-stages away; Starship finishes the climb to a low parking orbit — the staging point for everything that follows.',
        cues: [[0.02, 'Liftoff', '33 Raptor engines at full thrust'], [SEP, 'Hot staging', 'Super Heavy boosts back to the pad'],
               [0.97, 'Orbit insertion', '200 km parking orbit']] },
      { title: 'Orbital Refueling', sub: 'Tanker rendezvous & transfer', dur: 5, cam: [5.5, 1.5, 1.75, 0.5],
        dvLabel: '≈ 1,200 t propellant',
        detail: 'Tankers top off Starship in low Earth orbit. In-orbit refilling is the keystone — it is what makes a fully fuelled departure possible at all.',
        cues: [[0.05, 'Tanker rendezvous'], [DOCK, 'Hard capture'], [DOCK + 0.1, 'Propellant transfer']] },
      { title: 'Lunar Staging', sub: 'Transit to the Moon', dur: 5, cam: [8, 1.8, 1.0, 0.75],
        burns: [[0, 0.24, 3.1], [0.7, 0.95, 2.7]], dvLabel: 'TLI 3.1 + landing 2.7 km/s',
        detail: 'Starship transits to the Moon and lands — proving crewed deep-space operations and consolidating propellant and crew before the interplanetary leg.',
        cues: [[0.02, 'Trans-lunar injection'], [0.24, 'Engine cutoff', 'Coasting to the Moon'],
               [0.7, 'Powered descent'], [0.95, 'Touchdown', 'Refuelling on the surface']] },
      { title: 'Lunar Departure', sub: 'Lift off from the Moon', dur: 4, cam: [5, 1.5, 0.4, 0.6],
        burns: [[0, 1, 2.6]], dvLabel: 'Δv ≈ 2.6 km/s to escape',
        detail: 'Out of the Moon’s shallow gravity well — one sixth of Earth’s — Starship lifts off and aligns with the Trans-Mars Injection vector.',
        cues: [[0.03, 'Lunar liftoff'], [0.7, 'Pitch-over', 'Aligning with the departure asymptote']] },
      { title: 'Trans-Mars Injection', sub: 'Onto the transfer arc', dur: 4, cam: [5, 1.6, 0.3, 0.7],
        burns: [[0, 1, tmiDv * 0.6]], dvLabel: `Δv ≈ ${tmiDv.toFixed(1)} km/s · v∞ ${m.v_inf_depart_km_s.toFixed(2)} km/s · C3 ${m.c3_km2_s2.toFixed(1)}`,
        detail: 'The departure burn places Starship on the solved Lambert transfer — the actual heliocentric arc of the launch window, not an idealised ellipse.',
        cues: [[0.03, 'TMI ignition', `Burning to v∞ ${m.v_inf_depart_km_s.toFixed(2)} km/s`]] },
      { title: 'Heliocentric Cruise', sub: `${tof}-day ballistic coast`, dur: 9, cam: [26, 8, 1.4, 0.9],
        burns: [[0, cutP, tmiDv * 0.4]],
        detail: `The minimum-energy solution of the launch window — the porkchop optimum. Starship is aimed not at where Mars is, but where Mars will be in ${tof} days; the transfer angle and Mars’s lead angle come from the real ephemeris.`,
        cues: [[cutP, 'Engine cutoff', 'Ballistic from here to Mars'],
               [invEaseInOut(0.48 / 0.9), `Day ${Math.round(tof / 2)} · halfway`, 'Falling around the Sun, engines off'],
               [invEaseInOut(0.78 / 0.9), 'Mars approach', `Day ${Math.round(tof * 0.8)} · targeting the entry corridor`]] },
      { title: 'Mars Orbit Insertion', sub: 'Arrival & capture', dur: 5, cam: [10, 3.4, 0.5, 0.7],
        burns: [[0.2, 0.9, 0.6]], dvLabel: `Aerocapture + ~0.6 km/s trim (${capDv.toFixed(1)} km/s all-propulsive)`,
        detail: `Arriving at v∞ ${m.v_inf_arrive_km_s.toFixed(2)} km/s, Starship skims the thin Martian atmosphere to shed most of its speed, then trims into low orbit alongside the pre-positioned depot.`,
        cues: [[0.08, 'Aerocapture pass', 'The atmosphere does most of the braking'], [0.25, 'Capture burn'],
               [0.88, 'Captured', 'Low Mars orbit · depot in sight']] },
      { title: 'Depot Rendezvous', sub: 'Refuelling above Mars', dur: 5, cam: [13, 3.8, 1.6, 0.55],
        dvLabel: 'Station-keeping · propellant transfer',
        detail: 'Starship berths with the tanker depot in low Mars orbit and hooks up the transfer line — topping off ahead of the descent and the ride home.',
        cues: [[0.05, 'Depot approach'], [DOCK, 'Berthed'], [DOCK + 0.08, 'Propellant transfer', 'Topping off for descent and the return trip']] },
    ];
    this.amb = 0;
    this.activeStep = -1;
  }

  build() {
    this.root.add(new THREE.PointLight(0xfff4cc, 2.4, 6000, 1.0));
    this.sunGroup = makeSun(8);
    this.root.add(this.sunGroup);
    this.labels.add(this.sunGroup, 'Sun', { offset: 16 });

    this.root.add(makeOrbitLine(MISSION_ARC.earthOrbit.map((p) => auVecToUnits(p)), 0x2f6ab3, 0.5));
    this.root.add(makeOrbitLine(MISSION_ARC.marsOrbit.map((p) => auVecToUnits(p)), 0xb5400a, 0.5));

    this.earth = makeEarth(5, { clouds: false });
    this.earth.position.copy(this.E);
    this.root.add(this.earth);
    this.labels.add(this.earth, 'Earth', { offset: 16 });

    this.moonRMars = 1.3;
    this.moon = makeMoon(this.moonRMars);
    this.moon.position.x = 11;
    this.moonPivot = new THREE.Object3D();
    this.moonPivot.position.copy(this.E);
    this.moonPivot.add(this.moon);
    this.root.add(this.moonPivot);
    this.labels.add(this.moon, 'Moon', { offset: 10, faint: true });

    this.mars = makePlanet('Mars', 3.5);
    this.mars.position.copy(this.marsPts[0]);
    this.root.add(this.mars);
    this.labels.add(this.mars, 'Mars', { offset: 14 });

    const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.craftPts),
      new THREE.LineDashedMaterial({ color: 0x6fd3ff, dashSize: 3, gapSize: 2, transparent: true, opacity: 0.8 }));
    arc.computeLineDistances();
    this.root.add(arc);
    const last = this.craftPts.length - 1;
    const pin = new THREE.SphereGeometry(0.6, 12, 12), pinMat = new THREE.MeshBasicMaterial({ color: 0x6fd3ff });
    this.pins = [[0, 'TMI'], [last >> 1, 'Mid-cruise'], [last, 'MOI']].map(([i, name]) => {
      const dot = new THREE.Mesh(pin, pinMat);
      dot.position.copy(this.craftPts[i]);
      this.root.add(dot);
      return { dot, label: this.labels.add(dot, name, { offset: 8, faint: true }) };
    });
    this._showPins(false);

    this.craft = makeStarship(CRAFT_S);
    this.craft.position.copy(this.craftPts[0]);
    this.glow = makeEntryGlow();
    this.craft.add(this.glow);
    this.tanker = makeStarship(STAGE_S, { tanker: true });
    this.tanker.visible = false;
    this.link = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1, 10),
      new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.link.visible = false;
    this.root.add(this.craft, this.tanker, this.link);
    this.shipLabel = this.labels.add(this.craft, 'Starship', { offset: 12 });
    this.labels.add(this.tanker, 'Tanker', { offset: 12, faint: true });

    this.kit = new Staging({
      root: this.root, center: this.earth.position, surfaceR: 5, orbitR: 9, tilt: 0.4,
      scale: STAGE_S, omega: 0.6, craft: this.craft, tanker: this.tanker, link: this.link,
    });

    this._corridorA = Math.atan2(-this._escDir.z, this._escDir.x);
    this._buildDepartPath();
    this._measureArrival();
    this._occ = [{ c: this.sunGroup.position, r: 8 }, { c: this.earth.position, r: 5 }, { c: this.mars.position, r: 3.5 }];
    this._camOcc = [{ c: this.earth.position, r: 7 }, { c: this.mars.position, r: 5.5 }, { c: this.sunGroup.position, r: 14 }];
  }
  occluders() { return this._occ; }
  camOccluders() { return this._camOcc; }

  _marsStation(up, hover, side) {
    const i = Math.floor((this.craftPts.length - 1) * 0.9);
    up.copy(this.craftPts[i]).sub(this.marsPts[i]).normalize();
    up.y += 0.55;
    up.normalize();
    hover.copy(this.mars.position).addScaledVector(up, this.marsShellR);
    side.crossVectors(up, _YAXIS).normalize();
  }
  _departHold(out) { return out.copy(this.earth.position).addScaledVector(this._escDir, this._holdLen); }

  // Departure display path: out from the corridor hold, from rest, to where the raw Lambert arc
  // (inside Earth's exaggerated globe until then) clears it, matching its position and velocity there.
  _buildDepartPath() {
    const last = this.craftPts.length - 1;
    const rel = (p) => {
      const f = clamp01(p) * last, i = Math.min(Math.floor(f), last - 1), fr = f - i;
      return this.craftPts[i].clone().lerp(this.craftPts[i + 1], fr).sub(_v0.copy(this.earthPts[i]).lerp(this.earthPts[i + 1], fr));
    };
    const j = this._joinProg, d = 0.5 / last;
    this._dep = {
      p0: this._escDir.clone().multiplyScalar(this._holdLen),
      p1: rel(j),
      m1: rel(j + d).sub(rel(j - d)).multiplyScalar((j - 0.02) / (2 * d)),
    };
  }
  _departPoint(s, out) {
    const { p0, p1, m1 } = this._dep, x = clamp01(s), x2 = x * x, x3 = x2 * x;
    return out.copy(p0).multiplyScalar(2 * x3 - 3 * x2 + 1).addScaledVector(p1, 3 * x2 - 2 * x3).addScaledVector(m1, x3 - x2);
  }

  // Moon surface to the departure-corridor hold, nose swinging onto the escape asymptote.
  _liftoff(p) {
    const craft = this.craft, site = this.moonRMars + 1.55 * STAGE_S + 0.02;
    const start = this.moon.getWorldPosition(_v0);
    start.y += site;
    const hold = this._departHold(_v5);
    const ctrl = _v3.copy(start).lerp(hold, 0.5);
    ctrl.y += 2.5;
    const k = easeInOut(p);
    qbezier(start, ctrl, hold, k, craft.position);
    pointNose(craft, qbezier(start, ctrl, hold, k + 0.02, _v4).sub(craft.position).normalize());
    if (k > 0.7) {
      _qa.copy(craft.quaternion);
      pointNose(craft, this._escDir);
      craft.quaternion.slerp(_qa, 1 - smooth01((k - 0.7) / 0.3));
    }
    craft.quaternion.slerp(_IDENTITY_Q, 1 - smooth01(k / 0.35));
    setBurn(craft.userData.plume, smooth01(p / 0.04), 1);
  }
  // Corridor hold out along the departure path onto the Lambert arc; returns departure-path progress.
  _cruise(prog, dt, aim = true) {
    const pinW = this._placeFlight(prog), craft = this.craft;
    const s = (prog - 0.02) / (this._joinProg - 0.02);
    if (s < 1) craft.position.copy(this.earth.position).add(this._departPoint(s, _v0));
    craft.scale.setScalar(s < 1 ? STAGE_S + (CRAFT_S - STAGE_S) * smooth01(s) : CRAFT_S);
    if (aim) this._aimCraft(dt, s < 1 ? 0 : pinW);
    return s;
  }

  // Place every body for a heliocentric progress; returns the shell-pin weight (radial dir in _pinDir).
  _placeFlight(prog) {
    const last = this.craftPts.length - 1;
    const f = clamp01(prog) * last, i = Math.min(Math.floor(f), last - 1), fr = f - i;
    this.earth.position.copy(this.earthPts[i]).lerp(this.earthPts[i + 1], fr);
    this.moonPivot.position.copy(this.earth.position);
    this.mars.position.copy(this.marsPts[i]).lerp(this.marsPts[i + 1], fr);
    this.craft.position.copy(this.craftPts[i]).lerp(this.craftPts[i + 1], fr);
    // The raw arc converges on both planets' centres (real ephemeris vs exaggerated globes),
    // so pin the rendered craft to a standoff shell; the Mars pin waits for final approach.
    const pin = (body, shellR, fa, fb, g = 1) => {
      if (g <= 0) return 0;
      const rel = _v6.copy(this.craft.position).sub(body);
      let d = rel.length();
      if (d >= 2 * shellR) return 0;
      if (d < 1e-6) { rel.copy(fa).sub(fb); d = 0; }
      rel.normalize();
      if (d < shellR) this.craft.position.lerp(_v4.copy(body).addScaledVector(rel, shellR), g);
      _v5.copy(rel);
      return (1 - d / (2 * shellR)) * g;
    };
    const w = Math.max(
      pin(this.earth.position, this.earthShellR, this.craftPts[1], this.earthPts[1]),
      pin(this.mars.position, this.marsShellR, this.craftPts[last - 1], this.marsPts[last - 1], smooth01((f / last - 0.55) / 0.25)));
    if (w > 0) (this._pinDir || (this._pinDir = new THREE.Vector3())).copy(_v5);
    return w;
  }

  // Nose follows the rendered frame-to-frame motion, optionally relative to a moving body (weight refW);
  // callers null _aimPrev across teleports.
  _aimCraft(dt, radialW, ref = null, refW = 0) {
    const pos = this.craft.position;
    const refPrev = this._aimRef || (this._aimRef = new THREE.Vector3());
    if (!this._aimPrev) { this._aimPrev = pos.clone(); if (ref) refPrev.copy(ref); return; }
    _v6.copy(pos).sub(this._aimPrev);
    if (ref) { _v6.addScaledVector(_v2.copy(ref).sub(refPrev), -refW); refPrev.copy(ref); }
    this._aimPrev.copy(pos);
    if (_v6.lengthSq() < 1e-10) return;
    _v6.normalize();
    if (radialW > 0 && this._pinDir) _v6.lerp(this._pinDir, smooth01(radialW)).normalize();
    if (dt > 0) {
      const dir = this._aimDir || (this._aimDir = _v6.clone());
      dir.lerp(_v6, 1 - Math.exp(-dt / 0.12)).normalize();
      _v6.copy(dir);
    }
    _qa.copy(this.craft.quaternion);
    this.craft.lookAt(_v2.copy(pos).add(_v6));
    this.craft.rotateX(Math.PI / 2);
    if (dt > 0) {
      _qb.copy(this.craft.quaternion);
      this.craft.quaternion.copy(_qa).rotateTowards(_qb, MARS_AIM_RATE * dt);
    }
  }

  update(dt, speed) {
    animateSun(this.sunGroup, dt, speed, clock.getElapsedTime());
    this.earth.userData.surface.rotation.y -= 0.4 * speed * dt;
    if (this.director.active || this.director.done) this.mars.rotation.y -= 0.4 * speed * dt;

    if (this.director.active) return this.director.update(dt);
    if (this.director.done) {
      this.moonPivot.rotation.y += MARS_PLAN_MOON_RATE * Math.max(speed, 0.1) * dt;
      return;
    }
    this._ambient(dt, speed);
  }

  // Cruise screen time follows the rendered journey: the compressed scale keeps the craft beside
  // Earth until `leave`, so the departure and the crossing each get their own share.
  _ambProg(s) {
    const n = 256, { leave, at } = this._arr;
    if (!this._ambWarp) {
      const a = AMB_DEPART / leave, b = AMB_CROSS / (at - leave);
      const rho = (p) => a + (b - a) * smooth01((p - leave + 0.02) / 0.04);
      const T = [0];
      for (let i = 1; i <= n; i++) T.push(T[i - 1] + rho(((i - 0.5) / n) * at));
      this._ambWarp = [];
      for (let k = 0, j = 0; k <= n; k++) {
        const target = (k / n) * T[n];
        while (j < n - 1 && T[j + 1] < target) j++;
        this._ambWarp.push((j + (target - T[j]) / (T[j + 1] - T[j])) / n);
      }
    }
    const x = clamp01(s) * n, i = Math.min(Math.floor(x), n - 1), w = this._ambWarp;
    return at * (w[i] + (w[i + 1] - w[i]) * (x - i));
  }
  // Cruise clock: eases in off the liftoff, eases out to the approach speed the landing picks up.
  _cruiseS(u) {
    const r = 0.1, e = 0.3, k = 0.4, V = 1 / (r / 2 + (1 - e - r) + (e * (1 + k)) / 2);
    if (u < r) return (V * u * u) / (2 * r);
    if (u < 1 - e) return V * (r / 2 + u - r);
    const x = u - (1 - e);
    return V * (r / 2 + 1 - e - r + x - ((1 - k) * x * x) / (2 * e));
  }
  _ambProgAt(tc) {
    const liftEnd = AMB.pad + AMB.lift, cruiseEnd = liftEnd + AMB.cruise;
    if (tc < liftEnd) return 0;
    if (tc < cruiseEnd) return this._ambProg(this._cruiseS((tc - liftEnd) / AMB.cruise));
    const L = this._land, u = Math.min((tc - cruiseEnd) / AMB.land, 1);
    return L.at + (1 - L.at) * hermite(0, 1, L.d0, 0, u);
  }
  _marsSpin(tc) {
    const t0 = AMB.pad + AMB.lift + AMB.cruise, D = 3, x = clamp01((tc - t0) / D);
    return -0.08 * (tc < t0 ? tc : t0 + (D / 2) * (1 - (1 - x) ** 2));
  }

  // Landing frame, matched in position and velocity to the cruise handoff. The camera keeps world-up,
  // so the site sits near Mars's top, tipped 29° sunward for afternoon light; Starship stands upright on screen.
  _landSetup() {
    const A = this._arr, cruiseEnd = AMB.pad + AMB.lift + AMB.cruise, R = 3.5;
    this._land = { at: A.at, d0: 0 };
    const rate = (this._ambProgAt(cruiseEnd) - this._ambProgAt(cruiseEnd - 0.01)) / 0.01;
    this._cruise(A.at, 0, false);
    const p0 = this.craft.position.clone().sub(this.mars.position);
    this._cruise(A.at + 0.002, 0, false);
    const vel = this.craft.position.clone().sub(this.mars.position).sub(p0).divideScalar(0.002);
    const a = p0.clone().normalize(), vr = vel.dot(a);
    const b0 = vel.addScaledVector(a, -vr), vt = b0.length();
    if (vt < 1e-6) b0.crossVectors(a, _YAXIS);
    b0.normalize();
    const nrm = new THREE.Vector3().crossVectors(a, b0);
    const sun = this.sunGroup.position.clone().sub(this.marsPts[this.marsPts.length - 1]).normalize();
    const tilt = 0.5, site = _v0.set(sun.x, 0, sun.z).normalize().multiplyScalar(Math.sin(tilt)).addScaledVector(_YAXIS, Math.cos(tilt));
    const Theta = Math.acos(Math.min(1, site.dot(a)));
    const b = site.addScaledVector(a, -site.dot(a)).normalize();
    const psi = Math.atan2(b.dot(nrm), b.dot(b0));
    const L = AMB.land;
    Object.assign(this._land, {
      a, b0, nrm, psi, Theta, sun, r0: p0.length(), rF: R + 1.75, rTD: R + 1.55 * STAGE_S + 0.02,
      m0: vr * rate * L, mF: -0.3 * L, th0: (vt * rate * L) / p0.length(), d0: (rate * L) / (1 - A.at),
      fwd: new THREE.Vector3(), q0: null,
    });
    this._placeFlight(0);
  }
  // Mars-relative position at landing time u; the in-plane heading is left in L.fwd.
  _landRel(u, out) {
    const L = this._land, x = clamp01(u / LAND_FLIP);
    const th = hermite(0, L.Theta, L.th0 * LAND_FLIP, 0, x), ps = L.psi * smooth01(x);
    const b = _v1.copy(L.b0).multiplyScalar(Math.cos(ps)).addScaledVector(L.nrm, Math.sin(ps));
    const r = u < LAND_FLIP ? hermite(L.r0, L.rF, L.m0 * LAND_FLIP, L.mF * LAND_FLIP, x)
      : hermite(L.rF, L.rTD, L.mF * (1 - LAND_FLIP), 0, clamp01((u - LAND_FLIP) / (1 - LAND_FLIP)));
    L.fwd.copy(L.a).multiplyScalar(-Math.sin(th)).addScaledVector(b, Math.cos(th));
    return out.copy(L.a).multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th)).multiplyScalar(r);
  }
  // Entry belly-first (heat shield −Z toward Mars, nose pitched up), flip to vertical, powered descent.
  _descend(u, dt) {
    const L = this._land, craft = this.craft;
    const r = this._landRel(u, _v3).length(), U = _v3.clone().divideScalar(r);
    craft.position.copy(this.mars.position).add(_v3);
    craft.scale.setScalar(CRAFT_S + (STAGE_S - CRAFT_S) * smooth01(u / LAND_ENTRY));
    const F = L.fwd.addScaledVector(U, -L.fwd.dot(U)).normalize(), aoa = 0.2;
    const Y = _v4.copy(F).multiplyScalar(Math.cos(aoa)).addScaledVector(U, Math.sin(aoa));
    const Z = _v5.copy(U).multiplyScalar(Math.cos(aoa)).addScaledVector(F, -Math.sin(aoa));
    basisQuat(Y, Z, _qa);
    basisQuat(U, _v5.copy(F).negate(), _qb);
    _qa.slerp(_qb, easeInOut(window01(u, LAND_FLIP, LAND_BURN)));
    if (!L.q0) L.q0 = craft.quaternion.clone();
    _qb.copy(L.q0).slerp(_qa, smooth01(u / LAND_ENTRY));
    if (dt > 0) craft.quaternion.rotateTowards(_qb, 3 * dt);
    else craft.quaternion.copy(_qb);
    setBurn(craft.userData.plume, smooth01((u - LAND_FLIP - 0.04) / 0.05) * (1 - smooth01((u - 0.96) / 0.04)), 1);
    setGlow(this.glow, smooth01((2.2 - r / 3.5) / 0.45) * (1 - smooth01((u - LAND_FLIP + 0.1) / 0.08)));
  }
  landView(side, up, fwd) {
    const L = this._land, U = _v5.copy(this.craft.position).sub(this.mars.position).normalize();
    const S = _v4.crossVectors(L.fwd, U).normalize();
    if (S.dot(L.sun) < 0) S.negate();
    return S.multiplyScalar(side).addScaledVector(U, up).addScaledVector(L.fwd, fwd);
  }

  _ambient(dt, speed) {
    const padEnd = AMB.pad, liftEnd = padEnd + AMB.lift, cruiseEnd = liftEnd + AMB.cruise;
    const landEnd = cruiseEnd + AMB.land, surfEnd = landEnd + AMB.surface, cycle = surfEnd + AMB.fade;
    if (!this._land) this._landSetup();
    const prev = this.amb;
    this.amb = (this.amb + speed * dt) % cycle;
    if (this.amb < prev) { this._aimPrev = this._aimDir = null; this._land.q0 = null; }
    const tc = this.amb, m = MISSION_ARC.meta, craft = this.craft, plume = craft.userData.plume;
    const prog = this._ambProgAt(tc);
    this.moonPivot.rotation.y = this._corridorA + MARS_AMB_MOON_RATE * (tc - liftEnd);
    this.mars.rotation.y = this._marsSpin(tc);

    let burn = 0, u = -1;
    if (tc < liftEnd) {
      this._placeFlight(0);
      craft.scale.setScalar(STAGE_S);
      this._liftoff(clamp01((tc - padEnd) / AMB.lift));
      this._aimPrev = this._aimDir = null;
      this._land.q0 = null;
      burn = 1;
    } else if (tc < cruiseEnd) {
      const A = this._arr, s = this._cruise(prog, dt, false);
      (this._pinDir || (this._pinDir = new THREE.Vector3())).copy(this._escDir);
      this._aimCraft(dt, 1 - smooth01(s / 0.7), this.earth.position, 1 - smooth01((prog - A.leave) / (A.at - A.leave)));
      burn = s < 1 ? 1 - smooth01((s - 0.3) / 0.25) : 0;
      this._tmiK = smooth01(s / 0.55);
      setBurn(plume, burn, 1);
    } else {
      u = Math.min((tc - cruiseEnd) / AMB.land, 1);
      this._placeFlight(prog);
      this._descend(u, dt);
    }
    if (u < 0) setGlow(this.glow, 0);
    veil.set(tc < 0.9 ? 1 - smooth01(tc / 0.9) : smooth01((tc - surfEnd) / AMB.fade));

    const step = u >= 0 ? 2 : burn > 0.05 ? 0 : 1;
    this.ambCam = MARS_AMB_CAMS[tc < padEnd ? 0 : tc < liftEnd ? 1 : u < 0 ? step + 2
      : u < LAND_ENTRY ? 4 : u < LAND_FLIP ? 5 : u < 0.88 ? 6 : 7];
    const F = this.flight || (this.flight = this._flightModel());
    const met = this._met(tc, u, prog, F), day = Math.floor(Math.max(0, met) / 86400);
    const date = fmtDate(jdFromDate(new Date(m.departure + 'T00:00:00Z')) + day);
    const stage = u < 0 ? ['Trans-Mars injection', 'Heliocentric cruise'][step]
      : u < LAND_ENTRY ? 'Mars approach' : u < LAND_FLIP ? 'Atmospheric entry' : u < LAND_BURN ? 'Belly-flop & flip' : 'Landing burn';
    caption.set(tc >= landEnd ? `Touchdown · <span class="accent">Starship on Mars</span> · ${date}`
      : tc < padEnd ? 'On the Moon · <span class="accent">refuelled for Mars</span>'
      : tc < liftEnd ? `<span class="accent">Lunar liftoff</span> · ${date}`
      : `${stage} · <span class="accent">${date}</span> · day ${day} of ${Math.round(m.tof_days)}`);
    const fill = () => this._telemetry(tc, u, met, F);
    if (step !== this.activeStep) {
      this.activeStep = step;
      const f2 = (x) => x.toFixed(2), tof = Math.round(m.tof_days);
      panel.set(stepsPanel('Earth → Moon → Mars', `Starship · real ${m.departure.slice(0, 4)} Lambert solution`, [
        ['Departure', 'Lunar liftoff & Trans-Mars Injection', 'Refuelled at the Moon, Starship lifts off and burns onto the transfer arc.',
          `TMI Δv ${f2(F.tmiDv)} km/s · v∞ ${f2(m.v_inf_depart_km_s)} km/s`,
          `C3 = v∞² = ${m.c3_km2_s2.toFixed(2)} km²/s²<br>Δv = √(v∞² + 2μ⊕/r) − v☾ = ${f2(F.vDep)} − ${f2(F.vMoon)} = ${f2(F.tmiDv)} km/s; from low Earth orbit it would take ${f2(F.leoDv)} km/s.`],
        ['Cruise', `${tof}-day coast`, 'Ballistic Lambert arc around the Sun. Engines off the whole way.', '',
          `Lambert’s problem: r₁ (Earth, ${m.departure}), r₂ (Mars, ${m.arrival}) and Δt = ${tof} d fix a single conic. An ideal Hohmann transfer would take ${Math.round(F.hohDays)} d.`],
        ['Landing', 'Entry, descent & landing', 'The thin CO₂ atmosphere sheds most of the arrival speed; a flip and landing burn set Starship down.',
          `v∞ ${f2(m.v_inf_arrive_km_s)} km/s · entry ${f2(F.vEI)} km/s`,
          `v<sub>entry</sub> = √(v∞² + 2μ♂/r) = √(${f2(m.v_inf_arrive_km_s)}² + 2·42,828/${fmtNum(F.rEI)}) = ${f2(F.vEI)} km/s at 125 km`],
      ], step, {
        telem: [[['met', 'Mission time'], ['alt', 'Altitude · lunar'], ['spd', 'Speed · Moon-relative'], ['delay', 'Radio delay']],
          [['met', 'Mission time'], ['spd', 'Speed · heliocentric'], ['sun', 'Sun distance'], ['earth', 'Earth distance'], ['mars', 'Mars distance'], ['delay', 'Radio delay']],
          [['met', 'Mission time'], ['alt', 'Altitude · Mars'], ['spd', 'Speed · Mars-relative'], ['delay', 'Radio delay']]][step],
        src: 'Sources: Lambert solution from this repo’s solver, validated against JPL Horizons · NASA Mars Fact Sheet · ascent and EDL profiles are models',
      }));
      live.fill(panelEl, fill, true);
    } else live.fill(panelEl, fill);
  }

  // True-scale flight: lunar-distance TMI, the solved Lambert arc, a hyperbola from Mars's sphere of
  // influence to the 125 km entry interface, then ~7 minutes of EDL.
  _flightModel() {
    const P = PHYS, m = MISSION_ARC.meta, tof = m.tof_days * 86400, vA = m.v_inf_arrive_km_s, vD = m.v_inf_depart_km_s;
    const rEI = P.R_MARS + 125, rp = P.R_MARS + 30, rLEO = P.R_EARTH + 200;
    const tHyp = (r) => hyperTime(P.MU_MARS, rp, vA, r);
    const F = {
      tof, rEI, tHyp, edl: 420, ascent: 600, burn: 600, tApp: tHyp(P.SOI_MARS) - tHyp(rEI),
      vMoon: circV(P.MU_EARTH, P.MOON_DIST), vDep: hypV(P.MU_EARTH, P.MOON_DIST, vD),
      leoDv: hypV(P.MU_EARTH, rLEO, vD) - circV(P.MU_EARTH, rLEO),
      vEI: hypV(P.MU_MARS, rEI, vA), vLLO: circV(P.MU_MOON, P.R_MOON + 100),
      hohDays: hohmann(P.MU_SUN, P.AU, 1.523679 * P.AU).tof / 86400,
    };
    F.tmiDv = F.vDep - F.vMoon;
    F.tSOI = tof - F.tApp - F.edl;
    const A = MISSION_ARC, n = A.craft.length, dtS = tof / (n - 1);
    F.vel = A.craft.map((_, i) => {
      const a = A.craft[Math.max(i - 1, 0)], b = A.craft[Math.min(i + 1, n - 1)], k = P.AU / (dtS * (Math.min(i + 1, n - 1) - Math.max(i - 1, 0)));
      return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * k;
    });
    F.at = (key, tau) => {
      const f = clamp01(tau / tof) * (n - 1), i = Math.min(Math.floor(f), n - 2), w = f - i;
      const p = (arr) => arr[i].map((x, j) => x + (arr[i + 1][j] - x) * w);
      return key === 'vel' ? F.vel[i] + (F.vel[i + 1] - F.vel[i]) * w : p(A[key]);
    };
    return F;
  }
  // Mission elapsed time in seconds from TMI (negative during the lunar ascent).
  _met(tc, u, prog, F) {
    const liftEnd = AMB.pad + AMB.lift;
    if (tc < AMB.pad) return -F.ascent;
    if (tc < liftEnd) return -F.ascent * (1 - (tc - AMB.pad) / AMB.lift);
    if (u < 0) {
      const pB = 0.02 + 0.55 * (this._joinProg - 0.02);
      return prog < pB ? F.burn * (prog / pB) : F.burn + ((prog - pB) / (this._arr.at - pB)) * (F.tSOI - F.burn);
    }
    if (u < LAND_ENTRY) return F.tSOI + F.tApp - (F.tHyp(this._approachR(u)) - F.tHyp(F.rEI));
    const e = u < LAND_FLIP ? 300 * window01(u, LAND_ENTRY, LAND_FLIP)
      : u < LAND_BURN ? 300 + 60 * window01(u, LAND_FLIP, LAND_BURN) : 360 + 60 * window01(u, LAND_BURN, 1);
    return F.tSOI + F.tApp + e;
  }
  _approachR(u) {
    const x = smooth01(u / LAND_ENTRY);
    return Math.exp(Math.log(PHYS.SOI_MARS) + (Math.log(this.flight.rEI) - Math.log(PHYS.SOI_MARS)) * x);
  }
  _telemetry(tc, u, met, F) {
    const P = PHYS, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * P.AU;
    const tau = Math.min(Math.max(met, 0), F.tof), craft = F.at('craft', tau), earth = F.at('earth', tau);
    const dEarth = Math.hypot(dist(craft, earth), P.MOON_DIST), out = { met: tc < AMB.pad ? 'Pre-launch' : fmtMET(met), delay: fmtDelay(dEarth / P.C) };
    if (tc < AMB.pad + AMB.lift) {
      const k = tc < AMB.pad ? 0 : smooth01((tc - AMB.pad) / AMB.lift);
      return Object.assign(out, { 'alt:l': 'Altitude · lunar', alt: fmtKm(100 * k), 'spd:l': 'Speed · Moon-relative', spd: fmtKms(F.vLLO * k),
        delay: fmtDelay(P.MOON_DIST / P.C), note: k > 0 ? 'Lunar ascent · model profile' : 'On the lunar surface · fully refuelled' });
    }
    if (u < 0 && this.activeStep === 0) {
      return Object.assign(out, { 'alt:l': 'Earth distance', alt: fmtKm(P.MOON_DIST), 'spd:l': 'Speed · Earth-relative',
        spd: fmtKms(F.vMoon + (F.vDep - F.vMoon) * (this._tmiK ?? 0)), delay: fmtDelay(P.MOON_DIST / P.C), note: 'Trans-Mars injection from lunar distance' });
    }
    if (u < 0) {
      return Object.assign(out, { spd: fmtKms(F.at('vel', tau)), sun: `${(Math.hypot(...craft)).toFixed(3)} AU`,
        earth: fmtKm(dEarth), mars: fmtKm(dist(craft, F.at('mars', tau))), note: 'On the solved Lambert arc · heliocentric J2000' });
    }
    if (u < LAND_ENTRY) {
      const r = this._approachR(u);
      return Object.assign(out, { alt: fmtKm(r - P.R_MARS), spd: fmtKms(hypV(P.MU_MARS, r, MISSION_ARC.meta.v_inf_arrive_km_s)),
        note: 'Hyperbolic approach inside Mars’s sphere of influence' });
    }
    const x = window01(u, LAND_ENTRY, LAND_FLIP), y = window01(u, LAND_FLIP, LAND_BURN), z = window01(u, LAND_BURN, 1);
    const alt = u < LAND_FLIP ? 10 + 115 * (1 - smooth01(x)) : u < LAND_BURN ? 10 - 8.5 * smooth01(y) : 1.5 * (1 - smooth01(z));
    const spd = u < LAND_FLIP ? 0.45 + (F.vEI - 0.45) * (1 - smooth01(x)) : u < LAND_BURN ? 0.45 - 0.2 * smooth01(y) : 0.25 * (1 - z) ** 1.5;
    return Object.assign(out, { alt: fmtKm(alt), spd: fmtKms(spd),
      note: u >= 1 ? 'Touchdown · Starship on Mars' : u < LAND_FLIP ? 'Aerobraking, belly-first · EDL model' : u < LAND_BURN ? 'Flip to vertical · EDL model' : 'Landing burn · EDL model' });
  }

  onPlanStart() {
    const d = this.director, tStage = d.timeAt(2);
    this._from = { earth: this.earth.position.clone(), mars: this.mars.position.clone(), moon: this.moonPivot.rotation.y };
    this._moonRate = MARS_PLAN_MOON_RATE;
    // Seeded so the Moon crosses the departure corridor exactly as Lunar Departure ends.
    this._moonA0 = this._corridorA - this._moonRate * d.timeAt(4);
    this._moonOff = wrapPi(this._from.moon - this._moonA0);
    const a = this._moonA0 + this._moonRate * d.timeAt(2, 0.5);
    this.tOrbit = d.timeAt(1);
    this.aPark = this.kit.angleToward(Math.cos(a), -Math.sin(a)) - this.kit.omega * (tStage - this.tOrbit);
    this.craft.scale.setScalar(STAGE_S);
    this.tanker.scale.setScalar(STAGE_S);
    this._aimPrev = this._aimDir = null;
    this.shipLabel.hidden = true;
    setOpacity(this.craft, 1);
    setOpacity(this.tanker, 1);
    setGlow(this.glow, 0);
    veil.set(0);
    this._showPins(true);
  }
  onSeek() { this._aimPrev = this._aimDir = null; }
  onPlanStop() {
    this.craft.scale.setScalar(CRAFT_S);
    this._aimPrev = this._aimDir = null;
    this.kit.hide();
    this.tanker.visible = false;
    this.link.visible = false;
    this.shipLabel.hidden = false;
    this._showPins(false);
    this.activeStep = -1;
    manager.stopFollow();
    this.restartAmbient(0);
    manager.snap = true;
  }
  _showPins(on) {
    for (const { dot, label } of this.pins) { dot.visible = on; label.hidden = !on; }
  }
  orbitAngle(time) { return this.aPark + this.kit.omega * (time - this.tOrbit); }

  runPhase(idx, p, dt = 0) {
    const d = this.director, time = d.timeAt(idx, p), craft = this.craft, plume = craft.userData.plume, kit = this.kit;
    kit.hide();
    this.tanker.visible = false;
    setBurn(plume, 0, 1);
    const settle = smooth01(time / d.timeAt(2));
    this.moonPivot.rotation.y = this._moonA0 + this._moonRate * time + this._moonOff * (1 - settle);

    if (idx <= 3) {
      craft.scale.setScalar(STAGE_S);
      this.earth.position.copy(this._from.earth).lerp(this.E, settle);
      this.mars.position.copy(this._from.mars).lerp(this.marsPts[0], settle);
      this.moonPivot.position.copy(this.earth.position);
      const site = this.moonRMars + 1.55 * STAGE_S + 0.02;

      if (idx === 0) kit.ascent(p, this.orbitAngle(this.tOrbit) - ASC_SWEEP, d.phases[0].dur);
      else if (idx === 1) {
        this.tanker.scale.setScalar(STAGE_S);
        kit.dock(p, this.orbitAngle(time));
      } else if (idx === 2) {
        const depart = kit.point(this.orbitAngle(d.timeAt(2)), _v0);
        const moon = this.moon.getWorldPosition(_v1);
        const ctrl = _v2.copy(depart).add(moon).multiplyScalar(0.5);
        ctrl.y += 9;
        if (p < 0.7) {
          const b = (p / 0.7) * 0.72;
          qbezier(depart, ctrl, moon, b, craft.position);
          pointNose(craft, qbezier(depart, ctrl, moon, Math.min(b + 0.02, 1), _v3).sub(craft.position).normalize());
          setBurn(plume, 1 - smooth01(window01(p, 0.2, 0.24)), 1);
          (this._descentQ || (this._descentQ = new THREE.Quaternion())).copy(craft.quaternion);
          (this._descentFrom || (this._descentFrom = new THREE.Vector3())).copy(craft.position).sub(moon);
        } else {
          const k = easeInOut(window01(p, 0.7, 0.95));
          const from = _v0.copy(moon).add(this._descentFrom || _v2.set(0, this.moonRMars + 7, 0));
          craft.position.copy(from).lerp(_v3.copy(moon).add(_v4.set(0, site, 0)), k);
          craft.quaternion.copy(this._descentQ || _IDENTITY_Q).slerp(_IDENTITY_Q, smooth01(window01(p, 0.7, 0.95)));
          setBurn(plume, 1 - smooth01(window01(p, 0.85, 0.95)), 1);
        }
      } else this._liftoff(p);
      this.progress = 0;
      return;
    }

    craft.scale.setScalar(CRAFT_S);
    if (idx === 4) {
      this._placeFlight(easeInOut(p) * 0.02);
      craft.position.copy(this._departHold(_v1));
      pointNose(craft, this._escDir);
      craft.scale.setScalar(STAGE_S);
      setBurn(plume, 1, 1);
    } else if (idx === 5) {
      // Eased so the TMI/MOI handoffs are velocity-continuous.
      const s = this._cruise(0.02 + easeInOut(p) * 0.9, dt);
      if (s < 1) setBurn(plume, 1 - smooth01((s - 0.85) / 0.15), 1);
    } else if (idx === 6) {
      const pinW = this._placeFlight(0.92 + easeInOut(p) * 0.08);
      this._marsStation(_v3, _v1, _v4);
      const w = smooth01((p - 0.3) / 0.55);
      craft.position.lerp(_v1, w);
      this._aimCraft(dt, pinW);
      if (w <= 0) (this._moiQ || (this._moiQ = new THREE.Quaternion())).copy(craft.quaternion);
      else {
        pointNose(craft, _v3);
        craft.quaternion.slerp(this._moiQ || _IDENTITY_Q, 1 - smooth01((p - 0.3) / 0.45));
      }
      this._depot(_v1, _v3, _v4);
      setBurn(plume, smooth01((p - 0.2) / 0.15) * (1 - smooth01((p - 0.72) / 0.2)), 1);
    } else {
      this._placeFlight(1);
      this._marsStation(_v3, _v1, _v4);
      this._depot(_v1, _v3, _v4);
      const dock = easeInOut(clamp01(p / DOCK));
      craft.position.copy(_v1).lerp(_v5.copy(this.tanker.position).addScaledVector(_v4, -2.2), dock);
      pointNose(craft, _v3);
      linkBetween(this.link, craft.position, this.tanker.position, smooth01((p - DOCK) / 0.08));
    }
  }
  _depot(hover, up, side) {
    this.tanker.visible = true;
    this.tanker.scale.setScalar(CRAFT_S);
    this.tanker.position.copy(hover).addScaledVector(side, 5.8);
    pointNose(this.tanker, up);
    this.link.scale.set(CRAFT_S, 1, CRAFT_S);
  }
  deactivate() {
    super.deactivate();
    this.activeStep = -1;
  }
  // Where the rendered craft leaves Earth's side and where it reaches Mars's.
  _measureArrival() {
    let leave = 0, arrive = 1;
    for (let p = 0; p <= 1; p += 0.0025) {
      this._cruise(p, 0, false);
      if (!leave && this.craft.position.distanceTo(this.earth.position) > this._holdLen + 0.5) leave = p;
      if (this.craft.position.distanceTo(this.mars.position) < 1.4 * this.marsShellR) { arrive = p; break; }
    }
    this._arr = { leave, at: arrive };
    this._placeFlight(0);
  }
  sunward() {
    const moon = this.moon.getWorldPosition(_v6);
    return _v5.copy(this.sunGroup.position).sub(moon).normalize().lerp(_v4.copy(this.earth.position).sub(moon).normalize(), 0.35);
  }
  restartAmbient(t = 0.8) {
    this.amb = t;
    this._aimPrev = this._aimDir = null;
    if (this._land) this._land.q0 = null;
    setOpacity(this.craft, 1);
  }
}
