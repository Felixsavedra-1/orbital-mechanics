'use strict';

const MARS_VIEW = { earthR: 5, moonR: 1.3, marsR: 3.5, sunR: 7, moonDist: 11, parkR: 5.55, ship: 0.03, moonRate: 0.02, parkRate: 0.085, orbitRate: 0.05 };
const HOLD_LEN = 15.2;
const MARS_SHELL = 8;
const MARS_ORBIT_R = 3.89;
const LANDING_HOUR = 0.9;   // rad past local noon
const EDL = { deorbit: 7, entry: 9, landing: 27, hold: 3, window: 80 };   // screen seconds; window in profile seconds

class MarsView extends MissionView {
  constructor() {
    super();
    const m = MISSION_ARC.meta, tof = Math.round(m.tof_days);
    this.hud = `<b>Earth → Mars</b><span>${m.departure.slice(0, 4)} window · ${tof} days</span>`;
    this.craftPts = MISSION_ARC.craft.map((p) => auVecToUnits(p));
    this.earthPts = MISSION_ARC.earth.map((p) => auVecToUnits(p));
    this.marsPts = MISSION_ARC.mars.map((p) => auVecToUnits(p));
    const last = this.last = this.craftPts.length - 1;
    const clear = this.craftPts.findIndex((p, i) => i > 0 && p.distanceTo(this.earthPts[i]) > HOLD_LEN + 6);
    this.join = clear / last;
    this.escape = this.craftPts[clear].clone().sub(this.earthPts[clear]).normalize();
    this.corridor = Math.atan2(-this.escape.z, this.escape.x);
    this._buildDeparture();

    this.director = new MissionDirector(this);
    this.model = marsFlightModel();
    this.steps = marsSteps(this.model);
    this.stepSources = 'Sources: Lambert solution from this repo’s solver, validated against JPL Horizons · NASA Mars Fact Sheet · entry and landing integrated in astrodynamics/powered_flight.py';
    this.planTitle = 'Earth → Moon → Mars';
    this.planSub = 'Crewed Mars campaign · Starship';
    this.planDone = `Starship on Mars · arrived ${m.arrival}`;
    this.planTransfer = m;
    this.reelOrder = [3, 4, 5, 8];
    this.ascentPlay = Staging.playback(8);
    this.landPlay = {};
    this.heatPeak = {};
    for (const name of ['marsDirect', 'marsOrbital']) {
      const T = flight.duration(name), P = FLIGHT_PROFILES[name];
      this.landPlay[name] = easedPlayback(T - EDL.window, T, EDL.landing, 1.6);
      this.heatPeak[name] = Math.max(...P.q.map((q, i) => q * P.spd[i]));
    }
    this.planPhases = this._phases(m, tof);
  }

  _phases(m, tof) {
    const F = this.model, atAscent = (label) => this.ascentPlay.inverse(flight.event('earthAscent', label)), sep = atAscent('Hot staging'), ascentDv = ascentDeltaV();
    const total = EDL.deorbit + EDL.entry + EDL.landing + EDL.hold, globe = EDL.deorbit + EDL.entry, flipT = flight.event('marsOrbital', 'Flip & landing burn');
    const flip = (globe + EDL.landing * this.landPlay.marsOrbital.inverse(flipT)) / total, down = (globe + EDL.landing) / total;
    const date = (days) => fmtDate(jdFromDate(new Date(`${m.departure}T00:00:00Z`)) + days);
    const day = (p) => Math.round(p * tof);
    return [
      { title: 'Ascent to LEO', sub: 'Super Heavy ascent', dur: 8, reel: { step: 0, cap: '' },
        burns: [[0, 1, ascentDv]], dvLabel: `Δv to orbit ≈ ${ascentDv.toFixed(1)} km/s incl. losses`,
        detail: 'Super Heavy lifts the stack and hot-stages away; Starship finishes the climb to a low parking orbit — the staging point for everything that follows.',
        cues: [[0, 'Liftoff', '33 Raptor engines at full thrust'], [atAscent('Max-Q'), 'Max-Q', 'Peak aerodynamic pressure'], [sep, 'Hot staging', 'Super Heavy boosts back to the pad'], [0.98, 'Orbit insertion', '200 km parking orbit']],
        shots: [{ az: 1.2, el: 0.12, dist: 30, fov: 40, drift: { az: -0.03 } }, { at: sep, az: 0.7, el: 0.18, dist: 17, drift: { az: 0.05, zoom: 0.03 }, cut: true }, { at: 0.72, az: 0.5, el: 0.45, dist: 15, tau: 1.6 }] },
      { title: 'Orbital Refueling', sub: 'Tanker rendezvous & transfer', dur: 8, reel: { step: 0, cap: '' }, dvLabel: '≈ 1,200 t propellant',
        detail: 'Tankers top off Starship in low Earth orbit. In-orbit refilling is the keystone — it is what makes a fully fuelled departure possible at all.',
        cues: [[0.05, 'Tanker rendezvous'], [DOCK, 'Hard capture'], [DOCK + 0.1, 'Propellant transfer']],
        shots: [{ az: 0.95, el: 0.28, dist: 19, pan: [0, 0], drift: { az: 0.04, zoom: -0.03 }, tau: 1.6 }, { at: DOCK - 0.06, az: 2.1, el: 0.32, dist: 12, drift: { az: 0.05 }, cut: true }] },
      { title: 'Lunar Staging', sub: 'Transit to the Moon', dur: 10, reel: { step: 0, cap: '' },
        burns: [[0, 0.24, 3.1], [0.7, 0.95, 2.7]], dvLabel: 'TLI 3.1 + landing 2.7 km/s',
        detail: 'Starship transits to the Moon and lands — proving crewed deep-space operations and consolidating propellant and crew before the interplanetary leg.',
        cues: [[0.02, 'Trans-lunar injection'], [0.24, 'Engine cutoff', 'Coasting to the Moon'], [0.7, 'Powered descent'], [0.95, 'Touchdown', 'Refuelling on the surface']],
        shots: [{ az: 0.5, el: 0.2, dist: 16, drift: { zoom: 0.05 }, tau: 1.6 }, { at: 0.42, az: 0.45, el: 0.35, dist: 18, drift: { az: 0.05, zoom: -0.03 }, tau: 1.8 }] },
      { title: 'Lunar Departure', sub: 'Lift off from the Moon', dur: 7, reel: { step: 0, cap: `<span class="accent">Lunar liftoff</span> · ${m.departure}` },
        burns: [[0, 1, 2.6]], dvLabel: 'Δv ≈ 2.6 km/s to escape',
        detail: 'Out of the Moon’s shallow gravity well — one sixth of Earth’s — Starship lifts off and aligns with the Trans-Mars Injection vector.',
        cues: [[0.05, 'Lunar liftoff'], [0.7, 'Pitch-over', 'Aligning with the departure asymptote']],
        shots: [{ az: 0.9, el: 0.16, dist: 15, drift: { az: 0.04, zoom: 0.05 } }] },
      { title: 'Trans-Mars Injection', sub: 'Onto the transfer arc', dur: 6, reel: { step: 0, cap: `Trans-Mars injection · <span class="accent">${m.departure}</span>` },
        burns: [[0, 1, F.tmiDv * 0.6]], dvLabel: `Δv ≈ ${F.tmiDv.toFixed(1)} km/s · v∞ ${m.v_inf_depart_km_s.toFixed(2)} km/s · C3 ${m.c3_km2_s2.toFixed(1)}`,
        detail: 'The departure burn places Starship on the solved Lambert transfer — the actual heliocentric arc of the launch window, not an idealised ellipse.',
        cues: [[0.03, 'TMI ignition', `Burning to v∞ ${m.v_inf_depart_km_s.toFixed(2)} km/s`]],
        shots: [{ az: 2.7, el: 0.16, dist: 14, drift: { az: -0.06, zoom: 0.04 }, tau: 2 }] },
      { title: 'Heliocentric Cruise', sub: `${tof}-day ballistic coast`, dur: 14, reel: { step: 1, cap: (p) => { const d = day(this._cruiseProg(p)); return `Heliocentric cruise · <span class="accent">${date(d)}</span> · day ${d} of ${tof}`; } },
        burns: [[0, 0.16, F.tmiDv * 0.4]],
        detail: `The minimum-energy solution of the launch window — the porkchop optimum. Starship is aimed not at where Mars is, but where Mars will be in ${tof} days; the transfer angle and Mars’s lead angle come from the real ephemeris.`,
        cues: [[0.16, 'Engine cutoff', 'Ballistic from here to Mars'], [invEaseInOut(0.48 / 0.9), `Day ${Math.round(tof / 2)} · halfway`, 'Falling around the Sun, engines off'],
               [invEaseInOut(0.78 / 0.9), 'Mars approach', `Day ${Math.round(tof * 0.8)} · targeting the entry corridor`]],
        shots: [{ az: 0.35, el: 0.16, dist: 14, drift: { zoom: 0.12 }, tau: 1.6 }, { at: 0.24, az: 1.5, el: 0.6, dist: 5500, drift: { az: 0.03, zoom: -0.03 }, tau: 2.6 }, { at: 0.84, az: 0.35, el: 0.14, dist: 17, drift: { zoom: -0.03 }, cut: true }] },
      { title: 'Mars Orbit Insertion', sub: 'Arrival & capture', dur: 9, reel: { step: 2, cap: '' },
        burns: [[0.33, 0.7, 0.6]], dvLabel: `Aerocapture + ~0.6 km/s trim (${F.capDv.toFixed(1)} km/s all-propulsive)`,
        detail: `Arriving at v∞ ${m.v_inf_arrive_km_s.toFixed(2)} km/s, Starship skims the thin Martian atmosphere to shed most of its speed, then trims into low orbit alongside the pre-positioned depot.`,
        cues: [[0.08, 'Aerocapture pass', 'The atmosphere does most of the braking'], [0.34, 'Capture burn'], [0.92, 'Captured', 'Low Mars orbit · depot in sight']],
        shots: [{ az: 0.6, el: 0.34, dist: 17, drift: { az: 0.07 }, tau: 2 }] },
      { title: 'Depot Rendezvous', sub: 'Refuelling above Mars', dur: 8, reel: { step: 2, cap: '' }, dvLabel: 'Station-keeping · propellant transfer',
        detail: 'Starship berths with the tanker depot in low Mars orbit and hooks up the transfer line — topping off ahead of the descent and the ride home.',
        cues: [[0.05, 'Depot approach'], [DOCK, 'Berthed'], [DOCK + 0.08, 'Propellant transfer', 'Topping off for the descent']],
        shots: [{ az: 0.95, el: 0.28, dist: 19, pan: [0, 0], drift: { az: 0.05, zoom: -0.03 }, tau: 1.8 }, { at: DOCK - 0.06, az: 2.2, el: 0.32, dist: 12, drift: { az: 0.05 }, cut: true }] },
      { title: 'Entry, Descent & Landing', sub: 'Belly-flop, flip & touchdown', dur: total, cut: globe / total,
        reel: { step: 2, cap: (p) => p < EDL.deorbit / total ? `Mars approach · <span class="accent">${m.arrival}</span>` : p < globe / total ? '<span class="accent">Atmospheric entry</span> · heat shield forward'
          : p < flip ? 'Belly-flop · <span class="accent">terminal glide</span>' : p < down ? '<span class="accent">Flip & landing burn</span>' : `Touchdown · <span class="accent">Starship on Mars</span> · ${m.arrival}` },
        burns: [[0.03, 0.12, 0.1], [flip, down, F.landDv]], dvLabel: `Deorbit 0.1 + landing burn ${F.landDv.toFixed(2)} km/s`,
        detail: 'A short burn drops Starship out of orbit. It enters belly-first and lets the thin CO₂ atmosphere shed over 97% of its energy, then flips tail-down and lands on its Raptors.',
        cues: [[0.03, 'Deorbit burn'], [EDL.deorbit / total, 'Entry interface', '125 km · heat shield forward'], [globe / total, 'Terminal glide', 'Belly-first, bleeding off speed'],
               [flip, 'Flip & landing burn', 'Three Raptors relight'], [down, 'Touchdown', 'Starship is on Mars']],
        shots: [{ az: 0.7, el: 0.32, dist: 15, drift: { az: 0.06 }, tau: 1.8 }, { at: EDL.deorbit / total - 0.02, az: 1.15, el: 0.26, dist: 15, drift: { az: 0.04 }, tau: 1.8 },
                { at: globe / total, az: 1.1, el: 0.06, dist: 15, drift: { az: 0.03 }, cut: true }, { at: flip + 0.13, az: 0.75, el: 0.0, dist: 20, fov: 34, drift: { az: 0.05 }, cut: true },
                { at: down - 0.09, az: 1.8, el: -0.02, dist: 17, drift: { az: 0.03 }, tau: 2.4 }] },
    ];
  }

  build() {
    const V = MARS_VIEW, root = this.root;
    this.sunGroup = makeSun(V.sunR);
    this.earth = makeEarth(V.earthR);
    this.mars = makePlanet('Mars', V.marsR);
    this.mars.rotation.z = 25.19 * DEG;
    this.moon = makeMoon(V.moonR);
    this.moon.position.x = V.moonDist;
    this.moon.userData.surface.rotation.z = 0.9;   // keeps the map's pinched pole away from the landing site
    this.moonPivot = new THREE.Object3D();
    this.moonPivot.add(this.moon);
    root.add(this.sunGroup, this.earth, this.mars, this.moonPivot);
    root.add(makeOrbitLine(MISSION_ARC.earthOrbit.map((p) => auVecToUnits(p)), 0x2f6ab3, 0.45), makeOrbitLine(MISSION_ARC.marsOrbit.map((p) => auVecToUnits(p)), 0xb5400a, 0.45));

    const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.craftPts), new THREE.LineDashedMaterial({ color: 0x6fd3ff, dashSize: 2, gapSize: 1.4, transparent: true, opacity: 0.7, depthWrite: false }));
    arc.computeLineDistances();
    const pin = new THREE.SphereGeometry(0.45, 16, 16), pinMat = new THREE.MeshBasicMaterial({ color: 0x6fd3ff });
    this.chart = new THREE.Group();
    this.chart.add(arc);
    root.add(this.chart);
    this.chartLabels = [[0, 'TMI'], [this.last >> 1, 'Mid-cruise'], [this.last, 'Arrival']].map(([i, name]) => {
      const dot = new THREE.Mesh(pin, pinMat);
      dot.position.copy(this.craftPts[i]);
      this.chart.add(dot);
      return this.labels.add(dot, name, { offset: 8, faint: true });
    });

    this.craft = makeStarship(V.ship);
    this.tanker = makeStarship(V.ship, { tanker: true });
    this.glow = makeEntryGlow();
    this.craft.add(this.glow);
    root.add(this.craft, this.tanker);
    this.chartLabels.push(this.labels.add(this.craft, 'Starship', { offset: 12, priority: 2 }));
    this.labels.add(this.sunGroup, 'Sun', { offset: 16 });
    this.labels.add(this.earth, 'Earth', { offset: 16 });
    this.labels.add(this.moon, 'Moon', { offset: 10, faint: true });
    this.labels.add(this.mars, 'Mars', { offset: 14 });
    this.reelLabels = [];

    this.kit = new Staging({
      root, center: this.earth.position, surfaceR: V.earthR, orbitR: V.parkR, tilt: 0.4, scale: V.ship, omega: V.parkRate, craft: this.craft, tanker: this.tanker,
    });
    this.moonPos = new THREE.Vector3();
    this._occ = [{ c: this.sunGroup.position, r: V.sunR, emits: true }, { c: this.earth.position, r: V.earthR }, { c: this.mars.position, r: V.marsR }, { c: this.moonPos, r: V.moonR }];
    this._planArrival();
  }
  occluders() { return this._occ; }

  _buildDeparture() {
    const rel = (p) => this._along(this.craftPts, p, new THREE.Vector3()).sub(this._along(this.earthPts, p, _v0)), j = this.join, d = 0.5 / this.last;
    this.climb = { p0: this.escape.clone().multiplyScalar(HOLD_LEN), p1: rel(j), m1: rel(j + d).sub(rel(j - d)).multiplyScalar((j - 0.02) / (2 * d)) };
  }
  _along(pts, prog, out) {
    const f = clamp01(prog) * this.last, i = Math.min(Math.floor(f), this.last - 1);
    return out.copy(pts[i]).lerp(pts[i + 1], f - i);
  }
  _cruiseProg(p) { return 0.02 + easeInOut(p) * 0.9; }

  _cruisePoint(prog, out) {
    const s = (prog - 0.02) / (this.join - 0.02);
    if (s < 1) {
      const { p0, p1, m1 } = this.climb, x = clamp01(s), x2 = x * x, x3 = x2 * x;
      return this._along(this.earthPts, prog, out).addScaledVector(p0, 2 * x3 - 3 * x2 + 1).addScaledVector(p1, 3 * x2 - 2 * x3).addScaledVector(m1, x3 - x2);
    }
    this._along(this.craftPts, prog, out);
    const mars = this._along(this.marsPts, prog, _v6), rel = _v5.subVectors(out, mars), d = rel.length(), hold = smooth01((prog - 0.55) / 0.25);
    const range = Math.pow(Math.pow(d, 6) + Math.pow(MARS_SHELL, 6), 1 / 6);
    return out.addScaledVector(rel.divideScalar(Math.max(d, 1e-6)), (range - d) * hold);
  }
  _placeBodies(prog) {
    this._along(this.earthPts, prog, this.earth.position);
    this._along(this.marsPts, prog, this.mars.position);
    this.moonPivot.position.copy(this.earth.position);
  }

  _planArrival() {
    const at = (prog, out) => this._cruisePoint(prog, out).sub(this._along(this.marsPts, prog, _v4));
    const p = this._cruiseProg(1), r0 = at(p, new THREE.Vector3()), r1 = at(p - 0.002, new THREE.Vector3());
    const heading = r0.clone().sub(r1), sun = this._along(this.marsPts, 1, new THREE.Vector3()).negate().normalize();
    const capture = new ApproachPath({ r0, v0: heading.clone().setLength(0.9), plane: heading, secs: 9, sweep: 0, rEnd: MARS_ORBIT_R, wEnd: MARS_VIEW.orbitRate });
    const later = MARS_VIEW.orbitRate * 8 + 0.75 + this._entryArc('marsOrbital');
    capture.ends.sweep = clampSweep(Math.atan2(sun.dot(capture.b), sun.dot(capture.a)) + LANDING_HOUR - later);
    this.arrival = { capture, sun };
  }
  _entryArc(name) { const { range } = FLIGHT_PROFILES[name]; return range[range.length - 1] / (PHYS.R_MARS * 1000); }

  prepare(seq) {
    this.seq = seq;
    this.moonA0 = this.corridor - MARS_VIEW.moonRate * seq.timeAt(4);
    const a = this.moonA0 + MARS_VIEW.moonRate * seq.timeAt(2, 0.7);
    this.parkA = this.kit.angleToward(Math.cos(a), -Math.sin(a)) - Math.PI;
    this.profile = seq.order.includes(7) ? 'marsOrbital' : 'marsDirect';
    this.descent = this._planEntry(this.profile);
  }
  _planEntry(name) {
    const R = MARS_VIEW.marsR, P = FLIGHT_PROFILES[name], capture = this.arrival.capture, { up, fwd } = this;
    const rate = (flight.duration(name) - EDL.window) / EDL.entry, km = R / (PHYS.R_MARS * 1000);
    const wEnd = (P.spd[0] * Math.cos(P.fpa[0] * DEG) / (PHYS.R_MARS * 1000)) * rate, rEnd = R + P.alt[0] * km, rEndRate = P.spd[0] * Math.sin(P.fpa[0] * DEG) * km * rate;
    let path;
    if (name === 'marsOrbital') {
      capture.basis(capture.ends.sweep + MARS_VIEW.orbitRate * this.planPhases[7].dur, up, fwd);
      path = new ApproachPath({ r0: up.clone().multiplyScalar(MARS_ORBIT_R), v0: fwd.clone().multiplyScalar(MARS_VIEW.orbitRate * MARS_ORBIT_R), secs: EDL.deorbit, sweep: 0.75, rEnd, rEndRate, wEnd });
    } else {
      const site = Math.atan2(this.arrival.sun.dot(capture.b), this.arrival.sun.dot(capture.a)) + LANDING_HOUR;
      capture.basis(site - this._entryArc(name) - 0.8, up, fwd);
      path = new ApproachPath({ r0: up.clone().multiplyScalar(R * 2.3), v0: fwd.clone().multiplyScalar(0.7).addScaledVector(up, -0.7), secs: EDL.deorbit, sweep: 0.8, rEnd, rEndRate, wEnd });
    }
    return { path, rate, km };
  }

  animate(dt, speed) {
    animateSun(this.sunGroup, dt, speed);
    this.earth.userData.spin(0.004 * speed * dt);
    this.earth.userData.driftClouds(0.0006 * speed * dt);
    const wide = rig.logD > Math.log(250) && !this.site;
    this.chart.visible = wide;
    for (const l of this.chartLabels) l.hidden = !wide;
  }

  runPhase(idx, p, dt) {
    const ph = this.planPhases[idx], time = this.seq.timeAt(idx, p), s = p * ph.dur, { craft, kit } = this, { throttle } = craft.userData, globe = EDL.deorbit + EDL.entry;
    this.rattle = 0;
    this.stacked = false;
    if (idx === 8 && s >= globe) return this.land('mars', this.profile, this.landPlay[this.profile], EDL.landing, s - globe);

    this.leaveSite();
    kit.hide();
    throttle(0);
    setGlow(this.glow, 0);
    craft.userData.fold(0);
    craft.userData.deployLegs(0);
    this._placeBodies(idx < 4 ? 0 : idx === 4 ? easeInOut(p) * 0.02 : idx === 5 ? this._cruiseProg(p) : this._cruiseProg(1));
    this.moonPivot.rotation.y = this.moonA0 + MARS_VIEW.moonRate * time;
    this.moonPivot.updateMatrixWorld(true);
    this.moon.getWorldPosition(this.moonPos);

    if (idx <= 1) {
      const a = this.parkA + MARS_VIEW.parkRate * (time - this.seq.timeAt(2));
      if (idx === 0) {
        kit.ascent(this.ascentPlay.at(p), this.parkA + MARS_VIEW.parkRate * (this.seq.timeAt(1) - this.seq.timeAt(2)));
        this.stacked = kit.sample.t < kit.sepT;
        this.rattle = kit.sample.thr * (1 - 0.8 * smooth01(kit.sample.alt / 60000));
      } else kit.dock(p, a);
      this.up.copy(kit.up);
      this.fwd.copy(kit.fwd);
    } else if (idx === 2) this._toMoon(p);
    else if (idx === 3) this._liftoff(p);
    else if (idx === 4) {
      craft.position.copy(this.earth.position).addScaledVector(this.escape, HOLD_LEN);
      this._fly(this.escape);
      throttle(smooth01(p / 0.06), 1);
      this.rattle = 0.35;
    } else if (idx === 5) {
      const prog = this._cruiseProg(p);
      this._cruisePoint(prog, craft.position);
      this._fly(_v3.copy(this._cruisePoint(Math.min(prog + 0.004, 0.921), _v1)).sub(this._cruisePoint(prog - 0.004, _v2)).normalize());
      throttle(1 - smooth01(window01(p, 0.13, 0.17)), 1);
    } else if (idx === 6) this._capture(p);
    else if (idx === 7) this._berth(p);
    else this._entry(s);
    this.reflect(...(idx < 2 || idx === 4 || (idx === 5 && p < 0.4) ? [this.earth, MARS_VIEW.earthR, [0.18, 0.24, 0.34]]
      : idx < 4 ? [this.moon, MARS_VIEW.moonR, [0.12, 0.118, 0.112]] : [this.mars, MARS_VIEW.marsR, [0.33, 0.17, 0.09]]));
  }
  _fly(dir) {
    this.up.copy(_YAXIS);
    this.fwd.copy(dir);
    headingQuat(dir, _YAXIS, this.craft.quaternion);
  }

  _padHeight() { return MARS_VIEW.moonR + SHIP_GROUND * MARS_VIEW.ship; }
  _toMoon(p) {
    const { craft, kit } = this, from = kit.point(this.parkA, _v0), pad = _v1.copy(this.moonPos), hover = this._padHeight() + 0.4;
    const gate = _v2.copy(pad).addScaledVector(_YAXIS, hover), reach = 9, launch = kit.tangent(this.parkA, _v3).multiplyScalar(reach).add(from);
    const back = _v5.subVectors(this.earth.position, this.moonPos).setY(0).normalize(), arrive = _v4.copy(gate).addScaledVector(back, 3.4).addScaledVector(_v6.crossVectors(_YAXIS, back), 7).addScaledVector(_YAXIS, 1.2);
    kit.radial(this.parkA, this.up);
    if (p < 0.7) {
      const secs = 0.7 * this.planPhases[2].dur, u = hermite(0, 1, (MARS_VIEW.parkRate * kit.orbitR / (3 * reach)) * secs, 0, p / 0.7);
      cbezier(from, launch, arrive, gate, u, craft.position);
      const dir = cbezierTangent(from, launch, arrive, gate, Math.min(u, 0.999), _v3);
      this.up.lerp(_YAXIS, smooth01(u / 0.5)).normalize();
      this.fwd.copy(dir);
      headingQuat(dir, this.up, craft.quaternion);
      const turn = smooth01(window01(p, 0.3, 0.68));
      craft.quaternion.slerp(_IDENTITY_Q, turn);
    } else {
      const k = easeInOut(window01(p, 0.7, 0.95));
      craft.position.copy(pad).addScaledVector(_YAXIS, hover + (this._padHeight() - hover) * k);
      craft.quaternion.identity();
      this.up.copy(_YAXIS);
    }
    craft.userData.deployLegs(smooth01(window01(p, 0.72, 0.85)));
    craft.userData.throttle(Math.max(1 - smooth01(window01(p, 0.2, 0.26)), 0.6 * smooth01(window01(p, 0.5, 0.56)) * (1 - smooth01(window01(p, 0.93, 0.96)))), 1);
  }
  _liftoff(p) {
    const craft = this.craft, start = _v0.copy(this.moonPos).addScaledVector(_YAXIS, this._padHeight()), hold = _v5.copy(this.earth.position).addScaledVector(this.escape, HOLD_LEN);
    const rise = _v1.copy(start).addScaledVector(_YAXIS, 1.3), join = _v2.copy(hold).addScaledVector(this.escape, -1.5), k = smooth01(p) * (0.4 + 0.6 * p);
    cbezier(start, rise, join, hold, k, craft.position);
    const dir = cbezierTangent(start, rise, join, hold, clamp01(k), _v3);
    this.up.copy(_YAXIS);
    this.fwd.copy(this.escape);
    headingQuat(dir, _v4.copy(this.escape).negate().lerp(_YAXIS, smooth01(k / 0.8)), craft.quaternion);
    craft.userData.deployLegs(1 - smooth01(window01(p, 0.15, 0.4)));
    craft.userData.throttle(smooth01(p / 0.05), 1);
    this.rattle = 0.5 * smooth01(p / 0.05);
  }

  _orbitPose(angle, pitch) {
    const { craft, up, fwd } = this;
    this.arrival.capture.basis(angle, up, fwd);
    craft.position.copy(this.mars.position).addScaledVector(up, MARS_ORBIT_R);
    pitchQuat(pitch, fwd, up, craft.quaternion);
  }
  _capture(p) {
    const { capture } = this.arrival, { craft, up, fwd } = this;
    capture.at(p, craft.position, up, fwd);
    craft.position.add(this.mars.position);
    const { ends, radius0 } = capture, inbound = Math.atan2(ends.m0, ends.w0 * radius0) / DEG;
    pitchQuat(inbound + (180 - inbound) * easeInOut(window01(p, 0.04, 0.32)) - 180 * easeInOut(window01(p, 0.72, 1)), fwd, up, craft.quaternion);
    const burn = smooth01(window01(p, 0.33, 0.4)) * (1 - smooth01(window01(p, 0.64, 0.7)));
    craft.userData.throttle(burn, 1);
    this.rattle = 0.35 * burn;
    this._depot(3.4 + 9 * (1 - p));
  }
  _berth(p) {
    this._orbitPose(this.arrival.capture.ends.sweep + MARS_VIEW.orbitRate * p * this.planPhases[7].dur, 0);
    this._depot(BERTH + 3.4 * (1 - easeInOut(clamp01(p / DOCK))));
    this.kit.connect(p);
  }
  _depot(gap) {
    const t = this.tanker;
    t.visible = true;
    t.position.copy(this.craft.position).addScaledVector(this.up, gap * MARS_VIEW.ship);
    pitchQuat(0, this.fwd, _v3.copy(this.up).negate(), t.quaternion);
  }
  _entry(s) {
    const { path, rate, km } = this.descent, { craft, up, fwd } = this, orbital = this.profile === 'marsOrbital';
    if (s < EDL.deorbit) {
      const x = s / EDL.deorbit;
      path.at(x, craft.position, up, fwd);
      const flip = orbital ? 180 * (easeInOut(window01(x, 0.02, 0.22)) - easeInOut(window01(x, 0.5, 0.9))) : 0;
      pitchQuat(flip + 12 * smooth01(window01(x, 0.6, 1)), fwd, up, craft.quaternion);
      if (orbital) {
        craft.userData.throttle(0.7 * smooth01(window01(x, 0.22, 0.27)) * (1 - smooth01(window01(x, 0.42, 0.47))), 1);
        if (x < 0.5) this._depotAdrift(s);
      }
    } else {
      const f = this.sample = flight.at(this.profile, (s - EDL.deorbit) * rate, this.sample);
      path.basis(path.ends.sweep + f.range / (PHYS.R_MARS * 1000), up, fwd);
      craft.position.copy(up).multiplyScalar(MARS_VIEW.marsR + f.alt * km);
      pitchQuat(f.pitch, fwd, up, craft.quaternion);
      const heat = Math.sqrt((f.q * f.spd) / this.heatPeak[this.profile]);
      setGlow(this.glow, heat);
      craft.userData.fold(0.25 + 0.15 * Math.sin(clock.elapsedTime * 1.7));
      this.rattle = 0.7 * heat;
    }
    craft.position.add(this.mars.position);
  }
  _depotAdrift(s) {
    const { capture } = this.arrival, t = this.tanker;
    capture.basis(capture.ends.sweep + MARS_VIEW.orbitRate * (this.planPhases[7].dur + s), _v3, _v4);
    t.visible = true;
    t.position.copy(this.mars.position).addScaledVector(_v3, MARS_ORBIT_R + (BERTH + 6 * smooth01(s / 3)) * MARS_VIEW.ship);
    pitchQuat(0, _v4, _v3.negate(), t.quaternion);
  }

  telemetry(idx, p) { return marsTelemetry(this.model, this, idx, p); }
}

function clampSweep(a) {
  a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return Math.max(0.45, Math.min(a, 3.4));
}
