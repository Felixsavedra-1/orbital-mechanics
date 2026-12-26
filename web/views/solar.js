'use strict';

const LIGHT_MIN_PER_AU = 8.317;

class SolarView extends View {
  constructor() {
    super();
    this.origin = new THREE.Vector3();
    this.focusable = [];
    this.focused = null;
    this.byName = {};
  }

  build() {
    const SUN_R = 14;
    this.sunGroup = makeSun(SUN_R);
    this.root.add(this.sunGroup);
    this.labels.add(this.sunGroup, 'Sun', { offset: SUN_R + 10, priority: 2 });
    this._register(this.sunGroup, { name: 'Sun', radius: SUN_R, spin: this.sunGroup.userData.spin });

    this.belt = makeAsteroidBelt();
    this.root.add(this.belt);

    const jd = simClock.jd;
    this.planets = EPHEMERIS.planets.map((d) => {
      this.root.add(makeOrbitLine(orbitAU(d.name, jd).map((p) => auVecToUnits(p))));
      const body = new THREE.Group();
      const globe = d.kind === 'earth' ? makeEarth(d.radius) : d.rings ? makeSaturn(d.radius)
        : makePlanet(d.name, d.radius, { gas: d.kind === 'gas' });
      if (d.kind !== 'earth') globe.rotation.z = d.tilt * DEG;
      body.add(globe);
      const { spin, driftClouds } = globe.userData;
      this.root.add(body);
      this.labels.add(body, d.name, { offset: d.radius * 2 + 6, faint: true, priority: d.name === 'Earth' || d.name === 'Mars' ? 0.5 : 0 });
      this._register(body, { name: d.name, radius: d.radius, spin });
      return { d, body, spin, driftClouds, rate: spinRate(d.dayH) };
    });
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

  activate() {
    super.activate();
    this._overview(true);
  }
  _overview(snap) {
    rig.follow({ anchor: (out) => out.copy(this.origin), frame: (up, fwd) => { up.copy(_YAXIS); fwd.copy(_XAXIS); }, size: () => 1, clear: (p) => this._clear(p, 1.1), min: 25, max: 3000 }, { snap });
    rig.reset();
    rig.shoot({ az: 0.3, el: 0.40, dist: 540, pan: [0.05, 0], drift: { az: 0.006 }, tau: 1.8 });
  }

  update(dt, speed) {
    animateSun(this.sunGroup, dt, speed);
    if (this.focused) {
      this.focused.spin(0.05 * dt);
      return;
    }
    const days = simClock.DAYS_PER_SEC * speed * dt;
    simClock.advance(days);
    this._place();
    for (const p of this.planets) {
      p.spin(p.rate * speed * dt);
      p.driftClouds(p.rate * 0.12 * speed * dt);
    }
    this.belt.rotation.y += days * 2 * Math.PI / (4.6 * 365.25);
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
    const earthward = info.name === 'Sun' ? 0 : 0.95;
    rig.follow({
      anchor: (out) => info.obj.getWorldPosition(out),
      frame: (up, fwd) => {
        up.copy(_YAXIS);
        if (info.name === 'Sun') fwd.set(0, 0, -1);
        else info.obj.getWorldPosition(fwd).setY(0).normalize();
      },
      size: () => info.radius, clear: (p) => this._clear(p, 1.1), min: 1.5, max: 60,
    }, { snap: false });
    rig.reset();
    rig.shoot({ az: earthward, el: 0.14, dist: info.name === 'Saturn' ? 8.5 : info.name === 'Sun' ? 7 : 5.2, pan: [0.16, 0], drift: { az: 0.035 }, tau: 1.6 });
    bodyNav.setDetail(this._sheet(info.name));
  }
  exitFocus() {
    if (!this.focused) return;
    this.focused = null;
    this.labels.setVisible(true);
    bodyNav.setActive(null);
    bodyNav.setDetail('');
    this._overview(false);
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
