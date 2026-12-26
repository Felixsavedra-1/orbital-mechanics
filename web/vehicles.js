'use strict';

// 1 unit = 9 m hull diameter; nose +Y, heat shield −Z.
const HULL_M = 9;
const SHIP_BASE = 1.55;
const SHIP_GROUND = 2.02;
const BOOSTER_LEN = 7.9;

const ENV = {
  uPlanet: { value: new THREE.Vector4(0, -1e6, 0, 1) },
  uGround: { value: new THREE.Color(0, 0, 0) },
  uZenith: { value: new THREE.Color(0, 0, 0) },
};
const ENV_GLSL = SUN_GLSL + `
  uniform vec4 uPlanet; uniform vec3 uGround, uZenith; varying vec3 vShip, vShipN;
  vec3 environment(vec3 p, vec3 d, float blur) {
    vec3 up = p - uPlanet.xyz; float dist = max(length(up), uPlanet.w * 1.0001); up /= dist;
    float dip = -sqrt(1.0 - pow(uPlanet.w / dist, 2.0)), c = dot(d, up);
    vec3 n = normalize(up * dist + d * max(-c, 0.0) * (dist - uPlanet.w * 0.96)), L = sunDir(p);
    vec3 ground = uGround * max(dot(n, L), 0.0) * SUN_RADIANCE;
    vec3 rim = uGround * exp(-abs(c - dip) * 26.0) * max(dot(up, L) + 0.2, 0.0);
    return mix(uZenith + 0.03, ground, 1.0 - smoothstep(dip - blur, dip + blur, c)) + rim;
  }`;

// skin: 0 steel, 1 windward heat shield, 2 flap
function hullMaterial(skin, { color = 0xb4b8bd, roughness = 0.34, metalness = 0.92 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  mat.defines = { SKIN: skin };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSun: SUN }, ENV);
    sh.vertexShader = 'varying vec3 vShip, vShipN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShip = position; vShipN = normal;');
    sh.fragmentShader = ENV_GLSL + `
      float cellHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      vec3 hexCell(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
        bool a = dot(h.xy, h.xy) < dot(h.zw, h.zw);
        vec2 q = abs(a ? h.xy : h.zw);
        return vec3(0.5 - max(dot(q, s * 0.5), q.x), a ? c.xy : c.zw + 0.5);
      }
    ` + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float fine = 1.0 - smoothstep(0.004, 0.05, length(fwidth(vShip)));
        #if SKIN > 0
          bool tiled = SKIN == 2 ? vShipN.z < -0.35 : vShip.z < 0.02 + 0.035 * sin(vShip.y * 3.0);
        #else
          bool tiled = false;
        #endif
        if (tiled) {
          vec2 uv = SKIN == 2 ? vShip.zy : vec2(atan(vShip.x, -vShip.z) * 0.5, vShip.y);
          if (SKIN == 2) uv.x = vShip.x;
          vec3 hex = hexCell(uv * 26.0);
          float gap = mix(1.0, smoothstep(0.0, 0.07, hex.x), fine), tone = cellHash(hex.yz);
          diffuseColor.rgb = vec3(0.016, 0.017, 0.019) * (0.75 + 0.6 * tone * fine) * (0.35 + 0.65 * gap);
          roughnessFactor = 0.62 + 0.2 * tone; metalnessFactor = 0.0;
        } else {
          float ring = vShip.y / 0.203, f = abs(fract(ring) - 0.5), id = floor(ring);
          float weld = smoothstep(0.455, 0.5, f) * fine;
          float warp = sin(atan(vShip.x, vShip.z) * 17.0 + id * 2.4) * sin(ring * 6.2832) * 0.018 * fine;
          normal = normalize(normal + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * warp);
          diffuseColor.rgb *= (0.93 + 0.10 * cellHash(vec2(id, 3.0))) * (1.0 - 0.32 * weld);
          roughnessFactor = clamp(roughnessFactor + 0.12 * (cellHash(vec2(id, 7.0)) - 0.5) + 0.25 * weld, 0.05, 1.0);
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 wN = inverseTransformDirection(normal, viewMatrix), wV = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
        vec3 wP = cameraPosition - inverseTransformDirection(vViewPosition, viewMatrix) * length(vViewPosition);
        float facing = max(dot(wN, wV), 0.0);
        vec3 fres = material.specularColor + (1.0 - material.specularColor) * pow(max(1.0 - facing, 0.0), 5.0) * (1.0 - roughnessFactor * 0.7);
        reflectedLight.indirectSpecular += environment(wP, reflect(-wV, wN), 0.05 + 0.7 * roughnessFactor * roughnessFactor) * fres;
        reflectedLight.indirectDiffuse += environment(wP, wN, 0.7) * material.diffuseColor;`);
  };
  return mat;
}

const mesh = (geo, mat, { x = 0, y = 0, z = 0 } = {}) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};

function ogive(radius, y0, length, steps = 28) {
  const rho = (radius * radius + length * length) / (2 * radius), pts = [];
  for (let i = 1; i <= steps; i++) {
    const s = 1 - Math.pow(1 - i / steps, 1.6);
    pts.push(new THREE.Vector2(Math.max(0, Math.sqrt(rho * rho - (s * length) ** 2) - (rho - radius)), y0 + s * length));
  }
  return pts;
}

function raptorBell(exit, length) {
  const pts = Array.from({ length: 12 }, (_, i) => {
    const s = i / 11;
    return new THREE.Vector2(exit * (0.3 + 0.7 * Math.pow(s, 0.55)), -s * length);
  });
  return new THREE.LatheGeometry(pts, 24);
}

function flapGeometry(span, root, tip, sweep) {
  const s = new THREE.Shape();
  s.moveTo(0, -root / 2);
  s.lineTo(span, -tip / 2 - sweep);
  s.lineTo(span, tip / 2 - sweep);
  s.lineTo(0, root / 2);
  return new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
}

const DARK = () => hullMaterial(0, { color: 0x3b3e43, roughness: 0.55, metalness: 0.8 });

function makeStarship(scale = 1, { tanker = false } = {}) {
  const group = new THREE.Group(), V = THREE.Vector2;
  const hull = hullMaterial(1), flapMat = hullMaterial(2), dark = DARK();
  const wall = Array.from({ length: 24 }, (_, i) => new V(0.5, -SHIP_BASE + (i / 23) * 4.05));
  group.add(mesh(new THREE.LatheGeometry([...wall, ...ogive(0.5, 2.5, 1.55)], 96), hull));
  group.add(mesh(new THREE.CircleGeometry(0.49, 48).rotateX(Math.PI / 2), dark, { y: -SHIP_BASE + 0.32 }));
  group.add(mesh(new THREE.BoxGeometry(0.07, 3.6, 0.05), dark, { y: 0.35, z: 0.5 }));

  if (tanker) {
    const port = mesh(new THREE.TorusGeometry(0.13, 0.025, 12, 32), dark, { y: 0.9, z: 0.53 });
    group.add(port, mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.08, 24).rotateX(Math.PI / 2), dark, { y: 0.9, z: 0.52 }));
  } else {
    const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.2, 0.7) });
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.2, pane = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.075), glass);
      pane.position.set(Math.sin(a) * 0.462, 3.03, Math.cos(a) * 0.462);
      pane.rotation.set(-0.27, a, 0, 'YXZ');
      group.add(pane);
    }
    group.add(mesh(new THREE.BoxGeometry(0.46, 0.012, 0.02), dark, { y: 2.32, z: 0.46 }), mesh(new THREE.BoxGeometry(0.46, 0.012, 0.02), dark, { y: 1.5, z: 0.46 }));
  }

  const flaps = [];
  const addFlaps = (span, root, tip, sweep, y, r, lean) => {
    for (const side of [1, -1]) {
      const geo = flapGeometry(side * span, root, tip, sweep);
      const hinge = new THREE.Group();
      hinge.position.set(side * r, y, 0.02);
      hinge.rotation.z = -side * lean;
      const f = mesh(geo, flapMat, { z: -0.022 });
      const blade = new THREE.Group();
      blade.add(f);
      hinge.add(blade, mesh(new THREE.CylinderGeometry(0.05, 0.05, root * 0.94, 12), dark));
      group.add(hinge);
      flaps.push({ blade, side });
    }
  };
  addFlaps(0.42, 0.95, 0.5, 0.16, 2.72, 0.45, -0.2);
  addFlaps(0.62, 1.6, 0.95, 0.12, -0.62, 0.5, 0);

  const bell = DARK();
  bell.emissive = new THREE.Color(1.0, 0.36, 0.12);
  bell.emissiveIntensity = 0;
  const ring = (n, r, geo, y, phase) => {
    for (let i = 0; i < n; i++) {
      const a = phase + (i / n) * 2 * Math.PI;
      group.add(mesh(geo, bell, { x: Math.cos(a) * r, y, z: Math.sin(a) * r }));
    }
  };
  ring(3, 0.115, raptorBell(0.072, 0.24), -1.4, 0);
  ring(3, 0.315, raptorBell(0.135, 0.36), -1.24, Math.PI / 3);

  const legs = [], strut = new THREE.CylinderGeometry(0.018, 0.026, 0.62, 10), pad = new THREE.CylinderGeometry(0.075, 0.095, 0.035, 20);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI + Math.PI / 6, base = new THREE.Group(), leg = new THREE.Group();
    base.rotation.y = -a;
    leg.position.set(0.47, -1.44, 0);
    leg.add(mesh(strut, dark, { y: -0.28 }), mesh(pad, dark, { y: -0.565 }));
    base.add(leg);
    group.add(base);
    legs.push(leg);
  }

  const plume = makePlume(-1.62);
  group.add(plume);
  group.scale.setScalar(scale);
  group.userData = {
    plume,
    throttle(thrust, vac = 1) { setBurn(plume, thrust, vac); bell.emissiveIntensity = 1.6 * thrust; },
    fold(k) { for (const { blade, side } of flaps) blade.rotation.y = -side * k * 1.2; },
    deployLegs(k) {
      for (const leg of legs) { leg.rotation.z = Math.PI * (1 - k) + 0.32 * k; leg.scale.setScalar(0.6 + 0.4 * k); leg.visible = k > 0.02; }
    },
  };
  group.userData.deployLegs(0);
  return group;
}

function makeBooster() {
  const group = new THREE.Group(), V = THREE.Vector2, steel = hullMaterial(0), dark = DARK();
  const wall = Array.from({ length: 40 }, (_, i) => new V(0.5, -BOOSTER_LEN + (i / 39) * (BOOSTER_LEN - 0.22)));
  group.add(mesh(new THREE.LatheGeometry(wall, 96), steel));
  group.add(mesh(new THREE.CircleGeometry(0.49, 48).rotateX(-Math.PI / 2), dark, { y: -0.22 }));
  group.add(mesh(new THREE.CircleGeometry(0.49, 48).rotateX(Math.PI / 2), dark, { y: -BOOSTER_LEN + 0.2 }));
  const truss = new THREE.CylinderGeometry(0.016, 0.016, 0.27, 6);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI, bar = mesh(truss, dark, { x: Math.cos(a) * 0.48, y: -0.11, z: Math.sin(a) * 0.48 });
    bar.rotation.set(Math.sin(a) * 0.35 * (i % 2 ? 1 : -1), 0, -Math.cos(a) * 0.35 * (i % 2 ? 1 : -1));
    group.add(bar);
  }
  const grid = new THREE.Group(), slat = new THREE.BoxGeometry(0.46, 0.012, 0.09), rib = new THREE.BoxGeometry(0.012, 0.46, 0.09);
  for (let i = 0; i < 7; i++) {
    grid.add(mesh(slat, dark, { x: 0.23, y: -0.23 + i * 0.0767 }), mesh(rib, dark, { x: i * 0.0767 }));
  }
  for (let i = 0; i < 4; i++) {
    const fin = grid.clone(), a = (i / 4) * 2 * Math.PI + Math.PI / 4;
    fin.position.set(Math.cos(a) * 0.52, -0.95, Math.sin(a) * 0.52);
    fin.rotation.set(-Math.PI / 2, 0, -a);
    group.add(fin);
    const chine = mesh(new THREE.BoxGeometry(0.16, 2.6, 0.2), steel, { x: Math.cos(a + 0.785) * 0.52, y: -BOOSTER_LEN + 1.5, z: Math.sin(a + 0.785) * 0.52 });
    chine.rotation.y = -(a + 0.785);
    group.add(chine);
  }
  const engine = raptorBell(0.068, 0.22), engines = new THREE.InstancedMesh(engine, dark, 33), at = new THREE.Matrix4();
  let k = 0;
  for (const [n, r] of [[3, 0.09], [10, 0.255], [20, 0.43]])
    for (let i = 0; i < n; i++, k++) engines.setMatrixAt(k, at.setPosition(Math.cos((i / n) * 2 * Math.PI) * r, -BOOSTER_LEN + 0.12, Math.sin((i / n) * 2 * Math.PI) * r));
  group.add(engines);
  const plume = makePlume(-BOOSTER_LEN - 0.08, 0.5);
  plume.scale.set(1, 1.7, 1);
  group.add(plume);
  group.userData = { plume };
  return group;
}

function makeTransferLine() {
  const line = new THREE.Group(), metal = hullMaterial(0, { color: 0xd9dcdf, roughness: 0.5 });
  for (const x of [-0.05, 0.05]) line.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 12), metal, { x }));
  line.visible = false;
  return line;
}
function extendLine(line, a, b, scale, reach) {
  line.visible = reach > 0.01;
  if (!line.visible) return;
  _v6.subVectors(b, a);
  const len = _v6.length();
  line.scale.set(scale, len * reach, scale);
  line.quaternion.setFromUnitVectors(_YAXIS, _v6.divideScalar(len));
  line.position.copy(a).addScaledVector(_v6, len * reach * 0.5);
}

function makeISS() {
  const g = new THREE.Group(), metal = hullMaterial(0, { color: 0xc9ccd1, roughness: 0.5 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x14233f, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide });
  g.add(mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), metal));
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.3, 20).rotateX(Math.PI / 2), metal));
  const wing = new THREE.PlaneGeometry(0.34, 0.9).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  for (const y of [-1.05, -0.7, 0.7, 1.05]) for (const s of [1, -1]) g.add(mesh(wing, panel, { y, z: s * 0.55 }));
  return g;
}
