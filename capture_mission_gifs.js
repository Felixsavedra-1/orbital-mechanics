const { capture } = require('./capture_encode');

const SPEED = 1.5;
const HOLD_MS = 1500;

// [phase, from, to] in phase progress
const HIGHLIGHTS = {
  moon: [[0, 0.26, 0.50], [2, 0.48, 0.72], [3, 0.08, 0.38], [4, 0.60, 0.82], [5, 0.44, 0.54], [5, 0.84, 1]],
  mars: [[0, 0.24, 0.50], [3, 0.05, 0.34], [5, 0.42, 0.54], [7, 0.48, 0.70], [8, 0.24, 0.30], [8, 0.47, 0.54], [8, 0.88, 1]],
};

const record = (view) => capture(`${view}-mission.gif`, 720, async ({ page, pump, film }) => {
  await page.evaluate((v, speed) => {
    document.querySelector(`.tab[data-view="${v}"]`).click();
    const slider = document.getElementById('speed');
    slider.value = speed;
    slider.dispatchEvent(new Event('input'));
  }, view, SPEED);
  await pump(900);
  await page.evaluate(() => manager.view.director.start());

  const reached = (phase, p) => page.evaluate((i, x) => {
    const { seq, done } = manager.view.director;
    return done || seq.idx > i || (seq.idx === i && seq.p >= x);
  }, phase, p);
  for (const [phase, from, to] of HIGHLIGHTS[view]) {
    while (!(await reached(phase, from))) await pump(50);
    await new Promise((resolve) => setTimeout(resolve, 600));   // CSS transitions run on real time
    while (!(await reached(phase, to))) await film(100);
  }
  await film(HOLD_MS);
});

(async () => {
  for (const view of process.argv.length > 2 ? process.argv.slice(2) : ['moon', 'mars']) await record(view);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
