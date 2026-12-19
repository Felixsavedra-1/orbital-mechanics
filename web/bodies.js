'use strict';

const TEX_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r128/examples/textures/planets/';
const PLANET_CDN = 'https://cdn.jsdelivr.net/gh/jeromeetienne/threex.planets@master/images/';
// solarsystemscope.com 2k maps (CC BY 4.0, NASA imagery). This mirror stores files plain;
// most GitHub texture mirrors are LFS pointers jsdelivr cannot serve.
const HQ_CDN = 'https://cdn.jsdelivr.net/gh/igorSzymczak/AF2-Client@619675d6d7800984955184273c1ac771bcedae35/assets/structures/planets/';
const _texLoader = new THREE.TextureLoader();
const _maxAniso = renderer.capabilities.getMaxAnisotropy();

function loadTexture(url, { srgb = true, onLoad } = {}) {
  const tex = _texLoader.load(url, (t) => { t.anisotropy = _maxAniso; onLoad && onLoad(t); }, undefined,
    () => console.warn('texture failed, keeping fallback:', url));
  if (srgb) tex.encoding = THREE.sRGBEncoding;
  return tex;
}

// Keep the procedural map visible until the photo arrives; a failed load is a no-op.
function swapInPhoto(material, { map, bump, bumpScale = 0.05 }) {
  if (map) loadTexture(map, { onLoad: (t) => { material.map = t; material.needsUpdate = true; } });
  if (bump) loadTexture(bump, { srgb: false, onLoad: (t) => {
    material.bumpMap = t; material.bumpScale = bumpScale; material.needsUpdate = true;
  } });
}

const EARTH_TEX = {
  map:      loadTexture(TEX_CDN + 'earth_atmos_2048.jpg'),
  specular: loadTexture(TEX_CDN + 'earth_specular_2048.jpg', { srgb: false }),
  normal:   loadTexture(TEX_CDN + 'earth_normal_2048.jpg', { srgb: false }),
  clouds:   loadTexture(TEX_CDN + 'earth_clouds_2048.png'),
  lights:   loadTexture(TEX_CDN + 'earth_lights_2048.png'),
};
const MOON_TEX = {
  map:  loadTexture(TEX_CDN + 'moon_1024.jpg'),
  bump: loadTexture(PLANET_CDN + 'moonbump1k.jpg', { srgb: false }),
};

function _canvasTex(draw, w = 1024, h = 512) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = _maxAniso;
  t.encoding = THREE.sRGBEncoding;
  return t;
}

function _lerpRGB(stops, t) {
  t = Math.max(0, Math.min(0.999, t));
  const s = t * (stops.length - 1), i = Math.floor(s), f = s - i;
  const a = stops[i], b = stops[i + 1] || a;
  return `rgb(${a[0] + (b[0] - a[0]) * f | 0},${a[1] + (b[1] - a[1]) * f | 0},${a[2] + (b[2] - a[2]) * f | 0})`;
}

function makeRockyTexture(base, opts = {}) {
  return _canvasTex((x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const tints = opts.tints || ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.12)', 'rgba(120,90,70,0.10)'];
    for (let i = 0; i < 1100; i++) {
      x.fillStyle = tints[i % tints.length];
      x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 34, 0, 7); x.fill();
    }
    for (let i = 0; i < (opts.craters ?? 70); i++) {
      const cx = Math.random() * w, cy = h * (0.12 + Math.random() * 0.76), r = 3 + Math.random() * 16;
      x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = 'rgba(0,0,0,0.22)'; x.fill();
      x.beginPath(); x.arc(cx - r * 0.2, cy - r * 0.2, r * 0.8, 0, 7);
      x.strokeStyle = 'rgba(255,255,255,0.16)'; x.lineWidth = 1.5; x.stroke();
    }
    if (opts.ice) for (const top of [true, false]) {
      const y0 = top ? 0 : h * 0.9, y1 = top ? h * 0.1 : h;
      const g = x.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(top ? 0 : 1, 'rgba(255,255,255,0.85)');
      g.addColorStop(top ? 1 : 0, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, Math.min(y0, y1), w, Math.abs(y1 - y0));
    }
  });
}

function makeGasTexture(stops, opts = {}) {
  const bands = opts.bands ?? 9, turb = opts.turbulence ?? 0.16;
  return _canvasTex((x, w, h) => {
    for (let y = 0; y < h; y++) {
      const lat = y / h;
      let v = 0.5 + 0.5 * Math.sin(lat * Math.PI * 2 * bands);
      v += turb * Math.sin(lat * Math.PI * 2 * bands * 2.7 + 1.3);
      x.fillStyle = _lerpRGB(stops, v + Math.sin(lat * 80) * 0.015);
      x.fillRect(0, y, w, 1);
    }
    x.globalAlpha = 0.06;
    for (let i = 0; i < 60; i++) {
      const y = Math.random() * h;
      x.strokeStyle = Math.random() < 0.5 ? '#fff' : '#000';
      x.lineWidth = 1 + Math.random() * 2;
      x.beginPath(); x.moveTo(0, y);
      for (let xx = 0; xx <= w; xx += 64) x.lineTo(xx, y + Math.sin(xx * 0.02 + i) * 4);
      x.stroke();
    }
    x.globalAlpha = 1;
    if (opts.spot) {
      x.save();
      x.translate(w * (opts.spotX ?? 0.68), h * (opts.spotY ?? 0.62));
      x.scale(1, 0.5);
      const r = h * 0.08, g = x.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
      g.addColorStop(0, opts.spot); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
      x.restore();
    }
  });
}

function makeVenusTexture() {
  return _canvasTex((x, w, h) => {
    x.fillStyle = '#c9a35e'; x.fillRect(0, 0, w, h);
    const tints = ['rgba(245,225,170,0.5)', 'rgba(200,150,80,0.4)', 'rgba(255,240,200,0.35)'];
    for (let i = 0; i < 700; i++) {
      x.fillStyle = tints[i % tints.length];
      x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 30 + Math.random() * 120, 0, 7); x.fill();
    }
  });
}

const PLANET_TEX = {
  Mercury: makeRockyTexture('#8c857a', { craters: 110, tints: ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.14)'] }),
  Venus:   makeVenusTexture(),
  Mars:    makeRockyTexture('#a14d27', { craters: 45, ice: true, tints: ['rgba(255,150,90,0.10)', 'rgba(80,30,15,0.16)', 'rgba(255,255,255,0.04)'] }),
  Jupiter: makeGasTexture([[235, 222, 196], [201, 150, 101], [166, 110, 74], [240, 231, 210], [150, 96, 64]], { bands: 11, spot: '#c0563a' }),
  Saturn:  makeGasTexture([[233, 217, 172], [210, 189, 140], [240, 228, 190], [201, 176, 131]], { bands: 9, turbulence: 0.10 }),
  Uranus:  makeGasTexture([[171, 221, 226], [205, 238, 238], [150, 206, 214]], { bands: 5, turbulence: 0.05 }),
  Neptune: makeGasTexture([[58, 90, 200], [40, 70, 168], [92, 122, 226], [28, 54, 140]], { bands: 6, turbulence: 0.08, spot: '#1a2c66', spotX: 0.4, spotY: 0.4 }),
};
const PLANET_PHOTO = {
  Mercury: { map: HQ_CDN + '2k_mercury.jpg', bump: PLANET_CDN + 'mercurybump.jpg', bumpScale: 0.04 },
  Venus:   { map: HQ_CDN + '2k_venus_atmosphere.jpg' },
  Mars:    { map: HQ_CDN + '2k_mars.jpg', bump: PLANET_CDN + 'marsbump1k.jpg', bumpScale: 0.08 },
  Jupiter: { map: HQ_CDN + '2k_jupiter.jpg' },
  Saturn:  { map: HQ_CDN + '2k_saturn.jpg' },
  Uranus:  { map: HQ_CDN + '2k_uranus.jpg' },
  Neptune: { map: HQ_CDN + '2k_neptune.jpg' },
};
const ATMO = { Venus: 0xe6c48a, Mars: 0xc97a4a, Jupiter: 0xd9c2a0, Saturn: 0xe8dcb0, Uranus: 0xaee3ee, Neptune: 0x6a86e6 };

function makeBody(radius, opts = {}) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffffff, map: opts.map ?? null, bumpMap: opts.bumpMap ?? null,
      bumpScale: opts.bumpScale ?? 0.02, roughness: opts.roughness ?? 0.95, metalness: 0,
    }));
}

function makePlanet(name, radius, gas = false) {
  const mesh = makeBody(radius, { map: PLANET_TEX[name], roughness: gas ? 0.82 : 1.0 });
  if (PLANET_PHOTO[name]) swapInPhoto(mesh.material, PLANET_PHOTO[name]);
  if (ATMO[name]) mesh.add(makeAtmosphere(radius, ATMO[name], {
    thickness: gas ? 1.14 : 1.10, intensity: gas ? 0.7 : 0.55,
  }));
  return mesh;
}

function makeMoon(radius) {
  const moon = makeBody(radius, { map: MOON_TEX.map, bumpMap: MOON_TEX.bump, bumpScale: 0.05 });
  moon.rotation.y = Math.PI;   // tidal lock: the near side (map centre) faces the parent at −X
  return moon;
}

const SUN_GLSL = `
  uniform vec4 uSun;
  vec3 sunDir(vec3 p) { return uSun.w > 0.5 ? normalize(uSun.xyz - p) : normalize(uSun.xyz); }
`;

// Fresnel atmosphere: a limb rim (inner shell) plus a halo decaying outward (outer shell),
// lit only on the day side with a warm band at the terminator.
function _fresnelShell(radius, color, { side, power, intensity, edge }) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 48),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uIntensity: { value: intensity }, uSun: SUN },
      vertexShader: `
        varying float vMu; varying vec3 vN; varying vec3 vP;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vP = wp.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          vec4 mv = viewMatrix * wp;
          vMu = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: SUN_GLSL + `
        uniform vec3 uColor; uniform float uPower; uniform float uIntensity;
        varying float vMu; varying vec3 vN; varying vec3 vP;
        void main() {
          float mu = clamp(vMu, 0.0, 1.0);
          float d = dot(normalize(vN), sunDir(vP));
          float day = 0.08 + 0.92 * smoothstep(-0.25, 0.35, d);
          vec3 col = mix(uColor, vec3(1.0, 0.55, 0.32), 0.55 * (1.0 - smoothstep(0.0, 0.3, abs(d))));
          float a = pow(${edge ? '1.0 - mu' : 'mu'}, uPower) * uIntensity * day;
          gl_FragColor = vec4(col * a, a);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, side, depthWrite: false,
    }));
}
function makeAtmosphere(radius, color, { thickness = 1.18, intensity = 1.0 } = {}) {
  const g = new THREE.Group();
  g.add(_fresnelShell(radius * 1.012, color, { side: THREE.FrontSide, power: 3.4, intensity: 0.9 * intensity, edge: true }));
  g.add(_fresnelShell(radius * thickness, color, { side: THREE.BackSide, power: 2.6, intensity: 0.5 * intensity, edge: false }));
  return g;
}

// Phong on purpose: the specular map makes only the oceans catch sunlight. City lights are
// masked to the night hemisphere in-shader.
function makeEarth(radius, { clouds = true } = {}) {
  const group = new THREE.Group();
  group.rotation.z = 23.44 * DEG;
  const mat = new THREE.MeshPhongMaterial({
    map: EARTH_TEX.map, specularMap: EARTH_TEX.specular, normalMap: EARTH_TEX.normal,
    shininess: 220, specular: 0x06080b,
    emissive: 0xffe2b0, emissiveMap: EARTH_TEX.lights, emissiveIntensity: 1.4,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSun = SUN;
    sh.fragmentShader = 'uniform vec4 uSun;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec3 sunV = uSun.w > 0.5 ? (viewMatrix * vec4(uSun.xyz, 1.0)).xyz + vViewPosition
                               : (viewMatrix * vec4(uSun.xyz, 0.0)).xyz;
      totalEmissiveRadiance *= 1.0 - smoothstep(-0.22, 0.12, dot(normal, normalize(sunV)));
    `);
  };
  const surface = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 96), mat);
  group.add(surface);
  group.add(makeAtmosphere(radius, 0x5a9fe0));
  let cloudMesh = null;
  if (clouds) {
    cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.012, 96, 96),
      new THREE.MeshPhongMaterial({ map: EARTH_TEX.clouds, specular: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    group.add(cloudMesh);
  }
  group.userData = { surface, clouds: cloudMesh };
  return group;
}

const SUN_NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.13; a *= 0.5; } return v; }
`;
// Photo map double-sampled through domain-warped, counter-drifting UVs so the plasma churns;
// procedural granulation renders until the photo loads.
function makeSunMaterial() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMap: { value: null }, uHasMap: { value: 0 } },
    vertexShader: `
      varying vec2 vUv; varying float vMu;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vMu = dot(normalize(normalMatrix * normal), normalize(-mv.xyz));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: SUN_NOISE + `
      uniform float uTime; uniform sampler2D uMap; uniform float uHasMap;
      varying vec2 vUv; varying float vMu;
      void main() {
        float t = uTime;
        vec2 warp = vec2(fbm(vec3(vUv * 7.0, t * 0.10)), fbm(vec3(vUv * 7.0 + 19.7, t * 0.10 + 5.0))) - 0.5;
        vec3 base;
        if (uHasMap > 0.5) {
          vec3 s1 = texture2D(uMap, vUv + warp * 0.025 + vec2(t * 0.004, 0.0)).rgb;
          vec3 s2 = texture2D(uMap, vUv - warp * 0.020 - vec2(t * 0.003, 0.0)).rgb;
          base = max(s1, s2);
          base *= base * 1.6 + 0.4;
        } else {
          float g = fbm(vec3(vUv * 16.0, t * 0.22));
          base = mix(vec3(0.55, 0.08, 0.0), vec3(1.0, 0.62, 0.18), smoothstep(0.25, 0.75, g));
          base = mix(base, vec3(1.0, 0.94, 0.75), smoothstep(0.72, 0.95, g)) * 1.2;
        }
        base *= 0.86 + 0.4 * fbm(vec3(vUv * 38.0, t * 0.45));
        float mu = clamp(abs(vMu), 0.0, 1.0);
        base *= 0.42 + 0.62 * pow(mu, 0.55);
        base += vec3(1.0, 0.45, 0.14) * pow(1.0 - mu, 3.5) * 0.9;
        gl_FragColor = vec4(base * 1.25, 1.0);
      }`,
  });
  _texLoader.load(HQ_CDN + '2k_sun.jpg', (tex) => {
    tex.anisotropy = _maxAniso;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    mat.uniforms.uMap.value = tex;
    mat.uniforms.uHasMap.value = 1;
  }, undefined, () => {});
  return mat;
}

function _glowShell(radius, color, opacity) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
}

function makeSun(radius) {
  const group = new THREE.Group();
  const mat = makeSunMaterial();
  const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 96), mat);
  group.add(core);

  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 24, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,235,190,0.70)'); g.addColorStop(0.22, 'rgba(255,170,70,0.30)');
  g.addColorStop(0.55, 'rgba(255,90,15,0.09)'); g.addColorStop(1, 'rgba(255,60,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const haloTex = new THREE.CanvasTexture(c);
  haloTex.encoding = THREE.sRGBEncoding;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.setScalar(radius * 7.5);
  group.add(halo);

  const corona = [[1.18, 0xffe8b0, 0.30], [1.5, 0xff8a1e, 0.16], [2.1, 0xff3c00, 0.07]].map(([k, col, o]) => {
    const m = _glowShell(radius * k, col, o);
    m.userData.base = o;
    group.add(m);
    return m;
  });

  const flares = [];
  const d = new THREE.Vector3();
  for (let i = 0; i < 7; i++) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(radius * (0.18 + Math.random() * 0.22), radius * 0.018, 10, 40, Math.PI),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color().setHSL(0.06 + Math.random() * 0.03, 1, 0.55),
        transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    d.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
    mesh.position.copy(d).multiplyScalar(radius * 0.96);
    mesh.quaternion.setFromUnitVectors(_YAXIS, d);
    mesh.rotateY(Math.random() * Math.PI);
    mesh.userData = { phase: Math.random() * Math.PI * 2, scale: 0.8 + Math.random() * 0.5 };
    group.add(mesh);
    flares.push(mesh);
  }
  group.userData = { core, mat, corona, flares };
  return group;
}

function animateSun(sun, dt, speed, t) {
  const { mat, corona, flares, core } = sun.userData, s = Math.max(speed, 0.1);
  mat.uniforms.uTime.value += dt * (0.5 + 0.5 * Math.min(s, 4));
  core.rotation.y += 0.05 * s * dt;
  corona.forEach((c, i) => {
    const k = 0.85 + 0.15 * Math.sin(t * (1.4 + i * 0.5) + i * 2);
    c.material.opacity = c.userData.base * k;
    c.scale.setScalar(1 + (1 - k) * 0.25);
  });
  for (const f of flares) {
    const env = Math.max(0, Math.sin(t * 0.35 + f.userData.phase));
    f.visible = env > 0.02;
    if (!f.visible) continue;
    f.material.opacity = 0.85 * env * (0.7 + 0.3 * Math.sin(t * 6 + f.userData.phase * 3));
    f.scale.setScalar(f.userData.scale * (0.6 + 0.6 * env));
  }
}

function makeOrbitLine(points, color = 0x3a4a5c, opacity = 0.55) {
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}
const makeCircle = (r, color, opacity) => makeOrbitLine(
  Array.from({ length: 256 }, (_, i) => new THREE.Vector3(Math.cos(i / 256 * Math.PI * 2) * r, 0, Math.sin(i / 256 * Math.PI * 2) * r)),
  color, opacity);

function makeSaturnRings(planetR) {
  const inner = planetR * 1.3, outer = planetR * 2.6;
  const geo = new THREE.RingGeometry(inner, outer, 160, 1);
  const pos = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (v.fromBufferAttribute(pos, i).length() - inner) / (outer - inner), 0.5);
  const fallback = _canvasTex((x, w, h) => {
    for (let i = 0; i < w; i++) {
      const t = i / w;
      let a = 0.85;
      if (t < 0.12) a *= 0.35;
      if (t > 0.47 && t < 0.55) a = 0.04;
      if (t > 0.96) a *= 0.5;
      a *= 0.55 + 0.45 * Math.abs(Math.sin(t * 130));
      const l = 195 + 45 * Math.sin(t * 28);
      x.fillStyle = `rgba(${l | 0},${l * 0.86 | 0},${l * 0.62 | 0},${a})`;
      x.fillRect(i, 0, 1, h);
    }
  }, 1024, 8);
  const mat = new THREE.MeshStandardMaterial({
    map: fallback, side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 1, metalness: 0,
  });
  loadTexture(HQ_CDN + '2k_saturn_ring_alpha.png', { onLoad: (t) => { mat.map = t; mat.needsUpdate = true; } });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = Math.PI / 2;
  return ring;
}

function makeAsteroidBelt(n = 1500) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = 2.1 + Math.pow(Math.random(), 0.8) * 1.2, th = Math.random() * Math.PI * 2;
    const inc = (Math.random() - 0.5) * 0.25;
    auVecToUnits([a * Math.cos(th), a * Math.sin(th), a * Math.sin(inc) * 0.5], v);
    pos.set([v.x, v.y, v.z], i * 3);
    const l = 0.14 + Math.random() * 0.2;
    col.set([l, l * 0.92, l * 0.82], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    size: 1.0, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
}
