const { spawn } = require('child_process');
const path = require('path');
const puppeteer = require('puppeteer');

const FPS = 10;
const VIEWPORT = { width: 1440, height: 810, deviceScaleFactor: 1 };

// Per-frame palettes avoid banding; gifsicle --lossy above 15 streaks the night sky.
function gifWriter(file, width, fps = FPS) {
  const filter = `scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=single:max_colors=128[p];[b][p]paletteuse=new=1:dither=none`;
  const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-', '-filter_complex', filter, '-loop', '0', file],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  const finished = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
  });
  finished.catch(() => {});
  return {
    add: (png) => new Promise((resolve, reject) => ffmpeg.stdin.write(png, (err) => (err ? reject(err) : resolve()))),
    finish: () => { ffmpeg.stdin.end(); return finished; },
  };
}

// Virtual time keeps GIF frames evenly spaced however long a screenshot takes.
async function openDashboard(browser, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('orbit.hinted', '1');
    let now = 0;
    const queue = [];
    window.requestAnimationFrame = (cb) => queue.push(cb);
    performance.now = () => now;
    window.__tick = (ms) => { now += ms; for (const cb of queue.splice(0)) cb(now); };
  });
  await page.goto(`file://${path.resolve(__dirname, 'solar_system.html')}`, { timeout: 120000 });
  await page.waitForNetworkIdle({ idleTime: 1000, timeout: 60000 });
  await page.evaluate(() => {
    quality.auto = false;
    quality.ratio = 1.5;
    onResize();
  });
  return page;
}

async function capture(file, width, script, { viewport = VIEWPORT, fps = FPS, transparent = false } = {}) {
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist'], protocolTimeout: 120000 });
  try {
    const page = await openDashboard(browser, viewport), gif = gifWriter(path.join(__dirname, file), width, fps);
    const pump = (ms) => page.evaluate((total) => { for (let t = 0; t < total; t += 50) __tick(50); }, ms);   // animate() clamps dt at 50 ms
    const shoot = async () => gif.add(await page.screenshot({ type: 'png', omitBackground: transparent }));
    const film = async (ms) => {
      for (let t = 0; t < ms; t += 1000 / fps) {
        await pump(1000 / fps);
        await shoot();
      }
    };
    await script({ page, pump, film, shoot });
    await gif.finish();
    console.log(`Saved ${file}`);
  } finally {
    await browser.close();
  }
}

module.exports = { capture, gifWriter };
