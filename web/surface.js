'use strict';

// Metres: +Y up, +X downrange, pad at the origin.
const SITES = {
  moon: {
    sun: [0.80, 0.24, 0.55], far: 120000, radius: 1737400, seed: 7, craters: 260, hills: 0.8, rocks: 900, rockTint: 0x8b8882,
    albedo: [0.128, 0.124, 0.118], ground: [0.12, 0.118, 0.112], zenith: [0, 0, 0], fog: 0, stars: 0.35, exposure: 1.6, ambient: 0.012,
  },
  mars: {
    sun: [0.62, 0.42, 0.66], far: 120000, radius: 3389500, seed: 23, craters: 60, hills: 0.55, rocks: 1500, rockTint: 0x7a4a34,
    albedo: [0.34, 0.165, 0.085], ground: [0.33, 0.17, 0.09], zenith: [0.30, 0.19, 0.12], fog: 1 / 26000, stars: 0, exposure: 0.9, ambient: 0.55,
  },
};

const MARS_SKY_GLSL = `
  vec3 marsSky(vec3 d, vec3 L) {
    float h = clamp(d.y, 0.0, 1.0), mu = max(dot(d, L), 0.0);
    vec3 c = mix(vec3(0.86, 0.60, 0.40), vec3(0.42, 0.27, 0.17), pow(h, 0.45));
    c += vec3(0.42, 0.40, 0.38) * pow(mu, 6.0) + vec3(0.50, 0.66, 0.92) * (0.9 * pow(mu, 48.0) + 3.0 * pow(mu, 900.0));
    return c;
  }`;

class Terrain {
  constructor(site) {
    this.site = site;
    const rnd = seededRandom(site.seed);
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 256; i++) this.perm[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [this.perm[i], this.perm[j]] = [this.perm[j], this.perm[i]]; }
    this.perm.copyWithin(256, 0, 256);
    this.craters = Array.from({ length: site.craters }, () => {
      const r = 9 * Math.pow(rnd() + 1e-3, -0.62), d = 45 + r * 1.6 + Math.pow(rnd(), 1.7) * 9000, a = rnd() * 2 * Math.PI;
      return { x: d * Math.cos(a), z: d * Math.sin(a), r: Math.min(r, 700), k: 0.55 + 0.45 * rnd() };
    });
  }
  _noise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz), p = this.perm;
    const h = (i, j) => p[p[(xi + i) & 255] + ((zi + j) & 255)] / 255;
    return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - w) + (h(0, 1) * (1 - u) + h(1, 1) * u) * w;
  }
  height(x, z) {
    const d = Math.hypot(x, z), level = smooth01((d - 25) / 220);
    let y = 0;
    for (let f = 1 / 5200, a = 420 * this.site.hills; f < 0.04; f *= 2.3, a *= 0.40) y += (this._noise(x * f + 31, z * f + 17) - 0.5) * a * smooth01(d * f * 1.4);
    y *= level;
    for (const c of this.craters) {
      const q = Math.hypot(x - c.x, z - c.z) / c.r;
      if (q > 2.2) continue;
      const bowl = q < 1 ? (q * q - 1) * 0.21 : 0, rim = 0.045 * Math.exp(-(((q - 1) / 0.28) ** 2));
      y += (bowl + rim) * c.r * c.k * level;
    }
    return y - (d * d) / (2 * this.site.radius);
  }
  build(material) {
    const rings = 300, spokes = 320, pos = new Float32Array((rings * spokes + 1) * 3), idx = [];
    for (let i = 0, o = 3; i < rings; i++) {
      const r = 1.5 * (Math.pow(1.0366, i) - 1) / 0.0366 + 1.5;
      for (let j = 0; j < spokes; j++, o += 3) {
        const a = (j / spokes) * 2 * Math.PI, x = r * Math.cos(a), z = r * Math.sin(a);
        pos[o] = x; pos[o + 1] = this.height(x, z); pos[o + 2] = z;
        const p = 1 + i * spokes + j, q = 1 + i * spokes + (j + 1) % spokes;
        if (i === 0) idx.push(0, q, p);
        if (i < rings - 1) idx.push(p, q, p + spokes, q, q + spokes, p + spokes);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, material);
    ground.receiveShadow = true;
    ground.frustumCulled = false;
    return ground;
  }
}

function reliefTexture(n = 512) {
  const rnd = seededRandom(97), h = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
  for (let period = 8, amp = 0.5; period <= 256; period *= 2, amp *= 0.56) {
    const lattice = Float32Array.from({ length: period * period }, rnd), step = n / period;
    for (let y = 0; y < n; y++) {
      const v = y / step, j = Math.floor(v), w = smooth01(v - j), r0 = j * period, r1 = ((j + 1) % period) * period;
      for (let x = 0; x < n; x++) {
        const u = x / step, i = Math.floor(u), f = smooth01(u - i), k = (i + 1) % period;
        h[y * n + x] += amp * ((lattice[r0 + i] * (1 - f) + lattice[r0 + k] * f) * (1 - w) + (lattice[r1 + i] * (1 - f) + lattice[r1 + k] * f) * w);
      }
    }
  }
  const slope = (d) => Math.max(0, Math.min(255, 127.5 + d * n * 0.9));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = y * n + x, c = h[o];
    data.set([slope(h[y * n + (x + 1) % n] - c), slope(h[((y + 1) % n) * n + x] - c), c * 220, 255], o * 4);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function groundMaterial(site, uniforms, hasSky) {
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...site.albedo), roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vWorld;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vWorld = (instanceMatrix * vec4(position, 1.0)).xyz;
      #else
        vWorld = position;
      #endif`);
    sh.fragmentShader = SUN_GLSL + NOISE_GLSL + (hasSky ? MARS_SKY_GLSL : '') + `
      uniform sampler2D uRelief; uniform vec4 uBurn; uniform float uFog, uAmbient; varying vec3 vWorld;
    ` + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 fine = texture2D(uRelief, vWorld.xz / 7.3).rgb, mid = texture2D(uRelief, vWorld.zx / 61.0 + 0.37).rgb, broad = texture2D(uRelief, vWorld.xz / 890.0 + 0.71).rgb;
        vec2 slope = (fine.rg - 0.5) * 0.9 + (mid.gr - 0.5) * 0.8 + (broad.rg - 0.5) * 0.4;
        normal = normalize(normal - mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y) * ${hasSky ? '0.55' : '0.8'});
        float tone = 0.35 + 0.65 * broad.b + 0.45 * mid.b + 0.35 * fine.b;
        float scour = uBurn.y < 0.01 ? 0.0 : uBurn.y * (1.0 - smoothstep(4.0, 34.0, length(vWorld.xz) * (0.8 + 0.4 * noise(vec3(atan(vWorld.x, vWorld.z) * 9.0, 0.0, 2.0)))));
        diffuseColor.rgb *= tone * mix(1.0, ${hasSky ? '0.62' : '1.3'}, scour);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uAmbient * (0.6 + 0.4 * inverseTransformDirection(normal, viewMatrix).y);
        float away = length(vWorld - vec3(uBurn.z, max(uBurn.w, 1.0), 0.0));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.62, 0.34) * uBurn.x * 2600.0 / (away * away + 90.0);`)
      .replace('#include <dithering_fragment>', hasSky ? `
        vec3 ray = vWorld - cameraPosition; float haze = 1.0 - exp(-length(ray) * uFog * exp(-max(cameraPosition.y, 0.0) / 11100.0));
        vec3 dir = normalize(ray); dir.y = max(dir.y, 0.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, marsSky(normalize(dir), normalize(uSun.xyz)), haze);` : '');
  };
  mat.customProgramCacheKey = () => String(hasSky);   // r128 keys programs on onBeforeCompile's source, identical for both sites
  return mat;
}

let relief = null;

class LandingSite {
  constructor(kind) {
    const site = this.site = SITES[kind];
    this.root = new THREE.Group();
    this.root.visible = false;
    this.sun = new THREE.Vector4(...new THREE.Vector3(...site.sun).normalize().toArray(), 0);
    // uBurn: exhaust glow, scour, ship x, ship height.
    this.uniforms = { uSun: SUN, uRelief: { value: relief = relief || reliefTexture() }, uBurn: { value: new THREE.Vector4() }, uFog: { value: site.fog }, uAmbient: { value: site.ambient } };
    this.terrain = new Terrain(site);
    const hasSky = kind === 'mars', material = groundMaterial(site, this.uniforms, hasSky);
    this.root.add(this.terrain.build(material), this._rocks(site, material));
    if (hasSky) this.root.add(this._dome());
    else this.root.add(this._earth());
    this.dust = makeDust(hasSky ? [0.62, 0.36, 0.21] : [0.42, 0.41, 0.39], hasSky ? 1 : 0);
    this.ship = makeStarship(HULL_M);
    this.root.add(this.dust, this.ship);
    scene.add(this.root);
  }
  _rocks(site, ground) {
    const rnd = seededRandom(site.seed + 1), geo = new THREE.IcosahedronGeometry(1, 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.72 + 0.5 * this.terrain._noise(p.getX(i) * 1.9 + 9, p.getY(i) * 1.9 + p.getZ(i) * 1.3 + 40);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const mat = ground.clone();
    mat.onBeforeCompile = ground.onBeforeCompile;
    mat.customProgramCacheKey = ground.customProgramCacheKey;
    mat.color.setHex(site.rockTint).convertSRGBToLinear();
    const rocks = new THREE.InstancedMesh(geo, mat, site.rocks), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), at = new THREE.Vector3();
    for (let i = 0; i < site.rocks; i++) {
      const d = 24 + 520 * Math.pow(rnd(), 1.4), a = rnd() * 2 * Math.PI, size = Math.min(0.12 * Math.pow(rnd() + 0.004, -0.55), 2.2);
      at.set(d * Math.cos(a), 0, d * Math.sin(a));
      at.y = this.terrain.height(at.x, at.z) - size * 0.12;
      rocks.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(_YAXIS, rnd() * 6.28), s.set(size, size * (0.7 + 0.5 * rnd()), size)));
    }
    rocks.castShadow = rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    return rocks;
  }
  _dome() {
    const dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
      uniforms: { uSun: SUN }, side: THREE.BackSide, depthWrite: false,
      vertexShader: SKY_VERT + 'varying vec3 vDir; void main() { vDir = position; gl_Position = skyPosition(position); }',
      fragmentShader: SUN_GLSL + MARS_SKY_GLSL + `
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir), L = normalize(uSun.xyz);
          gl_FragColor = vec4(marsSky(d, L) + vec3(60.0, 57.0, 54.0) * smoothstep(0.999985, 0.999992, dot(d, L)), 1.0);
        }`,
    }));
    dome.renderOrder = -15;
    dome.frustumCulled = false;
    return dome;
  }
  _earth() {
    const d = 60000, earth = makeEarth(d * Math.tan(0.95 * DEG));
    earth.position.set(-0.80, 0.30, -0.52).normalize().multiplyScalar(d);
    return earth;
  }

  show(on) {
    this.root.visible = on;
    if (!on) return;
    SUN.value.copy(this.sun);
    ENV.uPlanet.value.set(0, -this.site.radius, 0, this.site.radius);
    ENV.uGround.value.setRGB(...this.site.ground);
    ENV.uZenith.value.setRGB(...this.site.zenith);
    sky.setGain(this.site.stars);
    post.exposure = this.site.exposure;
  }

  pose(f, rangeEnd, since = 0) {
    const ship = this.ship, x = f.range - rangeEnd, settle = since > 0 ? 0.28 * (1 - Math.exp(-since * 3.2) * Math.cos(since * 5)) : 0;
    ship.position.set(x, f.alt + SHIP_GROUND * HULL_M - settle, 0);
    pitchQuat(f.pitch, _v4.set(1, 0, 0), _v5.set(0, 1, 0), ship.quaternion);
    const burn = since > 0 ? 1 - smooth01(since / 0.5) : f.thr;
    const thrust = burn > 0.001 ? Math.max(burn, 0.35 * smooth01(burn / 0.05)) : 0;
    ship.userData.throttle(thrust, this.site.fog ? 0.55 : 1);
    ship.userData.deployLegs(smooth01((420 - f.alt) / 300));
    const near = thrust * smooth01((130 - f.alt) / 110);
    setDust(this.dust, near + (since > 0 ? 0.55 * Math.exp(-since / 1.6) : 0));
    const b = this.uniforms.uBurn.value;
    b.set(thrust, smooth01((40 - f.alt) / 40), x, f.alt);
    this.thrust = thrust;
  }
  clear(p) {
    const floor = this.terrain.height(p.x, p.z) + 1.8;
    if (p.y < floor) p.y = floor;
  }
}

const sites = {
  _built: {},
  get(kind) { return this._built[kind] || (this._built[kind] = new LandingSite(kind)); },
};
