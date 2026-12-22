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
async function open(viewport, more = {}) {
  const page = await browser.newPage({ viewport, ...more });
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/fonts.googleapis.com/**', r => r.abort());
  await page.goto(`http://localhost:${server.address().port}/`);
  return page;
}
const settle = (page, t) => page.waitForFunction(t => Number(document.body.dataset.time) > t, t, { timeout: 40000 });
const num = (page, id) => page.locator('#' + id).textContent().then(Number);

// Free drive: accelerate, steer, then run into the wall 70 m ahead.
async function driveTest() {
  const page = await open({ width: 1000, height: 660 });
  await settle(page, 0.3);
  assert.equal(await page.locator('#parts').textContent(), 'All parts attached.');
  assert.ok(await num(page, 'v') < 2, 'free drive starts at rest');
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 25, null, { timeout: 40000 });
  await page.keyboard.down('a'); await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/drive.png` });
  await page.keyboard.up('a');
  await page.keyboard.down('Space'); await page.keyboard.up('w');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) < 3, null, { timeout: 40000 });
  await page.keyboard.up('Space');
  await page.keyboard.press('r'); // back to the start, then straight into the wall
  await page.waitForFunction(() => document.body.dataset.run === 'drive-2');
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(document.getElementById('dent').textContent) > 15, null, { timeout: 60000 });
  await page.waitForTimeout(500); await page.keyboard.up('w');
  await page.screenshot({ path: `${out}/drive-crash.png` });
  console.log('drive: hit the wall, dent', await num(page, 'dent'), 'cm, engine', await page.locator('#engine').textContent());
  await page.keyboard.press('c'); await page.waitForTimeout(200); await page.keyboard.press('c'); // chase, hood, free
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/drive-damage.png` });
  await page.keyboard.press('r'); await page.waitForTimeout(700); await page.keyboard.press('c');
  await page.keyboard.press('c'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/hood.png` });
  await page.keyboard.press('c'); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/car.png` });
  await page.close();
}
// Three pages at a time: without a graphics card every page is drawn by the processor.
const crashTest = async ([key, id, t]) => {
  const page = await open({ width: 1000, height: 660 });
  await page.waitForFunction(() => document.body.dataset.time);
  if (key) await page.keyboard.press(key); else await page.click(`[data-v=${id}]`);
  await page.waitForFunction(run => document.body.dataset.run === run, `${id}-2`); // run 1 is the automatic first crash
  await settle(page, t);
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${id}.png` });
  assert.ok(await num(page, 'dent') > 10, `${id}: dent shown`);
  assert.ok(await num(page, 'g') > 5, `${id}: force shown`);
  if (id !== 'rearend') assert.match(await page.locator('#parts').textContent(), /Came off|Hanging loose/, `${id}: damaged parts listed`); // that hit only dents
  const two = ['headon', 'rearend', 'tbone'].includes(id);
  assert.equal(await page.locator('#otherCar').isVisible(), two, `${id}: the other car is reported only when there is one`);
  if (two) assert.match(await page.locator('#otherCar').textContent(), /Blue car: dent [1-9]/, `${id}: the other car is dented`);
  if (id === 'wall') { await page.keyboard.press('b'); await page.keyboard.press('b'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/beams.png` }); }
  console.log(id, 'dent', await num(page, 'dent'), 'cm, peak', await num(page, 'g'), 'g');
  await page.close();
};
const jobs = [driveTest, ...[['1', 'wall', 0.55], ['2', 'offset', 0.6], ['3', 'overlap', 0.9], ['4', 'pole', 0.8], ['5', 'angled', 0.7], ['6', 'side', 0.8], ['7', 'rear', 0.6], ['8', 'headon', 0.7], ['9', 'rearend', 0.7], ['', 'tbone', 0.7]].map(c => () => crashTest(c))];
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
const phone = await open({ width: 390, height: 800 }, { hasTouch: true, isMobile: true });
await settle(phone, 0.3);
const gas = await phone.locator('[data-k=gas]').boundingBox();
const touch = await phone.context().newCDPSession(phone);
await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x + 30, y: gas.y + 30 }] });
await phone.waitForFunction(() => Number(document.getElementById('v').textContent) > 8, null, { timeout: 30000 });
await phone.screenshot({ path: `${out}/phone.png` });
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on a phone');
assert.deepEqual(errors, []);
await browser.close(); server.close();
console.log('browser test passed');
