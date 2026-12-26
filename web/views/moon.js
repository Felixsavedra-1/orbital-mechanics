'use strict';

const MOON_VIEW = { earthR: 16, moonR: 16 * 0.2727, moonOrbit: 92, parkR: 17.8, ship: 0.1, moonRate: 0.006, parkRate: 0.085 };
const LUNAR = { approach: 8, descent: 19, hold: 3, window: 78 };   // screen seconds; window in profile seconds

class EarthMoonView extends MissionView {
  constructor() {
    super();
    this.hud = '<b>Earth · Moon</b><span>384,400 km</span>';
    this.sun.set(0.78, 0.26, -0.55, 0).normalize();
    this.director = new MissionDirector(this);
    this.planTitle = 'Earth → Moon';
    this.planSub = 'Crewed lunar landing · Starship';
    this.planDone = 'Starship stands at the landing site';
    this.reelOrder = [1, 2, 3, 4, 5];
    this.ascentPlay = Staging.playback(9);
    this.descentPlay = easedPlayback(flight.duration('lunarDescent') - LUNAR.window, flight.duration('lunarDescent'), LUNAR.descent, 1.6);
    const landing = LUNAR.approach + LUNAR.descent + LUNAR.hold;
    const atAscent = (label) => this.ascentPlay.inverse(flight.event('earthAscent', label));
    const atDescent = (t) => (LUNAR.approach + LUNAR.descent * this.descentPlay.inverse(t)) / landing;
    const touchdown = (LUNAR.approach + LUNAR.descent) / landing;
    this.model = lunarFlightModel();
    this.steps = lunarSteps(this.model);
    this.stepSources = `Sources: NASA Moon Fact Sheet · Raptor Vacuum Isp (SpaceX) · patched-conic transfer computed live · ascent and descent integrated in astrodynamics/powered_flight.py`;
    const sep = atAscent('Hot staging'), ascentDv = ascentDeltaV();
    this.planPhases = [
      { title: 'Liftoff', sub: 'Super Heavy ascent', dur: 9, reel: { step: 0, cap: 'Liftoff' },
        burns: [[0, 1, ascentDv]], dvLabel: `Δv to orbit ≈ ${ascentDv.toFixed(1)} km/s incl. losses`,
        detail: 'The full stack climbs vertically, then pitches over in a gravity turn. Super Heavy hot-stages away and boosts back to the launch site while Starship finishes the climb to orbit.',
        cues: [[0, 'Liftoff', '33 Raptor engines at full thrust'], [atAscent('Max-Q'), 'Max-Q', 'Peak aerodynamic pressure'],
               [sep, 'Hot staging', 'Starship ignites as Super Heavy separates'], [0.98, 'Orbit insertion', 'Engine cutoff · 200 km parking orbit']],
        shots: [{ az: 1.25, el: 0.10, dist: 30, fov: 40, drift: { az: -0.03 } }, { at: sep, az: 0.75, el: 0.16, dist: 17, drift: { az: 0.05, zoom: 0.03 }, cut: true },
                { at: 0.72, az: 0.5, el: 0.5, dist: 15, tau: 1.6 }] },
      { title: 'Parking Orbit', sub: '~200 km low Earth orbit', dur: 6, reel: { step: 0, cap: 'Parking orbit · <span class="accent">200 km</span> · 7.8 km/s' },
        detail: 'Starship coasts at about 7.8 km/s, circling Earth every 88 minutes while the propellant tanker launches to meet it.',
        cues: [[0.45, 'Orbit confirmed', '7.8 km/s · one lap every 88 minutes']],
        shots: [{ az: 0.5, el: 0.42, dist: 15, drift: { az: 0.06, el: -0.02 }, tau: 1.4 }] },
      { title: 'Orbital Refueling', sub: 'Tanker rendezvous & transfer', dur: 9,
        reel: { step: 1, cap: (p) => p < DOCK ? 'Tanker <span class="accent">rendezvous</span>' : '<span class="accent">Propellant transfer</span> · tanker docked' },
        dvLabel: '≈ 1,200 t propellant',
        detail: 'A tanker closes from above and docks. Refilling in orbit is what gives Starship the Δv for a high-energy departure — the keystone of the whole architecture.',
        cues: [[0.05, 'Tanker rendezvous', 'Closing from above'], [DOCK, 'Hard capture'], [DOCK + 0.1, 'Propellant transfer', 'Cryogenic methane and oxygen flow across']],
        shots: [{ az: 0.95, el: 0.26, dist: 19, pan: [0, 0], drift: { az: 0.04, zoom: -0.03 }, tau: 1.6 }, { at: DOCK - 0.06, az: 2.1, el: 0.3, dist: 12, drift: { az: 0.05 }, cut: true }] },
      { title: 'Trans-Lunar Injection', sub: 'Departure burn', dur: 6, reel: { step: 2, cap: '<span class="accent">Trans-lunar injection</span> · Δv 3.13 km/s' },
        burns: [[0.05, 0.9, 3.1]], dvLabel: 'Δv ≈ 3.1 km/s',
        detail: 'Fired on the far side of Earth from where the Moon will be in three days. The burn stretches the orbit into a long ellipse whose far end meets the moving Moon — a lead-angle intercept.',
        cues: [[0.05, 'TLI ignition', 'Raising apogee to the Moon’s distance'], [0.92, 'Engine cutoff', 'Committed to the Moon']],
        shots: [{ az: 0.55, el: 0.3, dist: 13, drift: { zoom: 0.07, az: -0.03 }, tau: 1.4 }] },
      { title: 'Translunar Coast', sub: '~3-day cislunar cruise', dur: 8, reel: { step: 2, cap: 'Translunar <span class="accent">coast</span> · engines off' },
        detail: 'Engines off. Starship climbs out of Earth’s gravity well, slowing as it goes, while the Moon swings around to the meeting point.',
        cues: [[0.6, 'Lunar sphere of influence', '~66,000 km out, the Moon’s gravity takes over']],
        shots: [{ az: 2.75, el: 0.14, dist: 26, drift: { az: -0.02, zoom: 0.05 }, tau: 2.2 }, { at: 0.55, az: 0.3, el: 0.16, dist: 14, drift: { zoom: 0.06 }, cut: true }] },
      { title: 'Lunar Landing', sub: 'Braking burn & powered descent', dur: landing, cut: LUNAR.approach / landing,
        reel: { step: 3, cap: (p) => p < LUNAR.approach / landing ? 'Lunar approach · <span class="accent">orbit insertion</span>' : p < touchdown ? '<span class="accent">Powered descent</span> · landing site in view' : '<span class="accent">Touchdown</span> · landing site' },
        burns: [[0.05, touchdown, 2.7]], dvLabel: 'Δv ≈ 2.7 km/s (capture + descent)',
        detail: 'Starship flips tail-first to brake into lunar orbit, then flies a fully propulsive descent to an upright touchdown — there is no atmosphere to slow it down.',
        cues: [[0.04, 'Flip & braking burn', 'Capturing into lunar orbit'], [LUNAR.approach / landing, 'Powered descent', 'Guidance targets the landing site'],
               [atDescent(flight.event('lunarDescent', 'Terminal descent')), 'Terminal descent', 'Vertical, throttled down'], [touchdown, 'Touchdown', 'Engines off · on the surface']],
        shots: [{ az: 0.7, el: 0.22, dist: 14, drift: { az: 0.07 }, tau: 1.8 },
                { at: LUNAR.approach / landing, az: 0.42, el: 0.12, dist: 15, drift: { az: 0.05 }, cut: true },
                { at: atDescent(flight.event('lunarDescent', 'Terminal descent') + 6), az: 1.15, el: 0.03, dist: 22, fov: 32, drift: { az: 0.03, zoom: -0.02 }, cut: true },
                { at: touchdown - 0.1, az: 1.75, el: -0.02, dist: 17, drift: { az: 0.03 }, tau: 2.4 }] },
    ];
  }

  build() {
    const { earthR, moonR, moonOrbit, parkR, ship } = MOON_VIEW;
    this.earth = makeEarth(earthR);
    this.root.add(this.earth, makeCircle(moonOrbit, 0x3a3a44, 0.35));
    this.moonPivot = new THREE.Object3D();
    this.moon = makeMoon(moonR);
    this.moon.position.x = moonOrbit;
    this.moonPivot.add(this.moon);
    this.root.add(this.moonPivot);

    this.issPivot = new THREE.Object3D();
    this.issPivot.rotation.x = 51.6 * DEG;
    this.iss = makeISS();
    this.iss.scale.setScalar(ship);
    this.iss.position.x = parkR * 1.04;
    this.issPivot.add(this.iss);
    this.root.add(this.issPivot);

    this.craft = makeStarship(ship);
    this.tanker = makeStarship(ship, { tanker: true });
    this.root.add(this.craft, this.tanker);
    this.labels.add(this.earth, 'Earth', { offset: 20 });
    this.labels.add(this.moon, 'Moon', { offset: 14, faint: true });
    this.reelLabels = [this.labels.add(this.iss, 'ISS', { offset: 12, faint: true })];

    this.kit = new Staging({
      root: this.root, center: new THREE.Vector3(), surfaceR: earthR, orbitR: parkR, tilt: 0.38,
      scale: ship, omega: MOON_VIEW.parkRate, craft: this.craft, tanker: this.tanker,
    });
    this.moonPos = new THREE.Vector3();
    this._occ = [{ c: this.earth.position, r: earthR }, { c: this.moonPos, r: moonR }];
    this.arc = Array.from({ length: 4 }, () => new THREE.Vector3());
    this.trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 160 }, () => new THREE.Vector3())),
      new THREE.LineDashedMaterial({ color: 0x6fd3ff, dashSize: 1.6, gapSize: 1.2, transparent: true, opacity: 0.4, depthWrite: false }));
    this.trail.frustumCulled = false;
    this.root.add(this.trail);
  }
  occluders() { return this._occ; }

  _moonAt(theta, out) { return out.set(Math.cos(theta), 0, -Math.sin(theta)).multiplyScalar(MOON_VIEW.moonOrbit); }

  prepare(seq) {
    const { moonRate, parkRate, moonR } = MOON_VIEW, kit = this.kit, [p0, p1, p2, p3] = this.arc, coast = this.planPhases[4];
    this.seq = seq;
    this.theta0 = Math.atan2(-this.sun.z, this.sun.x) + 1.1 - Math.PI - moonRate * seq.timeAt(5);
    const moon = this._moonAt(this.theta0 + moonRate * seq.timeAt(5), _v0);
    const depart = kit.angleToward(-moon.x, -moon.z), reach = 31;
    kit.point(depart, p0);
    p1.copy(p0).addScaledVector(kit.tangent(depart, _v1), reach);
    const back = _v1.copy(moon).negate().normalize(), side = _v2.crossVectors(_YAXIS, back).normalize();
    p3.copy(moon).addScaledVector(back, moonR * 1.6).addScaledVector(side, -moonR * 1.4);
    p2.copy(p3).addScaledVector(back, 30).addScaledVector(side, 24);
    this.transferSecs = this.planPhases[3].dur + coast.dur;
    this.pace = [parkRate * kit.orbitR / (3 * reach), 0.02];
    p3.y += 1; p2.y += 5;
    this.depart = depart;
    this.approach = null;
    const pos = this.trail.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...cbezier(...this.arc, i / (pos.count - 1), _v3).toArray());
    pos.needsUpdate = true;
    this.trail.computeLineDistances();
    this.approachStart = { r: p3.clone().sub(moon), v: p3.clone().sub(p2).multiplyScalar(3 * this.pace[1]) };
  }
  _parkAngle(time) { return this.depart + MOON_VIEW.parkRate * (time - this.seq.timeAt(3)); }

  animate(dt, speed) {
    this.earth.userData.spin(0.004 * speed * dt);
    this.earth.userData.driftClouds(0.0006 * speed * dt);
    this.issPivot.rotation.y += 0.05 * speed * dt;
  }

  runPhase(idx, p, dt) {
    const ph = this.planPhases[idx], time = this.seq.timeAt(idx, p), kit = this.kit, craft = this.craft, { throttle } = craft.userData;
    const s = p * ph.dur;
    this._moonAt(this.theta0 + MOON_VIEW.moonRate * time, this.moonPos);
    this.moonPivot.rotation.y = this.theta0 + MOON_VIEW.moonRate * time;
    this.rattle = 0;
    this.stacked = false;
    if (idx === 5 && s >= LUNAR.approach) return this.land('moon', 'lunarDescent', this.descentPlay, LUNAR.descent, s - LUNAR.approach);

    this.leaveSite();
    kit.hide();
    throttle(0);
    this.trail.visible = idx === 3 || idx === 4;
    if (idx <= 2) {
      if (idx === 0) {
        kit.ascent(this.ascentPlay.at(p), this._parkAngle(this.seq.timeAt(1)));
        this.stacked = kit.sample.t < kit.sepT;
        this.rattle = kit.sample.thr * (1 - 0.8 * smooth01(kit.sample.alt / 60000));
      } else if (idx === 1) kit.coast(this._parkAngle(time));
      else kit.dock(p, this._parkAngle(time));
      this.up.copy(kit.up);
      this.fwd.copy(kit.fwd);
    } else if (idx <= 4) {
      const T = this.transferSecs, u = hermite(0, 1, this.pace[0] * T, this.pace[1] * T, (idx === 3 ? s : this.planPhases[3].dur + s) / T);
      cbezier(...this.arc, u, craft.position);
      const dir = cbezierTangent(...this.arc, u, _v3);
      this.up.copy(craft.position).normalize().lerp(_YAXIS, smooth01(u / 0.45)).normalize();
      this.fwd.copy(dir);
      headingQuat(dir, this.up, craft.quaternion);
      if (idx === 3) {
        kit.placeTanker(this._parkAngle(time), BERTH + 5 * smooth01(p / 0.6));
        const burn = smooth01(window01(p, 0.03, 0.1)) * (1 - smooth01(window01(p, 0.84, 0.92)));
        throttle(burn, 1);
        this.rattle = burn * 0.4;
      }
    } else this._approach(s / LUNAR.approach);
    this.reflect(...(idx < 4 || (idx === 4 && p < 0.5) ? [this.earth, MOON_VIEW.earthR, [0.18, 0.24, 0.34]] : [this.moon, MOON_VIEW.moonR, [0.12, 0.118, 0.112]]));
  }
  _approach(x) {
    const craft = this.craft;
    if (!this.approach) {
      const { r, v } = this.approachStart, { moonR, moonRate } = MOON_VIEW;
      const drift = _v0.set(-this.moonPos.z, 0, this.moonPos.x).multiplyScalar(-moonRate);
      this.approach = new ApproachPath({ r0: r, v0: v.clone().sub(drift), secs: LUNAR.approach, sweep: 1.25, rEnd: moonR * 1.035, wEnd: 0.2 });
    }
    this.approach.at(x, craft.position, this.up, this.fwd);
    craft.position.add(this.moonPos);
    const { ends, radius0 } = this.approach, entry = Math.atan2(ends.m0, ends.w0 * radius0) / DEG;
    pitchQuat(entry + (180 - entry) * easeInOut(window01(x, 0.02, 0.3)), this.fwd, this.up, craft.quaternion);
    const burn = smooth01(window01(x, 0.24, 0.32)) * (1 - smooth01(window01(x, 0.9, 0.97)));
    craft.userData.throttle(burn, 1);
    this.rattle = burn * 0.35;
  }

  telemetry(idx, p) { return lunarTelemetry(this.model, this, idx, p); }
}
