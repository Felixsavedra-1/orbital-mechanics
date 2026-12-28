'use strict';

// Bloom: Jimenez, SIGGRAPH 2014.
const POST_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLOOM_MIPS = 5;

const post = (() => {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene(), quadCam = new THREE.Camera();
  quadScene.add(quad);

  const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
    uniforms, vertexShader: POST_VERT, fragmentShader, depthTest: false, depthWrite: false, ...extra,
  });
  const down = pass(`
    uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
    vec3 tap(float x, float y) { return min(texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb, vec3(40.0)); }
    float karis(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uFirst); }
    void main() {
      vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0), d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0),
           g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0),
           j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
      vec3 box[5];
      box[0] = (j + k + l + m) * 0.25; box[1] = (a + b + d + e) * 0.25; box[2] = (b + c + e + f) * 0.25;
      box[3] = (d + e + g + h) * 0.25; box[4] = (e + f + h + i) * 0.25;
      vec3 sum = vec3(0.0); float total = 0.0;
      for (int n = 0; n < 5; n++) { float w = (n == 0 ? 0.5 : 0.125) * karis(box[n]); sum += box[n] * w; total += w; }
      gl_FragColor = vec4(sum / total, 1.0);
    }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  const up = pass(`
    uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
    vec3 tap(float x, float y) { return texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb; }
    void main() {
      vec3 s = tap(0.0, 0.0) * 4.0 + (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0)) * 2.0
             + tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
      gl_FragColor = vec4(s / 16.0, 1.0);
    }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const display = pass(`
    uniform sampler2D tScene, tBloom; uniform float uExposure, uBloom, uSeed; varying vec2 vUv;
    // ACES fitted RRT + ODT (Stephen Hill).
    vec3 aces(vec3 c) {
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
    }
    vec3 srgb(vec3 c) { return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308))); }
    float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom;
      vec2 q = vUv - 0.5;
      c *= uExposure * (1.0 - 0.55 * dot(q, q));
      vec3 o = srgb(aces(c));
      gl_FragColor = vec4(o + (rand(gl_FragCoord.xy) + rand(gl_FragCoord.yx + 7.0) - 1.0) / 255.0, 1.0);
    }`, { tScene: { value: null }, tBloom: { value: null }, uExposure: { value: 1 }, uBloom: { value: 0.035 }, uSeed: { value: 0 } });

  const HDR = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const main = new THREE.WebGLMultisampleRenderTarget(4, 4, { ...HDR, stencilBuffer: true });   // stencil selects r128's 24-bit depth path
  const mips = Array.from({ length: BLOOM_MIPS }, () => new THREE.WebGLRenderTarget(4, 4, { ...HDR, depthBuffer: false }));

  const draw = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  };
  return {
    exposure: 1,
    setSize(w, h, ratio) {
      main.setSize(Math.floor(w * ratio), Math.floor(h * ratio));
      mips.forEach((m, i) => m.setSize(Math.max(2, Math.round(w * ratio) >> (i + 2)), Math.max(2, Math.round(h * ratio) >> (i + 2))));
    },
    render() {
      renderer.autoClear = true;
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      renderer.autoClear = false;

      let src = main;
      mips.forEach((mip, i) => {
        down.uniforms.tSrc.value = src.texture;
        down.uniforms.uTexel.value.set((i ? 1 : 2) / src.width, (i ? 1 : 2) / src.height);
        down.uniforms.uFirst.value = i === 0 ? 1 : 0;
        draw(down, mip);
        src = mip;
      });
      for (let i = BLOOM_MIPS - 1; i > 0; i--) {
        up.uniforms.tSrc.value = mips[i].texture;
        up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        draw(up, mips[i - 1]);
      }
      const u = display.uniforms;
      u.tScene.value = main.texture;
      u.tBloom.value = mips[0].texture;
      u.uExposure.value = this.exposure;
      u.uSeed.value = (u.uSeed.value + 0.61803) % 1;
      draw(display, null);
    },
  };
})();
