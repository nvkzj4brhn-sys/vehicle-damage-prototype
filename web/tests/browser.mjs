// Opens the built page, runs every crash test, checks the readouts and takes screenshots.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.env.SHOTS ?? 'build/shots';
mkdirSync(out, { recursive: true });
const html = readFileSync(new URL('../../dist/index.html', import.meta.url));
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
const browser = await chromium.launch();
const errors = [];
async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/fonts.googleapis.com/**', r => r.abort());
  await page.goto(`http://localhost:${server.address().port}/`);
  return page;
}
const settle = (page, t) => page.waitForFunction(t => Number(document.body.dataset.time) > t, t, { timeout: 40000 });
const num = (page, id) => page.locator('#' + id).textContent().then(Number);

await Promise.all([['1', 'wall', 0.55], ['2', 'offset', 0.6], ['3', 'pole', 0.7], ['4', 'angled', 0.6], ['5', 'side', 0.8]].map(async ([key, id, t]) => {
  const page = await open({ width: 1200, height: 800 });
  await page.waitForFunction(() => document.body.dataset.time);
  await page.keyboard.press(key);
  await page.waitForFunction(run => document.body.dataset.run === run, `${id}-2`); // run 1 is the automatic first crash
  await settle(page, t);
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${id}.png` });
  assert.ok(await num(page, 'dent') > 10, `${id}: dent shown`);
  assert.ok(await num(page, 'g') > 5, `${id}: force shown`);
  if (id === 'wall') { await page.keyboard.press('b'); await page.keyboard.press('b'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/beams.png` }); }
  console.log(id, 'dent', await num(page, 'dent'), 'cm, peak', await num(page, 'g'), 'g');
  await page.close();
}));
const phone = await open({ width: 390, height: 800 });
await settle(phone, 0.05);
await phone.screenshot({ path: `${out}/phone.png` });
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on a phone');
assert.deepEqual(errors, []);
await browser.close(); server.close();
console.log('browser test passed');
