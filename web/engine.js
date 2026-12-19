'use strict';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);

const scene  = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 80000);
camera.position.set(0, 220, 520);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.zoomSpeed = 0.6;
controls.rotateSpeed = 0.7;

// renderer.outputEncoding is bypassed under a composer; the GammaCorrection pass re-encodes to sRGB.
const composer = new THREE.EffectComposer(renderer);
composer.addPass(new THREE.RenderPass(scene, camera));
// Threshold sits just above the brightest tone-mapped planet disc (~0.8); larger radii
// leak blocky coarse-mip squares around emitters.
composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.15, 0.85));
composer.addPass(new THREE.ShaderPass(THREE.GammaCorrectionShader));
// Composer targets skip the canvas MSAA (and multisampled targets bloat additive point
// sprites), so low-DPI screens get FXAA; at 2× the pixel density already hides aliasing.
const fxaa = new THREE.ShaderPass(THREE.FXAAShader);
composer.addPass(fxaa);
function sizeFxaa() {
  const pr = renderer.getPixelRatio();
  fxaa.enabled = pr < 1.5;
  fxaa.material.uniforms.resolution.value.set(1 / (window.innerWidth * pr), 1 / (window.innerHeight * pr));
}
sizeFxaa();

scene.add(new THREE.AmbientLight(0x2a3340, 0.32));

// Where sunlight comes from, shared by every sun-aware shader: xyz = position (w=1) or direction (w=0).
const SUN = { value: new THREE.Vector4(0, 0, 0, 1) };

const starfield = (() => {
  const group = new THREE.Group();
  const c = new THREE.Color();
  const points = (n, size, opacity, place, tint) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      place(pos, i * 3);
      tint(c);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Additive so faint star quads never punch dark holes in the nebula glow.
    return new THREE.Points(geo, new THREE.PointsMaterial({
      size, vertexColors: true, sizeAttenuation: false, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
  };
  const sphere = (spread) => (a, o) => {
    const r = spread * (0.7 + Math.random() * 0.3);
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    a[o] = r * Math.sin(ph) * Math.cos(th); a[o + 1] = r * Math.sin(ph) * Math.sin(th); a[o + 2] = r * Math.cos(ph);
  };
  const stellar = (bright) => (col) => {
    const h = Math.random();
    col.setHSL(h < 0.7 ? 0.6 : h < 0.85 ? 0.58 : 0.09, h < 0.7 ? 0.05 : 0.5, bright * (0.55 + Math.random() * 0.45));
  };
  group.add(points(9000, 1.0, 1, sphere(16000), stellar(0.7)));
  group.add(points(3500, 1.8, 1, sphere(14000), stellar(0.9)));
  group.add(points(600, 3.0, 1, sphere(12000), stellar(1.0)));

  const band = points(7000, 1.2, 0.8, (a, o) => {
    const r = 13000 * (0.8 + Math.random() * 0.2);
    const th = Math.random() * Math.PI * 2, ph = Math.PI / 2 + (Math.random() - 0.5) * 0.32;
    a[o] = r * Math.sin(ph) * Math.cos(th); a[o + 1] = r * Math.cos(ph); a[o + 2] = r * Math.sin(ph) * Math.sin(th);
  }, (col) => col.setHSL(0.6, 0.15, 0.4 + Math.random() * 0.4));
  band.rotation.z = 1.05;
  group.add(band);

  const soft = (rgb, a) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const x = cv.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(cv);
  };
  // Faint by design: anything brighter crosses the bloom threshold in blocky patches.
  const tints = [['120,90,200', 0.03], ['40,120,200', 0.026], ['40,170,160', 0.02], ['200,80,140', 0.022]];
  for (let i = 0; i < 5; i++) {
    const [rgb, a] = tints[i % tints.length];
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: soft(rgb, a), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }));
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    spr.position.set(11000 * Math.sin(ph) * Math.cos(th), 5500 * Math.cos(ph), 11000 * Math.sin(ph) * Math.sin(th));
    spr.scale.setScalar(4000 + Math.random() * 4000);
    group.add(spr);
  }
  scene.add(group);
  return group;
})();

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

function qbezier(a, c, b, t, out) {
  const u = 1 - t;
  return out.set(
    u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    u * u * a.z + 2 * u * t * c.z + t * t * b.z);
}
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

// Model noses are +Y; lookAt aims −Z, hence the quarter-turn.
function pointNose(obj, dir) {
  obj.lookAt(_v6.copy(obj.position).add(dir));
  obj.rotateX(Math.PI / 2);
}

function linkBetween(link, a, b, opacity) {
  link.visible = opacity > 0.01;
  link.position.copy(a).lerp(b, 0.5);
  link.scale.y = a.distanceTo(b);
  link.quaternion.setFromUnitVectors(_YAXIS, _v6.subVectors(b, a).normalize());
  link.material.opacity = 0.75 * opacity;
}

function setOpacity(root, a) {
  root.traverse((o) => {
    if (!o.material || o.userData.plumePart) return;
    o.material.transparent = a < 0.999;
    o.material.opacity = a;
    o.material.depthWrite = a > 0.5;
  });
  root.visible = a > 0.01;
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  sizeFxaa();
}
window.addEventListener('resize', onResize);
