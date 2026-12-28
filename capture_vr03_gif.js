const path = require('path');
const puppeteer = require('puppeteer');
const { gifWriter } = require('./capture_encode');

(async () => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 360, height: 240, deviceScaleFactor: 2 });
    await page.goto(`file://${path.resolve(__dirname, 'vr03_orbit_capture.html')}`);
    const card = await page.$('#c'), { frames, fps } = await page.evaluate(() => ({ frames: FRAME_COUNT, fps: GIF_FPS }));
    const gif = gifWriter(path.resolve(__dirname, process.argv[2] || 'vr03-orbit.gif'), 512, fps);
    for (let i = 0; i < frames; i++) {
      await page.evaluate((k) => renderFrame(k), i);
      await gif.add(await card.screenshot({ type: 'png' }));
    }
    await gif.finish();
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
