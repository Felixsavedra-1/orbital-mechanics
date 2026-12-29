const { capture } = require('./capture_encode');

const FPS = 15, FRAME = 1000 / FPS;
const VIEWPORT = { width: 1280, height: 720, deviceScaleFactor: 1 };
const FADE = 330;   // ms
const SPEED = 1.5;

// Each tab opens on the full dashboard; body.clean then clears the panels for close-ups.
// CSS transitions run on real time, so they are off; the fade sits under the top bar.
const STYLE = `
  *, *::before, *::after { transition: none !important; animation: none !important; }
  #mission-cta, #toast { display: none !important; }
  .clean :is(#hud, #status, #info-panel, #body-nav, #dock, #mission-bar, .t-src, .t-note) { display: none !important; }
  .clean #telemetry { zoom: 1.2; top: 66px; left: 13px; }
  #fade { position: fixed; inset: 0; background: #000; opacity: 0; z-index: 12; pointer-events: none; }`;

const BODIES = [
  { name: 'Saturn', ms: 1500, shot: { az: 0.75, el: 0.2, dist: 6.2, drift: { az: 0.09, zoom: -0.05 } } },
  { name: 'Earth', ms: 1500, shot: { az: 1.0, el: 0.14, dist: 4.6, drift: { az: 0.09, zoom: -0.05 } } },
];

// shots: [phase, start in phase progress, ms]
const MISSIONS = [
  { view: 'moon', shots: [[0, 0.29, 2000], [2, 0.50, 1200], [3, 0.08, 1000], [4, 0.62, 1000], [5, 0.42, 1000], [5, 0.85, 1900]] },
  { view: 'mars', shots: [[3, 0.06, 2000], [8, 0.24, 1300], [8, 0.47, 1300], [8, 0.89, 2700]] },
];

capture('dashboard.gif', 960, async ({ page, pump, shoot }) => {
  await page.addStyleTag({ content: STYLE });
  await page.evaluate(() => {
    const fade = document.createElement('div');
    fade.id = 'fade';
    document.body.append(fade);
  });
  const film = async (ms, { fadeIn = false, fadeOut = false } = {}) => {
    const frames = Math.round(ms / FRAME), ramp = FADE / FRAME;
    for (let i = 0; i < frames; i++) {
      const light = Math.min(1, fadeIn ? i / ramp : 1, fadeOut ? (frames - 1 - i) / ramp : 1);
      await page.evaluate((a) => { document.getElementById('fade').style.opacity = a; }, 1 - light);
      await pump(FRAME);
      await shoot();
    }
  };

  const clean = (on) => page.evaluate((v) => document.body.classList.toggle('clean', v), on);

  await pump(2000);
  await film(2000);
  await clean(true);
  for (const [i, { name, ms, shot }] of BODIES.entries()) {
    await page.evaluate((body, framing) => {
      views.solar.focusByName(body);
      rig.shoot({ pan: [0, 0], cut: true, ...framing });
    }, name, shot);
    await film(ms, { fadeOut: i === BODIES.length - 1 });
  }

  for (const { view, shots } of MISSIONS) {
    await page.evaluate((v, speed) => {
      document.querySelector(`.tab[data-view="${v}"]`).click();
      const slider = document.getElementById('speed');
      slider.value = speed;
      slider.dispatchEvent(new Event('input'));
      manager.view.director.start();
    }, view, SPEED);
    for (const [i, [phase, from, ms]] of shots.entries()) {
      await page.evaluate((n, x) => {
        const { director } = manager.view, { render } = post;
        post.render = () => {};
        while (!director.done && (director.seq.idx < n || (director.seq.idx === n && director.seq.p < x))) __tick(50);
        post.render = render;
      }, phase, from);
      await clean(i > 0);
      await film(ms, { fadeIn: i === 0, fadeOut: i === shots.length - 1 });
    }
  }
}, { viewport: VIEWPORT, fps: FPS, quality: 84 }).catch((err) => {
  console.error(err);
  process.exit(1);
});
