const { capture } = require('./capture_encode');

capture('dashboard.gif', 900, async ({ page, pump, film }) => {
  await pump(2000);
  await film(2000);
  for (const body of ['Saturn', 'Earth']) {
    await page.evaluate((name) => views.solar.focusByName(name), body);
    await film(3000);
  }
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
