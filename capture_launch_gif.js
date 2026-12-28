const { capture } = require('./capture_encode');

const FPS = 15;
const FRAMES = 6 * FPS;

const DARK = { page: [13, 17, 23], outline: 0, tint: [0, 0, 0], hullGain: 1 };
// White glare and a white-hot core vanish on a white page, so the hull is dimmed and the exhaust tinted blue.
const LIGHT = { page: [255, 255, 255], outline: 255, tint: [200, 125, 0], hullGain: 0.84 };

const record = (file, theme) => capture(file, 160, async ({ page, shoot }) => {
  await page.addStyleTag({ content: 'html, body { background: none !important; } body > :not(#cutout) { display: none !important; }' });
  await page.evaluate((theme) => {
    quality.ratio = 2;
    onResize();
    for (const o of scene.children) if (!o.isLight) o.visible = false;

    const ship = makeStarship();
    const rim = new THREE.DirectionalLight(0x9db8e8, 2.5), fill = new THREE.DirectionalLight(0xffffff, 0.5);
    rim.position.set(-8, 3, -3);
    fill.position.set(-4, 2, 10);
    scene.add(ship, rim, fill);

    SUN.value.set(0.62, 0.3, 0.72, 0).normalize();
    aimSun(ship.position, 7);
    ENV.uPlanet.value.set(-14, -16, 4, 16);
    ENV.uGround.value.setRGB(0.18, 0.24, 0.34);
    camera.position.set(0, 0.8, 12.2);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0.28, 0);
    camera.near = 1;
    camera.far = 100;
    camera.updateProjectionMatrix();

    const cutout = document.createElement('canvas'), ctx = cutout.getContext('2d', { willReadFrequently: true });
    const w = cutout.width = renderer.domElement.width, h = cutout.height = renderer.domElement.height;
    cutout.id = 'cutout';
    cutout.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
    document.body.append(cutout);

    const solid = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const grab = () => { ctx.drawImage(renderer.domElement, 0, 0); return ctx.getImageData(0, 0, w, h); };
    const ring = Array.from({ length: 16 }, (_, i) => Math.round(5 * Math.sin(i * Math.PI / 8)) * w + Math.round(5 * Math.cos(i * Math.PI / 8)));
    const engines = Math.round(0.725 * h);

    // GIF pixels are fully solid or fully clear, so soft edges are blended into the page color first.
    const cutOut = () => {
      const image = grab(), px = image.data;
      ship.userData.plume.visible = false;
      scene.overrideMaterial = solid;
      renderer.autoClear = true;
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      const hull = grab().data;
      for (let n = 0; n < w * h; n++) {
        const i = 4 * n, y = Math.floor(n / w), isHull = hull[i] > 127, exhaust = y >= engines && !isHull;
        const glow = Math.max(px[i], px[i + 1], px[i + 2]) / 255, fade = smooth01((h - y) / (0.24 * h)) * smooth01((glow - 0.15) / 0.3);
        const outlined = !isHull && !exhaust && ring.some((d) => hull[4 * (n + d)] > 127);
        for (let c = 0; c < 3; c++) {
          if (isHull) px[i + c] *= theme.hullGain;
          if (outlined) px[i + c] = theme.outline;
          if (!exhaust) continue;
          const lit = Math.min(px[i + c] + (1 - glow) * theme.page[c], 255 - glow * theme.tint[c] * (1 - 0.45 * px[i] / 255));
          px[i + c] = theme.page[c] + (lit - theme.page[c]) * fade;
        }
        px[i + 3] = isHull || outlined || (exhaust && glow * fade > 0.06) ? 255 : 0;
      }
      ctx.putImageData(image, 0, 0);
    };

    // Every motion completes whole cycles over x = 0..1, so the loop has no seam.
    window.pose = (x) => {
      const cycles = (n) => Math.sin(2 * Math.PI * n * x);
      ship.rotation.y = 2 * Math.PI * x;
      ship.position.set(0.012 * cycles(23), 0.012 * cycles(31), 0);
      ship.userData.throttle(0.8, 1);
      for (const { material } of ship.userData.plume.children) material.uniforms.uTime.value = 2 * Math.PI * x;
      post.render();
      cutOut();
    };
  }, theme);
  for (let i = 0; i < FRAMES; i++) {
    await page.evaluate((x) => pose(x), i / FRAMES);
    await shoot();
  }
}, { viewport: { width: 160, height: 400, deviceScaleFactor: 1 }, fps: FPS, transparent: true });

Promise.all([record('launch.gif', DARK), record('launch-light.gif', LIGHT)]).catch((err) => {
  console.error(err);
  process.exit(1);
});
