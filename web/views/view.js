'use strict';

class View {
  constructor() {
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);
    this.labels = new LabelSet();
    this.labels.setVisible(false);
    this.hud = '';
    this.sun = new THREE.Vector4(0, 0, 0, 1);
  }
  activate() {
    if (!this.built) { this.build(); this.built = true; }
    this.root.visible = true;
    this.labels.setVisible(true);
    this.light();
  }
  light() {
    SUN.value.copy(this.sun);
    sky.setGain(1);
    post.exposure = 1;
  }
  deactivate() {
    this.root.visible = false;
    this.labels.setVisible(false);
  }
  occluders() { return null; }
  _clear(p, margin) {
    for (const { c, r } of this.occluders()) {
      const d = p.distanceTo(c);
      if (d < r * margin) p.sub(c).multiplyScalar(r * margin / Math.max(d, 1e-6)).add(c);
    }
  }
}

class MissionView extends View {
  constructor() {
    super();
    this.up = new THREE.Vector3(0, 1, 0);
    this.fwd = new THREE.Vector3(1, 0, 0);
    this.site = null;
    this.rattle = 0;
    const eye = { p: new THREE.Vector3(0.1, 2.35, 0.74), l: new THREE.Vector3(-0.1, -2.2, 0.62) };
    this.subject = {
      anchor: (out) => out.set(0, this.site ? 0.6 : this.stacked ? -3.4 : 1.1, 0).applyMatrix4(this.flyer.matrixWorld),
      frame: (up, fwd) => { up.copy(this.site ? _YAXIS : this.up); fwd.copy(this.site ? _XAXIS : this.fwd); },
      size: () => this.flyer.scale.x,
      sun: (out) => this._sunDir(out),
      shake: () => this.rattle,
      eye: (pos, look, up) => {
        pos.copy(eye.p).applyMatrix4(this.flyer.matrixWorld);
        look.copy(eye.l).applyMatrix4(this.flyer.matrixWorld);
        up.set(0, 0, 1).applyQuaternion(this.flyer.quaternion);
      },
      clear: (p) => (this.site ? this.site.clear(p) : this._clear(p, 1.012)),
      min: 5, max: 12000,
      get far() { return this.view.site ? this.view.site.site.far : 20000; },
      view: this,
    };
  }
  get flyer() { return this.site ? this.site.ship : this.craft; }

  activate() {
    super.activate();
    this.reel = new Reel(this, this.reelOrder);
    rig.follow(this.subject);
    this.restart();
  }
  restart() {
    this.prepare(this.reel);
    this.activeStep = -1;
    this.reel.start();
    rig.snap = true;
  }
  deactivate() {
    this.director.stop();
    this.leaveSite();
    super.deactivate();
    telemetryCard.hide();
  }
  enterSite(kind) {
    if (this.site) return;
    this.site = sites.get(kind);
    this.site.show(true);
    document.body.classList.toggle('daylight', kind === 'mars');
    this.root.visible = false;
    this.labels.setVisible(false);
    rig.snap = true;
  }
  leaveSite() {
    if (!this.site) return;
    this.site.show(false);
    document.body.classList.remove('daylight');
    this.site = null;
    this.root.visible = true;
    this.labels.setVisible(true);
    this.light();
    rig.snap = true;
  }

  ascend(p, angle) {
    const { kit } = this;
    kit.ascent(this.ascentPlay.at(p), angle);
    this.stacked = kit.sample.t < kit.sepT;
    this.rattle = kit.sample.thr * (1 - 0.8 * smooth01(kit.sample.alt / 60000));
  }
  land(kind, name, play, secs, s) {
    this.enterSite(kind);
    const f = this.sample = flight.at(name, play.at(clamp01(s / secs)), this.sample), P = FLIGHT_PROFILES[name];
    this.site.pose(f, P.range[P.range.length - 1], Math.max(0, s - secs));
    this.rattle = this.site.thrust * (0.35 + 0.65 * smooth01((400 - f.alt) / 400));
  }

  _sunDir(out) {
    const s = SUN.value;
    out.set(s.x, s.y, s.z);
    if (s.w > 0.5) out.sub(this.flyer.position);
    return out.normalize();
  }
  sunlit() {
    if (this.site) return 1;
    const at = this.craft.position;
    this._sunDir(_v0);
    let lit = 1;
    for (const { c, r, emits } of this.occluders()) {
      if (emits) continue;
      _v1.subVectors(at, c);
      const along = _v1.dot(_v0);
      if (along < 0) lit = Math.min(lit, smooth01((Math.sqrt(Math.max(0, _v1.lengthSq() - along * along)) / r - 0.985) / 0.05));
    }
    return lit;
  }
  reflect(body, radius, [r, g, b]) {
    if (this.site) return;
    const c = body.getWorldPosition(_v0);
    ENV.uPlanet.value.set(c.x, c.y, c.z, radius);
    ENV.uGround.value.setRGB(r, g, b);
    ENV.uZenith.value.setRGB(0, 0, 0);
  }

  update(dt, speed) {
    this.animate(dt, speed);
    if (this.director.running) this.director.update(dt);
    else {
      this.reel.update(dt * speed);
      this._narrate();
    }
    if (!this.site) post.exposure += (1 + 1.6 * (1 - this.sunlit()) - post.exposure) * (1 - Math.exp(-dt / 0.7));
    const seq = this.director.running ? this.director.seq : this.reel;
    telemetryCard.update(this.telemetry(seq.idx, seq.p));
  }
  _narrate() {
    const { idx, p } = this.reel, { step, cap } = this.planPhases[idx].reel;
    caption.set(typeof cap === 'function' ? cap(p) : cap);
    if (step === this.activeStep) return;
    this.activeStep = step;
    panel.set(stepsPanel(this.planTitle, this.planSub, this.steps, step, this.stepSources));
  }
  onPlanStart() { this.setReelLabels(false); }
  onPlanStop() {
    this.setReelLabels(true);
    this.leaveSite();
    this.restart();
  }
  setReelLabels(on) { for (const l of this.reelLabels) l.hidden = !on; }
}
