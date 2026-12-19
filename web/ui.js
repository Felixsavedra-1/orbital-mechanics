'use strict';

const $ = (s) => document.querySelector(s);
const panelEl = $('#info-panel'), statusEl = $('#status'), hudEl = $('#hud');
const labelLayer = $('#label-layer'), tipEl = $('#tip'), veilEl = $('#veil');

// Full-frame fade, driven per frame from scene time.
const veil = {
  a: 0,
  set(a) {
    a = Math.round(a * 1000) / 1000;
    if (a === this.a) return;
    this.a = a;
    veilEl.style.opacity = a;
  },
};

const panel = {
  html: '',
  set(html) {
    if (html === this.html) return;
    this.html = html;
    if (html) panelEl.innerHTML = html;
    panelEl.classList.toggle('on', !!html);
    const a = panelEl.querySelector('.step.active'), pin = panelEl.querySelector('.telem');
    panelEl.scrollTop = a && a.offsetTop + a.offsetHeight + 16 > panelEl.clientHeight
      ? a.offsetTop - (pin ? pin.offsetHeight + 12 : 0) - 6 : 0;
  },
};

// Persistent ambient captions, overridden for a few seconds by timed mission cues.
const caption = {
  html: '', queued: '', timer: 0,
  set(html) {
    if (this.timer > 0) { this.queued = html; return; }
    this._show(html, false);
  },
  cue(title, note, secs = 3) {
    this.timer = secs;
    this._show(`<b>${title}</b>${note ? `<span>${note}</span>` : ''}`, true);
  },
  tick(dt) {
    if (this.timer > 0 && (this.timer -= dt) <= 0) this._show(this.queued, false);
  },
  clear() { this.timer = 0; this.queued = ''; this._show('', false); },
  _show(html, cue) {
    if (html === this.html) return;
    this.html = html;
    if (html) statusEl.innerHTML = html;
    statusEl.classList.toggle('on', !!html);
    if (html) statusEl.classList.toggle('cue', cue);
  },
};

// Mission steps; the active one shows its governing equation. Optional live telemetry and sources.
const stepsPanel = (title, sub, steps, active, { telem = null, src = '' } = {}) =>
  `<h4>${title}</h4><div class="sub">${sub}</div>` + (telem ? telemBlock(telem) : '') +
  steps.map(([t, s, d, dv, eq], i) =>
    `<div class="step${i === active ? ' active' : ''}"><strong>${t}</strong><em>${s}</em><div class="d">${d}</div>` +
    (dv ? `<span class="dv">${dv}</span>` : '') + (eq && i === active ? `<div class="eq">${eq}</div>` : '') + '</div>').join('') +
  (src ? `<div class="src">${src}</div>` : '');

const _lp = new THREE.Vector3(), _lo = new THREE.Vector3();
class LabelSet {
  constructor() { this.items = []; this.visible = true; }
  add(obj, text, { offset = 16, faint = false, priority = faint ? 0 : 1 } = {}) {
    const el = document.createElement('div');
    el.className = faint ? 'plabel faint' : 'plabel';
    el.textContent = text;
    labelLayer.appendChild(el);
    const item = { obj, el, offset, priority, hidden: false, shown: null, x: 0, y: 0 };
    this.items.push(item);
    this.items.sort((a, b) => b.priority - a.priority);
    return item;
  }
  setVisible(v) {
    this.visible = v;
    for (const it of this.items) it.el.style.display = v ? '' : 'none';
  }
  update(occluders) {
    if (!this.visible) return;
    const hw = window.innerWidth / 2, hh = window.innerHeight / 2, eye = camera.position, placed = [];
    for (const it of this.items) {
      let vis = !it.hidden && it.obj.visible;
      if (vis) {
        it.obj.getWorldPosition(_lp);
        const L = _lp.distanceTo(eye);
        if (occluders) for (const o of occluders) {
          if (_lp.distanceTo(o.c) < o.r * 1.05) continue;
          _lo.subVectors(o.c, eye);
          const tca = _lo.dot(_v6.subVectors(_lp, eye).divideScalar(L));
          if (tca > 0 && tca < L && _lo.lengthSq() - tca * tca < o.r * o.r) { vis = false; break; }
        }
        _lp.project(camera);
        if (_lp.z > 1) vis = false;
        it.x = (_lp.x + 1) * hw;
        it.y = (1 - _lp.y) * hh - it.offset;
        if (vis && placed.some((o) => Math.abs(o.x - it.x) < 72 && Math.abs(o.y - it.y) < 30)) vis = false;
        if (vis) {
          placed.push(it);
          it.el.style.transform = `translate3d(${it.x.toFixed(1)}px,${it.y.toFixed(1)}px,0) translate(-50%,-100%)`;
        }
      }
      if (vis !== it.shown) { it.shown = vis; it.el.style.opacity = vis ? '' : '0'; }
    }
  }
}

const bodyNavEl = $('#body-nav');
const bodyNav = {
  buttons: {},
  build(names) {
    bodyNavEl.innerHTML = '<div class="bn-title">Bodies</div><div class="bn-list"></div><div class="bn-detail"></div>';
    const list = bodyNavEl.querySelector('.bn-list');
    for (const name of names) {
      const b = document.createElement('button');
      b.className = 'bn-item';
      b.textContent = name;
      b.addEventListener('click', () => views.solar.focusByName(name));
      list.appendChild(b);
      this.buttons[name] = b;
    }
    this.detailEl = bodyNavEl.querySelector('.bn-detail');
  },
  setActive(name) { for (const k in this.buttons) this.buttons[k].classList.toggle('active', k === name); },
  setDetail(html) {
    this.detailEl.innerHTML = html || '';
    bodyNavEl.classList.toggle('has-detail', !!html);
  },
  show(v) { bodyNavEl.classList.toggle('on', v); },
};
bodyNav.build(['Sun', ...EPHEMERIS.planets.map((p) => p.name)]);

const tip = {
  show(html, x, y) {
    tipEl.innerHTML = html;
    tipEl.style.transform = `translate3d(${x + 14}px,${y + 12}px,0)`;
    tipEl.classList.add('on');
  },
  hide() { tipEl.classList.remove('on'); },
};

const speedInput = $('#speed'), speedLabel = $('#speedVal'), playBtn = $('#play');
const speedChips = [...document.querySelectorAll('.chip[data-speed]')];
const playback = {
  target: 1, value: 1, play: 1, playing: true,
  update(dt) {
    this.value += (this.target - this.value) * (1 - Math.exp(-dt / 0.25));
    this.play += ((this.playing ? 1 : 0) - this.play) * (1 - Math.exp(-dt / 0.15));
    if (Math.abs(this.play - (this.playing ? 1 : 0)) < 1e-3) this.play = this.playing ? 1 : 0;
  },
  get speed() { return this.value * this.play; },
  toggle(v = !this.playing) {
    this.playing = v;
    playBtn.classList.toggle('paused', !v);
    playBtn.setAttribute('aria-label', v ? 'Pause' : 'Play');
  },
};
function syncSpeedUI() {
  const v = parseFloat(speedInput.value);
  playback.target = v;
  speedLabel.textContent = v.toFixed(v < 1 ? 2 : 1) + '×';
  speedInput.style.setProperty('--fill', (v / parseFloat(speedInput.max) * 100).toFixed(1) + '%');
  for (const c of speedChips) c.classList.toggle('active', Math.abs(parseFloat(c.dataset.speed) - v) < 1e-3);
}
speedInput.addEventListener('input', syncSpeedUI);
for (const c of speedChips) c.addEventListener('click', () => { speedInput.value = c.dataset.speed; syncSpeedUI(); });
playBtn.addEventListener('click', () => playback.toggle());
syncSpeedUI();

// Zoom is log-mapped across the live [minDistance, maxDistance] band; wheel/pinch also work.
const zoomInput = $('#zoom');
const distFromSlider = (z) => controls.maxDistance * Math.pow(controls.minDistance / controls.maxDistance, z);
const sliderFromDist = (d) => {
  const min = controls.minDistance, max = controls.maxDistance;
  return max <= min ? 0.5 : clamp01(Math.log(d / max) / Math.log(min / max));
};
function userZoomed() {
  if (!manager.follow) return;
  manager.follow.ease = null;
  manager.userZoomed = true;
}
function applyZoom(z) {
  userZoomed();
  zoomInput.value = z;
  _v0.subVectors(camera.position, controls.target);
  const cur = _v0.length();
  if (cur > 1e-6) camera.position.copy(controls.target).addScaledVector(_v0, distFromSlider(z) / cur);
  controls.update();
}
zoomInput.addEventListener('input', () => applyZoom(parseFloat(zoomInput.value)));
$('#zoom-in').addEventListener('click', () => applyZoom(Math.min(1, parseFloat(zoomInput.value) + 0.08)));
$('#zoom-out').addEventListener('click', () => applyZoom(Math.max(0, parseFloat(zoomInput.value) - 0.08)));
renderer.domElement.addEventListener('wheel', userZoomed, { passive: true });
function syncZoomSlider() {
  const z = sliderFromDist(camera.position.distanceTo(controls.target));
  zoomInput.value = z;
  zoomInput.style.setProperty('--fill', (z * 100).toFixed(1) + '%');
}

const tabEls = [...document.querySelectorAll('.tab')];
const tabThumb = $('#tabs .seg-thumb');
function moveTabThumb() {
  const t = tabEls.find((el) => el.classList.contains('active'));
  if (!t) return;
  tabThumb.style.width = t.offsetWidth + 'px';
  tabThumb.style.transform = `translateX(${t.offsetLeft}px)`;
}
window.addEventListener('resize', moveTabThumb);
document.fonts && document.fonts.ready.then(moveTabThumb);

const toastEl = $('#toast');
const hint = {
  show() {
    try { if (localStorage.getItem('orbit.hinted')) return; } catch (e) { return; }
    toastEl.classList.add('on');
    setTimeout(() => this.dismiss(), 9000);
    toastEl.addEventListener('click', () => this.dismiss());
  },
  dismiss() {
    if (!toastEl.classList.contains('on')) return;
    toastEl.classList.remove('on');
    try { localStorage.setItem('orbit.hinted', '1'); } catch (e) {}
  },
};

const keysEl = $('#keys');
const toggleKeys = (v = !keysEl.classList.contains('on')) => keysEl.classList.toggle('on', v);
$('#help').addEventListener('click', () => toggleKeys());
keysEl.addEventListener('click', () => toggleKeys(false));
