'use strict';

// Choreography marks shared by motion and cue text, as fractions of phase progress.
const SEP = 0.42;       // hot staging
const DOCK = 0.6;       // tanker hard-capture
const ASC_SWEEP = 0.6;  // orbit angle covered by the gravity turn

// Near-Earth staging kit: tilted parking orbit, gravity-turn ascent with a Super Heavy
// booster, and tanker docking. `center` is a live position reference.
class Staging {
  constructor({ root, center, surfaceR, orbitR, tilt, scale, omega, craft, tanker, link }) {
    Object.assign(this, { root, center, surfaceR, orbitR, tilt, scale, omega, craft, tanker, link });
    this.booster = makeBooster();
    this.booster.visible = false;
    root.add(this.booster);
  }
  radial(a, out) { return out.set(Math.cos(a), 0, Math.sin(a)).applyAxisAngle(_XAXIS, this.tilt); }
  tangent(a, out) { return out.set(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(_XAXIS, this.tilt); }
  point(a, out) { return this.radial(a, out).multiplyScalar(this.orbitR).add(this.center); }
  // Orbit angle whose horizontal radial points along (dx, dz).
  angleToward(dx, dz) { return Math.atan2(dz / Math.cos(this.tilt), dx); }

  coast(obj, a) {
    this.point(a, obj.position);
    pointNose(obj, this.tangent(a, _v5));
  }

  ascent(p, a0, dur) {
    const { craft, booster, scale: s } = this;
    const up = this.radial(a0, _v0);
    const p0 = _v1.copy(this.center).addScaledVector(up, this.surfaceR + (1.6 + BOOSTER_LEN) * s + 0.02);
    const p1 = _v2.copy(p0).addScaledVector(up, (this.orbitR - this.surfaceR) * 0.55);
    const a1 = a0 + ASC_SWEEP;
    const p3 = this.point(a1, _v4);
    const p2 = _v3.copy(p3).addScaledVector(this.tangent(a1, _v5), -this.omega * this.orbitR * dur / 6);
    const u = p * p;
    cbezier(p0, p1, p2, p3, u, craft.position);
    pointNose(craft, cbezierTangent(p0, p1, p2, p3, Math.max(u, 1e-3), _v5));

    const bp = booster.userData.plume, cp = craft.userData.plume;
    if (p < SEP) {
      if (booster.parent !== craft) craft.add(booster);
      booster.visible = true;
      booster.position.set(0, -1.58, 0);
      booster.quaternion.identity();
      booster.scale.setScalar(1);
      setOpacity(booster, 1);
      setBurn(bp, 1, 0.1 + 0.7 * p / SEP);
      setBurn(cp, 0);
      this._sep = null;
      return;
    }
    if (!this._sep) {
      craft.updateMatrixWorld(true);
      this.root.attach(booster);
      this._sep = { rel: booster.position.clone().sub(this.center), q: booster.quaternion.clone(),
                    dir: _v5.clone(), up: up.clone() };
    }
    const q = (p - SEP) / (1 - SEP), sp = this._sep;
    booster.position.copy(this.center).add(sp.rel)
      .addScaledVector(sp.dir, s * 5 * (1 - (1 - q) * (1 - q)))
      .addScaledVector(sp.up, -s * 4 * q * q);
    booster.quaternion.copy(sp.q).multiply(_qa.setFromAxisAngle(_XAXIS, Math.PI * smooth01(q / 0.55)));
    setOpacity(booster, 1 - smooth01((q - 0.5) / 0.45));
    setBurn(bp, booster.visible ? Math.sin(Math.PI * window01(q, 0.4, 0.75)) : 0, 0.7);
    setBurn(cp, smooth01((p - SEP) / 0.05), 1);
  }

  dock(p, a) {
    const { craft, tanker, scale: s } = this;
    this.coast(craft, a);
    const d = easeInOut(clamp01(p / DOCK));
    this.place(tanker, a - 0.5 * (1 - d), 1.25 * s + 3 * s * (1 - d));
    this.link.scale.set(s, 1, s);
    linkBetween(this.link, craft.position, tanker.position, smooth01((p - DOCK) / 0.08));
  }
  place(obj, a, inset) {
    obj.visible = true;
    this.radial(a, obj.position).multiplyScalar(this.orbitR - inset).add(this.center);
    pointNose(obj, this.tangent(a, _v5));
  }
  hide() { this.booster.visible = false; this.link.visible = false; }
}

class MissionDirector {
  constructor(view) {
    this.view = view;
    this.active = false;
    this.done = false;
    this.idx = 0;
    this.t = 0;
  }
  get phases() { return this.view.planPhases; }
  get elapsed() { return this.starts[this.idx] + Math.min(this.t, this.phases[this.idx].dur); }
  timeAt(i, p = 0) { return this.starts[i] + p * this.phases[i].dur; }
  burnDv(ph) { return (ph.burns || []).reduce((s, b) => s + b[2], 0); }
  dvAt(i, p) {
    let v = 0;
    for (let k = 0; k < i; k++) v += this.burnDv(this.phases[k]);
    for (const [a, b, dv] of this.phases[i].burns || []) v += dv * window01(p, a, b);
    return v;
  }

  start() {
    let s = 0;
    this.starts = this.phases.map((ph) => (s += ph.dur) - ph.dur);
    this.total = s;
    this.dvTotal = this.phases.reduce((v, ph) => v + this.burnDv(ph), 0);
    this.cues = this.phases.map((ph) => (ph.cues || [])
      .map(([at, title, note]) => ({ at: typeof at === 'function' ? at(this.view) : at, title, note }))
      .sort((a, b) => a.at - b.at));
    this.active = true;
    this.done = false;
    this.log = [];
    hint.dismiss();
    caption.clear();
    manager.stopFollow();
    this.view.onPlanStart();
    missionUI.show(this);
    this._enter(0, false);
  }
  stop() {
    if (!this.active && !this.done) return;
    this.active = this.done = false;
    caption.clear();
    this.view.onPlanStop();
    missionUI.hide();
  }
  reset() { this.stop(); }

  seek(i) {
    if (!this.active && !this.done) return;
    if (i >= this.phases.length) { this.idx = this.phases.length - 1; this.t = this.phases[this.idx].dur; this._finish(); return; }
    i = Math.max(0, i);
    this.active = true;
    this.done = false;
    this.log = this.log.filter((e) => e.time < this.starts[i]);
    caption.clear();
    this.view.onSeek && this.view.onSeek(i);
    missionUI.show(this);
    this._enter(i, false);
  }

  _enter(i, blend = true) {
    this.idx = i;
    this.t = 0;
    this.ci = 0;
    const craft = this.view.craft;
    if (blend) (this._entryQ || (this._entryQ = new THREE.Quaternion())).copy(craft.quaternion);
    this.view.runPhase(i, 0, 0);
    this._blend = 0;
    if (blend) {
      const gap = this._entryQ.angleTo(craft.quaternion);
      if (gap > 0.02) {
        // Decay a fixed world-frame offset: a slerp toward the moving pose can cross the
        // 180° seam mid-blend and kick the nose; a shrinking offset cannot.
        this._blend = Math.min(Math.max(gap / 2.2, 0.25), 1.2);
        this._blendT = 0;
        (this._offQ || (this._offQ = new THREE.Quaternion())).copy(craft.quaternion).invert().premultiply(this._entryQ);
        craft.quaternion.copy(this._entryQ);
      }
    }
    const [back, up, az, tau] = this.phases[i].cam;
    manager.startFollow({ track: () => this.view.subjectPos(), heading: () => this.view.subjectHeading(), back, up, az, tau });
    missionUI.enter(this);
    this._fire(0);
  }

  _fire(p) {
    const cues = this.cues[this.idx];
    while (this.ci < cues.length && cues[this.ci].at <= p) {
      const c = cues[this.ci++];
      const e = { time: this.timeAt(this.idx, c.at), title: c.title };
      this.log.push(e);
      missionUI.cue(this, c, e);
    }
  }

  update(dt) {
    const ph = this.phases[this.idx];
    const step = dt * (0.55 + 0.45 * Math.min(playback.value, 4)) * playback.play;
    this.t = Math.min(this.t + step, ph.dur);
    const p = this.t / ph.dur;
    this.view.runPhase(this.idx, p, dt);
    if (this._blend > 0) {
      this._blendT += dt;
      const w = smooth01(this._blendT / this._blend);
      _qb.identity().slerp(this._offQ, 1 - w);
      this.view.craft.quaternion.premultiply(_qb);
      if (w >= 1) this._blend = 0;
    }
    this._fire(p);
    missionUI.progress(this, p);
    if (p >= 1) {
      if (this.idx < this.phases.length - 1) this._enter(this.idx + 1);
      else this._finish();
    }
  }
  _finish() {
    this.active = false;
    this.done = true;
    missionUI.progress(this, 1);
    missionUI.finish(this);
  }
}

const missionBar = $('#mission-bar'), missionCta = $('#mission-cta');
const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const missionUI = {
  show(dir) {
    const v = dir.view;
    missionBar.innerHTML =
      '<div class="mb-head"><span class="mb-title">Mission Plan</span><span class="phase"></span><span class="clock"></span></div>' +
      '<div class="mb-track">' + dir.phases.map((ph, k) =>
        `<button class="seg" data-k="${k}" title="${ph.title}"><i></i></button>`).join('') + '</div>' +
      '<div class="mb-ctrls"><span class="cap"></span><span class="btns">' +
        '<button class="mb-btn icon" data-act="prev" aria-label="Previous phase">‹</button>' +
        '<button class="mb-btn icon" data-act="next" aria-label="Next phase">›</button>' +
        '<button class="mb-btn" data-act="exit">Exit</button></span></div>';
    this.phaseEl = missionBar.querySelector('.phase');
    this.clockEl = missionBar.querySelector('.clock');
    this.capEl = missionBar.querySelector('.cap');
    this.segs = [...missionBar.querySelectorAll('.seg')];
    this.segs.forEach((s) => s.addEventListener('click', () => dir.seek(+s.dataset.k)));
    missionBar.querySelector('[data-act="prev"]').onclick = () => dir.seek(dir.t / dir.phases[dir.idx].dur > 0.15 || dir.done ? dir.idx : dir.idx - 1);
    missionBar.querySelector('[data-act="next"]').onclick = () => dir.seek(dir.idx + 1);
    missionBar.querySelector('[data-act="exit"]').onclick = () => dir.stop();
    missionBar.classList.add('on');
    missionCta.classList.add('hidden');

    panel.set(
      `<h4>${v.planTitle}</h4><div class="sub">${v.planSub}</div>` +
      '<div class="plan-list">' + dir.phases.map((ph, k) =>
        `<div class="pl-row" data-k="${k}"><span class="n">${k + 1}</span><span class="nm">${ph.title}</span></div>`).join('') + '</div>' +
      '<div class="plan-detail"></div>' +
      `<div class="ledger"><span>Mission Δv</span><b>0.0</b><small>/ ${dir.dvTotal.toFixed(1)} km/s</small><div class="meter"><i></i></div></div>` +
      '<div class="log"></div>');
    this.rows = [...panelEl.querySelectorAll('.pl-row')];
    this.rows.forEach((r) => r.addEventListener('click', () => dir.seek(+r.dataset.k)));
    this.detailEl = panelEl.querySelector('.plan-detail');
    this.dvEl = panelEl.querySelector('.ledger b');
    this.meterEl = panelEl.querySelector('.ledger .meter i');
    this.logEl = panelEl.querySelector('.log');
    this.dvShown = null;
    for (const e of dir.log) this._logRow(e);
  },
  enter(dir) {
    const i = dir.idx, ph = dir.phases[i], n = dir.phases.length;
    this.phaseEl.textContent = `${i + 1}/${n} · ${ph.title}`;
    this.capEl.textContent = ph.sub || '';
    this.segs.forEach((s, k) => {
      s.classList.toggle('active', k === i);
      s.classList.toggle('done', k < i);
      if (k !== i) s.firstChild.style.transform = `scaleX(${k < i ? 1 : 0})`;
    });
    this.rows.forEach((r, k) => {
      r.className = 'pl-row' + (k === i ? ' active' : k < i ? ' done' : '');
      r.firstChild.textContent = k < i ? '✓' : k + 1;
    });
    this.detailEl.innerHTML =
      `<div class="pd"><strong>${ph.title}</strong><div class="pd-sub">${ph.sub || ''}</div><p>${ph.detail || ''}</p>` +
      (ph.dvLabel ? `<span class="pd-metric">${ph.dvLabel}</span>` : '') + '</div>';
  },
  progress(dir, p) {
    this.segs[dir.idx].firstChild.style.transform = `scaleX(${p.toFixed(3)})`;
    const clock = 'T+ ' + fmtClock(dir.elapsed);
    if (this.clockEl.textContent !== clock) this.clockEl.textContent = clock;
    const dv = dir.dvAt(dir.idx, p).toFixed(1);
    if (dv !== this.dvShown) {
      this.dvShown = dv;
      this.dvEl.textContent = dv;
      this.meterEl.style.transform = `scaleX(${(dv / dir.dvTotal).toFixed(3)})`;
    }
  },
  cue(dir, c, e) {
    caption.cue(c.title, c.note);
    this._logRow(e);
  },
  _logRow(e) {
    const row = document.createElement('div');
    row.innerHTML = `<span>T+${fmtClock(e.time)}</span>${e.title}`;
    this.logEl.prepend(row);
    while (this.logEl.children.length > 5) this.logEl.lastChild.remove();
  },
  finish(dir) {
    this.phaseEl.textContent = 'Mission complete';
    this.segs.forEach((s) => { s.classList.remove('active'); s.classList.add('done'); s.firstChild.style.transform = 'scaleX(1)'; });
    this.rows.forEach((r) => { r.className = 'pl-row done'; r.firstChild.textContent = '✓'; });
    this.detailEl.innerHTML =
      `<div class="pd done"><strong>Mission complete</strong><div class="pd-sub">${dir.view.planDone || ''}</div>` +
      `<div class="stats"><div><b>${dir.dvTotal.toFixed(1)}</b><span>km/s Δv</span></div>` +
      `<div><b>${dir.phases.length}</b><span>phases</span></div>` +
      `<div><b>${dir.log.length}</b><span>events</span></div></div></div>`;
    const btns = missionBar.querySelector('.btns');
    btns.innerHTML = '<button class="mb-btn" data-act="replay">↺ Replay</button><button class="mb-btn" data-act="exit">Exit</button>';
    btns.querySelector('[data-act="replay"]').onclick = () => dir.start();
    btns.querySelector('[data-act="exit"]').onclick = () => dir.stop();
  },
  hide() {
    missionBar.classList.remove('on');
    missionCta.classList.remove('hidden');
    panel.set('');
  },
};
