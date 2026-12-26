'use strict';

// Critically damped spring: Lowe, Game Programming Gems 4, 1.10.
function damp(x, goal, v, tau, dt) {
  if (tau <= 0) return [goal, 0];
  const w = 2 / tau, k = w * dt, e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k), d = x - goal, tmp = (v + w * d) * dt;
  return [goal + (d + tmp) * e, (v - w * tmp) * e];
}
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const CAMERA_MODES = ['director', 'chase', 'side', 'onboard', 'free'];
const DEFAULT_PAN = [0, -0.06];
const PRESET = {
  chase: { az: 0.18, el: 0.2, dist: 15 },
  side:  { az: 1.45, el: 0.06, dist: 13 },
};
const MAX_FRAME_RATE = 0.8;   // rad/s
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// az 0 = astern, +π/2 = starboard; distances are in subject sizes.
class CameraRig {
  constructor(dom) {
    this.subject = null;
    this.mode = 'director';
    this.held = false;
    this.az = this.el = 0;
    this.logD = Math.log(10);
    this.fov = FOV;
    this.pan = new THREE.Vector2();
    this.goal = { az: 0, el: 0.3, logD: this.logD, fov: FOV, pan: new THREE.Vector2() };
    this.vel = { az: 0, el: 0, logD: 0, fov: 0 };
    this.spin = new THREE.Vector2();
    this.drift = null;
    this.frame = new THREE.Quaternion();
    this.target = new THREE.Vector3();
    this.limits = { min: 6, max: 400 };
    this.autoRotate = 0;
    this.tau = 0.5;
    this.snap = true;
    this.side = 1;
    this.onChange = () => {};
    this._pointers = new Map();
    this._bind(dom);
  }

  follow(subject, { snap = true } = {}) {
    this.subject = subject;
    this.limits.min = subject.min;
    this.limits.max = subject.max;
    this.snap = this.snap || snap;
  }
  shoot(shot) {
    this.shot = shot;
    if (shot.cut) this.snap = true;
    if (this.mode === 'director' && !this.held) this._frameShot(shot);
  }
  _frameShot(s) {
    const side = this.side = this._litSide(s.cut);
    Object.assign(this.goal, { az: side * s.az, el: s.el, logD: Math.log(s.dist), fov: s.fov || FOV });
    this.goal.pan.set(...(s.pan || DEFAULT_PAN));
    this.drift = REDUCED_MOTION || !s.drift ? null : { ...s.drift, az: side * (s.drift.az || 0) };
    this.tau = s.tau || 0.9;
  }
  _litSide(cut) {
    const s = this.subject;
    if (!s || !s.sun) return 1;
    s.frame(_cu, _cf);
    const lit = s.sun(_v0).dot(_cr.crossVectors(_cf, _cu).normalize());
    return Math.abs(lit) < (cut ? 0.05 : 0.35) ? this.side : Math.sign(lit);
  }
  setMode(mode) {
    this.mode = mode;
    this.held = mode === 'free';
    this.spin.set(0, 0);
    this.drift = null;
    if (mode === 'director' && this.shot) this._frameShot(this.shot);
    else if (PRESET[mode]) this._frameShot(PRESET[mode]);
    else if (mode === 'onboard') Object.assign(this.goal, { az: 0, el: 0, fov: 58 });
    if (mode === 'onboard' || this._wasOnboard) this.snap = true;
    this._wasOnboard = mode === 'onboard';
    this.onChange();
  }
  reset() {
    this.held = false;
    this.setMode(this.mode === 'free' ? 'director' : this.mode);
  }
  _grab() {
    this.drift = null;
    this.autoRotate = 0;
    if (this.held) return;
    this.held = true;
    this.tau = 0.22;
    this.onChange();
  }

  get zoom() { return clamp01(1 - (this.goal.logD - Math.log(this.limits.min)) / Math.log(this.limits.max / this.limits.min)); }
  set zoom(z) {
    this._grab();
    this.goal.logD = Math.log(this.limits.min) + (1 - clamp01(z)) * Math.log(this.limits.max / this.limits.min);
  }

  _bind(dom) {
    dom.style.touchAction = 'none';
    const pts = this._pointers;
    let gap = 0;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      dom.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, t: performance.now() });
      this.spin.set(0, 0);
      gap = 0;
    });
    dom.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now();
      if (!dx && !dy) return;
      p.x = e.clientX; p.y = e.clientY;
      this._grab();
      const k = 2.6 / window.innerHeight;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (gap) this.goal.logD -= Math.log(d / gap);
        gap = d;
      } else if (p.pan) {
        this.goal.pan.x -= dx / window.innerHeight;
        this.goal.pan.y += dy / window.innerHeight;
      } else {
        this.goal.az -= dx * k;
        this.goal.el += dy * k;
        const dt = Math.max((now - p.t) / 1000, 1 / 240);
        this.spin.lerp(_v2d.set(-dx * k / dt, dy * k / dt), 0.35);
      }
      p.t = now;
    });
    const up = (e) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      gap = 0;
      if (!p || p.pan || performance.now() - p.t > 90) this.spin.set(0, 0);
      this.spin.clampLength(0, 3);
    };
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this._grab();
      this.goal.logD += Math.max(-0.4, Math.min(0.4, e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    }, { passive: false });
    dom.addEventListener('dblclick', () => this.reset());
  }

  update(dt) {
    const s = this.subject, g = this.goal;
    if (!s) return;
    if (!this._pointers.size && this.spin.lengthSq() > 1e-6) {
      g.az += this.spin.x * dt;
      g.el += this.spin.y * dt;
      this.spin.multiplyScalar(Math.exp(-dt / 0.45));
    }
    if (this.drift) {
      g.az += (this.drift.az || 0) * dt;
      g.el += (this.drift.el || 0) * dt;
      g.logD += (this.drift.zoom || 0) * dt;
    }
    g.az += this.autoRotate * dt;
    g.el = Math.max(-1.45, Math.min(1.45, g.el));
    g.logD = Math.max(Math.log(this.limits.min), Math.min(Math.log(this.limits.max), g.logD));
    g.pan.clampLength(0, 0.6);

    s.anchor(this.target);
    s.frame(_cu, _cf);
    _cr.crossVectors(_cf, _cu).normalize();
    _cf.crossVectors(_cu, _cr);
    _qa.setFromRotationMatrix(_cm.makeBasis(_cr, _cu, _v0.copy(_cf).negate()));

    if (this.snap) {
      this.frame.copy(_qa);
      g.az = wrapPi(g.az);
      Object.assign(this, { az: g.az, el: g.el, logD: g.logD, fov: g.fov });
      this.vel = { az: 0, el: 0, logD: 0, fov: 0 };
      this.pan.copy(g.pan);
      this.snap = false;
    } else {
      const turn = this.frame.angleTo(_qa);
      if (turn > 1e-6) this.frame.slerp(_qa, Math.min(1 - Math.exp(-dt / 0.35), (MAX_FRAME_RATE * dt) / turn));
      if (!this.held) g.az = this.az + wrapPi(g.az - this.az);
      for (const k of ['az', 'el', 'logD', 'fov']) [this[k], this.vel[k]] = damp(this[k], g[k], this.vel[k], this.tau, dt);
      this.pan.lerp(g.pan, 1 - Math.exp(-dt / 0.3));
    }

    if (this.mode === 'onboard' && s.eye) {
      s.eye(camera.position, _look, camera.up);
      _look.sub(camera.position).applyAxisAngle(camera.up, -this.az).normalize();
      _look.addScaledVector(camera.up, -Math.tan(this.el)).add(camera.position);
      camera.lookAt(_look);
    } else {
      const d = s.size() * Math.exp(this.logD), ce = Math.cos(this.el);
      _off.set(Math.sin(this.az) * ce, Math.sin(this.el), Math.cos(this.az) * ce).applyQuaternion(this.frame);
      camera.position.copy(this.target).addScaledVector(_off, d);
      if (s.clear) s.clear(camera.position);
      camera.up.set(0, 1, 0).applyQuaternion(this.frame);
      camera.lookAt(this.target);
      const h = 2 * camera.position.distanceTo(this.target) * Math.tan(this.fov * Math.PI / 360);
      camera.translateX(this.pan.x * h);
      camera.translateY(this.pan.y * h);
    }
    const shake = s.shake && !REDUCED_MOTION ? s.shake() : 0;
    if (shake > 0.001) {
      const t = clock.elapsedTime, a = shake * 0.0035 * (this.mode === 'onboard' ? 2 : 1);
      camera.rotateX(a * (Math.sin(t * 31) + 0.6 * Math.sin(t * 53 + 1)));
      camera.rotateY(a * (Math.sin(t * 37 + 2) + 0.6 * Math.sin(t * 59)));
    }
    const dist = camera.position.distanceTo(this.target);
    camera.near = this.mode === 'onboard' ? s.size() * 0.05 : Math.max(dist * 0.02, 1e-3);
    camera.far = s.far || 20000;
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
const _v2d = new THREE.Vector2(), _cm = new THREE.Matrix4();
const _cu = new THREE.Vector3(), _cf = new THREE.Vector3(), _cr = new THREE.Vector3(), _look = new THREE.Vector3(), _off = new THREE.Vector3();

const rig = new CameraRig(renderer.domElement);
