'use strict';

const MOON_S = 0.6;
const MOON_RATE = 0.06;
const LEO_OMEGA = 0.39;
const MOON_AMB_CAMS = [
  { back: 10, up: 3.6, az: 1.35, tau: 0.8, cut: true },
  { back: 9, up: 2.2, az: 1.6, tau: 0.7 },
  { back: 12, up: 3, az: 1.1, tau: 0.7 },
  { back: 58, up: 24, az: 1.35, tau: 1 },
  { back: 9, up: 2, az: 0.5, tau: 0.8 },
];
const LOOP_SECS = 25;
const LOI_END = 0.4;
const TOUCH = 0.9;
const TLI_SPLIT = 0.35;
const _noseDummy = new THREE.Object3D();
const noseQuat = (dir, out) => {
  _noseDummy.position.set(0, 0, 0);
  pointNose(_noseDummy, dir);
  return out.copy(_noseDummy.quaternion);
};

class EarthMoonView extends View {
  constructor() {
    super({ pos: new THREE.Vector3(0, 60, 200), target: new THREE.Vector3(), min: 30, max: 900 });
    this.hud = '<b>Earth · Moon</b><span>384,400 km</span>';
    this.sun.set(1, 0.5, 0.7, 0).normalize();
    this.director = new MissionDirector(this);
    this.planTitle = 'Earth → Moon';
    this.planSub = 'Crewed lunar landing · Starship';
    this.planDone = 'Starship stands at the landing site';
    this.planZoom = { min: 3, max: 400 };
    this.planPhases = [
      { title: 'Liftoff', sub: 'Super Heavy ascent', dur: 5, cam: [15, 2.5, 1.15, 0.5],
        burns: [[0, 1, 9.4]], dvLabel: 'Δv to orbit ≈ 9.4 km/s incl. losses',
        detail: 'The full stack climbs vertically, then pitches over in a gravity turn. Super Heavy hot-stages away and boosts back to the launch site while Starship finishes the climb to orbit.',
        cues: [[0.02, 'Liftoff', '33 Raptor engines at full thrust'], [0.22, 'Max-Q', 'Peak aerodynamic pressure'],
               [SEP, 'Hot staging', 'Starship ignites as Super Heavy separates'], [0.97, 'Orbit insertion', 'Engine cutoff · 200 km parking orbit']] },
      { title: 'Parking Orbit', sub: '~200 km low Earth orbit', dur: 4, cam: [10, 3.6, 1.35, 0.6],
        detail: 'Starship coasts at about 7.8 km/s, circling Earth every 90 minutes while the propellant tanker launches to meet it.',
        cues: [[0.45, 'Orbit confirmed', '7.8 km/s · one lap every 90 minutes']] },
      { title: 'Orbital Refueling', sub: 'Tanker rendezvous & transfer', dur: 6, cam: [9, 2.2, 1.6, 0.5],
        dvLabel: '≈ 1,200 t propellant',
        detail: 'A tanker closes from a trailing slot and docks. Refilling in orbit is what gives Starship the Δv for a high-energy departure — the keystone of the whole architecture.',
        cues: [[0.05, 'Tanker rendezvous', 'Closing from a trailing slot'], [DOCK, 'Hard capture'],
               [DOCK + 0.1, 'Propellant transfer', 'Cryogenic methane and oxygen flow across']] },
      { title: 'Trans-Lunar Injection', sub: 'Departure burn', dur: 4, cam: [12, 3, 1.1, 0.5],
        burns: [[0.05, 0.9, 3.1]], dvLabel: 'Δv ≈ 3.1 km/s',
        detail: 'Fired on the far side of Earth from where the Moon will be in three days. The burn stretches the orbit into a long ellipse whose far end meets the moving Moon — a lead-angle intercept.',
        cues: [[0.05, 'TLI ignition', 'Raising apogee to the Moon’s distance'], [0.92, 'Engine cutoff', 'Committed to the Moon']] },
      { title: 'Translunar Coast', sub: '~3-day cislunar cruise', dur: 5, cam: [58, 24, 1.35, 0.9],
        detail: 'Engines off. Starship climbs out of Earth’s gravity well, slowing as it goes, while the Moon swings around to the meeting point.',
        cues: [[0.6, 'Lunar sphere of influence', '~66,000 km out, the Moon’s gravity takes over']] },
      { title: 'Lunar Landing', sub: 'Braking burn & powered descent', dur: 6, cam: [9, 2, 0.5, 0.5],
        burns: [[0.02, TOUCH, 2.7]], dvLabel: 'Δv ≈ 2.7 km/s (capture + descent)',
        detail: 'Starship flips tail-first to brake into lunar orbit, then pitches upright for a fully propulsive descent — there is no atmosphere to slow it down.',
        cues: [[0.02, 'Flip & braking burn', 'Capturing into lunar orbit'], [LOI_END, 'Powered descent'],
               [0.72, 'Terminal descent', 'Vertical, throttled down'], [TOUCH, 'Touchdown', 'Engines off · on the surface']] },
    ];
    this.amb = { t: 0, theta: 0 };
    this.activeStep = -1;
  }

  build() {
    const light = new THREE.DirectionalLight(0xfff4e0, 2.6);
    light.position.set(this.sun.x, this.sun.y, this.sun.z);
    this.root.add(light);
    const fill = new THREE.DirectionalLight(0x8899bb, 0.05);
    fill.position.set(-1, -0.3, -0.7);
    this.root.add(fill);

    const R = 16;
    this.earthR = R;
    this.moonR = R * 0.27;
    this.moonOrbit = 92;
    this.earth = makeEarth(R);
    this.root.add(this.earth);
    this.labels.add(this.earth, 'Earth', { offset: R + 12 });

    this.root.add(makeCircle(this.moonOrbit, 0x3a3a44, 0.5));
    this.moonPivot = new THREE.Object3D();
    this.moon = makeMoon(this.moonR);
    this.moon.position.x = this.moonOrbit;
    this.moonPivot.add(this.moon);
    this.root.add(this.moonPivot);
    this.labels.add(this.moon, 'Moon', { offset: 14, faint: true });

    this.beacon = makeBeacon(0.7);
    this.beacon.position.y = this.moonR + 0.02;
    this.moon.add(this.beacon);
    this.siteLabel = this.labels.add(this.beacon, 'Landing site', { offset: 10, faint: true });

    this.root.add(makeCircle(R * 1.5, 0x556070, 0.35).rotateX(0.9));
    this.issPivot = new THREE.Object3D();
    this.issPivot.rotation.x = 0.9;
    this.iss = makeISS();
    this.iss.position.x = R * 1.5;
    this.issPivot.add(this.iss);
    this.root.add(this.issPivot);
    this.labels.add(this.iss, 'ISS', { offset: 10, faint: true });

    this.craft = makeStarship(MOON_S);
    this.tanker = makeStarship(MOON_S, { tanker: true });
    this.link = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1, 10),
      new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.root.add(this.craft, this.tanker, this.link);
    this.shipLabel = this.labels.add(this.craft, 'Starship', { offset: 12 });
    this.labels.add(this.tanker, 'Tanker', { offset: 12, faint: true });

    this.kit = new Staging({
      root: this.root, center: new THREE.Vector3(), surfaceR: R, orbitR: R * 1.9, tilt: 0.5,
      scale: MOON_S, omega: LEO_OMEGA, craft: this.craft, tanker: this.tanker, link: this.link,
    });
    this.root.add(makeCircle(R * 1.9, 0x4a5868, 0.3).rotateX(0.5));

    this._occMoon = new THREE.Vector3();
    this._occ = [{ c: this.earth.position, r: R }, { c: this._occMoon, r: this.moonR }];
    this._camOcc = [{ c: this.earth.position, r: R + 3 }, { c: this._occMoon, r: this.moonR + 1.5 }];
    this.tr = { p0: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3(), p3: new THREE.Vector3(), rel: new THREE.Vector3() };
    this.trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 96 }, () => new THREE.Vector3())),
      new THREE.LineDashedMaterial({ color: 0x6fd3ff, dashSize: 1.6, gapSize: 1.2, transparent: true, opacity: 0.55, depthWrite: false }));
    this.trail.visible = false;
    this.root.add(this.trail);
    this._amb0 = true;
  }
  occluders() { this.moon.getWorldPosition(this._occMoon); return this._occ; }
  camOccluders() { this.moon.getWorldPosition(this._occMoon); return this._camOcc; }

  moonAt(theta, out) { return out.set(Math.cos(theta) * this.moonOrbit, 0, -Math.sin(theta) * this.moonOrbit); }

  // Lead-angle transfer: depart opposite where the Moon will be, arrive on an approach
  // shell. `uRate` (arc parameter per second at departure) matches the orbital speed.
  _transfer(thetaArr, uRate) {
    const tr = this.tr, kit = this.kit;
    const moon = this.moonAt(thetaArr, _v0);
    tr.aD = kit.angleToward(-moon.x, -moon.z);
    kit.point(tr.aD, tr.p0);
    tr.p1.copy(tr.p0).addScaledVector(kit.tangent(tr.aD, _v1), LEO_OMEGA * kit.orbitR / (3 * uRate));
    const out = _v1.copy(moon).negate().normalize();
    tr.rel.copy(out).multiplyScalar(this.moonR + 6).y += 3;
    tr.p3.copy(moon).add(tr.rel);
    const side = _v2.crossVectors(_YAXIS, out).normalize();
    tr.p2.copy(tr.p3).addScaledVector(side.multiplyScalar(0.75).addScaledVector(out, -0.35), -16);
    const pos = this.trail.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      cbezier(tr.p0, tr.p1, tr.p2, tr.p3, i / (pos.count - 1), _v3);
      pos.setXYZ(i, _v3.x, _v3.y, _v3.z);
    }
    pos.needsUpdate = true;
    this.trail.geometry.computeBoundingSphere();
    this.trail.computeLineDistances();
  }
  _arc(u, obj) {
    const { p0, p1, p2, p3 } = this.tr;
    cbezier(p0, p1, p2, p3, u, obj.position);
    pointNose(obj, cbezierTangent(p0, p1, p2, p3, u, _v5));
  }
  _landingRel(p, out) {
    const site = this.moonR + 1.55 * MOON_S + 0.02, hover = this.moonR + 3.2;
    if (p <= LOI_END) {
      const k = smooth01(p / LOI_END);
      const r = this.tr.rel.length();
      return out.copy(this.tr.rel).normalize().lerp(_YAXIS, k).normalize().multiplyScalar(r + (hover - r) * k);
    }
    return out.set(0, hover + (site - hover) * easeInOut(window01(p, LOI_END, TOUCH)), 0);
  }
  _landing(p, moon) {
    const craft = this.craft;
    this._landingRel(p, _v3);
    craft.position.copy(moon).add(_v3);
    const retro = (q, out) => noseQuat(this._landingRel(Math.max(q, 0.01) - 0.01, _v4).sub(this._landingRel(Math.max(q, 0.01), _v5)).normalize(), out);
    if (p <= LOI_END) retro(p, craft.quaternion);
    else {
      retro(LOI_END, _qa);
      craft.quaternion.copy(_qa).slerp(_IDENTITY_Q, smooth01(window01(p, LOI_END, LOI_END + 0.3)));
    }
    setBurn(craft.userData.plume, smooth01(p / 0.04) * (1 - smooth01(window01(p, TOUCH - 0.14, TOUCH))), 1);
  }

  update(dt, speed) {
    this.earth.userData.surface.rotation.y += 0.06 * speed * dt;
    this.earth.userData.clouds.rotation.y += 0.075 * speed * dt;
    this.issPivot.rotation.y += 0.45 * speed * dt;
    const pulse = 0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 2.4);
    this.beacon.userData.ring.material.opacity = 0.25 + 0.5 * pulse;
    this.beacon.userData.ring.scale.setScalar(1 + 0.35 * pulse);

    if (this.director.active) return this.director.update(dt);
    if (this.director.done) {
      this.moonPivot.rotation.y = this.theta0 + MOON_RATE * this.director.total;
      return this._landing(1, this.moon.getWorldPosition(_v0));
    }
    this._ambient(dt, speed);
  }

  onPlanStart() {
    const d = this.director;
    this.theta0 = this.moonPivot.rotation.y;
    this._transfer(this.theta0 + MOON_RATE * d.timeAt(5), TLI_SPLIT / d.phases[3].dur);
    this.tOrbit = d.timeAt(1);
    this.aLaunch = this.tr.aD - ASC_SWEEP - LEO_OMEGA * (d.timeAt(3) - this.tOrbit);
    this.shipLabel.hidden = this.siteLabel.hidden = true;
    setOpacity(this.craft, 1);
    setOpacity(this.tanker, 1);
  }
  onPlanStop() {
    this.kit.hide();
    this.tanker.visible = false;
    this.shipLabel.hidden = this.siteLabel.hidden = false;
    this.trail.visible = false;
    this.amb.t = 0.93;
    this.amb.theta = this.moonPivot.rotation.y - MOON_RATE * LOOP_SECS * 0.93;
    this._ambTransfer();
    this.activeStep = -1;
    manager.stopFollow();
  }
  orbitAngle(time) { return this.aLaunch + ASC_SWEEP + LEO_OMEGA * (time - this.tOrbit); }

  runPhase(idx, p) {
    const d = this.director, time = d.timeAt(idx, p), kit = this.kit, craft = this.craft;
    this.moonPivot.rotation.y = this.theta0 + MOON_RATE * time;
    kit.hide();
    this.tanker.visible = false;
    this.trail.visible = idx === 3 || idx === 4;
    setBurn(craft.userData.plume, 0);

    if (idx === 0) kit.ascent(p, this.aLaunch, d.phases[0].dur);
    else if (idx === 1) kit.coast(craft, this.orbitAngle(time));
    else if (idx === 2) kit.dock(p, this.orbitAngle(time));
    else if (idx <= 4) {
      const since = time - d.timeAt(3);
      kit.place(this.tanker, this.orbitAngle(time), (1.25 + 3 * smooth01(since / 3)) * MOON_S);
      this._arc(idx === 3 ? TLI_SPLIT * p : TLI_SPLIT + (1 - TLI_SPLIT) * p, craft);
      if (idx === 3) setBurn(craft.userData.plume, smooth01(window01(p, 0.03, 0.1)) * (1 - smooth01(window01(p, 0.82, 0.92))), 1);
    } else this._landing(p, this.moon.getWorldPosition(_v0));
  }

  _ambTransfer() {
    this._transfer(this.amb.theta + MOON_RATE * LOOP_SECS * 0.78, 1 / (0.36 * LOOP_SECS));
    this.amb.a0 = this.tr.aD - LEO_OMEGA * LOOP_SECS * 0.42;
  }
  _ambient(dt, speed) {
    const amb = this.amb, kit = this.kit, craft = this.craft;
    if (this._amb0) { amb.theta = this.moonPivot.rotation.y; this._ambTransfer(); this._amb0 = false; }
    amb.t += speed * dt / LOOP_SECS;
    if (amb.t >= 1) {
      amb.t -= 1;
      amb.theta += MOON_RATE * LOOP_SECS;
      this._ambTransfer();
    }
    const t = amb.t, a = amb.a0 + LEO_OMEGA * LOOP_SECS * t;
    this.moonPivot.rotation.y = amb.theta + MOON_RATE * LOOP_SECS * t;
    kit.hide();
    setBurn(craft.userData.plume, 0);
    this.trail.visible = t > 0.4 && t < 0.8;

    let step, cap;
    if (t < 0.18) {
      kit.coast(craft, a);
      kit.place(this.tanker, a - 0.5, 4.25 * MOON_S);
      this.ambCam = MOON_AMB_CAMS[0];
      step = 0; cap = 'Parking orbit · <span class="accent">200 km</span> · 7.8 km/s';
    } else if (t < 0.42) {
      const p = window01(t, 0.18, 0.42);
      kit.dock(p, a);
      this.ambCam = MOON_AMB_CAMS[1];
      step = 1; cap = p < DOCK ? 'Tanker <span class="accent">rendezvous</span>' : '<span class="accent">Propellant transfer</span> · tanker docked';
    } else {
      kit.place(this.tanker, a, (1.25 + 3 * smooth01((t - 0.42) / 0.12)) * MOON_S);
      if (t < 0.78) {
        const u = window01(t, 0.42, 0.78);
        this._arc(u, craft);
        const burn = smooth01(window01(u, 0.01, 0.04)) * (1 - smooth01(window01(u, 0.2, 0.26)));
        setBurn(craft.userData.plume, burn, 1);
        this.ambCam = MOON_AMB_CAMS[u < 0.26 ? 2 : 3];
        step = 2; cap = u < 0.26 ? '<span class="accent">Trans-lunar injection</span> · Δv 3.13 km/s' : 'Translunar <span class="accent">coast</span> · engines off';
      } else {
        const pl = window01(t, 0.78, 0.78 + 0.17 / TOUCH);
        const { p0, p1, p2, p3 } = this.tr;
        noseQuat(cbezierTangent(p0, p1, p2, p3, 1, _v5), _qb);
        this._landing(pl, this.moon.getWorldPosition(_v0));
        craft.quaternion.slerp(_qb, 1 - smooth01(pl / 0.3));
        this.ambCam = MOON_AMB_CAMS[4];
        step = 3; cap = pl < LOI_END ? 'Lunar approach · <span class="accent">orbit insertion</span>'
          : t < 0.95 ? '<span class="accent">Powered descent</span> · 100 km to the surface' : '<span class="accent">Touchdown</span> · landing site';
      }
    }
    const fade = smooth01(t / 0.04) * (1 - smooth01((t - 0.96) / 0.04));
    setOpacity(craft, fade);
    setOpacity(this.tanker, Math.min(fade, 1 - smooth01((t - 0.55) / 0.07)));
    caption.set(cap);
    const F = this.flight || (this.flight = this._flightModel());
    if (step !== this.activeStep) {
      this.activeStep = step;
      const f2 = (x) => x.toFixed(2), mr = massRatio(F.dvTotal, PHYS.ISP_RVAC);
      panel.set(stepsPanel('Earth → Moon', 'Crewed lunar landing · Starship', [
        ['Parking Orbit', '200 km low Earth orbit', `Starship circles Earth every ${fmtNum(F.period / 60, 1)} minutes while a tanker launches to meet it.`, '',
          `v = √(μ/r) = √(398,600 / ${fmtNum(F.rP)}) = ${f2(F.vLEO)} km/s<br>T = 2π√(r³/μ) = ${fmtNum(F.period / 60, 1)} min`],
        ['Orbital Refueling', 'Tanker rendezvous & transfer', 'Tankers top off Starship’s ~1,200 t propellant load: the keystone of the lunar architecture.', '',
          `Rocket equation, Isp ${PHYS.ISP_RVAC} s: m₀/m<sub>f</sub> = e<sup>Δv/(Isp·g₀)</sup> = e<sup>${f2(F.dvTotal)}/${f2(PHYS.ISP_RVAC * PHYS.G0)}</sup> = ${f2(mr)}, so ${Math.round(100 * (1 - 1 / mr))}% of the departing ship must be propellant.`],
        ['Trans-Lunar Injection', 'Departure burn & coast', `Raises apogee to the Moon’s orbit; the ship coasts ${fmtNum(F.tSOI / 86400, 1)} days to the Moon’s sphere of influence.`, `Δv ${f2(F.dvTLI)} km/s`,
          `Δv = √(μ(2/r − 1/a)) − √(μ/r) = ${f2(F.vTLI)} − ${f2(F.vLEO)} = ${f2(F.dvTLI)} km/s`],
        ['Lunar Landing', 'Orbit insertion & powered descent', 'No atmosphere to brake against: capture into 100 km lunar orbit and touchdown are fully propulsive.', `Δv ${f2(F.dvLOI + F.vLLO)} km/s (ideal)`,
          `LOI = √(v∞² + 2μ☾/r) − √(μ☾/r) = ${f2(F.vPeri)} − ${f2(F.vLLO)} = ${f2(F.dvLOI)} km/s, then descent cancels ${f2(F.vLLO)} km/s; gravity losses add to this in practice.`],
      ], step, {
        telem: [[['met', 'Mission time'], ['alt', 'Altitude'], ['spd', 'Speed'], ['per', 'Orbital period']],
          [['met', 'Mission time'], ['alt', 'Altitude'], ['spd', 'Speed'], ['tank', 'Propellant transfer']],
          [['met', 'Mission time'], ['alt', 'Altitude · Earth'], ['spd', 'Speed · Earth-relative'], ['moon', 'Distance to Moon'], ['delay', 'Radio delay']],
          [['met', 'Mission time'], ['alt', 'Altitude · lunar'], ['spd', 'Speed · Moon-relative'], ['delay', 'Radio delay']]][step],
        src: `Sources: NASA Moon Fact Sheet · Raptor Vacuum Isp (SpaceX) · patched-conic Hohmann transfer computed live, v∞ at the Moon ${f2(F.vinf)} km/s`,
      }));
      live.fill(panelEl, () => this._telemetry(t, F), true);
    } else live.fill(panelEl, () => this._telemetry(t, F));
  }

  // Patched conics at true scale: LEO → Hohmann ellipse to lunar distance → hyperbola into 100 km lunar orbit.
  _flightModel() {
    const P = PHYS, rP = P.R_EARTH + 200, rA = P.MOON_DIST, h = hohmann(P.MU_EARTH, rP, rA);
    const nMoon = Math.sqrt(P.MU_EARTH / rA ** 3);
    const rel = (t) => {
      const st = ellipseState(P.MU_EARTH, h.a, h.e, t), th = Math.PI - nMoon * (h.tof - t);
      const cx = st.r * Math.cos(st.nu), cy = st.r * Math.sin(st.nu), mx = rA * Math.cos(th), my = rA * Math.sin(th);
      const vx = st.vr * Math.cos(st.nu) - st.vt * Math.sin(st.nu), vy = st.vr * Math.sin(st.nu) + st.vt * Math.cos(st.nu);
      const vm = nMoon * rA;
      return { st, d: Math.hypot(cx - mx, cy - my), v: Math.hypot(vx + vm * Math.sin(th), vy - vm * Math.cos(th)) };
    };
    let lo = 0, hi = h.tof;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (rel(mid).d > P.SOI_MOON) lo = mid; else hi = mid; }
    const soi = rel(lo), vinf = Math.sqrt(soi.v ** 2 - (2 * P.MU_MOON) / P.SOI_MOON);
    const rLLO = P.R_MOON + 100, vLLO = circV(P.MU_MOON, rLLO), vPeri = hypV(P.MU_MOON, rLLO, vinf);
    const F = {
      rP, h, rel, tSOI: lo, vinf, rLLO, vLLO, vPeri, dvLOI: vPeri - vLLO,
      vLEO: circV(P.MU_EARTH, rP), vTLI: visViva(P.MU_EARTH, rP, h.a), period: 2 * Math.PI * Math.sqrt(rP ** 3 / P.MU_EARTH),
      tApp: hyperTime(P.MU_MOON, rLLO, vinf, P.SOI_MOON), tTLI: 6 * 3600, burn: 360, descent: 720,
    };
    F.dvTLI = F.vTLI - F.vLEO;
    F.dvTotal = F.dvTLI + F.dvLOI + vLLO;
    return F;
  }
  _telemetry(t, F) {
    const P = PHYS, rad = (r) => fmtDelay(r / P.C);
    if (t < 0.18) return { met: fmtMET((t / 0.18) * F.period), alt: '200 km', spd: fmtKms(F.vLEO), per: `${fmtNum(F.period / 60, 1)} min`, note: 'Circular orbit · vis-viva' };
    if (t < 0.42) {
      const p = window01(t, 0.18, 0.42), k = smooth01((p - DOCK) / (1 - DOCK));
      return { met: fmtMET(F.period + p * (F.tTLI - F.period)), alt: '200 km', spd: fmtKms(F.vLEO),
        tank: p < DOCK ? 'Closing' : `${Math.round(k * 100)} %`, note: p < DOCK ? 'Rendezvous in the same orbit' : 'Docked · cryogenic transfer' };
    }
    if (t < 0.78) {
      const u = window01(t, 0.42, 0.78);
      if (u < 0.26) {
        const k = smooth01(window01(u, 0.03, 0.22)), st = F.rel(0);
        return { met: fmtMET(F.tTLI + k * F.burn), alt: '200 km', spd: fmtKms(F.vLEO + k * F.dvTLI), moon: fmtKm(st.d), delay: rad(F.rP), note: 'TLI burn · Raptor Vacuum' };
      }
      const tt = window01(u, 0.26, 1) * F.tSOI, s = F.rel(tt);
      return { met: fmtMET(F.tTLI + F.burn + tt), alt: fmtKm(s.st.r - P.R_EARTH), spd: fmtKms(Math.hypot(s.st.vr, s.st.vt)),
        moon: fmtKm(s.d), delay: rad(s.st.r), note: 'Coasting on the transfer ellipse · Kepler' };
    }
    const pl = window01(t, 0.78, 0.78 + 0.17 / TOUCH), base = F.tTLI + F.burn + F.tSOI;
    if (pl < LOI_END) {
      const x = pl / LOI_END, r = Math.exp(Math.log(P.SOI_MOON) + (Math.log(F.rLLO) - Math.log(P.SOI_MOON)) * smooth01(x));
      const v = hypV(P.MU_MOON, r, F.vinf) + (F.vLLO - F.vPeri) * smooth01((x - 0.85) / 0.15);
      return { met: fmtMET(base + F.tApp - hyperTime(P.MU_MOON, F.rLLO, F.vinf, r)), alt: fmtKm(r - P.R_MOON), spd: fmtKms(v),
        delay: rad(P.MOON_DIST), note: x < 0.85 ? 'Hyperbolic approach inside the Moon’s sphere of influence' : 'Lunar orbit insertion burn' };
    }
    const y = window01(pl, LOI_END, TOUCH);
    return { met: fmtMET(base + F.tApp + y * F.descent), alt: fmtKm(100 * (1 - smooth01(y))), spd: fmtKms(F.vLLO * (1 - y) ** 1.5),
      delay: rad(P.MOON_DIST), note: y < 1 ? 'Powered descent · model profile' : 'Touchdown' };
  }
  deactivate() {
    super.deactivate();
    this.activeStep = -1;
  }
  restartAmbient() { this.amb.t = 0; this._amb0 = true; }
}
