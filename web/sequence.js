'use strict';

const DIP = 0.32;   // s

class Sequence {
  constructor(view, order = view.planPhases.map((_, i) => i)) {
    this.view = view;
    this.order = order;
    let s = 0;
    this.starts = this.phases.map((ph) => (s += ph.dur) - ph.dur);
    this.total = s;
    this.k = 0;
    this.t = 0;
  }
  get phases() { return this.view.planPhases; }
  get idx() { return this.order[this.k]; }
  get phase() { return this.phases[this.idx]; }
  get p() { return this.t / this.phase.dur; }
  get elapsed() { return this.starts[this.idx] + this.t; }
  timeAt(i, p = 0) { return this.starts[i] + p * this.phases[i].dur; }

  enter(k, blend = false) {
    const craft = this.view.craft, from = blend ? craft.quaternion.clone() : null;
    this.k = k;
    this.t = 0;
    this.shot = null;
    this.view.runPhase(this.idx, 0, 0);
    this.blend = 0;
    if (from && from.angleTo(craft.quaternion) > 0.02) {
      // A slerp toward the moving pose can cross the 180° seam and kick the nose; a shrinking offset cannot.
      this.blend = Math.min(Math.max(from.angleTo(craft.quaternion) / 1.4, 0.4), 1.8);
      this.blendT = 0;
      this.offset = craft.quaternion.clone().invert().premultiply(from);
      craft.quaternion.copy(from);
    }
    this._cutTo(!blend);
  }
  _cutTo(cut = false) {
    const p = this.p, shot = this.phase.shots.filter((s) => (s.at || 0) <= p + 1e-9).pop();
    if (shot === this.shot) return;
    this.shot = shot;
    rig.shoot(cut ? { ...shot, cut } : shot);
  }
  step(dt) {
    this.t = Math.min(this.t + dt, this.phase.dur);
    this.view.runPhase(this.idx, this.p, dt);
    if (this.blend > 0) {
      this.blendT += dt;
      const w = smooth01(this.blendT / this.blend);
      this.view.craft.quaternion.premultiply(_qb.identity().slerp(this.offset, 1 - w));
      if (w >= 1) this.blend = 0;
    }
    this._cutTo();
    return this.t >= this.phase.dur;
  }
  dip() {
    const { cut } = this.phase;
    return cut == null ? 0 : 1 - smooth01(Math.abs(this.t - cut * this.phase.dur) / DIP - 0.15);
  }
}

class Reel extends Sequence {
  start(k = 0) { this.enter(k); }
  update(dt) {
    if (this.step(dt)) {
      const next = (this.k + 1) % this.order.length, joins = this.order[next] === this.idx + 1;
      if (next === 0) this.view.prepare(this);
      this.enter(next, joins);
    }
    const joinsNext = this.order[this.k + 1] === this.idx + 1, joinedPrev = this.order[this.k - 1] === this.idx - 1;
    veil.set(Math.max(this.dip(), joinedPrev ? 0 : 1 - smooth01(this.t / 0.7), joinsNext ? 0 : smooth01((this.t - this.phase.dur + 0.7) / 0.7)));
  }
}

class MissionDirector {
  constructor(view) {
    this.view = view;
    this.active = this.done = false;
  }
  get phases() { return this.view.planPhases; }
  get idx() { return this.seq.idx; }
  burnDv(ph) { return (ph.burns || []).reduce((s, b) => s + b[2], 0); }
  dvAt(i, p) {
    let v = 0;
    for (let k = 0; k < i; k++) v += this.burnDv(this.phases[k]);
    for (const [a, b, dv] of this.phases[i].burns || []) v += dv * window01(p, a, b);
    return v;
  }

  start() {
    this.seq = new Sequence(this.view);
    this.dvTotal = this.phases.reduce((v, ph) => v + this.burnDv(ph), 0);
    this.cues = this.phases.map((ph) => (ph.cues || []).map(([at, title, note]) => ({ at, title, note })).sort((a, b) => a.at - b.at));
    this.active = true;
    this.done = false;
    this.log = [];
    hint.dismiss();
    caption.clear();
    rig.reset();
    this.view.prepare(this.seq);
    this.view.onPlanStart();
    missionUI.show(this);
    this._enter(0, false);
  }
  stop() {
    if (!this.active && !this.done) return;
    this.active = this.done = false;
    caption.clear();
    missionUI.hide();
    rig.reset();
    this.view.onPlanStop();
  }
  seek(i) {
    if (!this.active && !this.done) return;
    this.active = true;
    this.done = false;
    i = Math.max(0, i);
    if (i >= this.phases.length) {
      if (this.idx !== this.phases.length - 1) this._enter(this.phases.length - 1, false);
      this.seq.t = this.seq.phase.dur;
      this.view.runPhase(this.idx, 1, 0);
      this.seq._cutTo(true);
      return this._finish();
    }
    this.log = this.log.filter((e) => e.time < this.seq.starts[i]);
    caption.clear();
    missionUI.show(this);
    this._enter(i, false);
  }

  _enter(i, blend = true) {
    this.ci = 0;
    this.seq.enter(i, blend);
    missionUI.enter(this);
    this._fire(0);
  }
  _fire(p) {
    const cues = this.cues[this.idx];
    while (this.ci < cues.length && cues[this.ci].at <= p) {
      const c = cues[this.ci++], e = { time: this.seq.timeAt(this.idx, c.at), title: c.title, phase: this.idx, at: c.at };
      this.log.push(e);
      missionUI.cue(c, e);
    }
  }
  update(dt) {
    if (this.done) return this.view.runPhase(this.idx, 1, dt);
    const ended = this.seq.step(dt * (0.55 + 0.45 * Math.min(playback.value, 4)) * playback.play);
    veil.set(this.seq.dip());
    this._fire(this.seq.p);
    missionUI.progress(this, this.seq.p);
    if (!ended) return;
    if (this.idx < this.phases.length - 1) this._enter(this.idx + 1);
    else this._finish();
  }
  _finish() {
    this.active = false;
    this.done = true;
    veil.set(0);
    missionUI.progress(this, 1);
    missionUI.finish(this);
  }
}
