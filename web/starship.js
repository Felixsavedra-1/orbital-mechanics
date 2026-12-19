'use strict';

const PLUMES = [];
const PLUME_ATM = [0xfff3dc, 0xffb15e, 0xff6a24].map((c) => new THREE.Color(c));
const PLUME_VAC = [0xeaf5ff, 0x8fd2ff, 0x3f86ff].map((c) => new THREE.Color(c));

// Layered exhaust (core, body, halo, throat bloom). `fade` tapers thrust; `vac` 0→1 morphs a
// tight orange sea-level plume into a wide, faint blue vacuum plume.
function makePlume(y, width = 1) {
  const plume = new THREE.Group();
  const cone = (rad, len, opacity, i) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(rad * width, len, 24, 1, true),
      new THREE.MeshBasicMaterial({ transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = Math.PI;
    m.position.y = y - len / 2;
    m.userData = { base: opacity, tone: i, plumePart: true };
    return m;
  };
  plume.add(cone(0.30, 2.3, 0.90, 0), cone(0.46, 3.1, 0.50, 1), cone(0.66, 4.0, 0.22, 2));
  const seed = new THREE.Mesh(new THREE.SphereGeometry(0.26 * width, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfdfdff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  seed.position.y = y + 0.02;
  seed.userData = { base: 0.95, plumePart: true };
  plume.add(seed);
  plume.visible = false;
  plume.userData = { phase: Math.random() * Math.PI * 2, fade: 1, vac: 1, plumePart: true };
  PLUMES.push(plume);
  return plume;
}

function animatePlumes(t) {
  for (const p of PLUMES) {
    if (!p.visible) continue;
    const { phase, fade, vac } = p.userData;
    const f = 0.85 + 0.12 * Math.sin(t * 23 + phase) + 0.05 * Math.sin(t * 51 + phase * 1.7);
    const w = (0.92 + (f - 0.85) * 0.5) * fade * (1 + 0.7 * vac);
    p.scale.set(w, f * fade * (1.25 - 0.35 * vac), w);
    for (const c of p.children) {
      c.material.opacity = c.userData.base * (0.78 + 0.22 * f) * fade * (1 - 0.3 * vac);
      if (c.userData.tone != null) c.material.color.lerpColors(PLUME_ATM[c.userData.tone], PLUME_VAC[c.userData.tone], vac);
    }
  }
}

function setBurn(plume, fade, vac = plume.userData.vac) {
  plume.userData.fade = fade;
  plume.userData.vac = vac;
  plume.visible = fade > 0.02;
}

// Entry plasma sheath hugging the heat-shield side (−Z), in model units. Soft edges: brightest face-on.
const GLOW_VERT = `varying float vFace;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const GLOW_FRAG = `uniform vec3 color; uniform float opacity; varying float vFace;
void main() { gl_FragColor = vec4(color * opacity * pow(vFace, 2.0), 1.0); }`;
function makeEntryGlow() {
  const glow = new THREE.Group();
  const shell = (color, opacity, sx, sy, sz, z) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: opacity } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    m.scale.set(sx, sy, sz);
    m.position.set(0, 0.6, z);
    m.userData = { base: opacity, plumePart: true };
    glow.add(m);
  };
  shell(0xffa050, 1.0, 0.6, 2.4, 0.3, -0.45);
  shell(0xff5a3c, 0.6, 0.85, 2.9, 0.5, -0.6);
  shell(0xff4f7a, 0.25, 1.2, 3.4, 0.85, -0.75);
  glow.visible = false;
  glow.userData = { plumePart: true };
  return glow;
}

function setGlow(glow, a) {
  glow.visible = a > 0.01;
  if (glow.visible) for (const m of glow.children) m.material.uniforms.opacity.value = m.userData.base * a;
}

// Procedural stainless Starship. Nose +Y; envelope r≈0.5, y −1.55…4.15 at scale 1.
function makeStarship(scale = 1, { tanker = false } = {}) {
  const group = new THREE.Group();
  const V = THREE.Vector2;
  const prof = [new V(0, -1.55), new V(0.32, -1.55), new V(0.47, -1.49), new V(0.5, -1.36), new V(0.5, 2.55)];
  for (let i = 1; i <= 16; i++) {
    const th = (i / 16) * Math.PI / 2;
    prof.push(new V(0.5 * Math.cos(th), 2.55 + 1.6 * Math.sin(th)));
  }
  // Albedo held under the bloom threshold so only specular glints bleed.
  const steel = new THREE.MeshPhongMaterial(tanker
    ? { color: 0x34322f, shininess: 25, specular: 0x2a2826, emissive: 0x050404 }
    : { color: 0x595e66, shininess: 150, specular: 0x868d96, emissive: 0x070a0d });
  group.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 72), steel));

  if (!tanker) {
    const tile = new THREE.MeshPhongMaterial({ color: 0x141619, shininess: 10, specular: 0x232a31 });
    const shieldProf = prof.filter((p) => p.y >= -1.36 && p.x > 0.02).map((p) => new V(p.x * 1.015 + 0.004, p.y));
    group.add(new THREE.Mesh(new THREE.LatheGeometry(shieldProf, 48, Math.PI * 0.5, Math.PI), tile));
  }

  const flaps = (h, d, y, tilt) => {
    const geo = new THREE.BoxGeometry(0.08, h, d);
    for (const s of [1, -1]) {
      const f = new THREE.Mesh(geo, steel);
      f.position.set(s * 0.54, y, -0.16);
      f.rotation.set(tilt, 0, s * 0.15);
      group.add(f);
    }
  };
  if (tanker) {
    const band = new THREE.MeshPhongMaterial({ color: 0xb08a4a, shininess: 40, specular: 0x6a5530 });
    for (const y of [-0.6, 1.9]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.508, 0.508, 0.16, 48, 1, true), band);
      r.position.y = y;
      group.add(r);
    }
  } else {
    flaps(0.85, 0.5, 2.15, 0.10);
    flaps(1.25, 0.85, -0.95, -0.06);
  }

  const raptor = new THREE.MeshPhongMaterial({ color: 0x3a3f47, shininess: 40, specular: 0x565c64 });
  const nozzle = new THREE.ConeGeometry(0.12, 0.34, 12, 1, true);
  for (let i = 0; i <= 6; i++) {
    const n = new THREE.Mesh(nozzle, raptor), a = (i / 6) * Math.PI * 2;
    if (i < 6) n.position.set(Math.cos(a) * 0.24, -1.62, Math.sin(a) * 0.24);
    else { n.position.y = -1.62; n.scale.setScalar(1.15); }
    group.add(n);
  }
  const plume = makePlume(-1.6);
  group.add(plume);
  group.scale.setScalar(scale);
  group.userData = { plume };
  return group;
}

// Super Heavy: 71 m to Starship's 50 m, same 9 m diameter. Origin at the hot-stage interface.
const BOOSTER_LEN = 8.1;
function makeBooster() {
  const group = new THREE.Group();
  const V = THREE.Vector2;
  const steel = new THREE.MeshPhongMaterial({ color: 0x575c63, shininess: 120, specular: 0x7c838c, emissive: 0x060809 });
  group.add(new THREE.Mesh(new THREE.LatheGeometry(
    [new V(0, -BOOSTER_LEN), new V(0.44, -BOOSTER_LEN), new V(0.5, -BOOSTER_LEN + 0.12), new V(0.5, -0.05), new V(0.46, 0), new V(0, 0)], 64), steel));
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.505, 0.505, 0.38, 48, 1, true),
    new THREE.MeshPhongMaterial({ color: 0x2b2f35, shininess: 20, side: THREE.DoubleSide }));
  ring.position.y = -0.2;
  group.add(ring);
  const fin = new THREE.BoxGeometry(0.42, 0.5, 0.05);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, f = new THREE.Mesh(fin, steel);
    f.position.set(Math.cos(a) * 0.68, -0.85, Math.sin(a) * 0.68);
    f.rotation.y = -a;
    group.add(f);
  }
  const plume = makePlume(-BOOSTER_LEN - 0.05, 1.5);
  group.add(plume);
  group.userData = { plume };
  return group;
}

function makeISS() {
  const g = new THREE.Group();
  const metal = new THREE.MeshPhongMaterial({ color: 0xc9ccd1, shininess: 60, specular: 0x666666 });
  const panel = new THREE.MeshPhongMaterial({ color: 0x1b2a4a, shininess: 90, specular: 0x8899cc, emissive: 0x05070d, side: THREE.DoubleSide });
  const truss = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), metal);
  g.add(truss);
  const mod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.3, 12), metal);
  mod.rotation.x = Math.PI / 2;
  g.add(mod);
  const wing = new THREE.PlaneGeometry(0.34, 0.9);
  for (const y of [-1.05, -0.7, 0.7, 1.05]) for (const s of [1, -1]) {
    const p = new THREE.Mesh(wing, panel);
    p.position.set(0, y, s * 0.55);
    p.rotation.y = Math.PI / 2;
    p.rotation.x = Math.PI / 2;
    g.add(p);
  }
  return g;
}

function makeBeacon(radius) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.7, radius, 48),
    new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.22, 12, 12), new THREE.MeshBasicMaterial({ color: 0xcfefff }));
  g.add(ring, dot);
  g.userData = { ring };
  return g;
}
