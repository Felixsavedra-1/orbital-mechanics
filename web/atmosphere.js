'use strict';

// Single scattering: Nishita 1993; coefficients from Hillaire 2020.
const ATMOSPHERES = {
  //            shell   H/R             vertical optical depth: Rayleigh RGB, haze scatter RGB, haze extinction RGB, anisotropy
  Earth:   { top: 1.030, h: [0.0060, 0.0018], ray: [0.046, 0.108, 0.265], mie: [0.018, 0.018, 0.018], ext: [0.020, 0.020, 0.020], g: 0.78 },
  Mars:    { top: 1.026, h: [0.0055, 0.0050], ray: [0.002, 0.004, 0.008], mie: [0.110, 0.074, 0.045], ext: [0.115, 0.095, 0.082], g: 0.66 },
  Venus:   { top: 1.030, h: [0.0060, 0.0060], ray: [0.030, 0.050, 0.070], mie: [0.300, 0.250, 0.170], ext: [0.302, 0.262, 0.205], g: 0.60 },
  Jupiter: { top: 1.016, h: [0.0035, 0.0030], ray: [0.020, 0.030, 0.050], mie: [0.070, 0.060, 0.045], ext: [0.072, 0.066, 0.055], g: 0.55 },
  Saturn:  { top: 1.018, h: [0.0040, 0.0035], ray: [0.020, 0.028, 0.040], mie: [0.090, 0.078, 0.052], ext: [0.092, 0.084, 0.064], g: 0.55 },
  Uranus:  { top: 1.022, h: [0.0048, 0.0040], ray: [0.020, 0.070, 0.110], mie: [0.030, 0.040, 0.045], ext: [0.050, 0.042, 0.046], g: 0.50 },
  Neptune: { top: 1.022, h: [0.0048, 0.0040], ray: [0.015, 0.050, 0.150], mie: [0.020, 0.028, 0.045], ext: [0.045, 0.036, 0.046], g: 0.50 },
};

function atmosphereUniforms(name, R) {
  const a = ATMOSPHERES[name], v = (tau, h) => new THREE.Vector3(...tau).divideScalar(h * R);
  return {
    uAtm: { value: new THREE.Vector4(R, R * a.top, R * a.h[0], R * a.h[1]) },
    uRay: { value: v(a.ray, a.h[0]) }, uMie: { value: v(a.mie, a.h[1]) }, uExt: { value: v(a.ext, a.h[1]) }, uG: { value: a.g },
  };
}

const SCATTER_GLSL = `
  uniform vec4 uAtm; uniform vec3 uRay, uMie, uExt; uniform float uG;
  // Solved about the closest approach to keep float precision at long range.
  vec2 raySphere(vec3 o, vec3 d, float r) {
    float b = dot(o, d); vec3 q = o - b * d; float h = r * r - dot(q, q);
    if (h < 0.0) return vec2(1.0, -1.0);
    h = sqrt(h); return vec2(-b - h, -b + h);
  }
  vec2 density(vec3 p) { return exp(-max((length(p) - uAtm.x) / uAtm.zw, -6.0)); }
  vec3 extinction(vec2 od) { return exp(-(uRay * od.x + uExt * od.y)); }
  vec3 sunTransmittance(vec3 p, vec3 L) {
    float t = raySphere(p, L, uAtm.y).y, dt = t / 4.0; vec2 od = vec2(0.0);
    for (int i = 0; i < 4; i++) od += density(p + L * dt * (float(i) + 0.5)) * dt;
    return extinction(od);
  }
  vec3 inscatter(vec3 o, vec3 d, float t0, float t1, vec3 L, out vec3 trans) {
    const int N = SCATTER_STEPS;
    float dt = (t1 - t0) / float(N), mu = dot(d, L), g2 = uG * uG;
    float pR = 0.75 * (1.0 + mu * mu), pM = (1.0 - g2) / pow(1.0 + g2 - 2.0 * uG * mu, 1.5);
    vec2 od = vec2(0.0); vec3 sum = vec3(0.0);
    for (int i = 0; i < N; i++) {
      vec3 p = o + d * (t0 + dt * (float(i) + 0.5));
      vec2 rho = density(p) * dt;
      od += rho * 0.5;
      sum += (uRay * rho.x * pR + uMie * rho.y * pM) * extinction(od) * sunTransmittance(p, L);
      od += rho * 0.5;
    }
    trans = extinction(od);
    return sum * SUN_RADIANCE * 0.25;
  }`;

function makeAtmosphere(name, R) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R * ATMOSPHERES[name].top * 1.002, 96, 64), new THREE.ShaderMaterial({
    uniforms: { ...atmosphereUniforms(name, R), uSun: SUN },
    vertexShader: `
      varying vec3 vP, vC;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vC = modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    defines: { SCATTER_STEPS: 9 },
    fragmentShader: SUN_GLSL + SCATTER_GLSL + `
      varying vec3 vP, vC;
      void main() {
        vec3 o = cameraPosition - vC, d = normalize(vP - cameraPosition);
        vec2 shell = raySphere(o, d, uAtm.y);
        if (shell.y <= 0.0) discard;
        vec3 trans, c = inscatter(o, d, max(shell.x, 0.0), shell.y, sunDir(vC), trans);
        gl_FragColor = vec4(c, dot(trans, vec3(0.333)));
      }`,
    side: THREE.BackSide, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
  }));
  mesh.renderOrder = -10;
  return mesh;
}
