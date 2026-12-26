'use strict';

const PLUME_LENGTH = 7;

function makePlume(y, radius = 0.34) {
  const layer = (width, gain, core) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 48, true), new THREE.ShaderMaterial({
      uniforms: { uThrust: { value: 1 }, uVac: { value: 1 }, uTime: { value: 0 }, uShape: { value: new THREE.Vector3(radius * width, gain, core) } },
      vertexShader: `
        uniform float uVac, uThrust, uTime; uniform vec3 uShape; varying float vS; varying vec3 vN, vV;
        void main() {
          float s = 0.5 - position.y;
          float bell = mix(1.0 + 0.35 * s, 1.0 + 3.6 * pow(s, 0.62), uVac);
          float r = uShape.x * bell * (1.0 + 0.02 * sin(uTime * 61.0 + s * 40.0));
          float len = ${PLUME_LENGTH.toFixed(1)} * mix(1.0, 0.85, uVac) * (0.35 + 0.65 * uThrust);
          vec4 mv = modelViewMatrix * vec4(position.x * r, -s * len, position.z * r, 1.0);
          vS = s; vV = -mv.xyz; vN = normalMatrix * vec3(position.x, 0.0, position.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uVac, uThrust, uTime; uniform vec3 uShape; varying float vS; varying vec3 vN, vV;
        void main() {
          float face = abs(dot(normalize(vN), normalize(vV)));
          float depth = pow(face, mix(2.6, 1.6, uShape.z));
          float fade = pow(max(1.0 - vS, 0.0), mix(1.7, 2.6, uVac)) * smoothstep(0.0, 0.015, vS);
          float cell = 0.5 + 0.5 * cos(vS * 58.0 / (0.55 + 0.45 * uThrust));
          float diamonds = mix(1.0, 0.45 + 1.5 * pow(cell, 5.0) * exp(-3.2 * vS), (1.0 - uVac) * uShape.z);
          float flick = 0.93 + 0.07 * sin(uTime * 47.0 + vS * 23.0);
          vec3 sea = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.80, 0.55), uShape.z * (1.0 - vS));
          vec3 vac = mix(vec3(0.16, 0.34, 1.0), vec3(0.62, 0.78, 1.0), uShape.z * (1.0 - vS));
          float gain = uShape.y * mix(1.0, 0.30, uVac) * (0.35 + 0.65 * uThrust) * smoothstep(0.0, 0.06, uThrust);
          gl_FragColor = vec4(mix(sea, vac, uVac) * depth * fade * diamonds * flick * gain, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    m.frustumCulled = false;
    m.userData.plumePart = true;
    return m;
  };
  const plume = new THREE.Group();
  plume.add(layer(0.5, 9, 1), layer(1.0, 2.4, 0));
  plume.position.y = y;
  plume.visible = false;
  plume.userData.plumePart = true;
  return plume;
}

function setBurn(plume, thrust, vac = 1) {
  plume.visible = thrust > 0.02;
  if (!plume.visible) return;
  for (const { material: { uniforms: u } } of plume.children) {
    u.uThrust.value = thrust;
    u.uVac.value = vac;
    u.uTime.value = clock.elapsedTime;
  }
}

function makeEntryGlow() {
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), new THREE.ShaderMaterial({
    uniforms: { uHeat: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vN, vV, vQ;
      void main() {
        vQ = position;
        float wake = max(position.z, 0.0);
        vec3 p = vec3(position.x * (0.72 - 0.25 * wake), 1.2 + position.y * (3.15 - 0.7 * wake), position.z < 0.0 ? position.z * 0.72 : position.z * 6.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vV = -mv.xyz; vN = normalMatrix * vec3(position.xy, position.z * (position.z < 0.0 ? 1.0 : 0.15));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: NOISE_GLSL + `
      uniform float uHeat, uTime; varying vec3 vN, vV, vQ;
      void main() {
        float face = abs(dot(normalize(vN), normalize(vV)));
        float front = (1.0 - smoothstep(-0.9, 0.05, vQ.z)), wake = (1.0 - smoothstep(0.0, 1.0, vQ.z));
        float flow = 0.55 + 0.9 * fbm(vec3(vQ.xy * 5.0, vQ.z * 2.5 - uTime * 5.0));
        float a = mix(pow(face, 2.4) * wake * wake * flow * 0.24, pow(max(1.0 - face, 0.0), 1.4) * 1.5 + 0.35, front);
        vec3 c = mix(vec3(1.0, 0.24, 0.20), vec3(1.0, 0.58, 0.30), front);
        gl_FragColor = vec4(c * a * uHeat * 2.6, 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  glow.frustumCulled = false;
  glow.visible = false;
  glow.userData.plumePart = true;
  return glow;
}
function setGlow(glow, heat) {
  glow.visible = heat > 0.01;
  glow.material.uniforms.uHeat.value = heat;
  glow.material.uniforms.uTime.value = clock.elapsedTime;
}

function makeDust(color, airy) {
  const n = 2600, seed = new Float32Array(n * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const dust = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uAmount: { value: 0 }, uTime: { value: 0 }, uAiry: { value: airy }, uColor: { value: new THREE.Color(...color) }, uView: { value: 1 } },
    vertexShader: `
      attribute vec4 seed; uniform float uTime, uAiry, uView, uAmount; varying float vA;
      void main() {
        float life = fract(seed.x + uTime * mix(0.55, 0.22, uAiry) * (0.7 + 0.6 * seed.y));
        float a = seed.z * 6.28318, reach = mix(150.0, 85.0, uAiry) * (0.45 + 0.55 * uAmount);
        float r = 5.0 + reach * (uAiry > 0.5 ? 1.0 - pow(1.0 - life, 2.2) : life) * (0.6 + 0.4 * seed.w);
        float h = mix(1.0 + 7.0 * life * seed.w, 1.5 + 20.0 * seed.w * smoothstep(0.15, 1.0, life), uAiry);
        vec4 mv = modelViewMatrix * vec4(cos(a) * r, h, sin(a) * r, 1.0);
        vA = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.3) * mix(0.16, 0.17, uAiry) * uAmount;
        gl_PointSize = uView * mix(4.0 + 12.0 * life, 9.0 + 30.0 * life, uAiry) / max(-mv.z, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vA;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; gl_FragColor = vec4(uColor, vA * (1.0 - d) * (1.0 - d)); }`,
    transparent: true, depthWrite: false,
  }));
  dust.frustumCulled = false;
  dust.visible = false;
  return dust;
}
function setDust(dust, amount) {
  dust.visible = amount > 0.01;
  const u = dust.material.uniforms;
  u.uAmount.value = amount;
  u.uTime.value = clock.elapsedTime;
  u.uView.value = window.innerHeight * quality.ratio * camera.projectionMatrix.elements[5] * 0.5;
}
