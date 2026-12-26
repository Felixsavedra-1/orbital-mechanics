'use strict';

const ORDER = ['solar', 'moon', 'mars'];
const views = { solar: new SolarView(), moon: new EarthMoonView(), mars: new MarsView() };

const manager = {
  activeId: null,
  get view() { return views[this.activeId]; },
  switchTo(id) {
    if (id === this.activeId) return;
    if (this.activeId) this.view.deactivate();
    this.activeId = id;
    const next = this.view;
    caption.clear();
    panel.set('');
    veil.set(0);
    tip.hide();
    missionUI.hide();
    rig.reset();
    next.activate();
    hudEl.innerHTML = next.hud;
    hudEl.classList.toggle('on', !!next.hud);
    bodyNav.show(id === 'solar');
    bodyNav.setActive(null);
    document.body.classList.toggle('mission', !!next.director);
    missionCta.classList.toggle('on', !!next.director);
    for (const t of tabEls) t.classList.toggle('active', t.dataset.view === id);
    moveTabThumb();
  },
  update(dt, speed) {
    this.view.update(dt, speed);
    this.view.root.updateMatrixWorld(true);
    if (this.view.site) this.view.site.root.updateMatrixWorld(true);
    rig.update(dt);
    this.view.labels.update(this.view.occluders());
  },
};

tabEls.forEach((t) => t.addEventListener('click', () => manager.switchTo(t.dataset.view)));
missionCta.addEventListener('click', () => {
  const d = manager.view.director;
  if (d && !d.active) { views.solar.exitFocus(); d.start(); }
});

window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.target.tagName === 'INPUT' && ev.key !== 'Escape') return;
  const d = manager.view.director, inPlan = d && (d.active || d.done);
  if (ev.key === 'Escape') {
    if (keysEl.classList.contains('on')) return toggleKeys(false);
    if (inPlan) return d.stop();
    return views.solar.exitFocus();
  }
  if (ev.key === ' ') { ev.preventDefault(); playback.toggle(); }
  else if (ev.key === '?' || ev.key === '/') toggleKeys();
  else if (ev.key === 'c' || ev.key === 'C') rig.setMode(CAMERA_MODES[(CAMERA_MODES.indexOf(rig.mode) + 1) % CAMERA_MODES.length]);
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
  if (manager.activeId !== 'solar') return;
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

manager.switchTo('solar');
hint.show();

onResize();
function animate() {
  requestAnimationFrame(animate);
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
  quality.sample(raw * 1000);
  playback.update(dt);
  hoverTick();
  manager.update(dt, playback.speed);
  caption.tick(dt);
  syncZoomSlider();
  const { view } = manager, ship = view.flyer;
  if (ship) {
    aimSun(ship.position, ship.scale.x * 7);
    sunLight.intensity = SUN_RADIANCE * Math.PI / 3 * (0.08 + 0.92 * view.sunlit());
  }
  post.render();
}
animate();
