'use strict';

const OBLIQUITY = 23.4392911 * Math.PI / 180;
const EQ_TO_SCENE = new THREE.Matrix3().set(
  1, 0, 0,
  0, -Math.sin(OBLIQUITY), Math.cos(OBLIQUITY),
  0, -Math.cos(OBLIQUITY), -Math.sin(OBLIQUITY));
// IAU equatorial → galactic rotation (Hipparcos, ESA SP-1200 Vol. 1, Eq. 1.5.11).
const EQ_TO_GAL = new THREE.Matrix3().set(
  -0.0548755604, -0.8734370902, -0.4838350155,
  0.4941094279, -0.4448296300, 0.7469822445,
  -0.8676661490, -0.1980763734, 0.4559837762);
const SCENE_TO_GAL = EQ_TO_GAL.clone().multiply(EQ_TO_SCENE.clone().transpose());

const SKY_VERT = `
  vec4 skyPosition(vec3 dir) { vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * dir, 1.0); p.z = p.w * 0.999999; return p; }`;

function starColor(bv, out) {
  // Colour temperature: Ballesteros 2012.
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const t = Math.min(Math.max(T, 2500), 20000) / 6500;
  return out.setRGB(Math.min(1, Math.pow(t, -0.9)), Math.min(1, 0.55 + 0.42 * Math.min(t, 1 / t) + 0.03), Math.min(1, Math.pow(t, 1.35)));
}

function makeStars() {
  const n = STAR_CATALOG.length / 4, faint = 14000, total = n + faint;
  const pos = new Float32Array(total * 3), col = new Float32Array(total * 3), size = new Float32Array(total);
  const v = new THREE.Vector3(), c = new THREE.Color(), D = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const [ra, dec, mag, bv] = STAR_CATALOG.slice(i * 4, i * 4 + 4);
    v.set(Math.cos(dec * D) * Math.cos(ra * D), Math.cos(dec * D) * Math.sin(ra * D), Math.sin(dec * D)).applyMatrix3(EQ_TO_SCENE);
    const flux = Math.pow(10, -0.4 * mag);
    starColor(bv, c).multiplyScalar(Math.min(10, 8.5 * Math.pow(flux, 0.55)));
    v.toArray(pos, i * 3);
    c.toArray(col, i * 3);
    size[i] = 1.7 + 1.5 * Math.pow(flux, 0.3);
  }
  const rnd = seededRandom(20261);
  const galToScene = SCENE_TO_GAL.clone().transpose();
  for (let i = n; i < total; i++) {
    const l = rnd() * 2 * Math.PI, spread = rnd() < 0.55 ? 0.16 : 1.0;
    const sb = Math.max(-1, Math.min(1, spread * Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd())));
    const cb = Math.sqrt(1 - sb * sb);
    v.set(cb * Math.cos(l), cb * Math.sin(l), sb).applyMatrix3(galToScene).toArray(pos, i * 3);
    starColor(0.2 + rnd() * 1.2, c).multiplyScalar(0.04 + 0.13 * Math.pow(rnd(), 3)).toArray(col, i * 3);
    size[i] = 1.6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  return new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uRatio: { value: 1 }, uGain: { value: 1 } },
    vertexShader: SKY_VERT + `
      attribute float size; attribute vec3 color; uniform float uRatio; varying vec3 vCol;
      void main() { vCol = color; gl_PointSize = size * uRatio; gl_Position = skyPosition(position); }`,
    fragmentShader: `
      varying vec3 vCol; uniform float uGain;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; gl_FragColor = vec4(vCol * exp(-3.0 * d) * uGain, 1.0); }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
}

const MILKY_WAY_FRAG = NOISE_GLSL + `
  uniform mat3 uToGal; varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir), g = uToGal * d;
    float l = atan(g.y, g.x), b = asin(clamp(g.z, -1.0, 1.0));
    float core = exp(-l * l / 0.55);
    float warp = 0.05 * (fbm(g * 3.1) - 0.5);
    float width = 0.085 + 0.09 * core + 0.05 * fbm(g * 2.0 + 4.0);
    float disc = exp(-pow(abs(b + warp) / width, 1.35)) * (0.34 + 0.3 * exp(-l * l / 3.5) + 0.75 * core);
    float cloud = 0.45 + 1.1 * fbm(g * 7.0 + 11.0);
    float lanes = smoothstep(0.42, 0.72, fbm(g * vec3(9.0, 9.0, 15.0) + 2.0 * fbm(g * 5.0)));
    float q = (b + warp * 1.6) / (0.035 + 0.05 * core), rift = exp(-q * q);
    float light = disc * cloud * (1.0 - 0.9 * rift * lanes) * (1.0 - 0.35 * lanes);
    vec3 tint = mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.87, 0.72), clamp(core + 0.35 * rift, 0.0, 1.0));
    gl_FragColor = vec4(tint * light * 0.062 * (0.7 + 0.6 * fbm(g * 38.0)) + vec3(0.0006, 0.0008, 0.0013), 1.0);
  }`;

function bakeMilkyWay() {
  const target = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    uniforms: { uToGal: { value: SCENE_TO_GAL } }, side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: MILKY_WAY_FRAG,
  }));
  const bake = new THREE.Scene();
  bake.add(box);
  new THREE.CubeCamera(0.1, 10, target).update(renderer, bake);
  box.geometry.dispose();
  box.material.dispose();
  return target.texture;
}

const sky = (() => {
  const band = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    uniforms: { uMap: { value: bakeMilkyWay() }, uGain: { value: 1 } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: SKY_VERT + 'varying vec3 vDir; void main() { vDir = position; gl_Position = skyPosition(position); }',
    fragmentShader: 'uniform samplerCube uMap; uniform float uGain; varying vec3 vDir; void main() { gl_FragColor = vec4(textureCube(uMap, vDir).rgb * uGain, 1.0); }',
  }));
  const stars = makeStars();
  band.renderOrder = -20;
  stars.renderOrder = -19;
  band.frustumCulled = stars.frustumCulled = false;
  scene.add(band, stars);
  return {
    setGain(g) { band.material.uniforms.uGain.value = stars.material.uniforms.uGain.value = g; band.visible = stars.visible = g > 0.001; },
    setPixelRatio(r) { stars.material.uniforms.uRatio.value = r; },
  };
})();
