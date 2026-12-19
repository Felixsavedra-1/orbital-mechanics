'use strict';

const LIGHT_MIN_PER_AU = 8.317;

class SolarView extends View {
  constructor() {
    super({ pos: new THREE.Vector3(0, 260, 560), target: new THREE.Vector3(), min: 20, max: 5000 });
    this.focusable = [];
    this.focused = null;
    this.byName = {};
  }

  build() {
    this.root.add(new THREE.PointLight(0xfff4cc, 2.1, 6000, 1.0));
    const SUN_R = 14;
    this.sunGroup = makeSun(SUN_R);
    this.root.add(this.sunGroup);
    this.labels.add(this.sunGroup, 'Sun', { offset: SUN_R + 10, priority: 2 });
    this._register(this.sunGroup, { name: 'Sun', radius: SUN_R, spin: this.sunGroup.userData.core });

    this.belt = makeAsteroidBelt();
    this.root.add(this.belt);

    const jd = simClock.jd;
    this.planets = EPHEMERIS.planets.map((d) => {
      this.root.add(makeOrbitLine(orbitAU(d.name, jd).map((p) => auVecToUnits(p))));
      const body = new THREE.Group();
      let spin, clouds = null;
      if (d.kind === 'earth') {
        const earth = makeEarth(d.radius);
        body.add(earth);
        spin = earth.userData.surface;
        clouds = earth.userData.clouds;
      } else {
        const tilt = new THREE.Group();
        tilt.rotation.z = d.tilt * DEG;
        spin = makePlanet(d.name, d.radius, d.kind === 'gas');
        tilt.add(spin);
        if (d.rings) tilt.add(makeSaturnRings(d.radius));
        body.add(tilt);
      }
      this.root.add(body);
      this.labels.add(body, d.name, { offset: d.radius * 2 + 6, faint: true, priority: d.name === 'Earth' || d.name === 'Mars' ? 0.5 : 0 });
      this._register(body, { name: d.name, radius: d.radius, spin });
      return { d, body, spin, clouds, rate: spinRate(d.dayH) };
    });
    const a = auVecToUnits(helioAU('Earth', jd)), b = auVecToUnits(helioAU('Earth', jd + 1));
    this.prograde = Math.sign(a.cross(b).y) || 1;
    this._place();
  }
  _register(obj, info) {
    info.obj = obj;
    obj.userData.focus = info;
    this.byName[info.name] = info;
    this.focusable.push(obj);
  }
  _place() {
    for (const p of this.planets) auVecToUnits(helioAU(p.d.name, simClock.jd), p.body.position);
  }

  update(dt, speed) {
    animateSun(this.sunGroup, dt, speed, clock.getElapsedTime());
    if (this.focused) {
      this.focused.spin.rotation.y += this.prograde * 0.25 * dt;
      return;
    }
    const days = simClock.DAYS_PER_SEC * speed * dt;
    simClock.advance(days);
    this._place();
    for (const p of this.planets) {
      p.spin.rotation.y += this.prograde * p.rate * speed * dt;
      if (p.clouds) p.clouds.rotation.y += this.prograde * p.rate * 1.15 * speed * dt;
    }
    this.belt.rotation.y += this.prograde * days * 2 * Math.PI / (4.6 * 365.25);
  }
  occluders() {
    if (!this._occ) this._occ = [this.sunGroup, ...this.planets.map((p) => p.body)]
      .map((o) => ({ c: o.position, r: o.userData.focus.radius }));
    return this._occ;
  }

  sunDistance(name) {
    if (name === 'Sun') return null;
    const [x, y, z] = helioAU(name, simClock.jd);
    return Math.hypot(x, y, z);
  }
  tooltip(name) {
    const r = this.sunDistance(name);
    return r == null ? '<b>Sun</b><span>G2V star · 1.99 × 10³⁰ kg</span>'
      : `<b>${name}</b><span>${r.toFixed(3)} AU · ${(r * LIGHT_MIN_PER_AU).toFixed(1)} light-min</span>`;
  }

  focusByName(name) {
    this.ensureBuilt();
    if (this.byName[name]) this.focusOn(this.byName[name]);
  }
  focusOn(info) {
    this.focused = info;
    this.labels.setVisible(false);
    bodyNav.setActive(info.name);
    const target = info.obj.getWorldPosition(new THREE.Vector3());
    let dir;
    if (info.name === 'Sun') dir = new THREE.Vector3(0.6, 0.35, 1).normalize();
    else {
      const toSun = target.clone().negate().normalize();
      dir = toSun.addScaledVector(new THREE.Vector3().crossVectors(toSun, _YAXIS).normalize(), 0.55);
      dir.y += 0.35;
      dir.normalize();
    }
    const pos = target.clone().addScaledVector(dir, info.radius * 5 + 12);
    manager.focusCamera(pos, target, info.radius * 2, info.radius * 40);
    bodyNav.setDetail(this._sheet(info.name));
  }
  exitFocus() {
    if (!this.focused) return;
    this.focused = null;
    this.labels.setVisible(true);
    bodyNav.setActive(null);
    bodyNav.setDetail('');
    manager.unfocusCamera(this.pose);
  }
  deactivate() {
    super.deactivate();
    this.focused = null;
    bodyNav.setActive(null);
    bodyNav.setDetail('');
  }
  _sheet(name) {
    const f = BODY_FACTS[name], rows = (list) => '<div class="sheet">' +
      list.map(([k, v]) => `<div class="row"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('') + '</div>';
    const orbit = name === 'Sun' ? '' : `<div class="sheet-h">Orbit · ${fmtDate(simClock.jd)}</div>` + rows(this._orbitRows(name)) +
      '<div class="eq">v = √(μ☉(2/r − 1/a)) · T = a<sup>3/2</sup> yr</div>';
    return `<h4>${name}</h4><div class="blurb">${f.blurb}</div>` + orbit +
      `<div class="sheet-h">Physical</div>` + rows(f.rows) +
      '<div class="src">Sources: NASA NSSDCA Planetary Fact Sheet · orbit from the JPL approximate ephemeris (Standish), computed live</div>' +
      '<div class="hint">Esc or click empty space to exit</div>';
  }
  // Osculating orbit at the sim date: vis-viva speed, Kepler III period, geometry relative to Earth.
  _orbitRows(name) {
    const jd = simClock.jd, el = elementsAt(name, jd), [x, y, z] = helioAU(name, jd), r = Math.hypot(x, y, z);
    const v = visViva(PHYS.MU_SUN, r * PHYS.AU, el.a * PHYS.AU), P = el.a ** 1.5;
    const yrs = (t) => t < 2 ? `${fmtNum(t * 365.256, 1)} days` : `${t.toFixed(2)} years`;
    const out = [['Sun distance', `${r.toFixed(3)} AU`], ['Orbital speed', fmtKms(v)]];
    if (name !== 'Earth') {
      const [ex, ey, ez] = helioAU('Earth', jd), dE = Math.hypot(x - ex, y - ey, z - ez);
      out.push(['Earth distance', `${dE.toFixed(3)} AU`], ['Radio delay', fmtDelay((dE * PHYS.AU) / PHYS.C)]);
    }
    out.push(['Semi-major axis', `${el.a.toFixed(4)} AU`], ['Eccentricity', el.e.toFixed(4)], ['Inclination', `${(el.I / DEG).toFixed(2)}°`],
      ['Perihelion · aphelion', `${(el.a * (1 - el.e)).toFixed(3)} · ${(el.a * (1 + el.e)).toFixed(3)} AU`], ['Sidereal period', yrs(P)]);
    if (name !== 'Earth') out.push(['Synodic period', yrs(1 / Math.abs(1 - 1 / P))]);
    return out;
  }
}
