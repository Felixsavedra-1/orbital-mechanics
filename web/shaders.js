'use strict';

const NOISE_GLSL = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.13; a *= 0.5; } return v; }
`;

// xyz = position (w = 1) or direction (w = 0).
const SUN = { value: new THREE.Vector4(0, 0, 0, 1) };
const SUN_RADIANCE = 2.6;
const SUN_GLSL = `
  uniform vec4 uSun;
  vec3 sunDir(vec3 p) { return uSun.w > 0.5 ? normalize(uSun.xyz - p) : normalize(uSun.xyz); }
  const float SUN_RADIANCE = ${SUN_RADIANCE.toFixed(2)};
`;
