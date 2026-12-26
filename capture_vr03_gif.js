const puppeteer = require('puppeteer');
const GifEncoder = require('gif-encoder-2');
const Jimp = require('jimp');
const fs = require('fs');
const path = require('path');

const WIDTH = 512;
const HEIGHT = 320;

async function main() {
  console.log('Launching browser...');
  const browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 360, height: 240, deviceScaleFactor: 2 });

  const htmlPath = path.resolve(__dirname, 'vr03_orbit_capture.html');
  await page.goto(`file://${htmlPath}`);
  await new Promise(r => setTimeout(r, 300));

  const card = await page.$('#c');

  const FRAMES = await page.evaluate(() => window.FRAME_COUNT);
  const FRAME_DELAY = await page.evaluate(() => window.FRAME_DELAY_MS);

  const frames = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  for (let i = 0; i < FRAMES; i++) {
    await page.evaluate(idx => window.renderFrame(idx), i);
    frames.push(await card.screenshot({ type: 'png' }));
    process.stdout.write(`\r  orbit: frame ${i + 1}/${FRAMES}   `);
    await sleep(20);
  }
  console.log();

  await browser.close();

  console.log('Encoding GIF...');
  const gif = new GifEncoder(WIDTH, HEIGHT, 'neuquant', true);
  gif.setDelay(FRAME_DELAY);
  gif.setRepeat(0);
  gif.start();

  for (const buf of frames) {
    const img = await Jimp.read(buf);
    img.resize(WIDTH, HEIGHT, Jimp.RESIZE_BICUBIC);
    gif.addFrame(img.bitmap.data);
  }

  gif.finish();

  const outPath = path.join(__dirname, 'vr03-orbit.gif');
  const data = gif.out.getData();
  fs.writeFileSync(outPath, data);

  const kb = (data.length / 1024).toFixed(0);
  console.log(`Done! Saved vr03-orbit.gif (${kb} KB)`);
  console.log('Optimize with: gifsicle -O3 --lossy=60 -o vr03-orbit.gif vr03-orbit.gif');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
