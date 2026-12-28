const { capture } = require('./capture_encode');

const SPEED = 1.5;

// highlights: [phase, from, to] in phase progress. Mars skips its ascent, which repeats the Moon's hot staging.
const MISSIONS = [
  { view: 'moon', holdMs: 400, highlights: [[0, 0.26, 0.50], [2, 0.48, 0.72], [3, 0.08, 0.38], [4, 0.60, 0.82], [5, 0.44, 0.49], [5, 0.84, 0.93]] },
  { view: 'mars', holdMs: 1000, highlights: [[3, 0.05, 0.34], [5, 0.42, 0.54], [7, 0.48, 0.70], [8, 0.24, 0.28], [8, 0.47, 0.52], [8, 0.88, 1]] },
];

capture('missions.gif', 720, async ({ page, pump, film }) => {
  const reached = (phase, p) => page.evaluate((i, x) => {
    const { seq, done } = manager.view.director;
    return done || seq.idx > i || (seq.idx === i && seq.p >= x);
  }, phase, p);

  for (const { view, holdMs, highlights } of MISSIONS) {
    await page.evaluate((v, speed) => {
      document.querySelector(`.tab[data-view="${v}"]`).click();
      const slider = document.getElementById('speed');
      slider.value = speed;
      slider.dispatchEvent(new Event('input'));
    }, view, SPEED);
    await pump(900);
    await page.evaluate(() => manager.view.director.start());

    for (const [phase, from, to] of highlights) {
      while (!(await reached(phase, from))) await pump(50);
      await new Promise((resolve) => setTimeout(resolve, 600));   // CSS transitions run on real time
      while (!(await reached(phase, to))) await film(100);
    }
    await film(holdMs);
  }
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
