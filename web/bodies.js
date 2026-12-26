'use strict';

const TEX_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r128/examples/textures/planets/';
const EARTH_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/';
const PLANET_CDN = 'https://cdn.jsdelivr.net/gh/jeromeetienne/threex.planets@3de707594b1178ba32c62199bf29efdf90f59cf0/images/';
// Solar System Scope 2k maps, CC BY 4.0. Most other mirrors are Git LFS pointers jsDelivr cannot serve.
const HQ_CDN = 'https://cdn.jsdelivr.net/gh/igorSzymczak/AF2-Client@619675d6d7800984955184273c1ac771bcedae35/assets/structures/planets/';
const _texLoader = new THREE.TextureLoader();
const _maxAniso = renderer.capabilities.getMaxAnisotropy();

function _canvasTex(draw, w = 1024, h = 512) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = _maxAniso;
  t.wrapS = THREE.RepeatWrapping;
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

const solidTex = (r, g, b) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
};
const BLACK_TEX = solidTex(0, 0, 0), LAND_TEX = solidTex(0, 255, 0);
const PLANET_TEX = {
  Mercury: makeRockyTexture('#8c857a', { craters: 110, tints: ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.14)'] }),
  Venus:   makeVenusTexture(),
  Earth:   makeRockyTexture('#1d3f66', { craters: 0, ice: true, tints: ['rgba(70,110,60,0.22)', 'rgba(10,30,70,0.25)', 'rgba(150,130,90,0.10)'] }),
  Moon:    makeRockyTexture('#807c76', { craters: 130 }),
  Mars:    makeRockyTexture('#a14d27', { craters: 45, ice: true, tints: ['rgba(255,150,90,0.10)', 'rgba(80,30,15,0.16)', 'rgba(255,255,255,0.04)'] }),
  Jupiter: makeGasTexture([[235, 222, 196], [201, 150, 101], [166, 110, 74], [240, 231, 210], [150, 96, 64]], { bands: 11, spot: '#c0563a' }),
  Saturn:  makeGasTexture([[233, 217, 172], [210, 189, 140], [240, 228, 190], [201, 176, 131]], { bands: 9, turbulence: 0.10 }),
  Uranus:  makeGasTexture([[171, 221, 226], [205, 238, 238], [150, 206, 214]], { bands: 5, turbulence: 0.05 }),
  Neptune: makeGasTexture([[58, 90, 200], [40, 70, 168], [92, 122, 226], [28, 54, 140]], { bands: 6, turbulence: 0.08, spot: '#1a2c66', spotX: 0.4, spotY: 0.4 }),
};
const PLANET_PHOTO = {
  Mercury: { map: HQ_CDN + '2k_mercury.jpg', bump: PLANET_CDN + 'mercurybump.jpg' },
  Venus:   { map: HQ_CDN + '2k_venus_atmosphere.jpg' },
  Earth:   { map: EARTH_CDN + 'earth_day_4096.jpg', night: EARTH_CDN + 'earth_night_4096.jpg', aux: EARTH_CDN + 'earth_bump_roughness_clouds_4096.jpg' },
  Moon:    { map: TEX_CDN + 'moon_1024.jpg', bump: PLANET_CDN + 'moonbump1k.jpg' },
  Mars:    { map: HQ_CDN + '2k_mars.jpg', bump: PLANET_CDN + 'marsbump1k.jpg' },
  Jupiter: { map: HQ_CDN + '2k_jupiter.jpg' },
  Saturn:  { map: HQ_CDN + '2k_saturn.jpg' },
  Uranus:  { map: HQ_CDN + '2k_uranus.jpg' },
  Neptune: { map: HQ_CDN + '2k_neptune.jpg' },
};
const SURFACE = { Mercury: { relief: 2, detail: 1 }, Moon: { relief: 6, detail: 1 }, Mars: { relief: 4, detail: 0.55 }, Earth: { relief: 5 } };

const _photos = {};
function photo(url) {
  return _photos[url] || (_photos[url] = new Promise((resolve) => _texLoader.load(url, (t) => {
    t.anisotropy = _maxAniso;
    t.wrapS = THREE.RepeatWrapping;
    resolve(t);
  }, undefined, () => console.info('texture unavailable, keeping procedural fallback:', url))));
}

const PLANET_FRAG = NOISE_GLSL + `
  uniform sampler2D uMap, uBump, uNight, uAux, uRingMap;
  uniform float uRadius, uRelief, uDetail, uCloudShift, uHasBump; uniform vec2 uRing;
  varying vec2 vUv; varying vec3 vP, vC, vN, vObj, vAxis;
  vec3 lin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
  float craters(vec3 p) {
    vec3 base = floor(p - 0.5); float h = 0.0;
    for (int i = 0; i < 8; i++) {
      vec3 cell = base + vec3(mod(float(i), 2.0), mod(floor(float(i) * 0.5), 2.0), floor(float(i) * 0.25));
      float a = hash(cell), r = 0.06 + 0.22 * a * a, d = length(cell + 0.5 + 0.3 * (vec3(a, hash(cell + 7.1), hash(cell + 3.7)) - 0.5) - p) / r;
      h += r * (d < 1.0 ? d * d - 0.8 : 0.2 * (1.0 - smoothstep(1.0, 1.7, d)));
    }
    return h;
  }
  float microRelief(vec3 p) {
    float h = 0.0045 * fbm(p * 46.0) + 0.0008 * fbm(p * 170.0);
  #ifdef AIRLESS
    h += 0.30 * (craters(p * 13.0) / 13.0 + craters(p * 37.0) / 37.0 + craters(p * 101.0) / 101.0);
  #endif
    return h;
  }
  void main() {
    vec3 N = normalize(vN), L = sunDir(vC), V = normalize(cameraPosition - vP);
    vec3 east = normalize(cross(vAxis, N) + vec3(1e-5)), north = cross(N, east);
    vec3 albedo = lin(texture2D(uMap, vUv).rgb), n = N, glow = vec3(0.0), spec = vec3(0.0);
    float shade = 1.0;
  #ifdef EARTH
    vec3 aux = texture2D(uAux, vUv).rgb;
    vec2 cuv = vUv + vec2(uCloudShift, 0.0);
    float cloud = smoothstep(0.12, 0.95, texture2D(uAux, cuv).b), water = (1.0 - smoothstep(0.15, 0.55, aux.g));
    vec2 e = vec2(1.0 / 2048.0, 0.0);
    n = normalize(N - uRelief * (1.0 - water) * ((texture2D(uAux, vUv + e.xy).r - aux.r) * east + (texture2D(uAux, vUv + e.yx).r - aux.r) * north));
    vec2 sunUv = vec2(dot(L, east), dot(L, north)) * 0.0022 / max(dot(N, L), 0.18);
    shade = 1.0 - 0.62 * smoothstep(0.12, 0.95, texture2D(uAux, cuv + sunUv).b);
    vec3 H = normalize(L + V);
    float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
    spec = vec3(1.0, 0.93, 0.82) * water * fres * 26.0 * pow(max(dot(N, H), 0.0), 190.0) + water * fres * 1.6 * pow(max(dot(N, H), 0.0), 18.0);
    albedo = mix(albedo * 1.05, vec3(0.80), cloud);
    n = normalize(mix(n, N, cloud));
    spec *= 1.0 - cloud;
    shade = mix(shade, 1.0, cloud);
    glow = lin(texture2D(uNight, vUv).rgb) * vec3(1.0, 0.80, 0.52) * 1.5 * (1.0 - 0.85 * cloud) * (1.0 - smoothstep(-0.16, 0.04, dot(N, L)));
  #endif
  #ifdef RELIEF
    if (uHasBump > 0.5) {
      vec2 e = vec2(1.0 / 1024.0, 0.0);
      float h = texture2D(uBump, vUv).r;
      float gain = uRelief * mix(0.3, 1.0, smoothstep(0.0006, 0.005, length(fwidth(vObj))));
      n = normalize(N - gain * ((texture2D(uBump, vUv + e.xy).r - h) * east + (texture2D(uBump, vUv + e.yx).r - h) * north));
    }
  #endif
  #ifdef DETAIL
    float px = length(fwidth(vObj)), near = uDetail * (1.0 - smoothstep(0.0015, 0.012, px));
    if (near > 0.01) {
      vec3 q = normalize(vObj); float s = 0.0016, h0 = microRelief(q);
      vec3 a = normalize(cross(q, vec3(0.0, 1.0, 0.01))), b = cross(q, a);
      vec2 g = vec2(microRelief(q + a * s) - h0, microRelief(q + b * s) - h0) / s;
      n = normalize(n + near * (g.x * east + g.y * north));
      albedo *= 1.0 + near * 0.5 * (fbm(q * 46.0) - 0.47);
    }
  #endif
    float mu0 = max(dot(n, L), 0.0), mu = max(dot(N, V), 0.05);
    vec3 light = vec3(mu0);
  #ifdef AIRLESS
    light = vec3(mix(mu0, 2.0 * mu0 / (mu0 + mu + 1e-3) * 0.75, 0.55)) * smoothstep(-0.02, 0.06, dot(N, L));
  #endif
  #ifdef GAS
    light *= mix(0.55, 1.0, pow(mu, 0.45));
  #endif
  #ifdef RINGS
    float t = -dot(vP - vC, vAxis) / dot(L, vAxis);
    if (t > 0.0) {
      float r = (length(vP - vC + L * t) / uRadius - uRing.x) / (uRing.y - uRing.x);
      if (r > 0.0 && r < 1.0) light *= 1.0 - 0.82 * texture2D(uRingMap, vec2(r, 0.5)).a;
    }
  #endif
    vec3 col;
  #ifdef AIR
    vec3 o = cameraPosition - vC, d = -V, p = vP - vC, trans;
    vec3 sun = sunTransmittance(N * uAtm.x, L);
    col = (albedo * (light * sun * shade + vec3(0.10, 0.16, 0.26) * uRay * uAtm.z * smoothstep(-0.12, 0.35, dot(N, L))) + spec * sun * shade) * SUN_RADIANCE + glow;
    float t1 = distance(vP, cameraPosition), t0 = max(raySphere(o, d, uAtm.y).x, 0.0);
    vec3 haze = inscatter(o, d, t0, t1, L, trans);
    col = col * trans + haze;
  #else
    col = albedo * light * SUN_RADIANCE;
  #endif
    gl_FragColor = vec4(col, 1.0);
  }`;

function makePlanet(name, radius, { gas = false, rings = null } = {}) {
  const src = PLANET_PHOTO[name], surf = SURFACE[name] || {}, air = !!ATMOSPHERES[name];
  const uniforms = {
    uSun: SUN, uRadius: { value: radius }, uMap: { value: PLANET_TEX[name] }, uBump: { value: null }, uHasBump: { value: 0 },
    uNight: { value: BLACK_TEX }, uAux: { value: LAND_TEX }, uCloudShift: { value: 0 }, uRelief: { value: surf.relief || 0 }, uDetail: { value: surf.detail || 0 },
    uRing: { value: new THREE.Vector2(RING_INNER, RING_OUTER) }, uRingMap: { value: rings }, ...(air ? atmosphereUniforms(name, radius) : {}),
  };
  const defines = { SCATTER_STEPS: 6 };
  for (const [flag, on] of [['EARTH', name === 'Earth'], ['RELIEF', src.bump], ['DETAIL', surf.detail], ['AIRLESS', !air], ['GAS', gas], ['RINGS', rings], ['AIR', air]])
    if (on) defines[flag] = 1;
  const surface = new THREE.Mesh(new THREE.SphereGeometry(radius, 160, 96), new THREE.ShaderMaterial({
    uniforms, defines, extensions: { derivatives: true },
    vertexShader: `
      varying vec2 vUv; varying vec3 vP, vC, vN, vObj, vAxis;
      void main() {
        vUv = uv; vObj = normalize(position);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz; vC = modelMatrix[3].xyz;
        vN = normalize(mat3(modelMatrix) * normal); vAxis = normalize(modelMatrix[1].xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: SUN_GLSL + (air ? SCATTER_GLSL : '') + PLANET_FRAG,
  }));
  photo(src.map).then((t) => { uniforms.uMap.value = t; });
  if (src.bump) photo(src.bump).then((t) => { uniforms.uBump.value = t; uniforms.uHasBump.value = 1; });
  if (src.night) photo(src.night).then((t) => { uniforms.uNight.value = t; });
  if (src.aux) photo(src.aux).then((t) => { uniforms.uAux.value = t; });
  const group = new THREE.Group();
  group.add(surface);
  if (air) group.add(makeAtmosphere(name, radius));
  group.userData = {
    surface,
    spin(a) { surface.rotation.y += a; },
    driftClouds(a) { uniforms.uCloudShift.value -= a / (2 * Math.PI); },
  };
  return group;
}
function makeEarth(radius) {
  const earth = makePlanet('Earth', radius);
  earth.rotation.x = -OBLIQUITY;
  return earth;
}
function makeMoon(radius) {
  const moon = makePlanet('Moon', radius);
  moon.rotation.y = Math.PI;   // tidally locked: near side faces −X
  return moon;
}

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
    fragmentShader: NOISE_GLSL + `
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
        gl_FragColor = vec4(pow(base, vec3(1.35)) * vec3(1.0, 0.82, 0.58) * 6.0, 1.0);
      }`,
  });
  photo(HQ_CDN + '2k_sun.jpg').then((t) => {
    t.wrapT = THREE.RepeatWrapping;
    mat.uniforms.uMap.value = t;
    mat.uniforms.uHasMap.value = 1;
  });
  return mat;
}

function makeSun(radius) {
  const group = new THREE.Group(), mat = makeSunMaterial();
  const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 96), mat);
  const reach = 7;
  const corona = new THREE.Mesh(new THREE.PlaneGeometry(2 * radius * reach, 2 * radius * reach), new THREE.ShaderMaterial({
    uniforms: { uTime: mat.uniforms.uTime },
    vertexShader: `
      varying vec2 vQ;
      void main() {
        vQ = uv * 2.0 - 1.0;
        vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * (c + vec4(position.xy, 0.0, 0.0));
      }`,
    fragmentShader: NOISE_GLSL + `
      uniform float uTime; varying vec2 vQ;
      void main() {
        float r = length(vQ) * ${reach.toFixed(1)}; vec2 a = vQ / max(length(vQ), 1e-4);
        float ray = 0.75 + 0.5 * fbm(vec3(a * 2.6, uTime * 0.03));
        float glow = 0.9 * pow(max(r, 1.0), -3.6) * ray + 0.05 * pow(max(r, 1.0), -1.7);
        glow *= (1.0 - smoothstep(0.25, 1.0, length(vQ)));
        gl_FragColor = vec4(vec3(1.0, 0.74, 0.46) * glow, 1.0);
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  group.add(core, corona);
  group.userData = { core, mat, spin(a) { core.rotation.y += a; } };
  return group;
}

function animateSun(sun, dt, speed) {
  const s = Math.max(speed, 0.1);
  sun.userData.mat.uniforms.uTime.value += dt * 0.35 * (0.5 + 0.5 * Math.min(s, 4));
  sun.userData.spin(0.015 * s * dt);
}

function makeOrbitLine(points, color = 0x3a4a5c, opacity = 0.55) {
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}
const makeCircle = (r, color, opacity) => makeOrbitLine(
  Array.from({ length: 256 }, (_, i) => new THREE.Vector3(Math.cos(i / 256 * Math.PI * 2) * r, 0, Math.sin(i / 256 * Math.PI * 2) * r)),
  color, opacity);

const RING_INNER = 1.24, RING_OUTER = 2.27;   // Saturn radii
function ringTexture() {
  return _canvasTex((x, w, h) => {
    for (let i = 0; i < w; i++) {
      const t = i / w;
      let a = 0.85;
      if (t < 0.12) a *= 0.35;
      if (t > 0.77 && t < 0.82) a = 0.04;
      a *= 0.55 + 0.45 * Math.abs(Math.sin(t * 130));
      const l = 195 + 45 * Math.sin(t * 28);
      x.fillStyle = `rgba(${l | 0},${l * 0.86 | 0},${l * 0.62 | 0},${a})`;
      x.fillRect(i, 0, 1, h);
    }
  }, 1024, 8);
}
function makeSaturn(radius) {
  const saturn = makePlanet('Saturn', radius, { gas: true, rings: ringTexture() });
  const planetMap = saturn.userData.surface.material.uniforms.uRingMap;
  const inner = radius * RING_INNER, outer = radius * RING_OUTER;
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 256, 1), new THREE.ShaderMaterial({
    uniforms: { uSun: SUN, uMap: planetMap, uSpan: { value: new THREE.Vector3(radius, inner, outer) } },
    vertexShader: `
      varying vec3 vP, vC, vN;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vC = modelMatrix[3].xyz; vN = normalize(modelMatrix[2].xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: SUN_GLSL + `
      uniform sampler2D uMap; uniform vec3 uSpan; varying vec3 vP, vC, vN;
      void main() {
        vec3 p = vP - vC, L = sunDir(vC), V = normalize(cameraPosition - vP);
        vec4 tex = texture2D(uMap, vec2((length(p) - uSpan.y) / (uSpan.z - uSpan.y), 0.5));
        float b = dot(p, L), miss = length(p - b * L);
        float lit = b < 0.0 ? smoothstep(uSpan.x * 0.985, uSpan.x * 1.015, miss) : 1.0;
        float sameSide = step(0.0, dot(vN, L) * dot(vN, V));
        float face = mix(0.30 * (1.0 - 0.6 * tex.a), 0.62, sameSide) + 0.35 * pow(max(dot(-V, L), 0.0), 6.0);
        gl_FragColor = vec4(tex.rgb * tex.rgb * face * lit * SUN_RADIANCE * 0.8, tex.a);
      }`,
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
  }));
  ring.rotation.x = -Math.PI / 2;
  saturn.add(ring);
  photo(HQ_CDN + '2k_saturn_ring_alpha.png').then((t) => { planetMap.value = t; });
  return saturn;
}

function makeAsteroidBelt(n = 1500) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = 2.1 + Math.pow(Math.random(), 0.8) * 1.2, th = Math.random() * Math.PI * 2;
    const inc = (Math.random() - 0.5) * 0.25;
    auVecToUnits([a * Math.cos(th), a * Math.sin(th), a * Math.sin(inc) * 0.5], v);
    pos.set([v.x, v.y, v.z], i * 3);
    const l = 0.05 + Math.random() * 0.09;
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
