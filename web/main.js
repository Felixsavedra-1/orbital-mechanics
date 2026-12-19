'use strict';

const ORDER = ['solar', 'moon', 'mars'];
const views = { solar: new SolarView(), moon: new EarthMoonView(), mars: new MarsView() };

// Cap how fast a phase entry may swing or dolly the camera so re-frames read as glides.
const CAM_SWEEP_RATE = 1.1;
const CAM_DOLLY_RATE = 60;
const _tgt = new THREE.Vector3(), _chase = new THREE.Vector3(), _off = new THREE.Vector3();
const _axis = new THREE.Vector3(), _pivot = new THREE.Vector3(), _side = new THREE.Vector3(), _hd = new THREE.Vector3();

const manager = {
  activeId: null,
  ease: null,
  follow: null,
  userZoomed: false,
  get view() { return views[this.activeId]; },

  switchTo(id, instant = false) {
    if (id === this.activeId) return;
    if (this.activeId) this.view.deactivate();
    this.activeId = id;
    const next = this.view;
    next.activate();
    hudEl.innerHTML = next.hud;
    hudEl.classList.toggle('on', !!next.hud);
    caption.clear();
    panel.set('');
    veil.set(0);
    tip.hide();
    controls.autoRotate = false;
    bodyNav.show(id === 'solar');
    bodyNav.setActive(null);
    missionUI.hide();
    this.stopFollow();
    missionCta.classList.toggle('on', !!next.director);
    for (const t of tabEls) t.classList.toggle('active', t.dataset.view === id);
    moveTabThumb();
    controls.minDistance = next.pose.min;
    controls.maxDistance = next.pose.max;
    if (next.director) { this.ease = null; this.snap = true; next.restartAmbient(); }
    else if (instant) {
      camera.position.copy(next.pose.pos);
      controls.target.copy(next.pose.target);
    } else this._glide(next.pose.pos, next.pose.target, 0.8);
  },
  _glide(pos, target, dur, extra = {}) {
    this.ease = { fromPos: camera.position.clone(), toPos: pos.clone(), fromTgt: controls.target.clone(), toTgt: target.clone(), t: 0, dur, ...extra };
  },

  focusCamera(pos, target, min, max) {
    controls.autoRotate = false;
    this.stopFollow();
    controls.minDistance = min;
    controls.maxDistance = max;
    this._glide(pos, target, 0.9, { turntable: true });
  },
  unfocusCamera(pose) {
    controls.autoRotate = false;
    this.stopFollow();
    this._glide(pose.pos, pose.target, 0.8, { restore: pose });
  },
  cineGlide(pos, target, { min, max, dur = 1.0 } = {}) {
    controls.autoRotate = false;
    this.stopFollow();
    if (min != null) controls.minDistance = min;
    if (max != null) controls.maxDistance = max;
    this._glide(pos, target, dur);
  },

  // Locked follow: the camera is carried by the subject's motion while the user owns the
  // framing. Each phase only suggests an offset (`az` 0 = astern, ±π/2 = broadside; the
  // sign picks the side), and any drag or zoom cancels the suggestion.
  startFollow(cam) {
    controls.autoRotate = false;
    this.ease = null;
    const anchor = cam.track();
    if (!this.follow) {
      this.userZoomed = false;
      const band = this.view.planZoom;
      controls.minDistance = band.min;
      controls.maxDistance = band.max;
      controls.enablePan = false;
    }
    let to = null;
    if (cam.dir) {
      to = _chase.copy(cam.dir()).normalize().multiplyScalar(cam.back);
      to.y += cam.up;
    } else if (cam.az != null) {
      const h = _hd.copy(cam.heading());
      const side = _side.crossVectors(h, _YAXIS);
      if (side.lengthSq() > 0.01) {
        side.normalize();
        to = _chase.copy(h).multiplyScalar(-Math.cos(cam.az) * cam.back).addScaledVector(side, Math.sin(cam.az) * cam.back);
        to.y += cam.up;
      }
    }
    if (!to) {
      const dir = _chase.copy(anchor).sub(camera.position);
      dir.y *= 0.4;
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
      to = dir.normalize().multiplyScalar(-cam.back);
      to.y += cam.up;
    }
    if (this.follow && this.userZoomed) to.setLength(Math.max(camera.position.distanceTo(anchor), controls.minDistance));
    const base = this.follow ? this.follow.prev : anchor;
    const tgtOff = (!this.follow || (this.follow.ease && this.follow.ease.tgtOff)) ? controls.target.clone().sub(base) : null;
    const from = camera.position.clone().sub(tgtOff ? controls.target : base);
    const dur = Math.min(2.5, Math.max((cam.tau ?? 0.6) * 1.6, from.angleTo(to) / CAM_SWEEP_RATE,
      Math.abs(from.length() - to.length()) / CAM_DOLLY_RATE));
    this.follow = { anchor: cam.track, prev: base.clone(), ease: { from, to: to.clone(), tgtOff, t: 0, dur } };
    if (cam.snap) {
      this.follow.ease = null;
      controls.target.copy(anchor);
      camera.position.copy(anchor).add(to);
      camera.lookAt(anchor);
    }
  },
  stopFollow() { this.follow = this.ambCam = null; controls.enablePan = true; },
  _ambientFollow() {
    const v = this.view, cam = v.ambCam, d = v.director;
    if (!cam || this.ease || (d && (d.active || d.done))) return;
    if (cam === this.ambCam && this.follow) return;
    if (cam.cut) this.stopFollow();
    this.ambCam = cam;
    this.startFollow({ track: () => v.subjectPos(), heading: () => v.subjectHeading(), ...cam, snap: this.snap || cam.snap });
    this.snap = false;
  },

  update(dt, speed) {
    if (this.ease) {
      const e = this.ease;
      e.t += dt / e.dur;
      const k = easeInOut(Math.min(e.t, 1));
      camera.position.lerpVectors(e.fromPos, e.toPos, k);
      controls.target.copy(_tgt.lerpVectors(e.fromTgt, e.toTgt, k));
      camera.lookAt(_tgt);
      if (e.t >= 1) {
        this.ease = null;
        if (e.restore) { controls.minDistance = e.restore.min; controls.maxDistance = e.restore.max; }
        if (e.turntable) { controls.autoRotate = true; controls.autoRotateSpeed = 0.8; }
      }
    } else if (this.follow) {
      const f = this.follow, anchor = f.anchor();
      camera.position.add(_chase.subVectors(anchor, f.prev));
      f.prev.copy(anchor);
      controls.target.copy(anchor);
      if (f.ease) {
        f.ease.t += dt / f.ease.dur;
        const k = Math.min(f.ease.t, 1), e = easeInOut(k);
        // Arc around the subject (direction slerps, length lerps) so the eye never cuts through it.
        const o0 = f.ease.from, o1 = f.ease.to;
        _off.copy(o0).normalize();
        const ang = _off.angleTo(_v0.copy(o1).normalize());
        if (ang > 1e-4) {
          _axis.crossVectors(_off, _v0);
          if (_axis.lengthSq() < 1e-10) _axis.crossVectors(_off, Math.abs(_off.y) < 0.9 ? _YAXIS : _XAXIS);
          _off.applyAxisAngle(_axis.normalize(), ang * e);
        }
        _off.multiplyScalar(o0.length() + (o1.length() - o0.length()) * e);
        const pivot = f.ease.tgtOff ? _pivot.copy(anchor).addScaledVector(f.ease.tgtOff, 1 - e) : anchor;
        camera.position.copy(pivot).add(_off);
        controls.target.copy(pivot);
        if (k >= 1) f.ease = null;
      }
      controls.update();
      const occs = this.view.camOccluders();
      if (occs) for (const o of occs) {
        _chase.copy(camera.position).sub(o.c);
        const len = _chase.length();
        if (len < o.r) {
          _off.copy(o.c).addScaledVector(len > 1e-6 ? _chase.divideScalar(len) : _YAXIS, o.r);
          camera.position.lerp(_off, 1 - Math.exp(-8 * dt));
          camera.lookAt(controls.target);
        }
      }
    } else controls.update();
    this.view.update(dt, speed);
    this._ambientFollow();
    this.view.labels.update(this.view.occluders());
    this.view.hudTick();
  },
};

controls.addEventListener('start', () => {
  if (manager.follow) manager.follow.ease = null;
  if (manager.ease && manager.ease.turntable) return;
  if (manager.ease) manager.ease = null;
});

tabEls.forEach((t) => t.addEventListener('click', () => manager.switchTo(t.dataset.view)));
missionCta.addEventListener('click', () => {
  const d = manager.view.director;
  if (d && !d.active) { views.solar.exitFocus(); d.start(); }
});

window.addEventListener('keydown', (ev) => {
  if (ev.target.tagName === 'INPUT' && ev.key !== 'Escape') return;
  const d = manager.view.director, inPlan = d && (d.active || d.done);
  if (ev.key === 'Escape') {
    if (keysEl.classList.contains('on')) return toggleKeys(false);
    if (inPlan) return d.stop();
    return views.solar.exitFocus();
  }
  if (ev.key === ' ') { ev.preventDefault(); playback.toggle(); }
  else if (ev.key === '?' || ev.key === '/') toggleKeys();
  else if (ev.key === 'm' || ev.key === 'M') { if (d && !d.active) d.start(); }
  else if (inPlan && (ev.key === ']' || ev.key === '.')) d.seek(d.idx + 1);
  else if (inPlan && (ev.key === '[' || ev.key === ',')) d.seek(d.idx - 1);
  else if (ev.key >= '1' && ev.key <= '3') manager.switchTo(ORDER[+ev.key - 1]);
  else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
    const i = ORDER.indexOf(manager.activeId), step = ev.key === 'ArrowRight' ? 1 : -1;
    manager.switchTo(ORDER[(i + step + ORDER.length) % ORDER.length]);
  }
});

const _ray = new THREE.Raycaster(), _ptr = new THREE.Vector2(), _down = { x: 0, y: 0 };
const canvas = renderer.domElement;
function pickBody(ev) {
  _ptr.set((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
  _ray.setFromCamera(_ptr, camera);
  for (const h of _ray.intersectObjects(views.solar.focusable, true)) {
    let o = h.object;
    while (o && !o.userData.focus) o = o.parent;
    if (o) return o.userData.focus;
  }
  return null;
}
canvas.addEventListener('pointerdown', (ev) => { _down.x = ev.clientX; _down.y = ev.clientY; });
canvas.addEventListener('pointerup', (ev) => {
  if (manager.activeId !== 'solar' || (manager.ease && !manager.ease.turntable)) return;
  if (Math.hypot(ev.clientX - _down.x, ev.clientY - _down.y) > 5) return;
  const info = pickBody(ev);
  if (info) views.solar.focusOn(info);
  else views.solar.exitFocus();
});
let _hoverPending = null;
canvas.addEventListener('pointermove', (ev) => { _hoverPending = ev; });
canvas.addEventListener('pointerleave', () => { _hoverPending = null; tip.hide(); canvas.style.cursor = ''; });
function hoverTick() {
  const ev = _hoverPending;
  if (!ev) return;
  _hoverPending = null;
  if (manager.activeId !== 'solar' || ev.buttons) { tip.hide(); canvas.style.cursor = ''; return; }
  const info = pickBody(ev);
  canvas.style.cursor = info ? 'pointer' : '';
  if (info && info !== views.solar.focused) tip.show(views.solar.tooltip(info.name), ev.clientX, ev.clientY);
  else tip.hide();
}

manager.switchTo('solar', true);
hint.show();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  playback.update(dt);
  hoverTick();
  manager.update(dt, playback.speed);
  caption.tick(dt);
  syncZoomSlider();
  animatePlumes(clock.getElapsedTime());
  starfield.rotation.y += dt * 0.004;
  composer.render();
}
animate();
