'use strict';

const FOV = 38;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene  = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.1, 20000);

const sunLight = new THREE.DirectionalLight(0xfff6ea, SUN_RADIANCE * Math.PI / 3);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
scene.add(sunLight, sunLight.target);
function aimSun(target, reach) {
  const s = SUN.value;
  _v6.set(s.x, s.y, s.z);
  if (s.w > 0.5) _v6.sub(target);
  sunLight.target.position.copy(target);
  sunLight.position.copy(target).addScaledVector(_v6.normalize(), reach * 4);
  const cam = sunLight.shadow.camera;
  if (cam.right === reach) return;
  cam.left = cam.bottom = -reach;
  cam.right = cam.top = reach;
  cam.near = reach * 0.5;
  cam.far = reach * 8;
  sunLight.shadow.normalBias = reach * 0.002;
  cam.updateProjectionMatrix();
}

const clock = new THREE.Clock();
const _v0 = new THREE.Vector3(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _YAXIS = new THREE.Vector3(0, 1, 0);
const _XAXIS = new THREE.Vector3(1, 0, 0);
const _IDENTITY_Q = new THREE.Quaternion();

const clamp01 = (t) => Math.min(Math.max(t, 0), 1);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const invEaseInOut = (y) => (y < 0.5 ? Math.sqrt(y / 2) : 1 - Math.sqrt((1 - y) * 2) / 2);
const smooth01 = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const window01 = (p, a, b) => clamp01((p - a) / (b - a));
const seededRandom = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function cbezier(p0, p1, p2, p3, t, out) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return out.set(
    a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    a * p0.z + b * p1.z + c * p2.z + d * p3.z);
}
function cbezierTangent(p0, p1, p2, p3, t, out) {
  const u = 1 - t, a = 3 * u * u, b = 6 * u * t, c = 3 * t * t;
  return out.set(
    a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
    a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y),
    a * (p1.z - p0.z) + b * (p2.z - p1.z) + c * (p3.z - p2.z)).normalize();
}

const quality = {
  auto: true,
  ratio: Math.min(window.devicePixelRatio, 1.5),
  slow: 0,
  sample(ms) {
    if (!this.auto || document.hidden || ms > 250) return;
    this.slow = ms > 21 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow < 45 || this.ratio <= 1) return;
    this.slow = 0;
    this.ratio = Math.max(1, this.ratio - 0.25);
    onResize();
  },
};
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(quality.ratio);
  renderer.setSize(w, h);
  post.setSize(w, h, quality.ratio);
  sky.setPixelRatio(quality.ratio);
}
window.addEventListener('resize', onResize);
