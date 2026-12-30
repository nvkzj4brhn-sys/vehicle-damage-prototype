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
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] }); // so that two pages here find each other without a network
const errors = [];
/** `look`: the other tests use the classic look (LOOK=new runs them in the new one); undefined leaves it to the page. */
async function open(viewport, more = {}, look = process.env.LOOK ?? 'classic') {
  const page = await browser.newPage({ viewport, ...more });
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(String(e)));
  if (look) await page.addInitScript(l => { try { if (!localStorage.getItem('look')) localStorage.setItem('look', l); } catch { /* not this page */ } }, look);
  await page.addInitScript(() => { // listen to what reaches the loudspeaker
    window.loudest = 0;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to === this.context.destination) {
        window.audio = this.context;
        const ear = new AnalyserNode(this.context, { fftSize: 32768 }), wave = new Float32Array(ear.fftSize);
        connect.call(this, ear);
        setInterval(() => { ear.getFloatTimeDomainData(wave); window.loudest = Math.max(window.loudest, ...wave.map(Math.abs)); }, 100);
      }
      return connect.call(this, to, ...rest);
    };
  });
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
  assert.ok(await page.locator('#menu').isVisible(), 'the menu greets the player');
  await page.screenshot({ path: `${out}/menu.png` });
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 25, null, { timeout: 40000 });
  assert.ok(!await page.locator('#menu').isVisible(), 'driving off closes the menu');
  assert.ok(await page.evaluate(() => window.loudest) > 0.02, 'the engine can be heard');
  await page.keyboard.down('a'); await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/drive.png` });
  await page.keyboard.up('a');
  await page.keyboard.down('Space'); await page.keyboard.up('w');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) < 3, null, { timeout: 40000 });
  await page.keyboard.up('Space'); assert.ok(await page.evaluate(() => Number(document.body.dataset.marks)) > 10, 'the locked tires leave marks');
  await page.keyboard.press('Escape'); // the menu holds the car still, and the sound switch is remembered
  // A slow machine first draws what was already on its way, so wait until the clock has stood still for a second.
  await page.waitForFunction(() => {
    const now = performance.now(), t = document.body.dataset.time;
    if (window.stillAt !== t) { window.stillAt = t; window.stillSince = now; }
    return now - window.stillSince > 1000;
  }, null, { timeout: 15000 });
  const held = await page.evaluate(() => { window.loudest = 0; return document.body.dataset.time; });
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => document.body.dataset.time), held, 'the menu pauses the car');
  assert.ok(await page.evaluate(() => window.loudest) < 0.005, 'a paused car is silent');
  await page.locator('#menu .mute').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('sound')), 'off');
  await page.keyboard.press('m'); await page.keyboard.press('Escape');
  await page.waitForFunction(t => document.body.dataset.time !== t, held);
  // Smooth steering: chosen in the menu, remembered, and the wheel on the screen turns with the key and springs back.
  await page.keyboard.press('Escape'); await page.click('#steeringMenu [data-v=smooth]'); await page.screenshot({ path: `${out}/menu-steering.png` }); await page.keyboard.press('Escape');
  const angle = () => page.evaluate(() => Number(/-?[\d.]+/.exec(document.getElementById('rim').style.transform)?.[0] ?? 0));
  assert.ok(await page.locator('#wheel').isVisible() && await page.evaluate(() => localStorage.getItem('steering')) === 'smooth');
  await page.keyboard.down('a'); await page.waitForFunction(() => /\(-1[01]\d|\(-120/.test(document.getElementById('rim').style.transform), null, { timeout: 15000 });
  await page.screenshot({ path: `${out}/wheel.png` });
  await page.keyboard.up('a'); await page.waitForTimeout(1500); assert.ok(Math.abs(await angle()) < 2, 'the wheel springs back');
  const next = await open({ width: 1000, height: 660 }); // a later visit remembers it
  await next.addInitScript(() => localStorage.setItem('steering', 'smooth')); await next.reload();
  await next.waitForFunction(() => document.body.dataset.time); await next.click('[data-v=drive]');
  await next.keyboard.down('d'); await next.waitForFunction(() => /\(1[01]\d/.test(document.getElementById('rim').style.transform), null, { timeout: 20000 });
  await next.close();
  // Mouse steering: a bigger wheel at the bottom in the middle, turned around its hub, that stays where it is held and springs back when let go.
  await page.keyboard.press('v'); const rim = await page.locator('#wheel').boundingBox(), view = await page.locator('#stage').boundingBox(), hub = [rim.x + rim.width / 2, rim.y + rim.height / 2];
  assert.ok(Math.abs(hub[0] - view.x - view.width / 2) < 3 && rim.width > 180 && rim.y + rim.height < view.y + view.height);
  const turnedTo = deg => page.waitForFunction(d => Math.abs(Number(/-?[\d.]+/.exec(document.getElementById('rim').style.transform)?.[0] ?? 999) - d) < 3, deg, { timeout: 15000 });
  const at = deg => [hub[0] + rim.width * 0.4 * Math.sin(deg / 57.3), hub[1] - rim.width * 0.4 * Math.cos(deg / 57.3)];
  await page.mouse.move(...at(0)); await page.mouse.down(); for (let d = 10; d <= 90; d += 10) await page.mouse.move(...at(-d));
  await turnedTo(-90); await page.waitForTimeout(500); assert.ok(Math.abs(await angle() + 90) < 3, 'a quarter turn to the left, and held'); await page.screenshot({ path: `${out}/mouse.png` });
  for (let d = 80; d >= -250; d -= 10) await page.mouse.move(...at(-d)); await turnedTo(180); // full lock is half a turn
  await page.mouse.up(); await turnedTo(0); // let go, it springs back
  await page.keyboard.down('a'); await turnedTo(-180); await page.keyboard.up('a'); // the keys turn it too
  // The other mouse steering: only left and right count, without a button.
  await page.keyboard.press('v'); const mid = view.x + view.width / 2, high = view.y + view.height * 0.4;
  await page.mouse.move(mid + view.width * 0.4, high); await turnedTo(180); await page.screenshot({ path: `${out}/slide.png` });
  await page.mouse.move(mid + view.width * 0.4, high + 150); await page.waitForTimeout(300); await turnedTo(180); // up and down do nothing
  await page.mouse.move(mid - view.width * 0.2, high); await page.waitForTimeout(1500); const some = await angle(); assert.ok(some < -40 && some > -140, `half way is part of the lock, ${some}`);
  await page.mouse.move(mid, high); await turnedTo(0); await page.keyboard.down('d'); await turnedTo(180); await page.keyboard.up('d'); await turnedTo(0);
  await page.keyboard.press('v'); assert.ok(!await page.locator('#wheel').isVisible(), 'V switches back to direct steering');
  await page.keyboard.press('r'); // back to the start, then straight into the wall
  await page.waitForFunction(() => document.body.dataset.run === 'drive-2');
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(document.getElementById('dent').textContent) > 15, null, { timeout: 60000 });
  await page.waitForTimeout(500); await page.keyboard.up('w');
  await page.screenshot({ path: `${out}/drive-crash.png` });
  console.log('drive: hit the wall, dent', await num(page, 'dent'), 'cm, engine', await page.locator('#engine').textContent());
  const camera = () => page.locator('#cameras [aria-pressed=true]').getAttribute('data-v');
  for (const next of ['seat', 'hood', 'free']) { await page.keyboard.press('c'); await page.waitForTimeout(200); assert.equal(await camera(), next); if (next === 'seat') { await page.waitForTimeout(400); await page.screenshot({ path: `${out}/seat-crashed.png` }); } }
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/drive-damage.png` });
  await page.click('#cameras [data-v=seat]'); await page.locator('#cameras [data-v=seat]').blur(); await page.keyboard.press('r'); await page.waitForTimeout(700);
  assert.equal(await camera(), 'seat', 'still in the seat after a repair');
  await page.keyboard.down('w'); await page.keyboard.down('a'); await page.waitForTimeout(900); await page.screenshot({ path: `${out}/seat.png` }); await page.keyboard.up('w'); await page.keyboard.up('a'); // drives and steers from there
  assert.ok(await num(page, 'v') > 0, 'the car drives');
  await page.mouse.move(400, 300); await page.mouse.down(); await page.mouse.move(700, 320, { steps: 4 }); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/seat-look.png` }); await page.mouse.up(); // a look to the side does not leave the seat
  assert.equal(await camera(), 'seat');
  await page.click('#cameras [data-v=hood]'); await page.locator('#cameras [data-v=hood]').blur(); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/hood.png` });
  await page.waitForFunction(() => /pictures a second/.test(document.querySelector('#pace').textContent)); // the speed check
  await page.click('#test'); // the speed test, and both kinds of graphics
  await page.waitForFunction(() => /One picture takes [\d.]+ ms/.test(document.querySelector('#result').textContent));
  for (const [q, name] of [['full', 'full graphics'], ['simple', 'simple graphics'], ['auto', 'graphics']]) {
    await page.click(`#quality [data-v=${q}]`);
    await page.waitForFunction(n => document.querySelector('#pace').textContent.includes(n), name);
  }
  for (const d of ['basic', 'fine', 'auto']) { // each starts over with the other structure
    const run = await page.evaluate(() => document.body.dataset.run);
    await page.click(`#detail [data-v=${d}]`);
    await page.waitForFunction(r => document.body.dataset.run !== r, run);
    if (d !== 'auto') await page.waitForFunction(n => document.querySelector('#pace').textContent.includes(n), `${d} crash detail`);
  }
  for (const [k, name] of [['nodes', 'car with more nodes'], ['zones', 'car with crumple zones'], ['both', 'more nodes and crumple zones'], ['current', 'crash detail']]) { // the builds to compare: each repeats the run
    const run = await page.evaluate(() => document.body.dataset.run);
    await page.click(`aside .structure [data-v=${k}]`);
    await page.waitForFunction(r => document.body.dataset.run !== r, run);
    await page.waitForFunction(n => document.querySelector('#pace').textContent.includes(n), name);
    if (await page.locator('.structure [data-v][aria-pressed=true]').evaluateAll((l, k) => l.some(b => b.dataset.v !== k), k)) throw new Error('both switches must show the same structure');
  }
  await page.keyboard.press('c'); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/car.png` });
  await page.close();
}
// The nature park: starts, drives, shows its map, and repairs on the nearest road.
// Keys that are let go of while the menu is open or in another test must not stay pressed, and holding one down counts once.
async function keysTest() {
  const page = await open({ width: 700, height: 500 }); await settle(page, 0.3);
  const menu = () => page.evaluate(() => document.getElementById('menu').open), still = async why => { await page.waitForTimeout(300); const t = Number(await page.evaluate(() => document.body.dataset.time)); await settle(page, t + 1); assert.ok(await num(page, 'v') < 3, why); };
  await page.click('[data-v=drive]'); await page.waitForTimeout(300);
  await page.keyboard.down('w'); await page.keyboard.press('Escape'); await page.keyboard.up('w'); await page.waitForTimeout(100); assert.ok(await menu(), 'letting go of a key leaves the menu open');
  await page.keyboard.press('Escape'); await page.keyboard.press('r'); await still('gas let go of in the menu (W)');
  await page.keyboard.down('ArrowUp'); await page.keyboard.press('Escape'); await page.keyboard.up('ArrowUp'); await page.keyboard.press('Escape'); assert.ok(!await menu()); await page.keyboard.press('r'); await still('gas let go of in the menu (arrow)');
  await page.keyboard.down('ArrowUp'); await page.keyboard.press('1'); await page.keyboard.up('ArrowUp'); await page.keyboard.press('0'); await still('gas let go of in another test');
  const run = () => page.evaluate(() => Number(document.body.dataset.run.split('-').at(-1))), before = await run();
  for (let i = 0; i < 12; i++) await page.keyboard.down('r'); await page.keyboard.up('r'); await page.waitForTimeout(500); assert.equal(await run(), before + 1, 'R held down repairs once');
  console.log('keys: none stays pressed'); await page.close();
}
// Crash test dummies: on in crash tests and off while driving, remembered for each map, with their own window; and the new things of the test center.
async function dummiesTest() {
  const page = await open({ width: 1200, height: 820 }), says = () => page.locator('#dummySays').textContent(), again = async act => { const was = await page.evaluate(() => document.body.dataset.run); await act(); await page.waitForFunction(r => document.body.dataset.run !== r, was); };
  await settle(page, 0.2); assert.equal(await page.locator('.crewOn').isChecked(), false); await page.keyboard.press('y'); await page.waitForFunction(() => /No dummies here/.test(document.getElementById('dummySays').textContent));
  await again(() => page.keyboard.press('1')); await page.locator('#auto').uncheck(); assert.equal(await page.locator('.crewOn').isChecked(), true); await settle(page, 0.5);
  assert.match(await says(), /Airbag fired \d+ ms after the hit.*Belt pulled/); assert.equal(await page.locator('#whichDummy option').count(), 2); assert.ok(await page.locator('#dummies tr.over').count() < 8); await page.screenshot({ path: `${out}/dummies.png` });
  await again(() => page.locator('.crewCount').selectOption('5')); await settle(page, 0.1); assert.equal(await page.locator('#whichDummy option').count(), 5);
  await again(() => page.locator('.crewBelts').uncheck()); await again(() => page.locator('.crewBags').uncheck()); await settle(page, 0.5); assert.doesNotMatch(await says(), /Airbag|Belt/); assert.match(await says(), /Over \d+ of 11/);
  assert.equal(await page.locator('.crewSides').isChecked(), false); await again(() => page.locator('.crewSides').check()); assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('dummies')).sides), true);
  await again(() => page.keyboard.press('6')); await page.locator('#whichDummy').selectOption('1'); await settle(page, 0.5); assert.match(await says(), /Side airbags fired \d+ ms after the hit/); await page.screenshot({ path: `${out}/side-airbags.png` });
  await again(() => page.keyboard.press('1')); await again(() => page.locator('.crewSides').uncheck());
  await again(() => page.locator('.crewOn').uncheck()); await page.waitForFunction(() => /No dummies here/.test(document.getElementById('dummySays').textContent));
  await again(() => page.keyboard.press('2')); assert.equal(await page.locator('.crewOn').isChecked(), true, 'another test keeps its own'); await again(() => page.keyboard.press('1')); assert.equal(await page.locator('.crewOn').isChecked(), false);
  await page.keyboard.press('x'); await page.waitForFunction(() => document.body.classList.contains('editing')); await page.click('#clear'); for (const k of ['rail', 'concrete', 'dummy', 'car']) await page.click(`:is(#adds,#highway,#breaks) [data-v=${k}]`);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('setup')).map(i => i.kind)), ['rail', 'concrete', 'dummy', 'car']);
  await page.locator('#setups').selectOption({ label: 'Pedestrian test' }); await again(() => page.click('#crash')); await settle(page, 2.2); assert.equal(await page.locator('#whichDummy option:checked').textContent(), 'Standing'); assert.ok(Number(await page.locator('#dummies tbody tr td').first().textContent()) > 20); await page.screenshot({ path: `${out}/standing.png` });
  await page.keyboard.press('k'); await page.waitForTimeout(700); assert.match(await page.locator('#tapeAt').textContent(), / of /); console.log('dummies: seats, belts, airbags, window and standing one'); await page.close();
}
// Breakdowns: a hit into the wall ahead is told in the panel, repairing clears it, and switched off it stays away.
async function breakdownTest() {
  const page = await open({ width: 1100, height: 760 }); await page.evaluate(() => { localStorage.setItem('handling', 'easy'); }); await page.reload(); await settle(page, 0.3);
  const said = () => page.evaluate(() => (document.getElementById('faults').hidden ? '' : document.getElementById('faultsText').textContent));
  const ram = async () => { await page.keyboard.press('0'); await page.waitForFunction(() => document.body.dataset.run.startsWith('drive-') && +document.body.dataset.time < 1); await page.keyboard.down('w'); await page.waitForFunction(() => +document.getElementById('v').textContent > 70); await page.keyboard.up('w'); await page.waitForFunction(() => +document.getElementById('dent').textContent > 5); await settle(page, 5); };
  await ram(); assert.match(await said(), /[Rr]adiator leaks/); assert.match(await page.locator('#faultsDegrees').textContent(), /\d+ °C/); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/breakdown.png` });
  await page.click('#faultsFix'); await page.waitForFunction(() => document.getElementById('faults').hidden); await page.waitForTimeout(500); assert.equal(await said(), '');
  await page.locator('aside .breakdowns').uncheck(); await ram(); assert.equal(await said(), ''); await page.close();
}

// The bumps and rocks: a start there, driving onto them, Repair goes back to the same place, and the wall is where it was.
async function yardTest() {
  const page = await open({ width: 1100, height: 760 }); await page.keyboard.press('0'); await settle(page, 0.3);
  const again = () => page.waitForFunction(() => +document.body.dataset.time < 0.5);
  for (const [spot, seconds] of [['bumps', 9], ['rocks', 9], ['creek', 9]]) {
    await page.selectOption('[data-pick=spot]', spot); await again(); await page.keyboard.down('w'); await page.waitForFunction(() => +document.getElementById('v').textContent > 9); await page.keyboard.up('w');
    for (let i = 0; i < 200 && await page.evaluate(() => +document.body.dataset.time) < seconds; i++) { const slow = await num(page, 'v') < 10; await page.keyboard[slow ? 'down' : 'up']('w'); await page.waitForTimeout(60); }
    await page.keyboard.up('w'); await page.screenshot({ path: `${out}/yard-${spot}.png` }); assert.ok(await num(page, 'dent') < 8, `${spot}: ${await num(page, 'dent')} cm, ${await page.evaluate(() => [document.body.dataset.time, document.getElementById('v').textContent].join(' s, '))} km/h`);
    await page.keyboard.press('r'); await again(); assert.equal(await page.locator('[data-pick=spot]').inputValue(), spot);
  }
  await page.selectOption('[data-pick=spot]', 'start'); await again(); await page.keyboard.down('w'); await page.waitForFunction(() => +document.getElementById('dent').textContent > 5); await page.keyboard.up('w'); await page.close();
}

// The replay: starts before the hit, plays, stops, steps, jumps, and the run goes on afterwards.
async function replayTest() {
  const page = await open({ width: 1100, height: 760 }); await settle(page, 0.3);
  const at = () => page.evaluate(() => Number(document.body.dataset.replay)), on = () => page.evaluate(() => document.body.classList.contains('replaying')), dent = () => num(page, 'dent');
  await page.keyboard.press('1'); await page.waitForFunction(() => document.body.dataset.run.startsWith('wall-')); await page.click('#impactOn'); await settle(page, 0.6); const full = await dent(); const hardest = await page.locator('#impact td').nth(6).textContent().then(Number); assert.ok(hardest > 200, `front ${hardest} kN`); assert.ok(full > 20);
  await page.click('#replay'); assert.ok(await on()); await page.waitForTimeout(500); assert.equal(await page.locator('#track i').count(), 1, 'the hit is marked');
  await page.click('#tapePlay'); const a = await at(); assert.ok(a > 0); await page.waitForTimeout(400); assert.equal(await at(), a, 'stands still'); assert.match(await page.locator('#tapePlay').textContent(), /Play/);
  await page.locator('#tapeSlide').evaluate(e => { e.value = '0'; e.dispatchEvent(new Event('input')); }); await page.waitForTimeout(300); assert.equal(await dent(), 0, 'whole again at the start'); assert.match(await page.locator('#impactWhen').textContent(), /No hit/); await page.screenshot({ path: `${out}/replay-start.png` });
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200); assert.ok(await at() > 0 && await at() < 0.05, 'a small step');
  await page.selectOption('#tapeSpeed', '0.002'); await page.keyboard.press('Space'); await page.waitForTimeout(200); const slow = await at(); await page.waitForTimeout(1000); const moved = await at() - slow; assert.ok(moved > 0.0005 && moved < 0.01, `1/500: ${moved}`);
  await page.keyboard.press('z'); await page.keyboard.down('w'); await page.waitForTimeout(400); await page.keyboard.up('w'); assert.equal(await page.evaluate(() => document.body.dataset.flying), 'true'); await page.screenshot({ path: `${out}/replay-fly.png` }); await page.keyboard.press('z');
  await page.keyboard.press('End'); await page.waitForTimeout(400); assert.equal(await dent(), full, 'the whole crash at the end'); await page.screenshot({ path: `${out}/replay-end.png` });
  await page.keyboard.press('Escape'); assert.ok(!await on() && !await page.evaluate(() => document.getElementById('menu').open)); const t = Number(await page.evaluate(() => document.body.dataset.time)); await settle(page, t + 0.2);
  // Very slow motion of the crash itself, not of a recording.
  await page.keyboard.press('r'); await settle(page, 0.02); await page.click('#rates [data-v="0.002"]'); await page.waitForTimeout(700); const s = Number(await page.evaluate(() => document.body.dataset.time)); await page.waitForTimeout(2000); const run = Number(await page.evaluate(() => document.body.dataset.time)) - s; assert.ok(run > 0.001 && run < 0.012, `1/500 live: ${run}`);
  await page.click('#rates [data-v="1"]'); await settle(page, 0.5);
  // In the park, with traffic around.
  await page.keyboard.press('n'); await page.waitForFunction(() => document.body.dataset.run.startsWith('park-') && Number(document.body.dataset.time) > 0.3); await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 20); await page.keyboard.up('w'); const v = await num(page, 'v');
  await page.keyboard.press('k'); assert.ok(await on()); await page.keyboard.press('Home'); await page.waitForTimeout(400); assert.ok(await num(page, 'v') < v / 2); await page.keyboard.press('c'); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/replay-park.png` });
  await page.keyboard.press('r'); assert.ok(!await on(), 'a repair ends the replay'); await settle(page, 0.3);
  console.log('replay: plays, stops, steps, and the run goes on'); await page.close();
}
// Realistic driving: another car, the forces, manual gears, slippery ground; all but the ground is remembered.
async function realTest() {
  const page = await open({ width: 1280, height: 800 });
  await settle(page, 0.3);
  assert.equal(await page.locator('#handlingMenu [aria-pressed=true]').textContent().then(t => t.slice(0, 9)), 'Realistic');
  await page.click('#vehicleMenu [data-v=suv]'); await page.click('#menuClose');
  await page.selectOption('[data-pick=gears]', 'manual'); await page.keyboard.press('f');
  assert.ok(await page.locator('#forces').isVisible()); assert.equal(await page.locator('#forcesTitle').textContent(), 'Driving forces');
  await page.keyboard.press('i'); assert.ok(await page.locator('#impact').isVisible() && await page.locator('#forces').isVisible(), 'both windows at once'); assert.match(await page.locator('#impactWhen').textContent(), /No hit/); await page.keyboard.press('i'); assert.ok(!await page.locator('#impact').isVisible());
  await page.waitForFunction(() => Number(document.querySelector('#forces td').textContent) > 4.5, null, { timeout: 20000 }); // a heavy car
  await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 20, null, { timeout: 40000 });
  await page.keyboard.press('e'); await page.waitForFunction(() => document.getElementById('gear').textContent === '2', null, { timeout: 20000 });
  await page.screenshot({ path: `${out}/forces.png` }); await page.keyboard.up('w');
  await page.selectOption('[data-pick=ground]', '8'); const clock = () => page.evaluate(() => [Number(document.body.dataset.time), Number(document.getElementById('v').textContent)]);
  await page.keyboard.down('s'); await page.waitForTimeout(200); const [t0, v0] = await clock(); await page.waitForTimeout(700); const [t1, v1] = await clock(); // by the car's own clock: a busy machine waits longer than asked
  assert.ok(v0 - v1 < (t1 - t0) * 0.3 * 9.81 * 3.6 + 2, `ice: the brakes hardly work, ${v0} to ${v1} km/h in ${(t1 - t0).toFixed(1)} s`); await page.screenshot({ path: `${out}/ice.png` }); await page.keyboard.up('s');
  await page.selectOption('[data-pick=ground]', '0'); await page.locator('[data-pick=ground]').blur(); await page.keyboard.press('r');
  await page.locator('section.brakes input').fill('150'); assert.equal(await page.locator('dialog .brakes output').textContent(), '150%'); assert.equal(await page.evaluate(() => localStorage.getItem('brakes')), '150');
  await page.locator('section.brakes input').fill('100'); assert.equal(await page.locator('section.brakes output').textContent(), '100%, standard');
  await page.keyboard.press('g'); await page.click('#driven [data-v=rwd]'); await page.locator('#lock').fill('50');
  assert.equal(await page.locator('#lockOut').textContent(), '50°'); assert.ok(!await page.locator('#sharing').isVisible());
  await page.keyboard.down('a'); await page.keyboard.down('w'); await page.waitForFunction(() => parseInt(document.getElementById('turned').textContent) > 42, null, { timeout: 20000 });
  await page.keyboard.press(' '); assert.ok(await page.locator('#tune').isVisible(), 'the handbrake leaves the window open');
  await page.screenshot({ path: `${out}/tune.png` }); await page.keyboard.up('a'); await page.keyboard.up('w'); await page.click('#driven [data-v=awd]'); assert.ok(await page.locator('#sharing').isVisible());
  await page.keyboard.press('Escape'); assert.ok(!await page.locator('#tune').isVisible());
  await page.reload(); await settle(page, 0.3);
  await page.click('#menu .tuneOpen'); assert.equal(await page.locator('#lockOut').textContent(), '50°'); await page.click('#tuneReset'); assert.ok(await page.locator('#tuneReset').isDisabled()); await page.click('#tuneClose'); await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-pick=vehicle]').inputValue(), 'suv'); assert.equal(await page.locator('[data-pick=ground]').inputValue(), '0');
  await page.click('#handlingMenu [data-v=easy]'); assert.ok(await page.locator('#vehicleMenu').isVisible(), 'easy handling has every vehicle too');
  await page.close();
}
// Every kind of vehicle: changed while the page runs, one against another, and remembered.
async function vehicleTest() {
  const page = await open({ width: 1000, height: 660 });
  await settle(page, 0.3);
  await page.click('#menuClose');
  const run = () => page.evaluate(() => document.body.dataset.run), fresh = was => page.waitForFunction(r => document.body.dataset.run !== r, was);
  for (const id of ['sports', 'hatch', 'rally', 'limo', 'suv', 'pickup', 'buggy', 'proto', 'bus', 'firetruck', 'truck']) {
    const was = await run(); await page.locator('[data-pick=vehicle]').selectOption(id); await fresh(was); await settle(page, 0.2);
    await page.screenshot({ path: `${out}/vehicle-${id}.png` });
  }
  let was = await run(); await page.locator('[data-pick=vehicle]').blur(); await page.keyboard.press('9'); await fresh(was);
  for (const id of ['suv', 'sedan']) { was = await run(); await page.locator('[data-pick=other]').selectOption(id); await fresh(was); } await settle(page, 0.8); await page.keyboard.press('p'); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/vehicle-truck-sedan.png` });
  assert.match(await page.locator('#otherCar').textContent(), /^Dent [1-9]/, 'the sedan is dented by the truck');
  await page.keyboard.press('b'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/vehicle-truck-beams.png` });
  await page.reload(); await settle(page, 0.1); assert.equal(await page.locator('[data-pick=vehicle]').inputValue(), 'truck');
  await page.keyboard.press('x'); await page.selectOption('#setups', { label: 'Every kind of car' }); assert.equal(await page.locator('#items button').count(), 4); was = await run(); await page.click('#crash'); await fresh(was); await settle(page, 1.5);
  await page.keyboard.press('p'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/vehicle-all.png` }); assert.equal(await page.locator('#results tbody tr').count(), 4);
  console.log('vehicles: every kind drives and crashes');
  await page.close();
}
// Along the street to the marks: gas, then the brake as late as the speed asks for, and back again when it was too late.
const straight = page => async done => page.evaluate(done => new Promise((yes, no) => { const down = new Set(), key = (k, on) => { if (down.has(k) === on) return; if (on) down.add(k); else down.delete(k); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, code: k === ' ' ? 'Space' : `Key${k.toUpperCase()}`, bubbles: true })); }, began = performance.now(), t = setInterval(() => {
  const v = Number(document.getElementById('v').textContent) / 3.6, far = Number(document.body.dataset.far), end = document.body.dataset.job.includes(done); if (end || performance.now() - began > 110000) { clearInterval(t); for (const k of ['w', 's', ' ']) key(k, false); return end ? yes() : no(new Error(`not there: ${document.body.dataset.job} ${far} m`)); }
  const on = Number(document.body.dataset.ahead), there = Math.abs(on) < 4.5, back = on < -4.5, most = there ? 0 : back ? 1.5 : Math.min(13, Math.sqrt(3.5 * (on - 3.5)));
  key('w', !there && !back && v < most - 0.6); key('s', back ? v < most : v > most + (on > 60 ? 4 : 0.8) && v > 4); key(' ', there && v < 4.5); // slow pictures bring the speed late: S held to a stop would drive backwards
  }, 40); }), done);
// The jobs in the city: a taxi ride from the call to the stars, then the others, and all the ways to stop working.
async function jobsTest() {
  const page = await open({ width: 1000, height: 640 }), root = page.url(), says = id => page.locator(id).innerText(), title = () => says('#jobTitle'), run = () => page.evaluate(() => document.body.dataset.run), on = (id, t = 0.4) => page.waitForFunction(([id, t]) => document.body.dataset.run.startsWith(id + '-') && Number(document.body.dataset.time) > t, [id, t], { timeout: 90000 });
  await page.evaluate(() => { localStorage.setItem('vehicle', 'sedan'); localStorage.setItem('traffic', '0'); }); await page.goto(`${root}#at=-600,-6.4,0&seed=68`); await page.reload(); await page.waitForFunction(() => document.body.dataset.time);
  assert.equal(await page.locator('.jobs').isVisible(), false, 'only in the city'); await page.click('#jobsMenu [data-v=taxi]'); await on('city'); assert.match(await title(), /^Pick up at \d+ Grand Boulevard$/); assert.ok(await page.locator('#jobStop').isVisible()); assert.equal(await page.locator('#jobs [data-v=taxi]').getAttribute('aria-pressed'), 'true');
  const blue = () => page.evaluate(() => { const c = document.getElementById('map'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += +(d[i] < 40 && d[i + 1] > 90 && d[i + 1] < 108 && d[i + 2] > 175); return n; }); await page.waitForTimeout(700); assert.ok(await blue() > 20, `the way is on the map: ${await blue()}`); await page.screenshot({ path: `${out}/jobs-taxi.png` });
  const to = straight(page);
  await to(' To '); assert.match(await title(), /^To \d+ /); assert.match(await says('#jobLeft'), /^\d:\d\d$/); await page.screenshot({ path: `${out}/jobs-ride.png` });
  await to('taxi 1 '); assert.match(await says('#jobSays'), /★/); assert.match(await says('#jobDone'), /^1 done, [3-5]\.0 ★$/); assert.match(await says('#jobsDone'), /^Taxi: 1 done so far/); await page.screenshot({ path: `${out}/jobs-done.png` });
  // Repairing keeps the job. Another vehicle comes with a job that this one does not fit, and a job ends when its vehicle goes.
  let was = await run(); await page.waitForFunction(() => /taxi 1 Pick/.test(document.body.dataset.job), null, { timeout: 30000 }); const call = await title(); await page.keyboard.press('r'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.3, was, { timeout: 60000 }); assert.equal(await title(), call);
  await page.keyboard.press('k'); await page.waitForTimeout(600); assert.equal(await page.locator('#job').isVisible(), false, 'not in the replay'); await page.keyboard.press('Escape');
  was = await run(); await page.click('#jobs [data-v=fire]'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.6, was, { timeout: 60000 }); assert.equal(await page.locator('[data-pick=vehicle]').inputValue(), 'firetruck'); assert.equal(await title(), 'A car is on fire'); await page.screenshot({ path: `${out}/jobs-fire.png` });
  was = await run(); await page.click('#jobs [data-v=cargo]'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.6, was, { timeout: 60000 }); assert.equal(await page.locator('[data-pick=vehicle]').inputValue(), 'truck'); assert.equal(await page.locator('#trailer').inputValue(), 'semi'); assert.match(await title(), /^Load \d pallets of /);
  was = await run(); await page.click('#jobs [data-v=bus]'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.6, was, { timeout: 60000 }); assert.match(await title(), /^Next stop: /); was = await run(); await page.selectOption('[data-pick=vehicle]', 'pickup'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.6, was, { timeout: 60000 }); assert.equal(await page.locator('#job').isVisible(), false, 'no bus, no line');
  was = await run(); await page.click('#jobs [data-v=tow]'); await page.waitForFunction(() => document.body.dataset.job.startsWith('tow 0 A car'), null, { timeout: 30000 }); assert.equal(await run(), was, 'the pickup just begins'); await page.click('#jobQuit'); await page.waitForFunction(() => !document.body.dataset.job); assert.equal(await page.locator('#job').isVisible(), false); assert.equal(await page.locator('#jobStop').isVisible(), false);
  await page.click('#jobs [data-v=tow]'); await page.keyboard.press('n'); await on('park'); assert.equal(await page.locator('#job').isVisible(), false); await page.keyboard.press('n'); await on('city'); await page.waitForTimeout(500); assert.equal(await page.locator('#job').isVisible(), false, 'ends with the city');
  // On a phone nothing lies on top of something else.
  for (const [w, h] of [[390, 844], [844, 390]]) {
    const phone = await open({ width: w, height: h }, { hasTouch: true, isMobile: true }); await phone.waitForFunction(() => document.body.dataset.time); await phone.click('#jobsMenu [data-v=fire]'); await phone.waitForFunction(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.6, null, { timeout: 90000 }); await phone.waitForTimeout(700);
    const boxes = await phone.evaluate(() => ['job', 'map', 'tender', 'pedals', 'wheel', 'signals'].map(id => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return { id, l: r.left, t: r.top, r: r.right, b: r.bottom, on: r.width > 0 && getComputedStyle(e).visibility !== 'hidden' }; }).filter(b => b.on)); assert.ok(boxes.length >= 3, JSON.stringify(boxes));
    for (const a of boxes.filter(b => b.id === 'job' || b.id === 'tender')) for (const b of boxes) assert.ok(a === b || (a.id === 'tender' && b.id !== 'job') || a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${a.id} on ${b.id} at ${w}x${h}: ${JSON.stringify([a, b])}`); await phone.screenshot({ path: `${out}/jobs-phone-${w}.png` }); await phone.close();
  }
  console.log('jobs: a fare from call to stars, every job begins and ends'); await page.close();
}
// The indicators: keys and buttons, the lamps outside, the ticking inside, and that they go out after a corner. Then the brake lights, on the own car and in the traffic.
async function signalsTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), way = () => page.evaluate(() => [...document.querySelectorAll('#signals [aria-pressed=true]')].map(b => b.dataset.way).join('')), sent = w => page.waitForFunction(w => document.body.dataset.signals === w, w, { timeout: 8000 }), lamp = on => page.waitForFunction(on => !!document.querySelector('#signals .lit') === on, on, { timeout: 8000, polling: 'raf' });
  const start = async (vehicle, more = {}) => { await page.evaluate(([v, m]) => { localStorage.clear(); for (const [k, x] of Object.entries({ vehicle: v, ...m })) localStorage.setItem(k, x); }, [vehicle, more]); await page.goto(root); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.click('[data-v=drive]'); await page.waitForFunction(() => Number(document.body.dataset.time) > 0.5 && !document.getElementById('menu').open, null, { timeout: 40000 }); };
  await page.addInitScript(() => { window.ticks = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer && Math.abs(this.buffer.duration - 0.06) < 0.002) window.ticks.push(Math.round(performance.now())); return s.apply(this, a); }; });
  await start('sedan'); assert.ok(await page.locator('#signals').isVisible()); const clear = await page.evaluate(() => { const f = document.getElementById('faults'), was = f.hidden; f.hidden = false; const a = f.getBoundingClientRect().bottom, b = document.getElementById('signals').getBoundingClientRect(); f.hidden = was; return [a, b.top, b.bottom, document.getElementById('status').getBoundingClientRect().top]; }); assert.ok(clear[0] <= clear[1] && clear[2] <= clear[3], `${clear}`); await page.keyboard.press('q'); assert.equal(await way(), '1'); await sent('1');
  // Amber on the left of the car's back, and only while the lamp is alight.
  const amber = async () => { const p = await page.screenshot({ clip: { x: 0, y: 200, width: 680, height: 360 } }); return page.evaluate(async b => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data; let n = 0, x = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 235 && d[k + 1] > 130 && d[k + 1] < 245 && d[k + 2] < 110) { n++; x += (k / 4) % i.width; } return [n, x / Math.max(1, n)]; }, p.toString('base64')); };
  const seen = []; for (let i = 0; i < 6; i++) { // a picture can come one flash late, so only the brightest and the darkest count
    await lamp(i % 2 === 1); await lamp(i % 2 === 0); seen.push(await amber()); } const lit = Math.max(...seen.map(s => s[0])), dark = Math.min(...seen.map(s => s[0])), left = seen.find(s => s[0] === lit)[1]; assert.ok(lit > 60 && dark < lit * 0.3 && left < 330, `amber: ${JSON.stringify(seen)}`);
  await page.keyboard.press('e'); await sent('2'); let right = [0, 0]; for (let i = 0; i < 4; i++) { await lamp(i % 2 === 1); await lamp(i % 2 === 0); const s = await amber(); if (i && s[0] > right[0]) right = s; } assert.ok(right[0] > 60 && right[1] > 350, `${right}`); await page.screenshot({ path: `${out}/signals.png` });
  await page.keyboard.press('e'); await sent(''); assert.equal(await way(), ''); await page.keyboard.press('/'); await sent('3'); await page.click('#signals [data-way="1"]'); await sent('1'); await page.keyboard.press(','); await sent(''); await page.keyboard.press('.'); await sent('2');
  // Heard only from the driver's seat, twice a beat.
  assert.equal(await page.evaluate(() => window.ticks.length), 0, 'silent from outside'); await page.evaluate(() => [...document.querySelectorAll('#cameras button')].find(b => b.dataset.v === 'seat').click()); await page.waitForFunction(() => window.ticks.length >= 7, null, { timeout: 15000 }); const t = await page.evaluate(() => window.ticks), long = (t.at(-1) - t[0]) / (t.length - 1); assert.ok(long > 270 && long < 420, `a tick every ${long} ms`); await lamp(true); await page.screenshot({ path: `${out}/signals-seat.png` });
  await page.keyboard.press('e'); await sent(''); await page.waitForTimeout(200); const n = await page.evaluate(() => window.ticks.length); await page.waitForTimeout(1000); assert.equal(await page.evaluate(() => window.ticks.length), n, 'off is silent');
  // A corner, then straight on: they go out by themselves. Repairing switches them off too.
  await page.keyboard.press('e'); await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 18, null, { timeout: 20000 }); assert.equal(await way(), '2'); await page.keyboard.down('d'); await page.waitForTimeout(900); assert.equal(await way(), '2', 'not in the middle of it'); await page.waitForTimeout(1900); await page.keyboard.up('d'); await page.waitForFunction(() => !document.querySelector('#signals [aria-pressed=true]'), null, { timeout: 5000 }); await sent(''); await page.keyboard.up('w');
  // Red with the brake, not with the gas, and not while S drives it backwards.
  const red = async on => { await page.waitForFunction(on => document.body.dataset.brakes?.[0] === on, on, { timeout: 15000 }); const p = await page.screenshot({ clip: { x: 0, y: 200, width: 680, height: 360 } }); return page.evaluate(async b => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), g = new OffscreenCanvas(i.width, i.height).getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 248 && d[k + 1] > 55 && d[k + 1] < 125 && d[k + 2] < 105) n++; return n; }, p.toString('base64')); };
  await page.evaluate(() => [...document.querySelectorAll('#cameras button')].find(b => b.dataset.v === 'chase').click()); await page.keyboard.press('r'); await page.waitForFunction(() => Number(document.body.dataset.time) < 2, null, { timeout: 20000 }); const none = await red('0'); await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 55, null, { timeout: 30000 }); assert.equal(await page.evaluate(() => document.body.dataset.brakes[0]), '0'); await page.keyboard.up('w'); await page.keyboard.down('s'); const some = await red('1'); await page.screenshot({ path: `${out}/brakes.png` }); assert.ok(some > none + 40, `red: ${none}, then ${some}`);
  await page.waitForFunction(() => document.getElementById('gear').textContent.trim() === 'R' && Number(document.getElementById('v').textContent) > 3, null, { timeout: 30000 }); await red('0'); await page.keyboard.up('s'); await page.keyboard.down('w'); await red('1'); await page.keyboard.up('w'); await page.evaluate(() => [...document.querySelectorAll('#cameras button')].find(b => b.dataset.v === 'seat').click());
  await page.keyboard.press('q'); await sent('1'); await page.keyboard.press('r'); await page.waitForFunction(() => Number(document.body.dataset.time) < 2 && !document.body.dataset.signals, null, { timeout: 20000 }); assert.equal(await way(), '');
  // The replay remembers them. With manual gears Q and E change gear, and a tank has none.
  await page.keyboard.press('q'); await page.waitForTimeout(1500); await page.keyboard.press('k'); await page.waitForTimeout(500); assert.equal(await page.locator('#signals').isVisible(), false); const before = await page.evaluate(() => window.ticks.length); await page.keyboard.press('Home'); await page.keyboard.press(' '); await page.waitForFunction(n => window.ticks.length > n + 1, before, { timeout: 15000 }); await page.keyboard.press('Escape');
  await start('sedan', { gears: 'manual' }); await page.keyboard.press('e'); await page.waitForTimeout(300); assert.equal(await way(), ''); await page.keyboard.press('.'); await sent('2'); await start('tank'); assert.equal(await page.locator('#signals').isVisible(), false); await page.keyboard.press('.'); await page.waitForTimeout(300); assert.equal(await way(), '');
  const phones = [[390, 844, 'direct'], [844, 390, 'direct'], [390, 844, 'mouse'], [390, 844, 'smooth'], [390, 844, 'direct', 'bus'], [844, 390, 'direct', 'bus'], [390, 844, 'mouse', 'bus']]; await page.goto('about:blank');
  await Promise.all([0, 1].map(async () => { for (let one; (one = phones.shift());) { const [w, h, how, what = 'firetruck'] = one; // on a phone nothing lies on them
    const phone = await open({ width: w, height: h }, { hasTouch: true, isMobile: true }); await phone.evaluate(([s, v]) => { localStorage.setItem('vehicle', v); localStorage.setItem('steering', s); }, [how, what]); await phone.reload(); await phone.waitForFunction(() => document.body.dataset.time); await phone.locator('#go [data-v=city]').click(); await phone.waitForFunction(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.6, null, { timeout: 90000 }); await phone.tap('#signals [data-way="2"]'); await phone.waitForFunction(() => document.body.dataset.signals === '2', null, { timeout: 8000 });
    const boxes = await phone.evaluate(() => ['signals', 'map', 'tender', 'wheel', 'gauge', 'status', ...document.querySelectorAll('#pedals button')].map(q => { const e = typeof q === 'string' ? document.getElementById(q) : q, r = e.getBoundingClientRect(); return { id: e.id || e.dataset.k, l: r.left, t: r.top, r: r.right, b: r.bottom, on: r.width > 0 && getComputedStyle(e).visibility !== 'hidden' }; }).filter(b => b.on)), s = boxes[0]; assert.equal(s.id, 'signals'); assert.ok(boxes.length > 5); await phone.screenshot({ path: `${out}/signals-phone-${w}-${how}-${what}.png` });
    for (const b of boxes.slice(1)) assert.ok(s.r <= b.l || b.r <= s.l || s.b <= b.t || b.b <= s.t, `${b.id} on the indicators at ${w}x${h}, ${how}: ${JSON.stringify([s, b])}`); await phone.close();
  } }));
  console.log('signals: blink, tick and go out after the corner'); await page.close();
}
// The doors of the bus: key, button and sound, shut by themselves when it drives off, in the replay, with a friend, and those of the buses in the traffic at their stops.
async function doorsTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), open0 = (page, w, ms = 12000) => page.waitForFunction(w => document.body.dataset.doors?.startsWith(w), w, { timeout: ms }), pressed = () => page.locator('#doors').getAttribute('aria-pressed'), speed = () => page.evaluate(() => Number(document.getElementById('v').textContent));
  const start = async (vehicle, at = '', more = {}) => { await page.evaluate(([v, m]) => { localStorage.clear(); for (const [k, x] of Object.entries({ vehicle: v, ...m })) localStorage.setItem(k, x); }, [vehicle, more]); await page.goto(root + at); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.click(at ? '#go [data-v=city]' : '[data-v=drive]'); await page.waitForFunction(c => (!c || document.body.dataset.run.startsWith('city-')) && Number(document.body.dataset.time) > 0.5 && !document.getElementById('menu').open, !!at, { timeout: 90000 }); };
  await page.addInitScript(() => { window.airs = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { const d = this.buffer?.duration; if (Math.abs(d - 1.7) < 0.002 || Math.abs(d - 1.9) < 0.002) window.airs.push(d < 1.8 ? 'opens' : 'shuts'); return s.apply(this, a); }; }); const airs = () => page.evaluate(() => window.airs.join());
  await start('sedan'); assert.equal(await page.locator('#doors').isVisible(), false); await page.keyboard.press('o'); await page.waitForTimeout(400); assert.equal(await page.evaluate(() => document.body.dataset.doors), '0');
  await start('bus'); assert.ok(await page.locator('#doors').isVisible()); await open0(page, '0.0/0.0'); await page.keyboard.press('o'); await open0(page, '1.0/1.0'); assert.equal(await pressed(), 'true'); assert.equal(await airs(), 'opens'); await page.screenshot({ path: `${out}/doors-open.png` });
  await page.click('#doors'); await open0(page, '0.0/0.0'); assert.equal(await pressed(), 'false'); assert.equal(await airs(), 'opens,shuts'); await page.click('#doors'); await open0(page, '1.0/1.0');
  // Whoever drives off with open doors has them shut by themselves, and they stay shut while the bus rolls.
  await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 12, null, { timeout: 30000 }); await open0(page, '0.0/0.0'); await page.keyboard.up('w'); await page.keyboard.press('o'); assert.match(await page.locator('#note').textContent(), /only open while the bus stands still/); await page.waitForTimeout(400); await open0(page, '0.0/0.0'); await page.keyboard.down(' '); await page.waitForFunction(() => Number(document.getElementById('v').textContent) < 1, null, { timeout: 30000 }); await page.waitForTimeout(600); await page.keyboard.up(' '); assert.ok(await speed() < 2); await open0(page, '0.0/0.0'); assert.equal(await airs(), 'opens,shuts,opens,shuts');
  // The replay shows them as they were, and a repaired bus begins with shut ones.
  await page.keyboard.press('o'); await open0(page, '1.0/1.0'); await page.waitForTimeout(1200); await page.keyboard.press('k'); await page.waitForTimeout(500); assert.equal(await page.locator('#doors').isVisible(), false); await page.keyboard.press('End'); await open0(page, '1.0/1.0'); await page.keyboard.press('Home'); await open0(page, '0.0/0.0'); const heard = (await airs()).length; await page.keyboard.press(' '); for (const w of ['1.0/1.0', '0.0/0.0', '1.0/1.0']) await open0(page, w, 40000); assert.ok((await airs()).slice(heard).startsWith(',opens,shuts,opens')); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.keyboard.press('r'); await page.waitForFunction(() => Number(document.body.dataset.time) < 2, null, { timeout: 20000 }); await open0(page, '0.0/0.0'); assert.equal(await pressed(), 'false');
  // From inside, and with the camera in front of the windscreen.
  await page.keyboard.press('o'); await open0(page, '1.0/1.0'); for (const v of ['seat', 'hood']) { await page.evaluate(v => [...document.querySelectorAll('#cameras button')].find(b => b.dataset.v === v).click(), v); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/doors-${v}.png` }); }
  // Buses of the traffic open theirs at a stop, beside which one stands here.
  await start('sedan', '#at=66,-184,0', { trafficKinds: '["bus"]', traffic: '110' }); await page.waitForFunction(() => Number(document.body.dataset.doors) > 0, null, { timeout: 150000 }); await page.screenshot({ path: `${out}/doors-traffic.png` });
  await page.close(); console.log('doors: open, shut, are heard, and shut by themselves');
}
// The people in the buses: in one's own they sit down as they get on at a stop of the job, also in the replay, and those of the traffic have passengers.
async function seatsTest() {
  const page = await open({ width: 1000, height: 640 }), root = page.url(), seats = () => page.evaluate(() => document.body.dataset.seats), begin = async (store, at, what) => { await page.evaluate(s => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, store); await page.goto(root + at); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.click(what); await page.waitForFunction(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.5, null, { timeout: 90000 }); };
  await begin({ vehicle: 'bus', traffic: '0' }, '#at=-684,393.9,-180&seed=6', '#jobsMenu [data-v=bus]'); assert.match(await page.locator('#jobSays').innerText(), /^Nobody on board yet/); assert.equal(await seats(), '0/0'); await straight(page)('bus 1 ');
  await page.waitForFunction(() => document.body.dataset.seats === '5/0', null, { timeout: 20000 }); await page.screenshot({ path: `${out}/seats-own.png` }); await page.evaluate(() => [...document.querySelectorAll('#cameras button')].find(b => b.dataset.v === 'seat').click()); await page.waitForFunction(() => /^5 on board/.test(document.getElementById('jobSays').textContent), null, { timeout: 30000 }); assert.equal(await seats(), '5/0'); await page.screenshot({ path: `${out}/seats-driver.png` });
  await page.keyboard.press('k'); await page.waitForTimeout(500); await page.keyboard.press('End'); await page.waitForFunction(() => document.body.dataset.seats === '5/0', null, { timeout: 20000 }); await page.keyboard.press('Escape'); await page.click('#jobStop'); await page.waitForFunction(() => document.body.dataset.seats === '0/0', null, { timeout: 20000 });
  await begin({ vehicle: 'sedan', trafficKinds: '["bus"]', traffic: '110' }, '#at=66,-184,0', '#go [data-v=city]'); await page.waitForFunction(() => Number(document.body.dataset.seats.split('/')[1]) > 4, null, { timeout: 100000 }); await page.screenshot({ path: `${out}/seats-traffic.png` }); console.log(`seats: five got on and sat down; ${await seats()} in the buses around`); await page.close();
}
// The fire truck's water, siren and hydrant, and the bus, which has none of that.
async function serviceTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), says = id => page.locator(id).textContent(), water = () => page.evaluate(() => Number(document.body.dataset.water));
  const start = async (id, at) => { await page.evaluate(v => localStorage.setItem('vehicle', v), id); await page.goto(`${root}#at=${at}`); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.locator('#go [data-v=city]').click(); await page.waitForFunction(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.5, null, { timeout: 60000 }); };
  await start('firetruck', '62,-6,0'); assert.ok(await page.locator('#tender').isVisible()); assert.equal(await water(), 2150); assert.equal(await says('#lights'), 'Siren (O)');
  await page.keyboard.press('o'); assert.equal(await says('#lights'), 'Siren on (O)'); assert.equal(await page.locator('#lights').getAttribute('aria-pressed'), 'true'); await page.keyboard.press('o'); assert.equal(await says('#lights'), 'Blue lights on (O)');
  await page.keyboard.down('l'); await page.waitForFunction(() => Number(document.body.dataset.water) < 2080, null, { timeout: 60000 }); assert.match(await says('#waterSays'), /^Lasts \d+ s$/); await page.screenshot({ path: `${out}/service-water.png` }); await page.keyboard.up('l');
  await page.waitForTimeout(600); const left = await water(); await page.waitForTimeout(1200); assert.equal(await water(), left, 'the tap is shut'); assert.equal(await page.locator('#boostPedal').isVisible(), false); await page.click('#lights'); assert.equal(await says('#lights'), 'Siren (O)');
  await start('firetruck', '31,-6,0'); await page.waitForFunction(() => document.getElementById('waterSays').textContent === 'Full', null, { timeout: 20000 }); // a hydrant is at the curb
  await start('bus', '62,-6,0'); assert.equal(await page.locator('#tender').isVisible(), false); await page.keyboard.press('o'); await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 15, null, { timeout: 60000 }); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/service-bus.png` });
  console.log('service: bus and fire truck'); await page.close();
}
// The tank: its own keys, the gun, what the shell does, and the replay of it.
async function tankTest() {
  const page = await open({ width: 1000, height: 660 });
  await settle(page, 0.3); await page.click('#menuClose');
  assert.ok(!await page.locator('#gun').isVisible(), 'a car has no gun');
  const run = () => page.evaluate(() => document.body.dataset.run), was = await run();
  await page.locator('[data-pick=vehicle]').selectOption('tank'); await page.waitForFunction(r => document.body.dataset.run !== r, was); await settle(page, 0.6); await page.locator('[data-pick=vehicle]').blur();
  assert.ok(await page.locator('#gun').isVisible()); assert.equal(await page.locator('#gunState').textContent(), 'Loaded');
  await page.keyboard.press('e'); assert.equal(await page.locator('#shell').textContent(), 'Armor piercing'); await page.keyboard.press('e'); assert.equal(await page.locator('#shell').textContent(), 'High explosive');
  await page.click('#cameras [data-v=seat]'); assert.ok(await page.locator('#sight').isVisible());
  await page.keyboard.down('ArrowDown'); await page.waitForFunction(() => parseInt(document.getElementById('gunFar').textContent) < 42, null, { timeout: 40000 }); await page.keyboard.up('ArrowDown'); // from the wall down to the height of a car
  await page.keyboard.down('ArrowRight'); await page.waitForFunction(() => document.body.dataset.aim === '5', null, { timeout: 40000 }); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/tank-sight.png` });
  await page.keyboard.press(' '); await page.waitForFunction(() => /^Loading/.test(document.getElementById('gunState').textContent)); await page.waitForTimeout(300);
  assert.match(await page.locator('#otherCar').textContent(), /^Dent [1-9]/, 'the shell wrecks the car'); assert.equal(await page.locator('#gunDid').textContent(), 'Exploded on target');
  await page.click('#cameras [data-v=chase]'); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/tank-hit.png` });
  const [through, pits] = (await page.evaluate(() => document.body.dataset.holes)).split(' ').map(Number); assert.ok(through > 100 && pits > 50, `splinters leave holes, ${through}`); assert.match(await page.locator('#holeSizes').textContent(), /^[1-9]\.\d to 110 mm$/); assert.match(await page.locator('#ripped').textContent(), /^\d+ pieces? of the body torn off$/); assert.match(await page.locator('#otherCar').textContent(), /Came off: /);
  await page.keyboard.press('u'); assert.equal(await page.locator('#markHoles').getAttribute('aria-pressed'), 'true'); await page.click('#seeHits'); assert.equal(await page.evaluate(() => document.body.dataset.flying), 'true');
  await page.waitForTimeout(800); await page.screenshot({ path: `${out}/tank-holes.png` }); await page.keyboard.press('j'); assert.equal(await page.evaluate(() => document.body.dataset.flying), 'false'); await page.keyboard.press('u');
  await page.keyboard.down('w'); await page.waitForFunction(() => +document.getElementById('v').textContent > 8, null, { timeout: 30000 }); await page.keyboard.up('w');
  await page.keyboard.press('k'); await page.waitForTimeout(500); assert.ok(!await page.locator('#gun').isVisible(), 'no gun in the replay'); await page.keyboard.press('k');
  await page.keyboard.press('r'); await page.waitForFunction(() => document.getElementById('gunState').textContent === 'Loaded' && !document.getElementById('gunDid').textContent);
  assert.ok(!await page.locator('#holes').isVisible(), 'a repaired car has no holes');
  // The sight zooms, and the stabilizer can be switched off.
  await page.click('#cameras [data-v=chase]'); assert.equal(await page.locator('#zoom').textContent(), 'Sight'); await page.keyboard.press('q'); await page.waitForFunction(() => document.body.classList.contains('seated'));
  for (const z of [4, 8, 16]) { await page.keyboard.press('q'); await page.waitForFunction(z => document.getElementById('sightZoom').textContent === `${z}×`, z); } assert.ok(await page.locator('#ladder i').count() >= 3); await page.screenshot({ path: `${out}/tank-zoom.png` });
  await page.mouse.move(300, 300); await page.mouse.wheel(0, 100); await page.waitForFunction(() => document.getElementById('zoom').textContent === 'Zoom 8×');
  await page.keyboard.press('l'); assert.equal(await page.locator('#stabilizer').textContent(), 'Stabilizer off'); await page.keyboard.press('l'); assert.equal(await page.locator('#stabilizer').getAttribute('aria-pressed'), 'true');
  // The mouse: a click catches it. A browser without a screen reports odd movements while it is locked, so here it stays a pointer, as in pages that may not lock it.
  await page.click('#cameras [data-v=chase]'); await page.evaluate(() => { Element.prototype.requestPointerLock = () => Promise.reject(new Error('not here')); });
  const has = c => page.evaluate(c => document.body.classList.contains(c), c), way = () => page.evaluate(() => document.getElementById('aimDot').style.transform), dot = page.locator('#aimDot');
  assert.ok(await dot.isHidden()); await page.mouse.click(300, 300); assert.ok(await has('aiming')); assert.equal(await page.locator('#gunState').textContent(), 'Loaded', 'the first click only catches'); await page.waitForFunction(() => !document.getElementById('aimDot').hidden);
  const target = await page.evaluate(() => document.body.dataset.aim); await page.mouse.move(420, 330, { steps: 6 }); await page.waitForTimeout(1500); assert.ok(await way(), target); await page.screenshot({ path: `${out}/tank-mouse.png` });
  await page.mouse.down(); await page.waitForFunction(() => /^Loading/.test(document.getElementById('gunState').textContent)); await page.mouse.up();
  await page.mouse.click(420, 330, { button: 'right' }); await page.waitForFunction(() => document.body.classList.contains('seated')); await page.mouse.click(420, 330, { button: 'right' }); await page.waitForFunction(() => !document.body.classList.contains('seated'));
  await page.keyboard.press('Escape'); assert.ok(!await has('aiming') && !await page.evaluate(() => document.getElementById('menu').open), 'Esc first lets the mouse go'); assert.ok(await dot.isHidden());
  await page.keyboard.press('o'); assert.equal(await page.locator('#mouseAim').textContent(), 'Mouse aim off'); await page.mouse.click(300, 300); assert.ok(!await has('aiming')); await page.keyboard.press('o');
  console.log('tank: aims, fires and wrecks a car, the holes show, the sight zooms, and the mouse aims');
  await page.close();
}
async function trailerTest() {
  const page = await open({ width: 1200, height: 800 });
  const body = k => page.evaluate(k => document.body.dataset[k], k), pick = (id, v) => page.locator(id).selectOption(v), again = async r => page.waitForFunction(r => document.body.dataset.run !== r && document.body.dataset.time, r);
  await settle(page, 0.3); await page.locator('#go [data-v=drive]').click();
  let r = await body('run'); await pick('#trailer', 'caravan'); await again(r);
  assert.equal(await body('vehicle'), 'sedan sedan caravan'); assert.equal(await body('hitched'), '1'); assert.ok(await page.locator('#towed').isVisible());
  await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 20, null, { timeout: 40000 }); await page.screenshot({ path: `${out}/trailer.png` }); await page.keyboard.up('w');
  assert.equal(await body('hitched'), '1');
  r = await body('run'); await pick('[data-pick=vehicle]', 'truck'); await again(r); assert.equal(await body('vehicle'), 'truck sedan', 'the truck has a choice of its own'); assert.ok(!await page.locator('#towed').isVisible());
  r = await body('run'); await pick('#trailer', 'semi'); await again(r); assert.equal(await body('vehicle'), 'truck sedan semi');
  r = await body('run'); await pick('[data-pick=vehicle]', 'tank'); await again(r); assert.ok(!await page.locator('#trailerPick').isVisible(), 'nothing for the tank');
  await page.reload(); await settle(page, 0.3); assert.equal(await page.evaluate(() => localStorage.getItem('trailers')), '{"car":"caravan","truck":"semi"}');
  await page.locator('#go [data-v=drive]').click(); r = await body('run'); await pick('[data-pick=vehicle]', 'sedan'); await again(r); assert.equal(await body('vehicle'), 'sedan sedan caravan', 'remembered');
  r = await body('run'); await page.evaluate(() => { document.querySelector('#speed').value = '110'; document.querySelector('#walls [data-v=roll]').click(); }); await again(r); assert.equal(await body('vehicle'), 'sedan', 'no trailer in the rollover');
  await page.keyboard.press('Escape');
  await page.close();
}

// The garage: every tab, upgrades that need the car put together again, parts and paint, all of it remembered, and a crash with parts on.
async function savedTest() {
  const page = await open({ width: 1000, height: 760 }), says = () => page.locator('#savedSays').textContent(), kept = k => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '{}'), k), rows = page.locator('#savedList li'); await settle(page, 0.3);
  await page.click('#menu .tuneOpen'); await page.click('[data-v="tab-power"]'); await page.click('#t-engine [data-v=turbo]'); await page.click('[data-v="tab-paint"]'); await page.evaluate(() => document.querySelector('#tab-paint [data-v="#6b3f94"]').click()); const built = [(await kept('tuning')).sedan, (await kept('style')).sedan]; assert.equal(built[0].more.engine, 'turbo'); assert.equal(built[1].color, '#6b3f94');
  await page.click('#tune .savedOpen'); assert.ok(await page.locator('#savedNone').isVisible()); await page.fill('#saveName', 'Purple <b>one</b>'); await page.click('#saveNow'); assert.match(await says(), /Saved as Purple <b>one/); assert.equal(await rows.count(), 1);
  await page.click('#savedClose'); await page.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'hatch'; e.dispatchEvent(new Event('change')); }); await page.click('#tune .savedOpen'); await page.click('#saveNow'); assert.equal(await rows.count(), 2); assert.match(await rows.first().locator('p').textContent(), /Hatchback, 1\d\d hp, standard/);
  // The code of the first one, in somebody else's browser.
  await page.evaluate(() => { navigator.clipboard.writeText = async t => { window.copied = t; }; }); await rows.nth(1).locator('[data-v=copy]').click(); await page.waitForFunction(() => window.copied); const code = await page.evaluate(() => window.copied); assert.match(code, /^CTLCAR1\.[\w-]+$/); await page.screenshot({ path: `${out}/saved.png` });
  const other = await (await browser.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); await other.addInitScript(l => localStorage.setItem('look', l), process.env.LOOK ?? 'classic'); await other.goto(page.url()); await settle(other, 0.3); await other.click('#menu .savedOpen'); await other.fill('#saveCode', 'CTLCAR1.nonsense-nonsense'); await other.click('#saveTake'); await other.waitForFunction(() => /not the code/.test(document.getElementById('savedSays').textContent));
  await other.fill('#saveCode', `Look at this: ${code.slice(0, 40)}\n${code.slice(40)}`); await other.click('#saveTake'); await other.waitForFunction(() => document.querySelectorAll('#savedList li').length === 1); await other.click('#savedList [data-v=drive]'); await settle(other, 0.3);
  assert.deepEqual(await other.evaluate(() => [JSON.parse(localStorage.getItem('tuning')).sedan, JSON.parse(localStorage.getItem('style')).sedan]), built); await other.waitForFunction(() => document.body.dataset.vehicle); assert.equal(await other.evaluate(() => document.body.dataset.vehicle.split(' ')[0]), 'sedan'); await other.close();
  // Kept over a reload, taken out again, replaced and deleted only when asked twice.
  await page.reload(); await settle(page, 0.3); await page.click('#menu .savedOpen'); assert.equal(await rows.count(), 2); assert.equal(await rows.nth(1).locator('input').inputValue(), 'Purple <b>one</b>'); await rows.nth(1).locator('[data-v=drive]').click(); await page.waitForFunction(() => document.body.dataset.vehicle.startsWith('sedan')); assert.match(await page.locator('#note').textContent(), /is ready/);
  await page.keyboard.press('Escape'); await page.click('#menu .savedOpen'); await rows.first().locator('[data-v=over]').click(); assert.match(await rows.first().locator('p').textContent(), /Hatchback/); await rows.first().locator('[data-v=over]').click(); assert.match(await rows.first().locator('p').textContent(), /Sedan/);
  await rows.first().locator('[data-v=gone]').click(); assert.equal(await rows.count(), 2); await rows.first().locator('[data-v=gone]').click(); assert.equal(await rows.count(), 1); console.log('saved: kept, renamed, sent by code, driven, replaced and deleted'); await page.close();
}
// Taller suspension, rear wheels that steer, gears and low range: chosen in the garage, used with keys and buttons, kept over a reload.
async function chassisTest() {
  const page = await open({ width: 1100, height: 760 }); await settle(page, 0.3); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  const more = () => page.evaluate(() => JSON.parse(localStorage.getItem('tuning') ?? '{}').sedan?.more ?? {}), run = () => page.evaluate(() => document.body.dataset.run), pick = (box, v) => page.click(`#${box} [data-v="${v}"]`), text = id => page.locator('#' + id).textContent(), slide = (id, n) => page.locator('#' + id).evaluate((e, n) => { e.value = String(n); e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, n), anew = async go => { const was = await run(); await go(); await page.waitForFunction(r => document.body.dataset.run !== r, was); await settle(page, 0.2); };
  await page.click('[data-v=drive]'); await settle(page, 0.3); assert.equal(await page.locator('#axles').isVisible(), false); await page.keyboard.press('g'); await pick('garageTabs', 'tab-ride');
  assert.equal(await page.locator('#t-tireSize').evaluate(e => e.max), '116'); await anew(() => pick('t-kit', 'portal')); assert.equal((await more()).kit, 'portal'); assert.equal(await page.locator('#t-tireSize').evaluate(e => e.max), '140'); await page.screenshot({ path: 'build/shots/chassis-tall.png' });
  await pick('garageTabs', 'tab-drive'); await anew(() => slide('t-tail', 20)); await pick('garageTabs', 'tab-gears'); await pick('t-range', 'three');
  assert.equal(await page.locator('#cogRows label').count(), 6); const top = await text('cogRows'); await pick('cogCount', 'less'); assert.equal(await page.locator('#cogRows label').count(), 5); assert.equal((await more()).cogs.length, 5); await slide('t-cog1', 600); const cogs = (await more()).cogs; assert.ok(cogs[0] < 3 && cogs.every((n, i) => !i || n < cogs[i - 1]), `${cogs}`); assert.notEqual(await text('cogRows'), top); await page.screenshot({ path: 'build/shots/chassis-gears.png' });
  await pick('cogCount', 'own'); assert.equal((await more()).cogs, undefined); await pick('cogCount', 'more'); assert.equal((await more()).cogs.length, 7); await page.click('#tuneClose');
  assert.match(await text('tailWay'), /automatic/); assert.match(await text('lowRange'), /off/); await page.keyboard.press('Semicolon'); assert.match(await text('lowRange'), /on/); await page.click('#tailWay'); assert.match(await text('tailWay'), /tight/); await page.keyboard.press('BracketLeft'); assert.match(await text('tailWay'), /crab/); assert.equal(await page.locator('#axles [data-k=tailL]').isVisible(), false);
  await page.keyboard.press('BracketLeft'); assert.match(await text('tailWay'), /hand/); assert.ok(await page.locator('#axles [data-k=tailL]').isVisible());
  const slow = async keys => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(1200); for (const k of keys) await page.keyboard.up(k); }; await slow(['w', 'ArrowLeft']); await page.screenshot({ path: 'build/shots/chassis-hand.png' }); await page.keyboard.press('r'); await settle(page, 0.3);
  await page.reload(); await settle(page, 0.3); assert.equal((await more()).tail, 20); await page.click('[data-v=drive]'); await settle(page, 0.3); assert.match(await text('tailWay'), /hand/); assert.match(await text('lowRange'), /off/);
  await page.keyboard.press('g'); await pick('garageTabs', 'tab-power'); await anew(() => pick('sets', 'Monster')); assert.equal((await more()).tireSize, 150); assert.equal(await page.locator('#sets [data-v=Monster]').getAttribute('aria-pressed'), 'true'); await anew(() => page.click('#tuneReset')); assert.deepEqual(await more(), {}); assert.equal(await page.locator('#axles').isVisible(), false);
  console.log('chassis: raised, steered with all four wheels, geared and put back'); await page.close();
}
async function garageTest() {
  const page = await open({ width: 1100, height: 760 }); await settle(page, 0.3); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  const kept = k => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '{}').sedan, k), run = () => page.evaluate(() => document.body.dataset.run), pick = (box, v) => page.click(`#${box} [data-v="${v}"]`);
  await page.click('[data-v=drive]'); await page.keyboard.press('g'); await pick('garageTabs', 'tab-power'); const plain = await page.locator('#powerSays').textContent();
  await pick('t-engine', 'turbo'); assert.notEqual(await page.locator('#powerSays').textContent(), plain); assert.deepEqual((await kept('tuning')).more, { engine: 'turbo' });
  let was = await run(); await pick('sets', 'Track'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.2, was); assert.equal((await kept('tuning')).more.height, -30);
  await pick('garageTabs', 'tab-ride'); await page.locator('#t-height').fill('50'); await page.locator('#t-spring').fill('60'); assert.ok(await page.locator('#tippy').isVisible()); await page.screenshot({ path: `${out}/garage-ride.png` });
  await page.click('#tuneReset'); assert.ok(await page.locator('#tuneReset').isDisabled() && !await page.locator('#tippy').isVisible());
  await pick('garageTabs', 'tab-body'); assert.ok(await page.locator('#tuneReset').isDisabled());
  await pick('kits', 'Wide body'); assert.equal(await page.locator('#kits [data-v="Wide body"]').getAttribute('aria-pressed'), 'true'); assert.equal((await kept('style')).arches, 'box'); await pick('sides', 'side-front'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/garage-kit.png` });
  assert.equal(await page.locator('#cameras [aria-pressed=true]').getAttribute('data-v'), 'free'); await page.click('#tuneReset'); assert.equal(await kept('style'), undefined); for (const [k, v] of [['wing', 'gt'], ['front', 'bull'], ['roof', 'rack'], ['arches', 'wide']]) await pick('s-' + k, v); await page.screenshot({ path: `${out}/garage-body.png` });
  await pick('garageTabs', 'tab-paint'); await pick('c-color', '#1f5fa8'); await pick('s-stripes', 'twin'); await pick('garageTabs', 'tab-wheels'); await pick('s-rims', 'five'); await page.locator('#s-size').fill('118'); assert.match(await page.locator('label[for=s-size] output').textContent(), /19\.7 inch/); { const was = await run(); await page.locator('#t-tireWide').fill('130'); await page.locator('#t-tireSize').fill('112'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.4, was); assert.deepEqual((await kept('tuning')).more, { tireSize: 112, tireWide: 130 }); assert.match(await page.locator('label[for=t-tireSize] output').textContent(), /69 cm/); } await pick('s-edge', 'gold'); await pick('s-wall', 'red'); await pick('sides', 'side-wheel'); assert.ok(await page.locator('#s-rims canvas').count() > 15); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/garage-wheels.png` }); await page.click('#tuneClose'); await page.waitForFunction(() => document.querySelector('#cameras [aria-pressed=true]')?.dataset.v === 'chase'); await page.keyboard.press('g'); await pick('garageTabs', 'tab-marks'); await pick('s-tint', 'dark'); await page.locator('#tab-marks').screenshot({ path: `${out}/garage-marks.png` }); await pick('garageTabs', 'tab-inside'); assert.ok(await page.locator('#tab-inside').isVisible()); await page.locator('#tab-inside').screenshot({ path: `${out}/garage-inside.png` }); await pick('garageTabs', 'tab-paint'); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/garage-paint.png` });
  await page.reload(); await settle(page, 0.3); assert.deepEqual(await kept('style'), { wing: 'gt', front: 'bull', roof: 'rack', arches: 'wide', stripes: 'twin', tint: 'dark', rims: 'five', size: '118', edge: 'gold', wall: 'red', color: '#1f5fa8' });
  await page.keyboard.press('1'); await settle(page, 1.2); assert.ok(await num(page, 'dent') > 10); await page.screenshot({ path: `${out}/garage-crash.png` }); assert.match(await page.locator('#mine').textContent(), /Your car/);
  await page.keyboard.press('x'); await page.waitForTimeout(400); await page.keyboard.press('0'); await page.keyboard.press('g'); await pick('garageTabs', 'tab-paint'); await page.click('#tuneReset'); assert.equal(await kept('style'), undefined);
  console.log('garage: tuned, dressed, remembered and crashed'); await page.close();
}
// The engine workshop: choose a car, build, undo, test until it breaks, keep it, and drive with it.
async function huntTest() {
  const page = await open({ width: 1200, height: 760 }); await settle(page, 0.3); const pick = (box, v) => page.click(`#${box} [data-v="${v}"]`), state = () => page.evaluate(() => document.body.dataset.hunt), text = id => page.locator('#' + id).textContent();
  await page.evaluate(() => document.querySelector('.huntOpen').click()); await pick('huntRole', 'police'); assert.ok(await page.locator('#huntAsPolice').isVisible()); await pick('huntCar', 'suv'); await pick('huntHelp', '0'); await pick('huntWhere', 'city'); await page.screenshot({ path: `${out}/hunt-window.png` }); await page.click('#huntGo');
  await page.waitForFunction(() => document.body.dataset.hunt === 'run', null, { timeout: 180000 }); assert.ok((await page.evaluate(() => document.body.dataset.vehicle)).startsWith('suv')); assert.match(await text('huntSays'), /m away/); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/hunt-police.png` });
  for (let i = 0; i < 12 && !/ s$/.test(await text('huntSpike')); i++) { await page.keyboard.press('2'); await page.waitForTimeout(900); } assert.match(await text('huntSpike'), / s$/, 'a strip lies there'); await page.keyboard.press('o'); await page.waitForTimeout(300); assert.match(await text('huntSiren'), /Blue lights/); await page.keyboard.press('r'); await page.waitForTimeout(3000); assert.ok(['pause', 'run'].includes(await state()), 'goes on in another car');
  await page.evaluate(() => document.querySelector('.huntOpen').click()); await pick('huntRole', 'run'); assert.ok(!await page.locator('#huntAsPolice').isVisible()); await pick('huntHard', '2'); await page.click('#huntGo'); await page.waitForFunction(() => document.body.dataset.police === 'chase', null, { timeout: 120000 }); assert.match(await text('huntTitle'), /★/); await page.keyboard.press('r'); await page.waitForTimeout(500); assert.equal(await state(), 'run', 'no repairs');
  await page.waitForFunction(() => document.body.dataset.hunt === 'over', null, { timeout: 120000 }); await page.locator('#raceEnd').waitFor(); assert.equal(await text('raceResult'), 'Busted'); await page.screenshot({ path: `${out}/hunt-busted.png` }); await page.click('#raceEnd .raceLeave'); await page.waitForTimeout(1500); assert.equal(await state(), ''); assert.ok(!await page.locator('#hunt').isVisible() && !await page.locator('#raceEnd').isVisible());
  await page.close(); console.log('police chase: as the police and as the hunted');
}
async function worksTest() {
  const page = await open({ width: 1300, height: 800 }); await settle(page, 0.3); const pick = (box, v) => page.click(`#${box} [data-v="${v}"]`), text = id => page.locator('#' + id).textContent(), hp = async () => Number((await text('nHp')).replace(',', '')), own = () => page.evaluate(() => JSON.parse(localStorage.getItem('tuning') ?? '{}').sports?.more?.own);
  await page.click('[data-v=drive]'); await settle(page, 0.3); await page.keyboard.press('g'); await pick('garageTabs', 'tab-power'); await page.click('#ownOpen'); assert.ok(await page.locator('#works').isVisible() && !await page.locator('#tune').isVisible());
  const still = await page.evaluate(() => document.body.dataset.time); await page.waitForTimeout(500); assert.ok(Number(await page.evaluate(() => document.body.dataset.time)) - Number(still) < 0.3, 'the car waits');
  await pick('w-chassis', 'sports'); const stock = await hp(); await pick('w-ideas', 'Flat-plane V8'); assert.ok(await hp() > stock); assert.equal(await page.locator('#worksName').inputValue(), 'Flat-plane V8');
  for (const [tab, box, v] of [['block', 'w-block', 'billet'], ['inside', 'w-crank', 'billet'], ['wear', 'w-skirts', 'carbon'], ['wear', 'w-rings', 'nitride'], ['wear', 'w-jets', 'two'], ['head', 'w-springs', 'air'], ['air', 'w-throttles', 'each'], ['boost', 'w-blower', 'twin'], ['fuel', 'w-fuel', 'e85'], ['exhaust', 'w-headers', 'inconel'], ['cooling', 'w-radiator', 'race'], ['cooling', 'w-fan', 'twin'], ['cooling', 'w-coolant', 'dry'], ['looks', 'w-covers', 'carbon']]) { await pick('worksTabs', tab); await pick(box, v); assert.equal(await page.locator(`#${box} [data-v="${v}"]`).getAttribute('aria-pressed'), 'true', v); }
  await pick('worksTabs', 'chassis'); await pick('w-ideas', 'own'); await pick('worksTabs', 'quick'); const plain = await hp(); for (const [g, v] of [['charge', 'large'], ['intake', 'race'], ['exhaust', 'race'], ['revs', 'race'], ['wheel', 'race'], ['nitrous', 'large']]) { await pick(`q-${g}`, v); assert.equal(await page.locator(`#q-${g} [data-v="${v}"]`).getAttribute('aria-pressed'), 'true', v); } assert.ok(await hp() > plain * 1.8); await page.locator('#w-idle').fill('2500'); await page.screenshot({ path: `${out}/works-quick.png` }); for (let i = 0; i < 8; i++) await page.click('#worksUndo');
  const strong = await hp(), price = await text('worksPrice'); assert.ok(strong > stock * 1.4); for (const v of ['through', 'apart', 'car', 'whole']) { await pick('worksViews', v); await page.waitForTimeout(500); if (v !== 'whole') await page.screenshot({ path: `${out}/works-${v}.png` }); }
  await pick('worksTabs', 'block'); await page.locator('#w-bore').fill('120'); await page.locator('#w-stroke').fill('140'); assert.ok(await page.locator('#worksPut').isDisabled() && await page.locator('#worksTight').isVisible()); await page.screenshot({ path: `${out}/works-large.png` }); await page.click('#worksUndo'); await page.click('#worksUndo'); assert.equal(await hp(), strong); assert.equal(await text('worksPrice'), price);
  await pick('worksTabs', 'chassis'); await pick('w-ideas', 'own'); await pick('worksTabs', 'boost'); await pick('w-blower', 'turbo'); await page.locator('#w-boost').fill('3.5'); await pick('worksTabs', 'inside'); await pick('w-rods', 'cast'); await page.click('#worksDyno'); await page.waitForFunction(() => document.querySelector('#worksSays.bad'), null, { timeout: 60000 }); await page.screenshot({ path: `${out}/works-broken.png` });
  for (let i = 0; i < 4; i++) await page.click('#worksUndo'); assert.equal(await hp(), strong); await page.click('#worksStart'); await page.waitForFunction(() => /rpm/.test(document.getElementById('worksRpm').textContent), null, { timeout: 10000 }); const rev = await page.locator('#worksRev').boundingBox(); await page.mouse.move(rev.x + 20, rev.y + 20); await page.mouse.down(); await page.waitForFunction(() => Number(document.getElementById('worksRpm').textContent.replace(/\D/g, '')) > 5000, null, { timeout: 20000 }); await page.mouse.up(); await page.click('#worksStart');
  await page.locator('#worksName').fill('My best'); await page.locator('#worksName').press('Tab'); await page.click('#worksKeep'); assert.ok(await page.locator('[data-v="My best"]').isVisible());
  const was = await page.evaluate(() => document.body.dataset.run); await page.click('#worksPut'); await page.waitForFunction(r => document.body.dataset.run !== r && document.body.dataset.vehicle.startsWith('sports') && Number(document.body.dataset.time) > 0.2, was, { timeout: 30000 }); assert.ok(!await page.locator('#works').isVisible()); assert.equal((await own()).name, 'My best');
  await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 40, null, { timeout: 40000 }); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/works-drive.png` });
  await page.reload(); await settle(page, 0.3); assert.equal((await own()).name, 'My best'); await page.click('[data-v=drive]'); await page.keyboard.press('g'); await pick('garageTabs', 'tab-power'); assert.match(await text('ownSays'), /My best/); await pick('sets', 'Track'); assert.equal((await own()).name, 'My best', 'a ready-made set leaves the engine in'); await page.locator('#sets [data-v=Track][aria-pressed=true]').waitFor(); await page.click('#ownEngine [data-v=out]'); assert.equal(await own(), undefined); assert.ok(!await page.locator('#ownEngine').isVisible());
  console.log('workshop: built, broken, kept and driven'); await page.close();
  const phone = await open({ width: 390, height: 800 }, { hasTouch: true, isMobile: true }); await settle(phone, 0.3); await phone.locator('#menu .worksOpen').tap(); await phone.waitForTimeout(900); await phone.screenshot({ path: `${out}/works-phone.png` }); assert.equal(await phone.locator('#worksName').inputValue(), 'Sedan 2.5'); assert.notEqual(await phone.evaluate(() => document.activeElement.id), 'worksName', 'no keyboard pops up'); await phone.locator('#worksTabs [data-v=head]').tap(); await phone.locator('#w-ports [data-v=cnc]').tap(); assert.ok(await phone.evaluate(() => document.getElementById('works').scrollWidth <= innerWidth), 'no sideways scroll'); await phone.screenshot({ path: `${out}/works-phone2.png` }); await phone.close();
}
// The race track: nobody else there, the clock starts at the line, and one can go to the park and back.
async function trackTest() {
  const page = await open({ width: 1000, height: 660 }); await page.waitForFunction(() => document.body.dataset.time);
  await page.evaluate(() => { localStorage.setItem('laps', JSON.stringify({ 'sedan realistic': { time: 99.5, trace: Array.from({ length: 1746 }, (_, i) => i * 0.057) } })); }); await page.reload(); await page.waitForFunction(() => document.body.dataset.time);
  const go = async id => { await page.evaluate(id => document.querySelector(`#go [data-v=${id}]`).click(), id); await page.waitForFunction(id => document.body.dataset.run.startsWith(id + '-') && Number(document.body.dataset.time) > 0.3, id, { timeout: 90000 }); };
  await go('track'); assert.ok(await page.locator('#laps').isVisible() && await page.locator('#map').isVisible()); assert.ok(!await page.locator('.traffic.park').isVisible(), 'no traffic to set');
  assert.equal(await page.locator('#lapNumber').textContent(), 'Warm-up lap'); assert.equal(await page.locator('#lapBest').textContent(), '1:39.500'); assert.equal(await page.locator('#dent').textContent(), '0');
  await page.screenshot({ path: `${out}/track.png` });
  await page.keyboard.down('w'); await page.waitForFunction(() => document.getElementById('lapNumber').textContent === 'Lap 1' && document.getElementById('lapGap').textContent, null, { timeout: 60000 }); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/track-drive.png` }); await page.keyboard.up('w');
  assert.notEqual(await page.locator('#lapNow').textContent(), '0:00.0');
  await page.keyboard.press('r'); await page.waitForFunction(() => document.getElementById('lapNumber').textContent === 'Warm-up lap', null, { timeout: 20000 });
  await page.click('#lapForget'); assert.equal(await page.locator('#lapBest').textContent(), '–');
  await go('park'); assert.ok(!await page.locator('#laps').isVisible()); await page.waitForFunction(() => document.body.dataset.traffic === '60', null, { timeout: 30000 });
  await go('track'); assert.equal(await page.locator('#dent').textContent(), '0'); assert.ok(await page.locator('#laps').isVisible());
  console.log('track: drove over the line, went to the park and back'); await page.close();
}
// The off-road map: from the list to a hill, up it against the clock, back to its start, and on to the others.
async function offroadTest() {
  const page = await open({ width: 1000, height: 660 }); await page.waitForFunction(() => document.body.dataset.time);
  page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  await page.evaluate(() => { localStorage.setItem('vehicle', 'suv'); localStorage.setItem('trails', JSON.stringify({ 'suv hill2': { time: 23.4 }, 'suv wall': { high: 31.2 } })); }); await page.reload(); await page.waitForFunction(() => document.body.dataset.time);
  await page.evaluate(() => document.querySelector('#go [data-v=offroad]').click()); await page.waitForFunction(() => document.body.dataset.run.startsWith('offroad-') && Number(document.body.dataset.time) > 0.3, null, { timeout: 90000 });
  const text = q => page.locator(q).textContent(), go = async id => { const was = await page.evaluate(() => document.body.dataset.run); await page.evaluate(id => document.querySelector(`#trailList [data-v=${id}]`).click(), id); await page.waitForFunction(was => document.body.dataset.run !== was && Number(document.body.dataset.time) > 0.3, was, { timeout: 30000 }); };
  assert.ok(await page.locator('#map').isVisible()); assert.ok(!await page.locator('#trail').isVisible() && !await page.locator('#laps').isVisible()); assert.equal(await page.locator('#trailList button').count(), 23); assert.ok(!await page.locator('.traffic.park').isVisible(), 'no traffic to set');
  assert.match(await text('#trailList [data-v=hill2]'), /0:23\.4/); assert.match(await text('#trailList [data-v=wall]'), /31 of \d+ m/); assert.equal(await text('#dent'), '0'); await page.waitForTimeout(600); await page.screenshot({ path: `${out}/offroad.png` });
  // The whole map: a click on the small one opens it, the game waits, it zooms and moves, and Escape closes it.
  const chart = () => page.evaluate(() => { const c = document.getElementById('atlasView'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 97) n = (n * 31 + d[i]) | 0; return n; }), clock = () => page.evaluate(() => document.body.dataset.time);
  await page.click('#map'); assert.ok(await page.locator('#atlas').isVisible()); await page.waitForTimeout(500); const stood = await clock(), all = await chart(), view = await page.locator('#atlasView').boundingBox(); assert.equal(await text('#atlasTitle'), 'Off-road canyon'); await page.screenshot({ path: `${out}/offroad-map.png` });
  await page.mouse.move(view.x + view.width * 0.7, view.y + view.height * 0.3); await page.mouse.wheel(0, -300); await page.waitForTimeout(200); const near = await chart(); assert.notEqual(near, all); await page.mouse.down(); await page.mouse.move(view.x + view.width * 0.5, view.y + view.height * 0.5, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(200); assert.notEqual(await chart(), near); await page.screenshot({ path: `${out}/offroad-map-near.png` });
  assert.ok(await page.locator('#atlas').isVisible()); await page.click('#atlasAll'); await page.waitForTimeout(200); assert.equal(await chart(), all); assert.equal(await clock(), stood, 'the game waits'); await page.keyboard.press('Escape'); await page.waitForFunction(t => document.body.dataset.time !== t, stood); assert.ok(!await page.locator('#atlas').isVisible());
  await page.keyboard.press('Shift+M'); assert.ok(await page.locator('#atlas').isVisible()); await page.keyboard.press('m'); assert.ok(!await page.locator('#atlas').isVisible());
  // The long road: through the first mud, which stays on the tires for a while.
  await go('long'); await page.keyboard.down('w'); await page.waitForFunction(() => document.getElementById('trail').classList.contains('seen'), null, { timeout: 30000 }); assert.equal(await text('#trailName'), 'The long haul'); await page.screenshot({ path: `${out}/offroad-long.png` }); await page.keyboard.up('w');
  await go('hill1'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/offroad-hill.png` }); await page.keyboard.down('w'); await page.waitForFunction(() => document.getElementById('trail').classList.contains('seen'), null, { timeout: 30000 });
  assert.equal(await text('#trailName'), 'Hill 1'); await page.waitForFunction(() => parseInt(document.getElementById('trailFar').textContent) > 15, null, { timeout: 60000 }); await page.screenshot({ path: `${out}/offroad-up.png` });
  await page.waitForFunction(() => /^Done/.test(document.getElementById('trailSays').textContent), null, { timeout: 90000 }); await page.keyboard.up('w'); assert.match(await text('#trailList [data-v=hill1]'), /\d:\d\d\.\d/); assert.equal(await text('#dent'), '0');
  await page.keyboard.press('r'); await page.waitForFunction(() => !document.getElementById('trail').classList.contains('seen') && Number(document.body.dataset.time) < 5, null, { timeout: 20000 }); // back at the start of the hill
  await page.keyboard.down('w'); await page.waitForFunction(() => document.getElementById('trail').classList.contains('seen'), null, { timeout: 30000 }); await page.keyboard.up('w'); assert.equal(await text('#trailName'), 'Hill 1');
  // Ruts: they come with the wheels, go away and come back in the replay, stay after a repair and are smoothed by a click.
  const ruts = () => page.evaluate(() => document.body.dataset.ruts.split(' ').map(Number)), rutted = (n, less) => page.waitForFunction(([n, less]) => { const k = Number(document.body.dataset.ruts.split(' ')[0]); return less ? k <= n : k >= n; }, [n, less], { timeout: 60000 });
  await go('mud'); await page.keyboard.down('w'); await rutted(6); await page.keyboard.up('w'); await page.keyboard.down(' '); await page.waitForTimeout(1500); await page.keyboard.up(' '); const [left, seenOf] = await ruts(); assert.ok(seenOf > 4, `${left} ${seenOf}`); await page.screenshot({ path: `${out}/offroad-ruts.png` });
  await page.keyboard.press('k'); await page.waitForFunction(() => document.getElementById('replay').getAttribute('aria-pressed') === 'true'); await page.waitForTimeout(900); await page.screenshot({ path: `${out}/offroad-ruts-replay.png` }); await page.keyboard.press('k'); await page.waitForFunction(() => document.getElementById('replay').getAttribute('aria-pressed') !== 'true');
  await go('mud'); assert.ok((await ruts())[0] >= left, 'they stay'); await page.evaluate(() => document.querySelector('#trailList [data-v=level]').click()); await rutted(0, true); assert.match(await text('#note'), /smooth again/);
  for (const id of ['hammer', 'logs', 'ford', 'dunes']) { await go(id); await page.waitForTimeout(700); assert.equal(await text('#dent'), '0'); await page.screenshot({ path: `${out}/offroad-${id}.png` }); }
  await page.evaluate(() => document.querySelector('#go [data-v=drive]').click()); await page.waitForFunction(() => document.body.dataset.run.startsWith('drive-') && Number(document.body.dataset.time) > 0.3, null, { timeout: 60000 }); assert.ok(!await page.locator('.trails').first().isVisible() && !await page.locator('#trail').isVisible());
  console.log('offroad: up a hill against the clock, back to its start, and to the other trails'); await page.close();
}
// The waypoint: picked on the large map, followed on the road, taken away again in three ways, and gone on another map.
async function waypointTest() {
  const page = await open({ width: 1000, height: 660 }); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); }); await page.waitForFunction(() => document.body.dataset.time);
  const text = q => page.locator(q).textContent(), way = () => page.evaluate(() => document.body.dataset.way), far = () => page.evaluate(() => Number(document.body.dataset.wayFar)), ran = id => page.waitForFunction(id => document.body.dataset.run?.startsWith(id + '-') && Number(document.body.dataset.time) > 0.4, id, { timeout: 90000 }), says = () => text('#atlasSays');
  const click = async (u, v) => { const b = await page.locator('#atlasView').boundingBox(); await page.mouse.click(b.x + b.width * u, b.y + b.height * v); await page.waitForTimeout(250); }, map = async () => { await page.click('#map'); await page.locator('#atlas').waitFor(); await page.waitForTimeout(400); }, go = async id => { await page.evaluate(id => document.querySelector(`#go [data-v=${id}]`).click(), id); await ran(id); };
  await go('park'); await map(); assert.match(await says(), /Click a place to set a waypoint/); assert.ok(!await page.locator('#atlasDrop').isVisible()); await click(0.72, 0.36); assert.ok(await page.locator('#atlas').isVisible(), 'the way can be looked at'); const name = await way(); assert.ok(name); assert.match(await says(), /^Waypoint: .+ km/); assert.ok(await page.locator('#atlasDrop').isVisible()); await page.screenshot({ path: `${out}/waypoint-map.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(600); assert.ok(await page.locator('#job').isVisible()); assert.equal(await text('#jobTitle'), name); assert.ok((await text('#jobWay')).length > 5); const was = await far(); assert.ok(was > 800, `${was}`); await page.screenshot({ path: `${out}/waypoint-road.png` });
  await page.keyboard.down('w'); await page.waitForFunction(was => Number(document.body.dataset.wayFar) < was - 25, was, { timeout: 40000 }); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/waypoint-drive.png` }); await page.locator('#jobQuit').click(); assert.equal(await way(), ''); await page.waitForTimeout(200); assert.ok(!await page.locator('#job').isVisible());
  await map(); await click(0.3, 0.3); assert.ok(await way()); await click(0.3, 0.3); assert.equal(await way(), '', 'a click on it takes it away'); await click(0.4, 0.6); assert.ok(await way()); await page.click('#atlasDrop'); assert.equal(await way(), ''); await click(0.4, 0.6); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.keyboard.press('k'); await page.waitForTimeout(700); assert.ok(!await page.locator('#job').isVisible(), 'not in a replay'); await page.keyboard.press('Escape'); await page.waitForTimeout(500); assert.ok(await page.locator('#job').isVisible());
  await go('city'); await page.waitForTimeout(400); assert.equal(await way(), '', 'it belonged to the park'); await map(); await click(0.62, 0.62); await page.keyboard.press('Escape'); await page.waitForTimeout(500); assert.ok(await far() > 50); await page.screenshot({ path: `${out}/waypoint-city.png` });
  await page.evaluate(() => document.querySelector('#jobs [data-v=taxi]').click()); await page.waitForFunction(() => document.body.dataset.job, null, { timeout: 60000 }); await page.waitForTimeout(500); assert.match(await page.evaluate(() => document.body.dataset.job), /^taxi/); assert.ok(await way(), 'it stays on the map'); assert.equal(await text('#jobQuit'), 'Stop'); await page.locator('#jobQuit').click(); await page.waitForTimeout(1500); assert.equal(await text('#jobQuit'), 'Remove'); assert.equal(await text('#jobTitle'), await way());
  console.log('waypoint: set, followed, removed, and left behind on another map'); await page.close();
}

// Places beside the roads: fuel up in the park, in the canyon and in the region, with their signs on the map.
async function placesTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), is = (k, v) => page.waitForFunction(([k, v]) => document.body.dataset[k] === v, [k, v], { timeout: 60000 }); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  for (const [map, at] of [['park', '1549.9,-415.9,335.5,20'], ['offroad', '517.4,739.7,196,20'], ['region', '-48.1,-3213,0.6,20']]) {
    await page.goto(`${root}#at=${at}`); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.evaluate(id => document.querySelector(`#go [data-v=${id}]`).click(), map); await page.waitForFunction(m => document.body.dataset.run.startsWith(m + '-') && Number(document.body.dataset.time) > 0.4 && document.body.dataset.fuel, map, { timeout: 90000 });
    await is('pump', 'near'); await page.keyboard.press('f'); await is('pump', 'on'); await page.waitForFunction(() => Number(document.body.dataset.fuel) > 22); await page.screenshot({ path: `${out}/places-${map}.png` }); await page.keyboard.press('f'); await is('pump', 'near');
    await page.click('#map'); await page.locator('#atlas').waitFor(); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/places-${map}-map.png` }); await page.keyboard.press('Escape');
  }
  console.log('places: fueled up in the park, in the canyon and on the canyon pass'); await page.close();
}

// The whole region: into it from the menu, its map, the canyon's trails and clock in it, building on it, and back to one of the single maps.
async function regionTest() {
  const page = await open({ width: 1000, height: 660 }); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); }); await page.waitForFunction(() => document.body.dataset.time);
  const text = q => page.locator(q).textContent(), ran = (id, was = '') => page.waitForFunction(([id, was]) => document.body.dataset.run?.startsWith(id + '-') && document.body.dataset.run !== was && Number(document.body.dataset.time) > 0.4, [id, was], { timeout: 110000 });
  await page.evaluate(() => document.querySelector('#go [data-v=region]').click()); await page.waitForTimeout(300); assert.match(await text('#status'), /city, the park and the canyon/); await ran('region'); assert.equal(await text('#dent'), '0'); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/region.png` });
  await page.click('#map'); assert.ok(await page.locator('#atlas').isVisible()); await page.waitForTimeout(600); assert.equal(await text('#atlasTitle'), 'Whole region'); await page.screenshot({ path: `${out}/region-map.png` }); await page.keyboard.press('Escape');
  assert.equal(await page.locator('#trailList button').count(), 23); const was = await page.evaluate(() => document.body.dataset.run); await page.evaluate(() => document.querySelector('#trailList [data-v=hill1]').click()); await ran('region', was); await page.keyboard.down('w'); await page.waitForFunction(() => document.getElementById('trail').classList.contains('seen'), null, { timeout: 40000 }); assert.equal(await text('#trailName'), 'Hill 1');
  await page.waitForFunction(() => parseInt(document.getElementById('trailFar').textContent) > 5, null, { timeout: 60000 }); await page.screenshot({ path: `${out}/region-hill.png` }); await page.keyboard.up('w');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /^Build/.test(b.textContent.trim())).click()); await page.waitForFunction(() => document.body.classList.contains('building'), null, { timeout: 30000 }); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/region-build.png` });
  await page.evaluate(() => document.querySelector('#go [data-v=park]').click()); await ran('park'); assert.ok(!await page.locator('.trails').first().isVisible()); assert.equal(await text('#dent'), '0');
  console.log('region: the map, a hill in the canyon against the clock, building, and back to the park'); await page.close();
}
// Races: chosen in the window, against real and gliding cars, on the track and in the park, and back to a free drive.
async function dragTest() {
  const page = await open({ width: 1200, height: 760 }); await page.waitForFunction(() => document.body.dataset.time);
  page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  const phase = p => page.waitForFunction(p => document.body.dataset.drag === p, p, { timeout: 90000 }), over = async () => { await page.locator('#dragEnd').waitFor({ timeout: 100000 }); return JSON.parse(await page.evaluate(() => document.body.dataset.slip)); };
  // Two engines in the same car, the computer at both wheels.
  await page.locator('#menu .dragOpen').click(); await page.click('#dragWho [data-v=auto]'); await page.click('#dragLength [data-v="201.17"]'); await page.selectOption('#drag0vehicle', 'sports'); await page.selectOption('#drag0rest', 'stock'); await page.selectOption('#drag0engine', 'stock'); await page.click('#dragSame'); await page.selectOption('#drag1engine', 'cams');
  const words = await page.locator('#drag1says').textContent(); assert.ok(/hp/.test(words) && words !== await page.locator('#drag0says').textContent()); assert.ok(await page.locator('#drag1engine option').count() > 5); assert.ok(!await page.locator('#dragDriverBox').isVisible()); await page.screenshot({ path: `${out}/drag-setup.png` });
  await page.click('#dragGo'); await phase('lights'); await page.screenshot({ path: `${out}/drag-lights.png` }); await phase('go'); await page.waitForFunction(() => parseFloat(document.getElementById('lane0speed').textContent) > 80, null, { timeout: 60000 }); await page.screenshot({ path: `${out}/drag-go.png` });
  const first = await over(); assert.equal(first.winner, 1); assert.ok(first.t[0] > first.t[1] + 0.1 && first.t[1] > 5, JSON.stringify(first)); assert.match(await page.locator('#dragResult').textContent(), /Stage 2 wins/); await page.screenshot({ path: `${out}/drag-slip.png` });
  // The player goes too early, then properly.
  await page.click('#dragOther'); assert.equal(await page.locator('#dragBestRows tr').count(), 2); await page.click('#dragWho [data-v=me]'); await page.selectOption('#drag1vehicle', 'suv'); await page.click('#dragGo'); await phase('lights'); await page.keyboard.down('w');
  const red = await over(); assert.equal(red.winner, 1); assert.ok(red.go[0] < 0); assert.match(await page.locator('#dragSummary').textContent(), /red light/); await page.keyboard.up('w');
  await page.click('#dragAgain'); await phase('lights'); await phase('go'); await page.keyboard.down('w'); const mine = await over(); await page.keyboard.up('w'); assert.equal(mine.winner, 0); assert.ok(mine.go[0] > 0); assert.ok(Math.abs(mine.t[0] - first.t[0]) < 0.5, `${mine.t[0]} by hand, ${first.t[0]} by the computer`); await page.screenshot({ path: `${out}/drag-won.png` });
  await page.keyboard.press('k'); await page.waitForTimeout(800); assert.ok(await page.evaluate(() => document.body.classList.contains('replaying'))); await page.keyboard.press('k');
  await page.click('#dragEnd .dragLeave'); await page.waitForFunction(() => /^drive-/.test(document.body.dataset.run) && !document.body.classList.contains('strip')); assert.ok(!await page.locator('#drag').isVisible());
  // The rivals: gears set on the strip, one of them beaten, on to the next.
  await page.locator('#menu .dragOpen').evaluate(b => b.click()); await page.click('#dragWho [data-v=rivals]'); assert.equal(await page.locator('#dragRivals button').count(), 13); assert.ok(!await page.locator('#drag1vehicle').isVisible()); await page.selectOption('#drag0vehicle', 'sports'); await page.click('#dragRivals [data-v=runabout]');
  const says = () => page.locator('#drag0guess').textContent(), plain = await says(); assert.match(plain, /About \d+\.\d s/); await page.selectOption('#drag0gears', 'own'); assert.ok(await page.locator('#drag0cogRows .cog').count() > 3); await page.locator('#drag0final').fill('200'); assert.notEqual(await says(), plain); await page.screenshot({ path: `${out}/drag-rivals.png` });
  await page.click('#drag0find'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/drag-gears.png` }); await page.click('#dragGo'); await phase('lights'); await page.screenshot({ path: `${out}/drag-rival-line.png` }); await phase('go'); await page.keyboard.down('w'); const beat = await over(); await page.keyboard.up('w'); assert.equal(beat.winner, 0); assert.equal(beat.rival, 'runabout'); await page.screenshot({ path: `${out}/drag-beaten.png` });
  await page.click('#dragNext'); await phase('lights'); assert.match(await page.locator('#lane1name').textContent(), /Brandt/); assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('dragBeaten'))['201.17']).join()), 'runabout'); assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('drag')).entries[0].gears.final === 200));
  await page.locator('#dragOther').evaluate(b => b.click()); await page.click('#dragWho [data-v=me]'); await page.keyboard.press('Escape'); await page.locator('.inStrip .dragLeave').first().evaluate(b => b.click()); await page.waitForFunction(() => !document.body.classList.contains('strip'));
  // An engine from the workshop's shelf, after the page has been loaded again.
  await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.locator('#menu .dragOpen').click(); assert.equal(await page.inputValue('#drag1vehicle'), 'suv'); await page.selectOption('#drag1engine', { index: (await page.locator('#drag1engine option').count()) - 1 }); await page.click('#dragGo'); await phase('go');
  await page.setViewportSize({ width: 390, height: 780 }); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/drag-phone.png` });
  console.log('drag: engines compared, red light, won by hand, back to free drive'); await page.close();
}
/** A meeting point of our own: as much of a Nostr relay as is needed. */
async function relay() {
  const { createHash } = await import('node:crypto'), all = new Set(), kept = [];
  const s = createServer().on('upgrade', (q, socket) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const me = { subs: new Map(), say: o => { const b = Buffer.from(JSON.stringify(o)), h = b.length < 126 ? Buffer.from([129, b.length]) : b.length < 65536 ? Buffer.from([129, 126, b.length >> 8, b.length & 255]) : undefined; if (h && !socket.destroyed) socket.write(Buffer.concat([h, b])); } }; all.add(me); let left = Buffer.alloc(0), text = '';
    const fits = (f, e) => (!f.kinds || f.kinds.includes(e.kind)) && (!f.since || e.created_at >= f.since) && Object.entries(f).every(([k, v]) => k[0] !== '#' || e.tags.some(t => t[0] === k.slice(1) && v.includes(t[1])));
    socket.on('data', d => { left = Buffer.concat([left, d]); for (;;) {
      if (left.length < 2) return; let n = left[1] & 127, at = 2; if (n === 126) { if (left.length < 4) return; n = left.readUInt16BE(2); at = 4; } else if (n === 127) { if (left.length < 10) return; n = Number(left.readBigUInt64BE(2)); at = 10; } if (left.length < at + 4 + n) return;
      const mask = left.subarray(at, at + 4), body = Buffer.from(left.subarray(at + 4, at + 4 + n)).map((x, i) => x ^ mask[i % 4]), op = left[0] & 15, end = left[0] & 128; left = left.subarray(at + 4 + n); if (op === 8) { socket.end(); return; } if (op > 2) continue; text += Buffer.from(body).toString(); if (!end) continue; const m = JSON.parse(text); text = '';
      if (m[0] === 'EVENT') { me.say(['OK', m[1].id, true, '']); kept.push(m[1]); for (const o of all) for (const [id, fs] of o.subs) if (fs.some(f => fits(f, m[1]))) o.say(['EVENT', id, m[1]]); } else if (m[0] === 'REQ') { me.subs.set(m[1], m.slice(2)); for (const e of kept) if (e.kind < 20000 && m.slice(2).some(f => fits(f, e))) me.say(['EVENT', m[1], e]); me.say(['EOSE', m[1]]); } else if (m[0] === 'CLOSE') me.subs.delete(m[1]);
    } }); socket.on('close', () => all.delete(me)); socket.on('error', () => {});
  }).listen(0); return s;
}
async function duoTest() {
  const r = await relay(), size = { width: 900, height: 620 }, [host, guest] = await Promise.all([open(size), open(size)]), v = page => num(page, 'v'), role = (page, w) => page.waitForFunction(w => document.body.dataset.duo === w, w, { timeout: 60000 }), run = page => page.evaluate(() => document.body.dataset.run);
  for (const p of [host, guest]) { p.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); }); await p.waitForFunction(() => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); }
  await guest.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'sports'; e.dispatchEvent(new Event('change')); });
  // By code. The guest gets the code wrong first.
  assert.ok(await host.locator('#multi .duoStart').isVisible() && !await host.locator('#multi .duoLeave').isVisible()); await host.locator('#menu .duoOpen').click(); await host.screenshot({ path: `${out}/duo-first.png` }); await host.click('#duoHost'); const code = await host.locator('#duoCode').textContent(); assert.match(code, /^[0-9A-Z]{4}-[0-9A-Z]{4}$/); await host.screenshot({ path: `${out}/duo-code.png` });
  await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', 'nonsense!'); await guest.click('#duoJoin'); assert.match(await guest.locator('#duoSays').textContent(), /eight/); await guest.fill('#duoEnter', code.toLowerCase()); await guest.click('#duoJoin');
  await Promise.all([role(host, 'host'), role(guest, 'guest')]); await guest.waitForFunction(() => document.body.dataset.vehicle === 'sports sedan' && document.getElementById('duoSetup').open === false && Number(document.body.dataset.time) > 0.5, null, { timeout: 60000 }); assert.equal(await host.evaluate(() => document.body.dataset.vehicle), 'sedan sports');
  // Each drives the own car.
  await guest.keyboard.down('w'); await guest.waitForFunction(() => Number(document.getElementById('v').textContent) > 20, null, { timeout: 40000 }); assert.ok(await v(host) < 2, 'the host stands still'); await host.screenshot({ path: `${out}/duo-host.png` }); await guest.screenshot({ path: `${out}/duo-guest.png` });
  await guest.waitForFunction(() => Number(document.getElementById('dent').textContent) > 5, null, { timeout: 60000 }); await guest.keyboard.up('w'); await guest.waitForTimeout(800); assert.equal(await host.locator('#dent').textContent(), '0'); await guest.waitForFunction(() => Number(document.getElementById('v').textContent) < 1, null, { timeout: 40000 }); let mine, theirs; for (let i = 0; i < 40; i++) { [mine, theirs] = [await guest.locator('#dent').textContent(), await host.locator('#otherCar').textContent()]; if (theirs.includes(`Dent ${mine} cm`)) break; await guest.waitForTimeout(250); } assert.ok(theirs.includes(`Dent ${mine} cm`), `${mine} / ${theirs}`); await guest.screenshot({ path: `${out}/duo-crashed.png` });
  await host.keyboard.press('p'); assert.match(await host.locator('#note').textContent(), /cannot be paused/); await host.keyboard.down('w'); await host.waitForFunction(() => Number(document.getElementById('v').textContent) > 15, null, { timeout: 40000 }); await host.keyboard.up('w');
  await guest.keyboard.press('q'); await host.keyboard.press('/'); await host.waitForFunction(() => document.body.dataset.signals === '31', null, { timeout: 10000 }); await guest.waitForFunction(() => document.body.dataset.signals === '13', null, { timeout: 10000 }); await guest.screenshot({ path: `${out}/duo-signals.png` }); // each sees the friend's indicators
  // Repairing starts both again; another car, too.
  let was = await run(host); await guest.keyboard.press('r'); await host.waitForFunction(w => document.body.dataset.run !== w, was); await guest.waitForFunction(() => document.getElementById('dent').textContent === '0', null, { timeout: 40000 });
  await guest.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'bus'; e.dispatchEvent(new Event('change')); }); await Promise.all([[host, 'sedan bus'], [guest, 'bus sedan']].map(([p, w]) => p.waitForFunction(w => document.body.dataset.vehicle === w, w, { timeout: 60000 }))); await guest.waitForFunction(() => Number(document.body.dataset.time) > 0.5); await guest.keyboard.press('o'); await Promise.all([host, guest].map(p => p.waitForFunction(() => document.body.dataset.doors?.startsWith('1.0/1.0'), null, { timeout: 20000 }))); assert.equal(await host.locator('#doors').isVisible(), false); await guest.keyboard.press('o'); await Promise.all([host, guest].map(p => p.waitForFunction(() => document.body.dataset.doors?.startsWith('0.0/0.0'), null, { timeout: 20000 }))); // the friend's bus opens and shuts its doors for both
  await guest.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'tank'; e.dispatchEvent(new Event('change')); }); await Promise.all([[host, 'sedan tank'], [guest, 'tank sedan']].map(([p, w]) => p.waitForFunction(w => document.body.dataset.vehicle === w, w, { timeout: 60000 }))); await guest.waitForFunction(() => Number(document.body.dataset.time) > 0.5); await guest.screenshot({ path: `${out}/duo-tank.png` });
  // The guest's page builds the nature park for itself.
  await guest.keyboard.press('n'); assert.match(await guest.locator('#note').textContent(), /host chooses/); await host.keyboard.press('n'); await Promise.all([host, guest].map(p => p.waitForFunction(() => /^park-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 1, null, { timeout: 90000 }))); await guest.waitForTimeout(1500); await guest.screenshot({ path: `${out}/duo-park.png` }); await host.screenshot({ path: `${out}/duo-park-host.png` });
  await guest.click('.inDuo .duoLeave'); await host.waitForFunction(() => !document.body.dataset.duo); await guest.waitForFunction(() => /^drive-/.test(document.body.dataset.run) && !document.body.dataset.duo && Number(document.body.dataset.time) > 0.3); assert.match(await host.locator('#note').textContent(), /left/);
  // By hand, without a meeting point.
  for (const p of [host, guest]) { await p.keyboard.press('Escape'); await p.locator('#menu .duoOpen').click(); await p.click('#duoHand'); } await host.click('#duoInvite'); await host.waitForFunction(() => document.getElementById('duoMine').value.length > 50); await host.screenshot({ path: `${out}/duo-hand.png` });
  await guest.click('#duoAnswer'); await guest.fill('#duoTheirs', await host.inputValue('#duoMine')); await guest.click('#duoPaste'); await guest.waitForFunction(() => document.getElementById('duoMine').value.length > 50); await host.fill('#duoTheirs', await guest.inputValue('#duoMine')); await host.click('#duoPaste'); await Promise.all([role(host, 'host'), role(guest, 'guest')]);
  await guest.waitForFunction(() => Number(document.body.dataset.time) > 0.5); await host.close(); await guest.waitForFunction(() => !document.body.dataset.duo, null, { timeout: 40000 });
  // A link with a code in it.
  await guest.goto(guest.url().split('#')[0] + '#join=K7PM3QXD'); await guest.reload(); await guest.waitForFunction(() => document.getElementById('duoEnter').value === 'K7PM-3QXD' && document.getElementById('duoSetup').open);
  console.log('duo: by code and by hand, driven, crashed, repaired, in the park, and left'); await guest.close(); r.close(); r.closeAllConnections();
}
/** Two players in the off-road canyon: both at the start of a trail, each with an own clock, and back there together. */
async function duoRoughTest() {
  const r = await relay(), size = { width: 900, height: 620 }, [host, guest] = await Promise.all([open(size), open(size)]), role = (page, w) => page.waitForFunction(w => document.body.dataset.duo === w, w, { timeout: 60000 }), both = f => Promise.all([host, guest].map(f)), seen = p => p.waitForFunction(() => document.getElementById('trail').classList.contains('seen'), null, { timeout: 60000 });
  await both(async p => { await p.waitForFunction(() => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); });
  await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await host.locator('#duoCode').textContent(); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin'); await Promise.all([role(host, 'host'), role(guest, 'guest')]);
  await host.evaluate(() => document.querySelector('#duoPlaces [data-v=offroad]').click()); await both(p => p.waitForFunction(() => /^offroad-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 1, null, { timeout: 90000 }));
  await guest.evaluate(() => document.querySelector('#trailList [data-v=hill1]').click()); assert.match(await guest.locator('#note').textContent(), /host chooses/); const run = () => guest.evaluate(() => document.body.dataset.run);
  let was = await run(); await host.evaluate(() => document.querySelector('#trailList [data-v=hill1]').click()); await guest.waitForFunction(w => document.body.dataset.run !== w && Number(document.body.dataset.time) > 0.5, was, { timeout: 30000 });
  await host.keyboard.down('w'); await seen(host); assert.ok(!await guest.locator('#trail').isVisible(), 'only the host has started'); await host.waitForTimeout(2500); await guest.screenshot({ path: `${out}/duo-rough.png` }); await guest.keyboard.down('w'); await seen(guest); assert.equal(await guest.locator('#trailName').textContent(), 'Hill 1'); await both(p => p.keyboard.up('w'));
  was = await run(); await guest.keyboard.press('r'); await guest.waitForFunction(w => document.body.dataset.run !== w && Number(document.body.dataset.time) > 0.5, was, { timeout: 30000 }); await guest.keyboard.down('w'); await seen(guest); await guest.keyboard.up('w'); assert.equal(await guest.locator('#trailName').textContent(), 'Hill 1'); // the guest came back to the same hill
  was = await run(); await host.evaluate(() => document.querySelector('#trailList [data-v=mud]').click()); await guest.waitForFunction(w => document.body.dataset.run !== w && Number(document.body.dataset.time) > 0.5, was, { timeout: 30000 }); const tiles = p => p.evaluate(() => Number(document.body.dataset.ruts.split(' ')[0]));
  await host.keyboard.down('w'); await guest.waitForFunction(() => Number(document.body.dataset.ruts.split(' ')[0]) >= 6, null, { timeout: 60000 }); await host.keyboard.up('w'); await host.keyboard.down(' '); await host.waitForTimeout(2500); await host.keyboard.up(' '); await guest.screenshot({ path: `${out}/duo-ruts.png` }); assert.ok(Math.abs(await tiles(host) - await tiles(guest)) <= 2, `${await tiles(host)} ${await tiles(guest)}`);
  await host.evaluate(() => document.querySelector('#trailList [data-v=level]').click()); await guest.waitForFunction(() => Number(document.body.dataset.ruts.split(' ')[0]) <= 5, null, { timeout: 30000 }); /* what is left is under the wheels */
  console.log('duo offroad: both on a hill, each with an own clock, and back to its start'); await both(p => p.close()); r.close(); r.closeAllConnections();
}
async function derbyTest() {
  const page = await open({ width: 1100, height: 720 }), data = k => page.evaluate(k => document.body.dataset[k], k), text = id => page.locator('#' + id).textContent(), until = (f, a) => page.waitForFunction(f, a, { timeout: 90000 }); await until(() => document.body.dataset.time); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  await page.locator('#menu .derbyOpen').click(); await page.locator('#derbyCount').fill('5'); assert.ok(await page.locator('#derbyMany').isVisible()); await page.locator('#derbyCount').fill('3'); assert.ok(!await page.locator('#derbyMany').isVisible()); await page.click('#derbyBold [data-v="0.9"]'); await page.screenshot({ path: `${out}/derby-setup.png` }); await page.click('#derbyGo');
  await until(() => document.body.dataset.derby === 'grid' && document.getElementById('count').textContent); assert.equal((await data('vehicle')).split(' ').length, 4); assert.equal(await page.locator('#standings li').count(), 4); await page.screenshot({ path: `${out}/derby-grid.png` });
  await until(() => document.body.dataset.derby === 'run'); await page.keyboard.down('w'); await until(() => Number(document.getElementById('v').textContent) > 15); await page.waitForTimeout(2500); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/derby-run.png` });
  // Whoever stands still is out: here the player, in the end.
  await page.keyboard.down(' '); await until(() => /out in/.test(document.getElementById('raceSays').textContent)); await until(() => !document.getElementById('raceEnd').hidden); await page.keyboard.up(' '); assert.match(await text('raceResult'), /You (came|won)/); assert.equal(await page.locator('#raceTable tr').count(), 4); await page.screenshot({ path: `${out}/derby-end.png` });
  const was = await data('run'); await page.click('#raceAgain'); await until(w => document.body.dataset.run !== w && document.body.dataset.derby === 'grid', was); assert.ok(!await page.locator('#raceEnd').isVisible()); await page.click('.inDerby .derbyLeave'); await until(() => /^drive-/.test(document.body.dataset.run) && !document.body.dataset.derby); console.log('derby: started, driven, out, started again and left'); await page.close();
}
/** Two players in the police chase: the host runs away, then the roles are swapped. */
async function duoHuntTest() {
  const r = await relay(), size = { width: 900, height: 620 }, [host, guest] = await Promise.all([open(size), open(size)]), both = f => Promise.all([host, guest].map(f)), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 120000 }), text = (p, id) => p.locator('#' + id).textContent();
  await both(async p => { await until(p, () => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); });
  await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await text(host, 'duoCode'); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin'); await both(p => until(p, () => document.body.dataset.duo && Number(document.body.dataset.time) > 0.3));
  await guest.evaluate(() => document.querySelector('.huntOpen').click()); assert.match(await text(guest, 'note'), /host chooses/); await host.evaluate(() => document.querySelector('.huntOpen').click()); await host.click('#huntRole [data-v=run]'); await host.click('#huntWhere [data-v=park]'); await host.click('#huntHelp [data-v="0"]'); assert.ok(!await host.locator('#huntCar').isVisible()); await host.screenshot({ path: `${out}/duo-hunt-setup.png` }); await host.click('#huntGo');
  await both(p => until(p, () => document.body.dataset.hunt === 'run')); assert.match(await text(host, 'huntTitle'), /run away/); assert.match(await text(guest, 'huntTitle'), /police/); await guest.keyboard.down('w'); await host.keyboard.down('w'); await host.waitForTimeout(3500); await guest.screenshot({ path: `${out}/duo-hunt-guest.png` }); await host.keyboard.up('w');
  // The host stands still beside the police: that is an arrest, or it is over for not getting on.
  await guest.waitForTimeout(1500); await guest.keyboard.up('w'); await both(async p => p.keyboard.down(' ')); await both(p => until(p, () => document.body.dataset.pair)); assert.equal(await host.evaluate(() => document.body.dataset.pair), 'lost'); assert.equal(await guest.evaluate(() => document.body.dataset.pair), 'won'); await both(p => until(p, () => !document.getElementById('raceEnd').hidden)); await guest.screenshot({ path: `${out}/duo-hunt-end.png` }); await both(async p => p.keyboard.up(' '));
  await host.click('#raceAgain'); await both(p => until(p, () => document.body.dataset.hunt === 'count')); assert.match(await text(host, 'huntTitle'), /police/); assert.match(await text(guest, 'huntTitle'), /run away/); console.log('duo hunt: run away, arrested, and with roles swapped'); await both(p => p.close()); r.close(); r.closeAllConnections();
}
async function duoRaceTest() {
  const r = await relay(), size = { width: 900, height: 620 }, [host, guest] = await Promise.all([open(size), open(size)]), both = f => Promise.all([host, guest].map(f)), data = (p, k) => p.evaluate(k => document.body.dataset[k], k), text = (p, id) => p.locator('#' + id).textContent(), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 90000 });
  await both(async p => { await until(p, () => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); }); await guest.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'sports'; e.dispatchEvent(new Event('change')); });
  await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await text(host, 'duoCode'); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin'); await both(p => until(p, () => document.body.dataset.duo && / /.test(document.body.dataset.vehicle) && /^drive-/.test(document.body.dataset.run))); await both(p => until(p, () => document.body.dataset.duo && document.body.dataset.run !== 'drive-1' && !document.querySelector('dialog[open]'))); await until(guest, () => document.body.dataset.vehicle === 'sports sedan'); await guest.waitForTimeout(700);
  // The drag strip. Only the host can go there.
  await guest.keyboard.press('Escape'); await guest.locator('#menu .dragOpen').click(); assert.match(await text(guest, 'note'), /host chooses/); await guest.keyboard.press('Escape');
  await host.keyboard.press('Escape'); await host.locator('#menu .dragOpen').click(); assert.ok(!await host.locator('#dragLanes').isVisible()); await host.click('#dragLength [data-v="201.17"]'); await host.screenshot({ path: `${out}/duo-drag-setup.png` }); await host.click('#dragGo');
  await both(p => until(p, () => document.body.dataset.drag === 'lights')); assert.match(await text(host, 'lane0name'), /You: Sedan/); assert.match(await text(host, 'lane1name'), /Friend: Sports/); assert.match(await text(guest, 'lane0name'), /Friend: Sedan/); assert.match(await text(guest, 'lane1name'), /You: Sports/);
  await both(async p => { await until(p, () => document.body.dataset.drag === 'go'); await p.keyboard.down('w'); }); await guest.waitForTimeout(2500); await both((p, k) => p.screenshot({ path: `${out}/duo-drag-${k ? 'guest' : 'host'}.png` })); await both(p => until(p, () => !document.getElementById('dragEnd').hidden)); await both(p => p.keyboard.up('w'));
  const [a, b] = await both(p => data(p, 'slip').then(JSON.parse)); assert.deepEqual(a, b, 'both see the same slip'); assert.equal(await text(b.winner === 1 ? guest : host, 'dragResult'), 'You won!'); assert.equal(await text(b.winner === 1 ? host : guest, 'dragResult'), 'Your friend won'); await guest.screenshot({ path: `${out}/duo-slip.png` });
  let was = await data(host, 'run'); await guest.click('#dragAgain'); await until(host, w => document.body.dataset.run !== w && document.body.dataset.drag === 'lights', was); assert.ok(!await guest.locator('#dragEnd').isVisible());
  // A race: it waits until the other computer has built the landscape, too.
  await host.keyboard.press('Escape'); await host.locator('#menu .raceOpen').click(); assert.ok(!await host.locator('#raceCount').isVisible()); await host.click('#raceSetup [data-v=circuit]'); await host.locator('#raceLaps').fill('1'); await host.click('#raceGo');
  await both(p => until(p, () => document.body.dataset.race === 'grid' && document.getElementById('count').textContent)); await both(p => p.keyboard.down('w')); await both(p => until(p, () => document.body.dataset.race === 'race')); assert.equal(await guest.locator('#standings li').count(), 2); assert.match(await text(guest, 'standings'), /You/); assert.match(await text(guest, 'standings'), /Your friend/);
  await until(guest, () => Number(document.getElementById('v').textContent) > 50); await both((p, k) => p.screenshot({ path: `${out}/duo-race-${k ? 'guest' : 'host'}.png` })); const places = await both(p => text(p, 'racePlaceNow')); assert.deepEqual(...await both(p => p.evaluate(() => document.body.dataset.build))); assert.deepEqual([...places].sort(), ['1st', '2nd']);
  was = await data(host, 'run'); await guest.keyboard.press('r'); await until(host, w => document.body.dataset.run !== w, was); await guest.waitForTimeout(2500); assert.equal(await data(guest, 'race'), 'race', 'a repair does not start the race again'); await both(p => p.keyboard.up('w'));
  await guest.close(); await until(host, () => !document.body.dataset.duo && !document.body.dataset.race); console.log('duo races: strip and track, same lights, same results'); await host.close(); r.close(); r.closeAllConnections();
}
async function cableTest() {
  const page = await open({ width: 1100, height: 720 }), text = id => page.locator('#' + id).textContent(), until = (f, a) => page.waitForFunction(f, a, { timeout: 60000 }), state = w => until(w => (document.body.dataset.cable ?? '') === w, w), long = async () => parseFloat(await text('cableLong')); await until(() => document.body.dataset.time); page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  await page.keyboard.press('Escape'); await page.keyboard.press('Enter'); await state('aiming'); assert.ok(await page.locator('#cableAim').isVisible());
  // Something is under the mouse wherever it points at the ground, and the other car somewhere.
  const box = await page.locator('#view').boundingBox(); let found; for (let y = 0.2; y < 0.35 && !found; y += 0.025) for (let x = 0.5; x < 0.95 && !found; x += 0.05) { await page.mouse.move(box.x + box.width * x, box.y + box.height * y); await page.waitForTimeout(250); if (/Sedan/.test(await text('cableSees'))) found = [box.x + box.width * x, box.y + box.height * y]; }
  await page.screenshot({ path: `${out}/cable-aim.png` }); assert.ok(found, `the other car can be pointed at: ${await text('cableSees')}`); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/cable-aim.png` }); await page.mouse.click(...found); await state('held'); assert.match(await text('cableName'), /Sedan/); const before = await long(); assert.ok(before > 5);
  await page.keyboard.down('.'); await page.waitForTimeout(3500); await page.screenshot({ path: `${out}/cable-winch.png` }); await page.keyboard.up('.'); assert.ok(await long() < before - 1, 'the winch pulls in'); const now = await long(); await page.keyboard.down(','); await page.waitForTimeout(1200); await page.keyboard.up(','); assert.ok(await long() > now + 0.4); await page.screenshot({ path: `${out}/cable-loose.png` });
  await page.keyboard.press('Enter'); await state(''); await page.keyboard.press('Enter'); await state('aiming'); await page.keyboard.press('Escape'); await state(''); assert.ok(!await page.locator('#menu').isVisible());
  await page.click('#cableOn'); await state('aiming'); await page.click('#cableNear'); await state('held'); await page.keyboard.down('w'); await page.waitForTimeout(3000); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/cable-tow.png` });
  await page.keyboard.press('k'); await until(() => document.body.classList.contains('replaying')); assert.ok(!await page.locator('#cable').isVisible()); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/cable-replay.png` }); await page.keyboard.press('k'); await page.keyboard.press('r'); await state(''); console.log('cable: pointed, hooked, pulled in, let out, towed and let go'); await page.close();
}
async function duoCableTest() {
  const r = await relay(), size = { width: 900, height: 620 }, [host, guest] = await Promise.all([open(size), open(size)]), both = f => Promise.all([host, guest].map(f)), text = (p, id) => p.locator('#' + id).textContent(), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 90000 });
  await both(async p => { await until(p, () => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); }); await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await text(host, 'duoCode'); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin');
  await both(p => until(p, () => document.body.dataset.duo && document.body.dataset.run !== 'drive-1' && Number(document.body.dataset.time) > 1 && !document.querySelector('dialog[open]')));
  await guest.keyboard.press('Enter'); await until(guest, () => document.body.dataset.cable === 'aiming'); await guest.keyboard.press('Enter'); await until(guest, () => document.body.dataset.cable === 'held'); assert.match(await text(guest, 'cableName'), /Sedan/); assert.equal(await host.evaluate(() => document.body.dataset.cable), '');
  await guest.keyboard.down('w'); await guest.waitForTimeout(3500); await both((p, k) => p.screenshot({ path: `${out}/duo-cable-${p === host ? 'host' : 'guest'}.png` })); await guest.keyboard.up('w'); assert.ok(Number(await text(host, 'v')) > 1 || Number(await text(guest, 'v')) >= 0); await guest.keyboard.press('Enter'); await until(guest, () => !document.body.dataset.cable); console.log('duo cable: the guest tows the host'); await both(p => p.close()); r.close(); r.closeAllConnections();
}
// The city for two: both see the traffic, only the host sets it, and the guest drives in it.
// The car of the one who invited burns: both see the fire truck come, and both see the fire go out.
async function duoBrigadeTest() {
  const r = await relay(), size = { width: 1000, height: 660 }, [host, guest] = await Promise.all([open(size), open(size)]), both = f => Promise.all([host, guest].map(f)), data = (p, k) => p.evaluate(k => document.body.dataset[k], k), text = (p, id) => p.locator('#' + id).textContent(), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 100000 });
  const root = host.url(); await host.goto(`${root}#at=366,-76,0,40`); await host.reload();
  await both(async p => { p.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); }); await until(p, () => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); }); await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await text(host, 'duoCode'); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin');
  await both(p => until(p, () => document.body.dataset.duo && document.body.dataset.run !== 'drive-1' && Number(document.body.dataset.time) > 0.5 && !document.querySelector('dialog[open]')));
  await host.keyboard.press('Escape'); await host.locator('#go [data-v=city]').click(); await both(p => until(p, () => /^city-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 0.4)); await host.locator('aside section .fireEase').selectOption('always');
  await host.locator('#view').click({ position: { x: 500, y: 400 } }); await host.keyboard.down('s'); await until(host, () => document.body.dataset.fire === 'on'); await host.keyboard.up('s'); await both(p => until(p, () => document.body.dataset.brigade === 'drive')); await both(p => until(p, () => /fire truck is on its way/.test(document.getElementById('note').textContent)));
  await both(p => until(p, () => document.body.dataset.brigade === 'spray')); await host.waitForTimeout(2500); await both(p => p.screenshot({ path: `${out}/duo-brigade-${p === host ? 'host' : 'guest'}.png` })); await both(p => until(p, () => document.body.dataset.brigade === 'away')); assert.equal(await data(host, 'fire'), 'out');
  console.log('duo brigade: both saw the fire truck come and the fire go out'); await both(p => p.close()); r.close(); r.closeAllConnections();
}
async function duoCityTest() {
  const r = await relay(), size = { width: 1000, height: 660 }, [host, guest] = await Promise.all([open(size), open(size)]), both = f => Promise.all([host, guest].map(f)), data = (p, k) => p.evaluate(k => document.body.dataset[k], k), text = (p, id) => p.locator('#' + id).textContent(), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 100000 });
  await both(async p => { p.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); }); await until(p, () => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); }); await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await text(host, 'duoCode'); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin');
  await both(p => until(p, () => document.body.dataset.duo && document.body.dataset.run !== 'drive-1' && Number(document.body.dataset.time) > 0.5 && !document.querySelector('dialog[open]')));
  await host.keyboard.press('Escape'); await host.locator('#go [data-v=city]').click(); await both(p => until(p, () => /^city-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 1)); await both(async p => { assert.equal(await data(p, 'traffic'), '60'); assert.equal(await data(p, 'police'), 'calm'); });
  await both(p => p.screenshot({ path: `${out}/duo-city-${p === host ? 'host' : 'guest'}.png` })); const shown = p => p.evaluate(() => [...document.querySelectorAll('.traffic')].some(e => getComputedStyle(e).display !== 'none')); assert.ok(await shown(host), 'the host sets the traffic'); assert.ok(!await shown(guest), 'the guest does not');
  await guest.keyboard.down('w'); await until(guest, () => Number(document.getElementById('v').textContent) > 25); await both(p => p.screenshot({ path: `${out}/duo-city-${p === host ? 'host' : 'guest'}-drive.png` })); await guest.keyboard.up('w'); await both(p => until(p, () => Number(document.getElementById('dent').textContent) > 0)); // it stood behind the host's car and ran into it: both see the damage
  await guest.waitForTimeout(4000); const left = Number(await data(guest, 'fuel')); assert.ok(left > 40 && left < 60, `${left}`); await guest.keyboard.down('s'); await until(guest, () => Number(document.getElementById('v').textContent) > 5); await guest.keyboard.up('s'); // it backs up from standing
  await guest.locator('aside section .fuelOn').uncheck(); await until(guest, () => document.body.dataset.fuel === ''); assert.ok(Number(await data(host, 'fuel')) > 40, 'each has a switch of their own'); await guest.locator('aside section .fuelOn').check(); await until(guest, () => Number(document.body.dataset.fuel) > 59 && Number(document.body.dataset.fuel) <= 60);
  await guest.click('#map'); await guest.waitForTimeout(500); { const b = await guest.locator('#atlasView').boundingBox(); await guest.mouse.click(b.x + b.width * 0.62, b.y + b.height * 0.62); } await guest.keyboard.press('Escape'); await guest.waitForTimeout(500); assert.ok(await data(guest, 'way') && Number(await data(guest, 'wayFar')) > 30); assert.ok(!await data(host, 'way'), 'each has a waypoint of their own');
  await guest.keyboard.press('k'); await guest.waitForTimeout(1200); assert.match(await text(guest, 'tapeAt'), / of /); await guest.screenshot({ path: `${out}/duo-city-replay.png` }); await guest.keyboard.press('Escape');
  // The host lets other vehicles drive: the guest sees them too.
  await host.locator('aside .traffic .kinds summary').click(); await host.locator('aside .traffic .kinds button', { hasText: 'All' }).click(); await both(p => until(p, () => document.body.dataset.kinds.split(',').length > 6)); await guest.screenshot({ path: `${out}/duo-city-kinds.png` });
  await host.keyboard.press('Escape'); await host.locator('#go [data-v=park]').click(); await both(p => until(p, () => /^park-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 0.3)); assert.ok(!await shown(host)); await both(p => p.screenshot({ path: `${out}/duo-city-left-${p === host ? 'host' : 'guest'}.png` }));
  console.log('duo city: together in traffic, driven, played back, and on to the park'); await both(p => p.close()); r.close(); r.closeAllConnections();
}
async function parkCableTest() {
  const page = await open({ width: 1000, height: 680 }), until = (f, a) => page.waitForFunction(f, a, { timeout: 90000 }); await until(() => document.body.dataset.time); await page.keyboard.press('Escape'); await page.keyboard.press('n'); await until(() => /^park-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 1);
  await page.keyboard.press('Enter'); await until(() => document.body.dataset.cable === 'aiming'); await page.keyboard.press('Enter'); await until(() => document.body.dataset.cable === 'held' || document.getElementById('note').textContent); console.log('park cable:', await page.locator('#cableName').textContent(), await page.locator('#note').textContent()); await page.keyboard.down('.'); await page.waitForTimeout(3000); await page.screenshot({ path: `${out}/park-cable.png` }); await page.keyboard.up('.'); await page.close();
  const phone = await open({ width: 390, height: 780 }, { isMobile: true, hasTouch: true }); await phone.waitForFunction(() => document.body.dataset.time); await phone.evaluate(() => document.getElementById('menu').close()); await phone.evaluate(() => document.getElementById('cableOn').click()); await phone.waitForFunction(() => document.body.dataset.cable === 'aiming'); await phone.screenshot({ path: `${out}/phone-cable-aim.png` }); await phone.locator('#cableNear').tap(); await phone.waitForFunction(() => document.body.dataset.cable === 'held'); await phone.waitForTimeout(500); await phone.screenshot({ path: `${out}/phone-cable.png` }); await phone.close();
}
async function duoDerbyTest() {
  const r = await relay(), size = { width: 900, height: 620 }, [host, guest] = await Promise.all([open(size), open(size)]), both = f => Promise.all([host, guest].map(f)), data = (p, k) => p.evaluate(k => document.body.dataset[k], k), text = (p, id) => p.locator('#' + id).textContent(), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 90000 });
  await both(async p => { await until(p, () => document.body.dataset.time); await p.evaluate(u => { window.duoRelays = [u]; }, `ws://localhost:${r.address().port}`); }); await guest.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'sports'; e.dispatchEvent(new Event('change')); });
  await host.locator('#menu .duoOpen').click(); await host.click('#duoHost'); const code = await text(host, 'duoCode'); await guest.locator('#menu .duoOpen').click(); await guest.fill('#duoEnter', code); await guest.click('#duoJoin'); await both(p => until(p, () => document.body.dataset.duo && document.body.dataset.run !== 'drive-1' && !document.querySelector('dialog[open]'))); await until(guest, () => document.body.dataset.vehicle === 'sports sedan'); await guest.waitForTimeout(700);
  await host.keyboard.press('Escape'); await host.locator('#menu .derbyOpen').click(); await host.locator('#derbyCount').fill('2'); await host.click('#derbyGo'); await both(p => until(p, () => document.body.dataset.derby === 'grid' && document.getElementById('count').textContent));
  assert.equal(await data(host, 'vehicle'), 'sedan sports sedan hatch'); assert.equal(await data(guest, 'vehicle'), 'sports sedan sedan hatch'); for (const p of [host, guest]) { assert.equal(await p.locator('#standings li').count(), 4); assert.match(await text(p, 'standings'), /You.*Crusher|Crusher.*You/s); assert.match(await text(p, 'standings'), /Your friend/); }
  await both(p => until(p, () => document.body.dataset.derby === 'run')); await guest.keyboard.down('w'); await until(guest, () => Number(document.getElementById('v').textContent) > 15); await guest.waitForTimeout(2500); await guest.keyboard.up('w'); await both((p, k) => p.screenshot({ path: `${out}/duo-derby-${k ? 'guest' : 'host'}.png` })); const was = await data(host, 'run'); await guest.keyboard.press('r'); assert.match(await text(guest, 'note'), /No repairs/); assert.equal(await data(host, 'run'), was);
  await both(p => p.keyboard.down(' ')); await both(p => until(p, () => !document.getElementById('raceEnd').hidden)); await both(p => p.keyboard.up(' ')); await guest.click('#raceAgain'); await until(host, w => document.body.dataset.run !== w && document.body.dataset.derby === 'grid', was); await until(guest, () => document.body.dataset.derby === 'grid');
  await guest.close(); await until(host, () => !document.body.dataset.duo && !document.body.dataset.derby); console.log('duo derby: two players and two computers in one arena'); await host.close(); r.close(); r.closeAllConnections();
}
/** Through the city: traffic, police and opponents at the same time. */
async function cityRaceTest() {
  const page = await open({ width: 1200, height: 760 }); await page.addInitScript(() => { const own = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage'); Object.defineProperty(Worker.prototype, 'onmessage', { ...own, set(f) { own.set.call(this, e => { if (window.caught && e.data.race) { const r = e.data.race; r.phase = 'over'; r.busted = true; r.order.forEach(o => { if (o.who < 0) o.out = true; }); } f.call(this, e); }); } }); });
  await page.reload(); await page.waitForFunction(() => document.body.dataset.time); const data = k => page.evaluate(k => document.body.dataset[k], k), phase = (v, ms = 120000) => page.waitForFunction(v => document.body.dataset.race === v, v, { timeout: ms });
  await page.locator('#menu .raceOpen').click(); assert.equal(await page.locator('#courseCity button').count(), 5); assert.equal(await page.locator('#raceTown').isVisible(), false); await page.click('#raceSetup [data-v=dash]'); assert.ok(await page.locator('#raceTown').isVisible()); assert.equal(await page.locator('#raceLapsRow').isVisible(), false);
  await page.locator('#raceTown input[type=range]').fill('40'); await page.locator('#raceCount').fill('4'); await page.click('#racePlace [data-v=first]'); await page.screenshot({ path: `${out}/cityrace-setup.png` }); await page.click('#raceGo'); await phase('grid'); await page.waitForFunction(() => document.getElementById('count').textContent, null, { timeout: 60000 });
  assert.match(await data('run'), /^city-/); assert.equal(await page.locator('#standings li').count(), 5); assert.ok(await page.locator('.traffic.park').isVisible()); assert.equal(await page.locator('#gauge').isVisible(), false, 'no fuel in a race'); await page.screenshot({ path: `${out}/cityrace-grid.png` });
  await page.locator('#view').click({ position: { x: 500, y: 500 } }); await page.keyboard.down('w'); await phase('race'); assert.ok(Number(await data('traffic')) >= 30, `${await data('traffic')} cars`); assert.equal(await page.locator('#dent').textContent(), '0'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 50, null, { timeout: 90000 }); await page.screenshot({ path: `${out}/cityrace-go.png` });
  await page.keyboard.up('w'); const run = await data('run'); await page.keyboard.press('r'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.3, run, { timeout: 60000 }); assert.equal(await data('race'), 'race', 'a repair does not start it again');
  await page.evaluate(() => { window.caught = true; }); await page.locator('#raceEnd').waitFor(); assert.equal(await page.locator('#raceResult').textContent(), 'Busted'); await page.screenshot({ path: `${out}/cityrace-busted.png` }); await page.evaluate(() => { window.caught = false; });
  await page.locator('.racePick .raceLeave').evaluate(b => b.click()); await page.waitForFunction(() => !document.body.dataset.race && document.body.dataset.fuel && document.body.dataset.run.startsWith('city-'), null, { timeout: 60000 }); assert.equal(await page.locator('#race').isVisible(), false); console.log('cityrace: through the traffic, stopped by the police, and back to driving around'); await page.close();
}
async function raceTest() {
  const page = await open({ width: 1200, height: 760 }); await page.waitForFunction(() => document.body.dataset.time);
  page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  const slide = (id, n) => page.locator('#' + id).fill(String(n)), state = () => page.evaluate(() => document.body.dataset.race);
  await page.locator('#menu .raceOpen').click(); assert.ok(await page.locator('#raceSetup').isVisible());
  await page.click('#raceSetup [data-v=circuit]'); await slide('raceCount', 7); await slide('raceBold', 80); await slide('raceLaps', 2); assert.equal(await page.locator('#raceBold').getAttribute('aria-valuetext'), 'Aggressive');
  for (const v of ['limo', 'suv']) await page.click(`#raceCars [data-v=${v}]`); await page.click('#raceClass [data-v=mixed]'); await page.screenshot({ path: `${out}/race-setup.png` });
  await page.click('#raceGo'); await page.waitForFunction(() => document.body.dataset.race === 'grid' && document.getElementById('count').textContent, null, { timeout: 90000 }); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/race-grid.png` });
  assert.equal(await page.locator('#standings li').count(), 8); assert.ok(!await page.locator('#laps').isVisible());
  await page.keyboard.down('w'); await page.waitForFunction(() => document.body.dataset.race === 'race', null, { timeout: 60000 }); assert.equal(await page.locator('#dent').textContent(), '0');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 60, null, { timeout: 90000 }); await page.screenshot({ path: `${out}/race-go.png` });
  await page.keyboard.press('r'); await page.waitForTimeout(3000); assert.equal(await state(), 'race', 'a repair does not start the race again'); await page.keyboard.up('w');
  await page.locator('.racePick .raceOpen').click(); await page.click('#raceSetup [data-v=summit]'); assert.ok(!await page.locator('#raceLapsRow').isVisible()); await page.click('#raceClass [data-v=street]'); await page.click('#racePlace [data-v=first]'); await page.click('#raceGo');
  await page.waitForFunction(() => document.body.dataset.race === 'grid' && document.getElementById('count').textContent, null, { timeout: 90000 }); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/race-street.png` }); assert.ok(!await page.locator('.traffic.park').isVisible());
  await page.waitForFunction(() => document.body.dataset.race === 'race', null, { timeout: 60000 }); await page.waitForFunction(() => /^[5-8]/.test(document.getElementById('racePlaceNow').textContent), null, { timeout: 90000 }); await page.screenshot({ path: `${out}/race-street-go.png` });
  await page.locator('.racePick .raceLeave').click(); await page.waitForFunction(() => !document.body.dataset.race && document.body.dataset.traffic === '60', null, { timeout: 90000 }); await page.waitForTimeout(500); assert.ok(!await page.locator('#race').isVisible()); await page.screenshot({ path: `${out}/race-after.png` });
  // The end of a race, without driving the whole of it: what the worker reports is changed on its way.
  await page.addInitScript(() => { const own = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage'); Object.defineProperty(Worker.prototype, 'onmessage', { ...own, set(f) { own.set.call(this, e => { if (window.finished && e.data.race) { const r = e.data.race; r.phase = 'over'; r.done = 83.4; r.order.forEach((o, i) => { if (i < 3) o.time = 81 + i; if (o.who < 0) o.time = 83.4; }); r.place = 3; } f.call(this, e); }); } }); });
  await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.evaluate(() => { const e = document.querySelector('[data-pick=vehicle]'); e.value = 'tank'; e.dispatchEvent(new Event('change')); }); await page.waitForTimeout(500);
  await page.locator('#menu .raceOpen').click(); await page.click('#raceSetup [data-v=circuit]'); await slide('raceCount', 3); await page.click('#raceGo'); await page.waitForFunction(() => document.body.dataset.race === 'race', null, { timeout: 90000 }); await page.waitForTimeout(1500);
  await page.evaluate(() => { window.finished = true; }); await page.locator('#raceEnd').waitFor(); assert.equal(await page.locator('#raceResult').textContent(), 'You finished 3rd'); await page.screenshot({ path: `${out}/race-end.png` });
  console.log('race: on the track and in the park, and back to the traffic'); await page.close();
}
async function parkTest() {
  const page = await open({ width: 1000, height: 660 });
  page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  await page.waitForFunction(() => document.body.dataset.time);
  await page.click('[data-v=park]');
  await page.waitForFunction(() => /^park-/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 0.3, null, { timeout: 90000 });
  assert.equal(await page.locator('#dent').textContent(), '0');
  assert.ok(await page.locator('#map').isVisible(), 'the map is shown');
  assert.ok(await page.evaluate(() => { const c = document.getElementById('map'); return new Set(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).size > 50; }), 'the map is drawn');
  await page.screenshot({ path: `${out}/park.png` });
  assert.equal(await page.evaluate(() => document.body.dataset.traffic), '60', 'traffic drives in the park');
  assert.equal(await page.evaluate(() => document.body.dataset.police), 'calm', 'police are on patrol'); assert.match(await page.locator('#limit').textContent(), /^(130|80|60|40)$/);
  await page.locator('aside section .cops').uncheck(); await page.waitForFunction(() => document.body.dataset.police === 'off'); // the rest of this test drives as it likes
  assert.equal(await page.evaluate(() => localStorage.getItem('police')), 'off');
  for (const [n, says] of [[150, '150 cars'], [0, 'None'], [30, '30 cars']]) {
    await page.locator('.traffic.park input[type=range]').fill(String(n));
    await page.waitForFunction(n => document.body.dataset.traffic === String(n), n, { timeout: 20000 });
    assert.equal(await page.locator('.traffic.park label output').textContent(), says);
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('traffic')), '30');
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 25, null, { timeout: 60000 });
  await page.screenshot({ path: `${out}/park-drive.png` });
  await page.keyboard.up('w');
  // The free camera: leaves the car, flies, looks around, and the arrow keys still drive.
  const pixels = async () => (await page.screenshot({ clip: { x: 0, y: 120, width: 500, height: 400 } })).toString('base64');
  await page.click('#fly'); assert.equal(await page.evaluate(() => document.body.dataset.flying), 'true');
  assert.match(await page.locator('#hint').textContent(), /Free camera/);
  await page.keyboard.down('e'); await page.keyboard.down('s'); await page.waitForTimeout(1500); await page.keyboard.up('e'); await page.keyboard.up('s'); await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/park-fly.png` });
  const before = await pixels();
  await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(420, 340, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300);
  assert.notEqual(await pixels(), before, 'dragging looks around');
  await page.waitForFunction(() => Number(document.getElementById('v').textContent) < 15, null, { timeout: 60000 });
  await page.keyboard.down('w'); await page.waitForTimeout(1200); assert.ok(Number(await page.locator('#v').textContent()) < 15, 'W flies the camera, not the car'); await page.keyboard.up('w');
  const rolled = await page.evaluate(() => document.body.dataset.run); await page.keyboard.press('r'); // it has rolled on without a driver, perhaps into the trees
  await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.2, rolled, { timeout: 60000 });
  assert.equal(await page.evaluate(() => document.body.dataset.flying), 'true', 'repairing the car leaves the camera alone');
  await page.keyboard.down('ArrowUp'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 20, null, { timeout: 60000 }); await page.keyboard.up('ArrowUp');
  await page.keyboard.press('z'); assert.equal(await page.evaluate(() => document.body.dataset.flying), 'false');
  await page.waitForTimeout(500); await page.screenshot({ path: `${out}/park-flown.png` });
  const run = await page.evaluate(() => document.body.dataset.run);
  await page.keyboard.press('r');
  await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.2, run, { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/park-repaired.png` });
  await page.keyboard.press('0'); // and back to the test area
  await page.waitForFunction(() => /^drive-/.test(document.body.dataset.run), null, { timeout: 60000 });
  assert.ok(!await page.locator('#map').isVisible());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/park-left.png` });
  console.log('park: drove, repaired and left');
  await page.close();
}
// The city: builds, drives in its traffic, shows map and limit, can be heard, repairs, plays back, and leads to the park and back.
async function cityTest() {
  const page = await open({ width: 1000, height: 660 }), there = (id, t = 0.3) => page.waitForFunction(([id, t]) => document.body.dataset.run.startsWith(id + '-') && Number(document.body.dataset.time) > t, [id, t], { timeout: 90000 });
  page.on('console', m => { if (/useProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
  await page.waitForFunction(() => document.body.dataset.time); await page.click('[data-v=city]'); await there('city');
  assert.equal(await page.locator('#dent').textContent(), '0'); assert.equal(await page.evaluate(() => document.body.dataset.traffic), '60'); assert.equal(await page.evaluate(() => document.body.dataset.police), 'calm');
  assert.match(await page.locator('#limit').textContent(), /^(130|60|50|30)$/); await page.locator('aside section .cops').uncheck();
  assert.ok(await page.evaluate(() => { const c = document.getElementById('map'); return new Set(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).size > 50; }), 'the map is drawn'); await page.screenshot({ path: `${out}/city.png` });
  await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('v').textContent) > 35, null, { timeout: 60000 }); await page.screenshot({ path: `${out}/city-drive.png` }); assert.ok(await page.evaluate(() => window.loudest) > 0.02); await page.keyboard.up('w');
  await page.keyboard.press('k'); await page.waitForTimeout(1200); assert.match(await page.locator('#tapeAt').textContent(), / of /); await page.screenshot({ path: `${out}/city-replay.png` }); await page.keyboard.press('Escape');
  const run = await page.evaluate(() => document.body.dataset.run); await page.keyboard.press('r'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.time) > 0.2, run, { timeout: 60000 });
  await page.keyboard.press('n'); await there('park'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/city-to-park.png` }); await page.keyboard.press('n'); await there('city'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/city-again.png` });
  await page.keyboard.press('1'); await there('wall', 0.1); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/city-left.png` }); console.log('city: drove, heard, played back, to the park and back'); await page.close();
}
// The other gas pedal: W keeps to the posted limit, tapped twice it gives full power, tapped once it keeps to the limit again.
async function pedalTest() {
  const page = await open({ width: 1000, height: 660 }), kmh = () => page.evaluate(() => Number(document.getElementById('v').textContent)), limit = () => page.evaluate(() => Number(document.getElementById('limit').textContent)), says = async (t, ms = 5000) => page.waitForFunction(t => document.getElementById('gasSays').textContent === t && !document.getElementById('gasSays').hidden, t, { timeout: ms }), // The keys as a finger presses them: from here outside, each press would wait for a picture of this slow browser.
    press = ways => page.evaluate(ways => { for (const way of ways) { document.body.dispatchEvent(new KeyboardEvent(way, { code: 'KeyW', key: 'w', bubbles: true, cancelable: true })); const t = performance.now(); while (performance.now() - t < 70); } }, ways), tap = () => press(['keydown', 'keyup']);
  await page.waitForFunction(() => document.body.dataset.time); assert.equal(await page.locator('#gasSays').isVisible(), false); await page.locator('#gasWayMenu [data-v=limit]').click(); assert.equal(await page.locator('#gasWayMenu [data-v=limit]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#gasSays').isVisible(), false, 'nothing is posted here'); await page.locator('#go [data-v=city]').click(); await page.waitForFunction(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.3, null, { timeout: 90000 }); await page.locator('aside section .cops').uncheck(); await says('To the limit');
  await page.evaluate(() => { const r = [...document.querySelectorAll('section .traffic input[type=range], .traffic input[type=range]')]; for (const i of r) { i.value = '0'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } });
  await page.locator('#view').click({ position: { x: 500, y: 500 } }); const posted = await limit(); assert.ok(posted > 20); await page.keyboard.down('w'); let most = 0, last = 0; const t0 = Date.now(); while (Date.now() - t0 < 25000 && (last = await kmh()) < posted - 4) await page.waitForTimeout(200); await page.waitForTimeout(1500);
  for (let k = 0; k < 8; k++) { most = Math.max(most, await kmh() - await limit()); await page.waitForTimeout(150); } console.log(`pedal: ${last} km/h where ${posted} is posted, never more than ${most} over`); await page.screenshot({ path: `${out}/pedal.png` }); assert.ok(last > posted * 0.55 && most <= 4, `${last} of ${posted}, ${most} over`);
  await page.keyboard.up('w'); await page.waitForTimeout(500); await press(['keydown', 'keyup', 'keydown']); await says('Full power'); assert.equal(await page.evaluate(() => document.body.dataset.gas), 'full'); await page.waitForTimeout(700); await press(['keyup']); await page.waitForTimeout(500); await says('Full power'); await page.screenshot({ path: `${out}/pedal-full.png` });
  await tap(); await says('To the limit'); await page.keyboard.press('Escape'); await page.locator('#gasWayMenu [data-v=full]').click(); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.getElementById('gasSays').hidden); console.log('pedal: twice for full power, once for the limit'); await page.close();
}
// Fuel: fills up at a pump in the city, runs dry, tears its tank on a wall, leaves a trail, and can be switched off.
async function fuelTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), data = k => page.evaluate(k => document.body.dataset[k], k), fuel = () => data('fuel').then(Number), is = (k, v, ms = 60000) => page.waitForFunction(([k, v]) => document.body.dataset[k] === v, [k, v], { timeout: ms });
  const start = async (at, map = 'city') => { await page.goto(`${root}#at=${at}`); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.locator(`#go [data-v=${map}]`).click(); await page.waitForFunction(m => document.body.dataset.run.startsWith(m + '-') && Number(document.body.dataset.time) > 0.4 && document.body.dataset.fuel, map, { timeout: 90000 }); if (await page.locator('aside section .cops').isChecked()) await page.locator('aside section .cops').uncheck(); };
  await start('275.2,-68,90,20'); await is('pump', 'near'); assert.ok(Math.abs(await fuel() - 20) < 0.5); assert.match(await page.locator('#gauge').innerText(), /20 L/); assert.equal(await page.locator('#fuelName').textContent(), 'Gasoline'); assert.equal(await page.locator('#hint').isVisible(), false);
  await page.keyboard.press('f'); await is('pump', 'on'); await page.waitForFunction(() => Number(document.body.dataset.fuel) > 26); await page.screenshot({ path: `${out}/fuel-pump.png` }); await page.locator('#pumpGo').click(); await is('pump', 'near'); const had = await fuel(); assert.ok(had > 25 && had < 59, `${had}`); assert.equal(await page.locator('#forces').isVisible(), false, 'beside a pump F is for the pump');
  await page.keyboard.press('f'); await is('pump', 'full'); assert.equal(await page.locator('#pumpGo').isVisible(), false); await page.keyboard.press('k'); await page.waitForTimeout(900); assert.equal(await page.locator('#gauge').isVisible(), false); await page.screenshot({ path: `${out}/fuel-replay.png` }); await page.keyboard.press('Escape'); console.log('fuel: filled up');
  await page.locator('aside section .fuelOn').uncheck(); await is('fuel', ''); assert.equal(await page.locator('#gauge').isVisible(), false); await page.locator('aside section .fuelHaste').isDisabled().then(assert.ok); await page.locator('aside section .fuelOn').check(); await page.waitForFunction(() => Number(document.body.dataset.fuel) > 59); await page.locator('aside section .fuelHaste').selectOption('30');
  await start('131.7,-135,90,0.9'); assert.equal(await page.locator('aside section .fuelHaste').inputValue(), '30', 'remembered'); assert.ok(await page.locator('#gauge').evaluate(e => e.classList.contains('low'))); assert.match(await page.locator('#gaugeSays').textContent(), /^Gas station: /);
  await page.locator('#view').click({ position: { x: 500, y: 400 } }); await page.keyboard.down('w'); await page.waitForFunction(() => /Out of fuel/.test(document.body.dataset.faults), null, { timeout: 60000 }); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/fuel-dry.png` }); assert.equal(await page.locator('#stuck').isVisible(), false); assert.ok(!/Engine dead/.test(await data('faults')));
  const run = await data('run'); await page.keyboard.press('r'); await page.waitForFunction(r => document.body.dataset.run !== r && Number(document.body.dataset.fuel) > 59, run); console.log('fuel: ran dry, and repairing fills it up');
  await start('366,-76,0,40'); await page.keyboard.down('s'); await page.waitForFunction(() => /Fuel tank leaks/.test(document.body.dataset.faults), null, { timeout: 60000 }); await page.keyboard.up('s'); await page.waitForTimeout(2500); assert.ok(Number(await data('wet')) > 0); assert.equal(await page.locator('#fuelRangeName').textContent(), 'Empty in'); await page.screenshot({ path: `${out}/fuel-leak.png` });
  const was = await fuel(); await page.waitForTimeout(2000); assert.ok(await fuel() < was - 0.1); await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('#go [data-v=wall], #walls [data-v=wall]').click()); await page.waitForFunction(() => document.body.dataset.run.startsWith('wall-')); await is('fuel', ''); assert.equal(await page.locator('#gauge').isVisible(), false); console.log('fuel: a torn tank leaks; crash tests go without'); await page.close();
}
// Fire: a torn tank burns when it is set so, the car blackens, the engine dies, the replay goes back to before it, repairing ends it, and it can be switched off.
async function fireTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), data = k => page.evaluate(k => document.body.dataset[k], k), is = (v, ms = 60000) => page.waitForFunction(v => (document.body.dataset.fire ?? '') === v, v, { timeout: ms });
  const start = async at => { await page.goto(`${root}#at=${at}`); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.locator('#go [data-v=city]').click(); await page.waitForFunction(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.4 && document.body.dataset.fuel, null, { timeout: 90000 }); };
  const crash = async () => { await page.keyboard.down('s'); await page.waitForFunction(() => /Fuel tank leaks/.test(document.body.dataset.faults), null, { timeout: 60000 }); await page.keyboard.up('s'); };
  await start('366,-76,0,40'); const how = page.locator('aside section .fireEase'); assert.equal(await how.inputValue(), 'sometimes'); assert.equal(await page.locator('#menu .fireEase').inputValue(), 'sometimes'); await how.selectOption('always'); assert.equal(await page.evaluate(() => localStorage.getItem('fire')), 'always'); await page.locator('#view').click({ position: { x: 500, y: 400 } });
  await crash(); await is('on'); assert.match(await page.locator('#gaugeSays').textContent(), /On fire/); assert.match(await data('faults'), /on fire/); await page.waitForFunction(() => /Engine dead/.test(document.body.dataset.faults), null, { timeout: 60000 }); assert.match(await data('faults'), /Flat tire/); await page.screenshot({ path: `${out}/fire.png` }); console.log('fire: the car burns, its engine is dead');
  await page.keyboard.press('k'); await page.waitForTimeout(600); await page.screenshot({ path: `${out}/fire-replay.png` }); await page.locator('#tapeSlide').evaluate(e => { e.value = '0'; e.dispatchEvent(new Event('input')); }); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/fire-before.png` }); await page.keyboard.press('Escape');
  const run = await data('run'); await page.keyboard.press('r'); await page.waitForFunction(r => document.body.dataset.run !== r, run); await is(''); await page.waitForTimeout(500); assert.ok(!/on fire|Engine dead/.test(await data('faults'))); console.log('fire: repairing ends it');
  await start('366,-76,0,40'); assert.equal(await how.inputValue(), 'always', 'remembered'); await how.selectOption('never'); await page.locator('#view').click({ position: { x: 500, y: 400 } }); await crash(); await page.waitForTimeout(5000); assert.equal(await data('fire') ?? '', ''); await page.locator('aside section .fuelOn').uncheck(); assert.ok(await how.isDisabled()); console.log('fire: switched off, nothing burns');
}
// A car burns after a crash: a fire truck comes by itself, says so, puts the fire out and drives off. With the switch off nobody comes.
async function brigadeTest() {
  const page = await open({ width: 1000, height: 660 }), root = page.url(), data = k => page.evaluate(k => document.body.dataset[k] ?? '', k), phase = (v, ms = 150000) => page.waitForFunction(v => v.includes(document.body.dataset.brigade), v, { timeout: ms }), note = () => page.locator('#note').textContent();
  const start = async (at, map) => { await page.goto(`${root}#at=${at}`); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.locator(`#go [data-v=${map}]`).click(); await page.waitForFunction(m => document.body.dataset.run.startsWith(m + '-') && Number(document.body.dataset.time) > 0.4 && document.body.dataset.fuel, map, { timeout: 90000 }); };
  const crash = async () => { await page.locator('#view').click({ position: { x: 500, y: 400 } }); await page.keyboard.down('s'); await page.waitForFunction(() => document.body.dataset.fire === 'on', null, { timeout: 60000 }); await page.keyboard.up('s'); };
  await page.evaluate(() => { localStorage.setItem('fire', 'always'); localStorage.setItem('traffic', '40'); }); await start('366,-76,0,40', 'city'); const come = page.locator('aside section .brigadeOn'); assert.ok(await come.isChecked() && await page.locator('#menu .brigadeOn').isChecked()); assert.equal(await data('brigade'), ''); assert.match(await page.evaluate(() => document.querySelector('#menu .brigadeOn').closest('label')?.textContent ?? ''), /A fire truck comes/, 'with its words, in both looks');
  await crash(); await phase(['drive']); await page.waitForFunction(() => /A fire truck is on its way: \d+0 m\./.test(document.getElementById('note').textContent), null, { timeout: 20000 }); await page.screenshot({ path: `${out}/brigade-called.png` }); await phase(['spray']); assert.match(await note(), /The fire truck is here/); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/brigade-spray.png` }); console.log('brigade: it came', Number(await data('time')).toFixed(0), 's into the drive');
  await page.keyboard.press('k'); await page.waitForTimeout(700); await page.locator('#tapeSlide').evaluate(e => { e.value = String(e.max * 0.8); e.dispatchEvent(new Event('input')); }); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/brigade-replay.png` }); await page.keyboard.press('Escape');
  await phase(['away']); assert.equal(await data('fire'), 'out'); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/brigade-away.png` }); console.log('brigade: the fire is out after', Number(await data('time')).toFixed(0), 's');
  const run = await data('run'); await page.keyboard.press('r'); await page.waitForFunction(r => document.body.dataset.run !== r, run); await phase(['']);
  await come.uncheck(); assert.equal(await page.evaluate(() => localStorage.getItem('brigade')), 'off'); assert.ok(!await page.locator('#menu .brigadeOn').isChecked()); await start('366,-76,0,40', 'city'); assert.ok(!await come.isChecked(), 'remembered'); await crash(); await page.waitForTimeout(9000); assert.equal(await data('brigade'), ''); assert.equal(await data('fire'), 'on'); console.log('brigade: switched off, nobody comes'); await page.locator('aside section .fireEase').selectOption('never'); assert.ok(await come.isDisabled());
}
// Build mode on the maps: open it while driving, put things there, drag them, let nothing stand in a house, drive into them, change them, and find them again after a reload.
async function buildTest() {
  const page = await open({ width: 1200, height: 760 }); await page.waitForFunction(() => document.body.dataset.time);
  const plan = id => page.evaluate(id => JSON.parse(localStorage.getItem(`setup:${id}`)), id), at = i => page.evaluate(i => window.plannerAt(i), i), text = id => page.locator('#' + id).textContent(), driving = async (id, t = 0.5) => { await page.waitForFunction(([id, t]) => new RegExp(`^${id}-\\d`).test(document.body.dataset.run) && Number(document.body.dataset.time) > t, [id, t], { timeout: 60000 }); };
  const drag = async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); await page.mouse.move(...to); await page.mouse.up(); await page.waitForTimeout(150); }, type = async (k, v) => { await page.fill(`#values input[type=number][data-k=${k}]`, String(v)); await page.keyboard.press('Tab'); };
  await page.click('#go [data-v=drive]'); await driving('drive'); assert.equal(await text('build'), 'Build');
  await page.keyboard.press('+'); assert.equal(await page.evaluate(() => document.body.dataset.run), 'drive-build'); assert.equal(await text('crash'), 'Drive'); assert.match(await text('outlook'), /Add something/);
  assert.ok(!await page.locator('#map').isVisible() && !await page.locator('#signals').isVisible() && !await page.locator('#gear').isVisible() && await page.locator('#adds').isVisible()); assert.ok(await page.locator('#remove').isDisabled(), 'the own car stays');
  await page.click('#adds [data-v=wall]'); let [wall] = await plan('drive'); assert.ok(wall.x > 5 && wall.x < 30 && Math.abs(wall.y) < 6 && wall.dir === 270, `the wall lands in front of the car: ${JSON.stringify(wall)}`);
  const w = await at(1); await drag(w.middle, [w.middle[0] + 60, w.middle[1]]); assert.ok((await plan('drive'))[0].x > wall.x + 3, 'it follows the pointer'); await page.keyboard.press('Control+z'); assert.equal((await plan('drive'))[0].x, wall.x);
  await page.click('#adds [data-v=car]'); let car = (await plan('drive'))[1]; assert.equal(car.speed, 0); assert.ok(!car.me && (await plan('drive')).length === 2, 'the own car is not stored');
  const does = (row, name) => page.locator('#values .choice').nth(row).getByRole('button', { name, exact: true }).click(); await does(0, 'Crash test'); await does(2, 'When you are near'); await type('speed', 60); await type('near', 80); car = (await plan('drive'))[1]; assert.equal(car.speed, 60); assert.equal(car.near, 80); assert.ok(!car.auto);
  const c = await at(2), m = await at(0); await drag(c.middle, m.middle); assert.match(await text('outlook'), /overlap/); assert.ok(await page.locator('#crash').isDisabled()); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => document.body.dataset.run), 'drive-build', 'nothing begins like that'); await page.click('#undo');
  const x0 = (await at(0)).middle; await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w'); assert.ok((await at(0)).middle[1] > x0[1] + 15, 'W moves the map'); assert.equal(await page.evaluate(() => document.body.dataset.run), 'drive-build');
  await page.click('#items button >> nth=0'); const me = await at(0); await drag(me.middle, [me.middle[0] - 40, me.middle[1]]); await page.screenshot({ path: `${out}/build-drive.png` });
  await page.keyboard.press('Enter'); await driving('drive', 0.3); assert.equal(await text('build'), 'Build (2)'); assert.equal(await page.evaluate(() => document.body.dataset.vehicle), 'sedan sedan sedan'); assert.ok(await page.locator('#gear').isVisible());
  await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('dent').textContent) > 5, null, { timeout: 40000 }); await page.keyboard.up('w'); await page.screenshot({ path: `${out}/build-hit.png` });
  await page.waitForFunction(() => !document.getElementById('replay').disabled); await page.keyboard.press('k'); await page.waitForFunction(() => Number(document.body.dataset.replay) > 0); await page.keyboard.press('Escape');
  await page.keyboard.press('r'); await driving('drive'); assert.equal(await num(page, 'dent'), 0); assert.equal((await plan('drive')).length, 2);
  // In the city: what stands in a house is not allowed, the small map leads elsewhere, another car can be chosen, and parked cars make room.
  await page.click('#menuOpen'); await page.click('#buildMenu [data-v=city]'); await page.waitForFunction(() => document.body.dataset.run === 'city-build', null, { timeout: 60000 }); await page.waitForTimeout(600); assert.match(await page.locator('#buildMenu [data-v=drive] small').textContent(), /2 things/); assert.match(await text('outlook'), /Add something/); assert.ok(await page.locator('#map').isVisible());
  await page.click('#adds [data-v=dummy]'); await page.click('#breaks [data-v=bricks]'); await page.click('#adds [data-v=ramp]'); assert.equal((await plan('city')).length, 3); assert.match(await text('outlook'), /3 things/);
  await page.click('#items button >> nth=1'); const d = (await at(1)).middle; let blocked = ''; for (const by of [-150, -220, -300, 220, 300]) { await drag((await at(1)).middle, [d[0] + by, d[1] + 60]); if (/stands in a building/.test(blocked = await text('outlook'))) break; } assert.match(blocked, /The dummy stands in a building/); assert.ok(await page.locator('#crash').isDisabled()); await page.screenshot({ path: `${out}/build-blocked.png` });
  await page.click('#remove'); assert.ok(await page.locator('#crash').isEnabled());
  await page.selectOption('[data-pick=vehicle]', 'pickup'); assert.equal(await page.evaluate(() => document.body.dataset.run), 'city-build'); await page.waitForFunction(() => document.body.dataset.vehicle === 'pickup');
  await page.fill('#setupName', 'Mine'); await page.click('#saveSetup button'); await page.click('#clear'); assert.deepEqual(await plan('city'), []); await page.selectOption('#setups', 'sMine'); assert.equal((await plan('city')).length, 2); assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('setups')))), null, 'each map keeps its own');
  // The whole map, opened by its keys: a click on it goes there and closes it.
  { const was = (await at(0)).middle; await page.keyboard.press('Shift+M'); await page.locator('#atlas').waitFor(); await page.waitForTimeout(400); const b = await page.locator('#atlasView').boundingBox(); await page.screenshot({ path: `${out}/build-map.png` }); await page.mouse.click(b.x + b.width * 0.62, b.y + b.height * 0.45); await page.waitForTimeout(500); assert.ok(!await page.locator('#atlas').isVisible()); const now = (await at(0)).middle; assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) > 60, `${was} ${now}`); }
  const spot = (await at(0)).middle, r = await page.locator('#map').boundingBox(); await page.mouse.click(r.x + r.width * 0.3, r.y + r.height * 0.6); await page.waitForTimeout(400); assert.ok(Math.hypot(...(await at(0)).middle.map((v, k) => v - spot[k])) > 400, 'the small map leads elsewhere'); await page.keyboard.press('c'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/build-city.png` });
  await page.keyboard.press('+'); await driving('city', 1); assert.equal(await page.evaluate(() => document.body.dataset.vehicle), 'pickup'); await page.waitForFunction(() => Number(document.getElementById('limit')?.textContent) === 50, null, { timeout: 20000 });
  await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.click('#go [data-v=drive]'); await driving('drive'); assert.match(await text('note'), /still there: 2 things/); assert.equal(await text('build'), 'Build (2)');
  await page.keyboard.press('x'); await page.waitForFunction(() => document.body.dataset.run === 'center-edit'); assert.match(await text('outlook'), /First hit/, 'the crash test center has its own plan'); assert.ok(!await page.locator('#build').isVisible());
  // A car either keeps to the rules of the traffic, or goes its own way as in the crash test center, and then the plan says whom it hits, and when.
  const drop = async what => { if (await page.locator('#clear').isEnabled()) await page.click('#clear'); await page.click('#adds [data-v=car]'); await does(0, what); }, choices = n => page.locator('#values .choice').nth(n).locator('button').allTextContents();
  await page.click('#menuOpen'); await page.click('#buildMenu [data-v=drive]'); await page.waitForFunction(() => document.body.dataset.run === 'drive-build'); await drop('Crash test'); assert.deepEqual(await choices(0), ['Stays parked', 'Crash test']); let own = (await plan('drive'))[0]; assert.equal(own.auto, 'line'); assert.equal(own.speed, 50);
  await does(1, 'In a circle'); await type('ring', 80); own = (await plan('drive'))[0]; assert.equal(own.auto, 'ring'); assert.equal(own.ring, 80); assert.ok(!await page.locator('#values [data-k=near]').count()); await does(1, 'Straight on'); assert.equal((await plan('drive'))[0].auto, 'line');
  await page.click('#menuOpen'); await page.click('#buildMenu [data-v=city]'); await page.waitForFunction(() => document.body.dataset.run === 'city-build', null, { timeout: 60000 }); await page.waitForTimeout(500); await drop('Joins the traffic'); assert.deepEqual(await choices(0), ['Stays parked', 'Joins the traffic', 'Crash test']); own = (await plan('city'))[0]; assert.equal(own.auto, 'road'); assert.match(await text('values'), /red lights/); assert.ok(!await page.locator('#meets').count()); await page.screenshot({ path: `${out}/build-road.png` });
  await does(0, 'Crash test'); own = (await plan('city'))[0]; const toMe = await page.evaluate(() => window.plannerAt(0).middle), it = await at(1); await drag(it.handle, [it.middle[0] + (toMe[0] - it.middle[0]) * 0.8, it.middle[1] + (toMe[1] - it.middle[1]) * 0.8]); assert.match(await text('meets'), /It hits your car after \d\.\d s, if you stay where you are/); assert.match(await text('outlook'), /1 thing placed on this map\.\n.* car hits your car after \d\.\d s\./); await page.screenshot({ path: `${out}/build-aim.png` });
  { const says = () => page.waitForFunction(() => { const s = document.querySelector('#meets b')?.textContent; return s && !/Looking/.test(s) && s; }, null, { timeout: 20000 }).then(h => h.jsonValue()), found = [], stand = async car => { await page.evaluate(c => localStorage.setItem('setup:city', JSON.stringify([c])), car); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.click('#buildMenu [data-v=city]'); await page.waitForFunction(() => document.body.dataset.run === 'city-build', null, { timeout: 60000 }); await page.waitForTimeout(400); await page.click('#items button >> nth=1'); }; // the traffic that gets in between is foretold, and clear ways are called clear
    await says(); const mine = (await plan('city'))[0]; for (const [x, y, dir] of [[], [0, 8, 90], [-38, -180, 270], [0, -226, 90], [-20, -180, 270], [131, -100, 90]]) { if (x !== undefined) { if (found.some(s => /^Watch out/.test(s)) && found.some(s => /^No traffic/.test(s))) break; await stand({ ...mine, x, y, dir }); } for (const speed of [40, 50, 60]) { if (found.some(s => /^Watch out/.test(s)) && found.some(s => /^No traffic/.test(s))) break; await type('speed', speed); const s = await says(); found.push(s); if (/^Watch out/.test(s)) await page.screenshot({ path: `${out}/build-warned.png` }); } }
    console.log(`the traffic in the plan: ${[...new Set(found)].join(' | ')}`); assert.ok(found.some(s => /^Watch out: .* (gets|will probably get) in its way .*after \d+\.\d s\.$/.test(s)) && found.some(s => /^No traffic/.test(s))); await stand(mine); assert.match(await text('meets'), /It hits your car/); await says(); }
  await page.click('#crash'); await driving('city', 0.1); await page.waitForFunction(() => Number(document.getElementById('dent').textContent) > 3, null, { timeout: 60000 }); await page.screenshot({ path: `${out}/build-aimed.png` });
  await page.click('#menuOpen'); await page.click('#buildMenu [data-v=park]'); await page.waitForFunction(() => document.body.dataset.run === 'park-build', null, { timeout: 60000 }); await page.waitForTimeout(500); await drop('Joins the traffic'); assert.equal((await plan('park'))[0].auto, 'road');
  await page.click('#crash'); await driving('park', 9); assert.match(await page.evaluate(() => document.body.dataset.vehicle), /^\S+ \S+ sedan$/); await page.screenshot({ path: `${out}/build-away.png` }); assert.equal(await num(page, 'dent'), 0);
  const first = async (start, id, run) => { await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.evaluate(([start, id]) => document.querySelector(`#${start} [data-v=${id}]`).click(), [start, id]); await page.waitForFunction(run => document.body.dataset.run.startsWith(run), run, { timeout: 60000 }); }; // a map with a car on it is the first one after the page has been opened
  assert.ok((await plan('city')).some(i => i.kind === 'car') && (await plan('park')).some(i => i.kind === 'car')); await first('buildMenu', 'city', 'city-build'); await first('go', 'park', 'park-'); await driving('park');
  await page.close(); console.log('build: placed, dragged, blocked, driven into, saved and found again');
}

// The crash test center: place, drag, turn, type, undo, save, crash, read the results, and go back to the plan.
async function centerTest() {
  const page = await open({ width: 1200, height: 760 });
  await page.waitForFunction(() => document.body.dataset.time);
  await page.click('[data-v=center]');
  const plan = () => page.evaluate(() => JSON.parse(localStorage.getItem('setup')));
  assert.match(await page.locator('#outlook').textContent(), /First hit after 1\.0 s: the red car and the blue car/);
  await page.click('#clear');
  assert.ok(await page.locator('#crash').isDisabled(), 'nothing to start without a car');
  await page.click('#adds [data-v=car]');
  await page.click('#adds [data-v=wall]');
  let [car, wall] = await plan();
  assert.ok(Math.hypot(car.x - wall.x, car.y - wall.y) > 1.5, 'new things do not land on each other');
  // Drag the wall away to the right, then turn the car by its handle.
  const at = i => page.evaluate(i => window.plannerAt(i), i), drag = async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); await page.mouse.move(...to); await page.mouse.up(); };
  const w = await at(1); await drag(w.middle, [w.middle[0] + 200, w.middle[1] + 30]);
  assert.ok((await plan())[1].x > wall.x + 5, 'the wall follows the pointer');
  await page.click('#items button >> nth=0');
  const c = await at(0); await drag(c.handle, [c.middle[0], c.middle[1] - 90]);
  assert.equal((await plan())[0].dir, 0, 'the handle turns the car');
  await page.click('#undo'); assert.equal((await plan())[0].dir, 90, 'undo turns it back');
  const type = async (k, v) => { await page.fill(`#values input[type=number][data-k=${k}]`, String(v)); await page.keyboard.press('Tab'); };
  await type('speed', 60); await type('x', -16); await type('y', 0);
  await page.click('#items button >> nth=1'); await type('x', 2); await type('y', 0);
  assert.equal(await page.evaluate(() => document.body.dataset.run), 'center-edit', 'typed digits choose no other test');
  assert.match(await page.locator('#outlook').textContent(), /First hit after 0\.9 s: the red car and the wall/);
  await type('x', -15); assert.match(await page.locator('#outlook').textContent(), /overlap/); assert.ok(await page.locator('#crash').isDisabled());
  await page.click('#undo');
  await page.click('#adds [data-v=car]'); await type('speed', 0); await type('x', -2); await type('y', 6);
  await page.locator('#view').hover(); await page.keyboard.press('Shift+ArrowUp'); assert.equal((await plan())[2].y, 7, 'arrow keys move it');
  await page.fill('#setupName', 'Mine'); await page.click('#saveSetup button');
  await page.screenshot({ path: `${out}/center-plan.png` });
  await page.click('#crash');
  await page.waitForFunction(() => /^center-\d/.test(document.body.dataset.run) && Number(document.body.dataset.time) > 1.2, null, { timeout: 60000 });
  await page.keyboard.press('p'); await page.waitForTimeout(400);
  const row = i => page.locator(`#results tbody tr >> nth=${i}`).locator('td').allTextContents();
  const red = await row(0), parked = await row(1);
  assert.equal(red[1], '60'); assert.ok(Number(red[2]) > 50 && Number(red[4]) > 25, `results: ${red}`); assert.deepEqual(parked.slice(1), ['–', '–', '–', '0']);
  await page.screenshot({ path: `${out}/center-crash.png` });
  await page.click('#results button >> nth=1'); assert.match(await page.locator('#mine').textContent(), /Blue car/); assert.equal(await page.locator('#dent').textContent(), '0');
  for (let i = 0; i < 3; i++) { await page.keyboard.press('c'); await page.waitForTimeout(150); }
  await page.click('#change'); assert.equal((await plan()).length, 3, 'the plan is still there');
  await page.selectOption('#setups', 'e2'); assert.equal((await plan()).length, 5);
  await page.selectOption('#setups', 'sMine'); assert.equal((await plan()).length, 3);
  // Something breakable: added, made stronger, and hit.
  await page.click('#clear'); await page.click('#adds [data-v=car]'); await type('speed', 60); await type('x', -12); await type('y', 0);
  await page.click('#breaks [data-v=bricks]'); await type('x', 0); await type('y', 0); await type('hold', 50);
  assert.equal((await plan())[1].hold, 50); assert.match(await page.locator('#outlook').textContent(), /the red car and the brick wall/);
  const run = await page.evaluate(() => document.body.dataset.run); await page.click('#crash');
  await page.waitForFunction(was => document.body.dataset.run !== was && Number(document.body.dataset.time) > 0.9, run, { timeout: 60000 }); await page.keyboard.press('p'); await page.waitForTimeout(400);
  assert.equal((await row(0))[1], '60'); assert.ok(Number((await row(0))[2]) > 10); await page.screenshot({ path: `${out}/center-bricks.png` });
  await page.click('#change'); await page.selectOption('#setups', 'sMine');
  await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await page.keyboard.press('x');
  await page.waitForFunction(() => document.querySelectorAll('#items button').length === 3); // remembered
  await page.keyboard.press('0'); await page.waitForFunction(() => /^drive-/.test(document.body.dataset.run)); assert.ok(!await page.locator('#outlook').isVisible() && await page.locator('#crash').isEnabled());
  console.log('center: planned, crashed at', red.slice(1).join(' '), 'and went back');
  await page.close();
}
// Three pages at a time: without a graphics card every page is drawn by the processor.
const crashTest = async ([key, id, t]) => {
  const page = await open({ width: 1000, height: 660 });
  await page.waitForFunction(() => document.body.dataset.time);
  if (id === 'roll') { await page.evaluate(() => localStorage.setItem('dummies', '{"on":{"roll":false}}')); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); } // with two on board its lid just holds
  // Without a sound card the audio takes seconds to start: get that over with first.
  await page.waitForFunction(() => window.audio);
  await page.locator('#menu h1').click();
  await page.waitForFunction(() => window.audio.state === 'running');
  if (key) await page.keyboard.press(key); else await page.click(`[data-v=${id}]`);
  await page.waitForFunction(run => document.body.dataset.run === run, `${id}-2`); // run 1 is the automatic first crash
  await settle(page, t);
  // Sound follows the drawn pictures, and without a graphics card those can be a second apart.
  await page.waitForFunction(() => window.loudest > 0.05, null, { timeout: 15000 }).catch(() => assert.fail(`${id}: the crash can be heard`));
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${id}.png` });
  assert.ok(await num(page, 'dent') > 10, `${id}: dent shown`);
  assert.ok(await num(page, 'g') > (id === 'roll' ? 2 : 5), `${id}: force shown`);
  if (id !== 'rearend' && id !== 'tbone') assert.match(await page.locator('#parts').textContent(), /Came off|Hanging loose|torn/, `${id}: damaged parts listed`); // those hits only dent
  const two = ['headon', 'rearend', 'tbone'].includes(id);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('#cars figure:first-child path:not(.glass)')].some(p => !/255, 255, 255|srgb 1 1 1/.test(getComputedStyle(p).fill))), `${id}: damage picture is coloured`);
  assert.equal(await page.locator('#otherCar').isVisible(), two, `${id}: the other car is reported only when there is one`);
  if (two) assert.match(await page.locator('#otherCar').textContent(), /^Dent [1-9]/, `${id}: the other car is dented`);
  if (id === 'wall') { await page.keyboard.press('b'); await page.keyboard.press('b'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/beams.png` }); }
  console.log(id, 'dent', await num(page, 'dent'), 'cm, peak', await num(page, 'g'), 'g');
  await page.close();
};
// `npm run test:browser -- wall side` runs only those, so that parts can run side by side.
const only = process.argv.slice(2), wanted = id => !only.length || only.includes(id);
// The engines of other cars: heard when they are near, from their side, and never while the game is held.
async function enginesTest() {
  const page = await open({ width: 900, height: 600 }), root = page.url(), until = (f, a) => page.waitForFunction(f, a, { timeout: 90000 }), names = () => page.evaluate(() => (document.body.dataset.engines ?? '').split(' ').filter(Boolean));
  await page.addInitScript(() => { // what comes out of every place in the stereo picture
    const make = AudioContext.prototype.createStereoPanner, all = []; AudioContext.prototype.createStereoPanner = function () { const p = make.call(this), split = this.createChannelSplitter(2), ears = [0, 1].map(k => { const a = new AnalyserNode(this, { fftSize: 8192 }); split.connect(a, k); return a; }); p.connect(split); all.push(ears); return p; };
    const wave = new Float32Array(8192); window.sides = () => all.map(ears => ears.map(a => { a.getFloatTimeDomainData(wave); return Math.sqrt(wave.reduce((s, x) => s + x * x, 0) / wave.length); })); window.near = () => Math.max(0, ...window.sides().flat());
  });
  const city = async traffic => { await page.evaluate(n => { localStorage.clear(); localStorage.setItem('traffic', n); }, traffic); await page.goto(`${root}#at=131.7,-135,1.5708&seed=3`); await page.reload(); await until(() => document.body.dataset.time); await page.locator('#go [data-v=city]').click(); await until(() => document.body.dataset.run.startsWith('city-') && Number(document.body.dataset.time) > 0.5); };
  await city('0'); await page.waitForTimeout(3000); assert.deepEqual(await names(), []); assert.equal(await page.evaluate(() => window.near()), 0, 'an empty city');
  await city('150'); await until(() => window.near() > 0.004 && document.body.dataset.engines); let most = 0, apart = 0; for (let i = 0; i < 40; i++) { const all = await page.evaluate(() => window.sides()); for (const [l, r] of all) { most = Math.max(most, l, r); if (l + r > 0.004) apart = Math.max(apart, Math.abs(l - r) / (l + r)); } await page.waitForTimeout(150); } assert.ok(most < 0.3 && apart > 0.2, `${most} ${apart}`); console.log(`engines: ${(await names()).join(', ')}; at most ${most.toFixed(3)}, ${(apart * 100).toFixed(0)} % to one side`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(900); assert.ok(await page.evaluate(() => window.near()) < 0.0005, 'the menu holds them'); await page.keyboard.press('Escape'); await until(() => window.near() > 0.0015);
  await page.keyboard.press('k'); await page.waitForTimeout(900); assert.ok(await page.evaluate(() => window.near()) < 0.0005, 'a still picture is silent'); await page.locator('#tapeSlide').evaluate(e => { e.value = String(Math.max(0, Number(e.max) - 1.5)); e.dispatchEvent(new Event('input')); }); await page.keyboard.press(' '); await until(() => window.near() > 0.0006); await page.keyboard.press('Escape'); // the last second and a half once more
  // Opponents: on the grid of a race, in the other lane, and all around.
  await page.evaluate(() => localStorage.clear()); await page.goto(root); await page.reload(); await until(() => document.body.dataset.time); await page.locator('#menu .raceOpen').click(); await page.click('#raceSetup [data-v=circuit]'); await page.locator('#raceCount').fill('5'); await page.click('#raceGo'); await until(() => (document.body.dataset.engines ?? '').split(' ').length >= 3 && window.near() > 0.004);
  await page.reload(); await until(() => document.body.dataset.time); await page.locator('#menu .dragOpen').click(); await page.click('#dragWho [data-v=me]'); await page.selectOption('#drag1vehicle', 'sports'); await page.click('#dragGo'); await until(() => document.body.dataset.engines === 'sports' && window.near() > 0.004);
  await page.reload(); await until(() => document.body.dataset.time); await page.locator('#menu .derbyOpen').click(); await page.locator('#derbyCount').fill('3'); await page.click('#derbyGo'); await until(() => document.body.dataset.derby === 'run' && (document.body.dataset.engines ?? '').split(' ').length === 3);
  await page.close();
}

/** Which vehicles drive in the traffic, and people at the bus stops. */
async function kindsTest() {
  const page = await open({ width: 1200, height: 800 }), until = (f, a) => page.waitForFunction(f, a, { timeout: 90000 }), ticked = where => page.locator(`${where} .kinds input:checked`).evaluateAll(l => l.map(o => o.value)), only = kinds => until(k => document.body.dataset.kinds === k, kinds);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('traffic', '90'); }); await page.reload(); await until(() => document.body.dataset.time);
  // In the menu, before a place has been chosen.
  await page.locator('#menu .kinds summary').click(); assert.deepEqual(await ticked('#menu'), ['sedan', 'hatch', 'suv', 'sports', 'truck', 'bus']); for (const k of ['sedan', 'hatch', 'suv', 'sports', 'truck']) await page.locator(`#menu .kinds input[value=${k}]`).uncheck();
  await page.locator('#menu .kinds input[value=bus]').click(); assert.deepEqual(await ticked('#menu'), ['bus'], 'the last one stays'); assert.match(await page.locator('#menu .kinds output').textContent(), /City bus/); await page.screenshot({ path: 'build/shots/kinds-menu.png' });
  await page.locator('#go button', { hasText: 'Downtown' }).click(); await only('bus'); await until(() => Number(document.body.dataset.waiting) > 0); const run = () => page.evaluate(() => document.body.dataset.time);
  console.log(`kinds: only buses, ${await page.evaluate(() => document.body.dataset.waiting)} people at the stops around`);
  // Beside the picture, while driving: others come at once, and are remembered.
  assert.deepEqual(await ticked('aside'), ['bus']); await page.locator('aside .traffic .kinds summary').click(); await page.locator('aside .traffic .kinds button', { hasText: 'All' }).click(); await until(() => document.body.dataset.kinds.split(',').length > 6); await page.screenshot({ path: 'build/shots/kinds-all.png' });
  await page.reload(); await until(() => document.body.dataset.time); assert.equal((await ticked('#menu')).length, 12); await page.evaluate(() => localStorage.setItem('trafficKinds', '["rally","nonsense"]')); await page.reload(); await until(() => document.body.dataset.time); assert.deepEqual(await ticked('#menu'), ['rally']);
  // The nature park, and people in the replay.
  await page.locator('#menu .kinds summary').click(); await page.locator('#menu .kinds button', { hasText: 'usual' }).click(); await page.locator('#go button', { hasText: 'winding' }).click(); await until(() => (document.body.dataset.kinds ?? '').split(',').length > 3 && !document.body.dataset.kinds.includes('rally'));
  await page.goto(`${page.url().split('#')[0]}#at=-262,84,42`); await page.reload(); await until(() => document.body.dataset.time); await page.locator('#go button', { hasText: 'winding' }).click(); await until(() => Number(document.body.dataset.waiting) > 0); await page.waitForTimeout(2500); await page.keyboard.press('k'); await page.waitForTimeout(1500); assert.ok(await page.evaluate(() => document.body.classList.contains('replaying') && Number(document.body.dataset.waiting) > 0), 'they are in the replay as well');
  console.log('kinds: chosen in the menu and beside the picture, remembered, and people wait at the stops in the park'); await page.close();
}

// The two looks: the classic one is untouched, the new one fits on every screen, can be read, and hides nothing.
async function lookTest() {
  const says = [], bad = (where, list) => { if (list.length) says.push(`${where}: ${[...new Set(list)].slice(0, 6).join(' | ')}`); };
  // Everything on the page with its place and colours: two of these are equal only if the page looks the same.
  const print = page => page.evaluate(() => [...document.querySelectorAll('body *:not(script,style,svg *)')].filter(e => e.checkVisibility() && !['v', 'time', 'result', 'pace', 'status', 'rpm'].includes(e.id) && !e.closest('#stage canvas,.numbers,.readouts')).map(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [e.tagName, e.id, r.x, r.y, r.width, r.height, s.color, s.backgroundColor, s.fontSize, s.borderColor].join(' '); }));
  // Text that is cut off, too small, or too close to the colour behind it.
  const faults = (page, root) => page.evaluate(root => {
    const read = c => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; }, over = (a, b) => [0, 1, 2].map(k => a[k] * a[3] + b[k] * (1 - a[3])).concat(1);
    const light = c => { const [r, g, b] = c.map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, out = [];
    for (const e of document.querySelectorAll(`${root} *`)) {
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('svg,:disabled,option') || !(e.matches('select,input[type=text],input[type=number],textarea') || [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()))) continue;
      const s = getComputedStyle(e), name = `${e.id ? '#' + e.id : e.tagName.toLowerCase()} "${(e.value || e.textContent).trim().slice(0, 24)}"`, size = parseFloat(s.fontSize), layers = []; if (!size || !e.getBoundingClientRect().width) continue;
      for (let p = e; p; p = p.parentElement) { const g = getComputedStyle(p), c = read(g.backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; }
      const back = layers.reverse().reduce((b, c) => over(c, b), [225, 218, 203, 1]), a = light(over(read(s.color), back)), b = light(back), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < (size >= 20 ? 3 : 4.5)) out.push(`${name} contrast ${ratio.toFixed(1)}`);
      if (size < 13) out.push(`${name} only ${size} px`);
      if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth && s.display !== 'inline' && !['auto', 'scroll'].includes(s.overflowX) && !e.matches('select,input,textarea')) out.push(`${name} cut off`);
    }
    return out;
  }, root);
  // Things over the picture that lie on each other or leave the window.
  const crowded = page => page.evaluate(() => {
    const side = document.body.classList.contains('panel') ? document.querySelector('aside').getBoundingClientRect() : null, all = [...document.querySelectorAll('#bar>*,#hudLeft>*,#hudRight>#map,#signs>*,#hudRight>*:not(#map,#signs),#hudLow>*,#hudFoot>*,#gun,#pedals button,#aimPads button,#stuck,#note,#raceSays,#dragSays,#tree,#tape,#planHint')].filter(e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(e => ({ n: e.id || e.dataset.k || e.className, r: e.getBoundingClientRect() })).filter(x => x.r.width > 1 && x.r.height > 1), out = [];
    for (const [k, a] of all.entries()) {
      if (a.r.left < -1 || a.r.top < -1 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) out.push(`${a.n} outside`);
      if (side && innerWidth > 700 && a.r.right > side.left + 1) out.push(`${a.n} under the panel`);
      if (side && innerWidth <= 700 && a.r.bottom > side.top + 1) continue; // the sheet lies on it for as long as it is open
      for (const b of all.slice(k + 1)) if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 2) out.push(`${a.n} on ${b.n}`);
    }
    return out;
  });
  const press = (page, q) => page.evaluate(q => document.querySelector(q).click(), q), has = (page, c) => page.evaluate(c => document.body.classList.contains(c), c), runs = (page, id) => page.waitForFunction(id => document.body.dataset.run?.split(' ')[0].startsWith(id) || document.body.classList.contains(id), id);
  const both = async () => { // there and back
    const page = await open({ width: 1200, height: 760 }, {}, 'classic'); await settle(page, 0.3); assert.ok(!await has(page, 'new')); const menu = await print(page); await page.screenshot({ path: `${out}/look-classic.png` });
    await press(page, '#lookNew'); assert.ok(await has(page, 'new')); assert.ok(await page.locator('#nav').isVisible(), 'the new menu opens in place of the old one'); assert.equal(await page.evaluate(() => localStorage.getItem('look')), 'new');
    for (const id of ['compete', 'multi', 'tests', 'car', 'world', 'controls', 'settings', 'drive']) { await press(page, `#nav [data-v=${id}]`); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#pages section[data-page]')].filter(s => s.checkVisibility()).map(s => s.dataset.page)), [id]); }
    await press(page, '#lookClassic'); assert.ok(!await has(page, 'new')); const again = await print(page); assert.deepEqual(again.filter((l, k) => l !== menu[k]).slice(0, 5), [], 'the classic menu is as it was'); assert.equal(again.length, menu.length);
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#menu').open); const side = await print(page); await page.keyboard.press('Escape'); await press(page, '#lookNew'); await press(page, '#driveOn'); assert.ok(!await page.locator('#menu').isVisible());
    await page.keyboard.press('Escape'); await press(page, '#lookClassic'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#menu').open); const last = await print(page); assert.deepEqual(last.filter((l, k) => l !== side[k]).slice(0, 5), [], 'and so is the panel beside the picture');
    await page.reload(); await settle(page, 0.3); assert.ok(!await has(page, 'new'), 'the choice is remembered'); await page.close(); console.log(`look: there and back, ${menu.length} things of the classic menu and ${side.length} beside the picture stand where they stood`);
  };
  const pages = async (name, size, more = {}) => {
    const page = await open(size, more, ''); await settle(page, 0.3); assert.ok(await has(page, 'new'), 'the new look greets a new player');
    assert.equal(await page.evaluate(() => { const l = document.querySelector('#pages .lead'); l.style.color = '#335660'; l.style.fontSize = '12px'; }).then(() => faults(page, '#pages')).then(f => f.length), 2, 'pale and tiny text is found'); await page.evaluate(() => document.querySelector('#pages .lead').removeAttribute('style'));
    for (const id of ['drive', 'build', 'compete', 'multi', 'tests', 'car', 'world', 'controls', 'settings']) {
      await press(page, `#nav [data-v=${id}]`); bad(`${name}, menu ${id}`, await faults(page, '#menu')); assert.ok(await page.evaluate(() => { const p = document.getElementById('pages'); return p.scrollWidth <= p.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), `${name}: ${id} does not scroll sideways`);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#pages img')].filter(i => i.checkVisibility() && i.complete && !i.naturalWidth).length), 0, 'every picture is there'); await page.screenshot({ path: `${out}/look-${name}-${id}.png` });
    }
    for (const [page_, q, d] of [['car', '.tuneOpen', '#tune'], ['car', '.savedOpen', '#savedCars'], ['compete', '.raceOpen', '#raceSetup'], ['compete', '.derbyOpen', '#derbySetup'], ['compete', '.dragOpen', '#dragSetup'], ['multi', '.duoOpen', '#duoSetup'], ['multi', '.duoStart', '#duoSetup']]) {
      if (!await page.locator('#menu').isVisible()) await page.evaluate(() => { document.querySelector('dialog[open]')?.close(); document.getElementById('menuOpen').click(); }); await press(page, `#nav [data-v=${page_}]`); await press(page, `#pages ${q}`); await page.waitForFunction(d => document.querySelector(d).open, d); bad(`${name}, ${d}`, await faults(page, d)); await page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });
    }
    await page.close(); console.log(`look: nine pages and seven windows on ${name}`);
  };
  const drives = async (name, size, more, which) => {
    const page = await open(size, more, ''), root = page.url();
    for (const [what, vehicle, id, then] of which) {
      await page.evaluate(v => { localStorage.clear(); localStorage.setItem('vehicle', v); }, vehicle); await page.goto(root); await page.reload(); await settle(page, 0.2); await press(page, `#pages [data-v=${id}]`); await page.waitForFunction(() => !document.querySelector('#menu').open); await runs(page, id); for (const q of [then ?? []].flat()) { await press(page, q); await page.waitForTimeout(300); } if (id !== 'center') await settle(page, 0.6);
      bad(`${name}, ${what}`, [...await crowded(page), ...await faults(page, '#stage')]); await page.screenshot({ path: `${out}/look-${name}-${what}.png` });
      if (id === 'center') { assert.ok(!await page.locator('#panelOn').isVisible() && !await page.locator('#panelOff').isVisible() && await page.locator('#items').isVisible(), 'the planner keeps its tools'); bad(`${name}, planner`, await faults(page, 'aside')); continue; }
      const open_ = await has(page, 'panel'); await press(page, '#panelOn'); assert.equal(await has(page, 'panel'), !open_); await page.waitForTimeout(260); if (open_) await press(page, '#panelOn'); await page.waitForTimeout(260);
      for (const tab of await page.evaluate(() => [...document.querySelectorAll('#panelTabs button')].filter(b => b.checkVisibility()).map(b => b.dataset.v))) { await press(page, `#panelTabs [data-v=${tab}]`); bad(`${name}, ${what}, panel ${tab}`, [...await crowded(page), ...await faults(page, 'aside')]); }
      await page.screenshot({ path: `${out}/look-${name}-${what}-panel.png` });
    }
    await page.close(); console.log(`look: ${which.map(w => w[0]).join(', ')} on ${name}`);
  };
  const help = async () => { // the features and keys: F1 opens them at what is going on, and they can be searched
    const page = await open({ width: 1200, height: 760 }, {}, ''); await settle(page, 0.3); const on = () => page.evaluate(() => [document.getElementById('menu').open && document.getElementById('guide').checkVisibility(), document.querySelector('.guideTabs [aria-pressed=true]')?.dataset.v, document.querySelectorAll('.guideList dl>div').length]);
    await page.keyboard.press('F1'); let [seen, topic] = await on(); assert.ok(seen); assert.equal(topic, 'start');
    for (const id of await page.evaluate(() => [...document.querySelectorAll('.guideTabs button')].map(b => b.dataset.v))) { await press(page, `.guideTabs [data-v=${id}]`); assert.ok((await on())[2] >= 3, id); bad(`guide ${id}`, await faults(page, '#guide')); }
    await page.fill('#guide input', 'ramps'); assert.match(await page.locator('.guideList').textContent(), /Take a car along/); await page.fill('#guide input', 'l'); const by = await page.locator('.guideList').textContent(); for (const w of [/Hitch and unhitch/, /Stabilizer/, /Water cannon/]) assert.match(by, w); assert.doesNotMatch(by, /Handbrake/);
    await page.fill('#guide input', 'zzz'); assert.match(await page.locator('.guideList').textContent(), /Nothing found/); await page.keyboard.press('Escape'); if (await page.locator('#menu').isVisible()) await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.getElementById('menu').open);
    await page.keyboard.press('x'); await page.waitForFunction(() => document.body.classList.contains('editing')); await page.keyboard.press('?'); [seen, topic] = await on(); assert.ok(seen); assert.equal(topic, 'crash');
    await press(page, '#lookClassic'); assert.ok(await page.locator('#guide').isVisible()); await page.close(); console.log('look: features and keys');
  };
  const keys = async () => {
    const page = await open({ width: 1200, height: 760 }, {}, ''); await settle(page, 0.3); await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.querySelector('#dial b').textContent) > 20); assert.ok(!await has(page, 'panel'));
    assert.ok(Math.abs(await num(page, 'v') - Number(await page.locator('#dial b').textContent())) < 8, 'dial and panel agree'); assert.ok(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#dial .rev')).strokeDashoffset)) < 95, 'the engine speed moves');
    await page.keyboard.press('Tab'); assert.ok(await has(page, 'panel'), 'Tab opens the panel'); assert.ok(await page.evaluate(() => document.querySelector('aside').contains(document.activeElement))); await page.waitForTimeout(250); assert.ok(await page.locator('#panelTabs').isVisible());
    await page.keyboard.press('Escape'); assert.ok(!await has(page, 'panel'), 'Escape closes it'); assert.ok(!await page.locator('#menu').isVisible()); await page.keyboard.up('w'); await page.waitForTimeout(250); assert.ok(!await page.locator('aside').isVisible());
    await page.keyboard.press('Escape'); assert.ok(await page.locator('#menu').isVisible(), 'and once more opens the menu'); assert.ok(await page.evaluate(() => document.getElementById('nav').contains(document.activeElement))); const t = await page.evaluate(() => document.body.dataset.time); await page.waitForTimeout(500); assert.ok(Number(await page.evaluate(() => document.body.dataset.time)) - Number(t) < 0.4, 'which holds the car');
    await page.close(); console.log('look: Tab and Escape');
  };
  const touch = { hasTouch: true, isMobile: true }, phone = { width: 390, height: 844 }, flat = { width: 844, height: 390 }, desk = { width: 1280, height: 720 }, race = [['race', 'sports', 'track', ['aside .raceOpen', '#raceGo']]];
  const part = process.env.PART, sets = { both: [both, keys, help], pages: [() => pages('desk', desk), () => pages('phone', phone, touch), () => pages('small', { width: 1000, height: 660 }), () => pages('flat', flat, touch)],
    desk: [() => drives('desk', desk, {}, [['taxi', 'sedan', 'city', '#jobs [data-v=taxi]'], ['tank', 'tank', 'drive']]), () => drives('small', { width: 1000, height: 660 }, {}, [['fire', 'firetruck', 'city', '#jobs [data-v=fire]'], ...race, ['center', 'sedan', 'center']])],
    phone: [() => drives('phone', phone, touch, [['taxi', 'sedan', 'city', '#jobs [data-v=taxi]'], ['tank', 'tank', 'drive'], ['wall', 'sedan', 'wall']]), () => drives('phone', phone, touch, race)], touch: [() => drives('tablet', { width: 768, height: 1024 }, touch, [...race, ['fire', 'firetruck', 'city', '#jobs [data-v=fire]']]), () => drives('flat', flat, touch, [...race, ['bus', 'bus', 'city', '#jobs [data-v=bus]'], ['park', 'pickup', 'park']])] };
  for (const [k, list] of Object.entries(sets)) if (!part || part === k) for (let i = 0; i < list.length; i += 2) await Promise.all(list.slice(i, i + 2).map(f => f()));
  assert.deepEqual(says, []);
}

/** The career: from the first day over a crash, the repair and a contract to the dealer and somebody else's car, and out again with everything as it was. */
async function careerTest(more = false) {
  const begin = async (name, change) => {
    const page = await open({ width: 1280, height: 720 }), data = k => page.evaluate(k => document.body.dataset[k] ?? '', k), text = id => page.locator('#' + id).innerText(), fresh = async (act, t = 0.6) => { const was = await data('run'); await act(); await page.waitForFunction(([r, t]) => document.body.dataset.run !== r && document.body.dataset.run.startsWith('region-') && Number(document.body.dataset.time) > t, [was, t], { timeout: 120000 }); await page.waitForTimeout(300); }, saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('career')));
    await page.evaluate(() => { localStorage.setItem('traffic', '0'); localStorage.setItem('vehicle', 'pickup'); localStorage.setItem('style', JSON.stringify({ pickup: { color: '#2f7a45' } })); }); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); assert.match(await page.locator('#menu .careerNow').innerText(), /^Start with an old hatchback/);
    await page.click('.careerOpen'); assert.match(await text('careerBody'), /\$2,500/); await page.fill('#careerName', name); await fresh(() => page.click('#careerBody button')); assert.equal(await text('purseMoney'), '$2,500'); assert.equal(await data('vehicle'), 'hatch'); await page.waitForFunction(() => document.body.dataset.visit === 'garage'); await page.screenshot({ path: `${out}/career-start.png` });
    // Every page of the window has something, and nothing sticks out of it.
    await page.keyboard.press('n'); for (const [v, says] of [['home', /You drive/], ['work', /Taxi/], ['cars', /Nothing to repair/], ['shop', /Prestige Motors/], ['bank', /Account/]]) { await page.click(`#careerTabs [data-v=${v}]`); assert.match(await text('careerBody'), says); assert.ok(await page.evaluate(() => { const d = document.getElementById('career'); return d.scrollWidth <= d.clientWidth + 1; }), `${v} is too wide`); } assert.ok(await page.locator('#careerBody .deal button:enabled').count() === 0, 'no dealer here');
    const t = Number(await data('time')); await page.waitForTimeout(500); assert.ok(Number(await data('time')) - t < 0.4, 'the car waits meanwhile'); await page.click('#careerTabs [data-v=home]'); await fresh(() => page.getByRole('button', { name: /^Leave the career/ }).click());
    assert.equal(await data('vehicle'), 'pickup', 'free drive has its own car again'); assert.ok(!await page.locator('#purse').isVisible()); assert.equal(await page.evaluate(() => [localStorage.getItem('vehicle'), JSON.parse(localStorage.getItem('style')).pickup.color, localStorage.getItem('freePlay')].join()), 'pickup,#2f7a45,');
    await page.evaluate(change => { const c = JSON.parse(localStorage.getItem('career')); Object.assign(c, change); c.cars[0].at = change.at; if (change.fuel !== undefined) c.cars[0].fuel = change.fuel; delete c.at; delete c.fuel; c.market = change.market ?? c.market; localStorage.setItem('career', JSON.stringify(c)); }, change); await page.reload(); await page.waitForFunction(() => document.body.dataset.time); assert.match(await page.locator('.careerOpen').innerText(), /Continue the career/); await fresh(() => page.click('.careerOpen')); return { page, data, text, fresh, saved };
  };
  const first = async () => {
    const { page, data, text, fresh, saved } = await begin('Sam', { seed: 1, points: 40, money: 9000, at: [899, -10, Math.PI / 2, 51.3] });
    await page.keyboard.down('w'); await page.waitForFunction(() => Number(document.getElementById('dent').textContent) > 8, null, { timeout: 60000 }); await page.keyboard.up('w'); await page.waitForFunction(() => JSON.parse(localStorage.getItem('career')).cars[0].faults.length > 1, null, { timeout: 40000 }); const hurt = await saved(); assert.ok(hurt.cars[0].kept.length > 500); await page.screenshot({ path: `${out}/career-hit.png` });
    // It is still broken after the page has been loaded anew, and R does not repair it.
    await page.reload(); await page.waitForFunction(() => document.body.dataset.time); await fresh(() => page.click('.careerOpen')); await page.waitForFunction(() => Number(document.getElementById('dent').textContent) > 8, null, { timeout: 20000 }); await page.keyboard.press('r'); await page.locator('#careerBill').waitFor(); assert.match(await text('billBody'), /Only the garage repairs it/); await page.screenshot({ path: `${out}/career-help.png` });
    await fresh(() => page.getByRole('button', { name: /^Back onto the road/ }).click()); assert.ok(Number(await page.locator('#dent').textContent()) > 8, 'a crane is no garage'); assert.ok((await saved()).money < hurt.money - 50); await page.waitForFunction(() => document.body.dataset.visit === 'garage'); await page.keyboard.press('x'); await page.locator('#career').waitFor(); const before = (await saved()).money; await page.screenshot({ path: `${out}/career-repair.png` }); await fresh(() => page.getByRole('button', { name: /^Repair everything/ }).click()); assert.ok(Number(await page.locator('#dent').textContent()) < 1, 'as good as new'); const after = await saved(); assert.equal(after.cars[0].faults.length, 0); assert.ok(after.money < before - 100);
    // A part: tried on, taken off again, bought.
    await page.waitForFunction(() => document.body.dataset.visit === 'garage'); await page.keyboard.press('x'); await page.click('#garageTabs button >> nth=1'); const chip = () => page.locator('#tune button:visible', { hasText: 'Stage 1' }).first().click(); await chip(); assert.match(await text('fitSays'), /Stage 1: \$/); await page.screenshot({ path: `${out}/career-parts.png` }); await page.click('#fitBack'); await page.waitForFunction(() => document.body.dataset.fit === '0'); assert.equal((await saved()).money, after.money); await page.waitForTimeout(700); await chip(); await page.click('#fitBuy'); await page.waitForFunction(() => document.body.dataset.fit === '0'); await page.click('#fitBack'); assert.ok(!await page.locator('#tune').isVisible()); const chipped = await saved(); assert.equal(chipped.cars[0].tuning.more.engine, 'chip'); assert.ok(chipped.money < after.money - 300);
    // A contract from accepting it to the bill.
    await page.keyboard.press('n'); await page.click('#careerTabs [data-v=work]'); await page.locator('#careerBody [data-kind=test] button').first().click(); await page.waitForFunction(() => document.body.dataset.job.startsWith('test')); assert.match(await text('jobTitle'), /0 to 100/); await page.screenshot({ path: `${out}/career-test.png` }); await page.keyboard.down('w'); await page.locator('#careerBill').waitFor({ timeout: 60000 }); await page.keyboard.up('w'); assert.match(await data('bill'), /^test [45] \d+ \d+$/); assert.ok(!await page.locator('#police').isVisible(), 'the police know about the test'); await page.screenshot({ path: `${out}/career-bill.png` }); await page.click('#billClose'); const paid = await saved(); assert.ok(paid.money > chipped.money + 200 && paid.points > 40 && paid.done.test.n === 1); assert.equal(await data('job'), '');
    console.log(`career: crash, repair for $${before - after.money}, a part and a contract for $${paid.money - chipped.money}`); await page.close();
  };
  const second = async () => {
    const { page, data, text, fresh, saved } = await begin('Kim', { seed: 6, points: 600, money: 60000, at: [1003.9, -174.9, Math.PI, 51.8] });
    await page.waitForFunction(() => document.body.dataset.visit === 'used'); await page.keyboard.press('x'); await page.waitForFunction(() => !/being looked at/.test(document.getElementById('careerBody').textContent), null, { timeout: 60000 }); await page.screenshot({ path: `${out}/career-dealer.png` }); const lot = (await saved()).market.filter(o => o.hit && !o.scrap); assert.ok(lot.length && lot.every(o => o.faults?.length && o.kept), 'cars that were hit have real damage');
    await page.locator('#careerBody .list .car', { hasText: 'to repair' }).first().getByRole('button', { name: 'Buy' }).click(); const own = await saved(); assert.equal(own.cars.length, 2); assert.ok(own.money < 60000 && own.cars[1].faults.length);
    // Somebody else's car, taken over here; giving it up brings one's own back.
    await page.click('#careerTabs [data-v=work]'); await page.locator('#careerBody [data-id="1-transfer-1-0"] button').click(); await page.waitForFunction(() => document.body.dataset.visit === 'meet', null, { timeout: 20000 }); await page.screenshot({ path: `${out}/career-meet.png` }); await fresh(() => page.keyboard.press('x')); assert.notEqual(await data('vehicle'), 'hatch'); assert.match(await text('jobTitle'), /^Bring the car to /); assert.match(await text('jobDone'), /^Pays about \$/); assert.ok(!await page.locator('#visit').isVisible()); await page.screenshot({ path: `${out}/career-loan.png` });
    await fresh(() => page.click('#jobQuit')); assert.equal(await data('vehicle'), 'hatch'); assert.ok((await saved()).points < 600);
    // The large map shows where there is work. Another map ends it, without a word lost.
    await page.keyboard.press('Shift+M'); await page.locator('#atlas').waitFor(); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/career-map.png` }); await page.keyboard.press('Escape'); const was = await saved(); await page.click('#menuOpen'); await page.evaluate(() => document.querySelector('#go [data-v=drive]').click()); await page.waitForFunction(() => document.body.dataset.run.startsWith('drive-')); assert.ok(!await page.locator('#purse').isVisible()); assert.match(await data('vehicle'), /^pickup/); assert.equal((await saved()).cars.length, was.cars.length); console.log('career: a used car with real damage, and somebody else’s car'); await page.close();
  };
  const third = async () => {
    // Gas costs money, an empty tank has a way out, a tow brings the car home as it is, and starting over needs two presses.
    const { page, data, text, fresh, saved } = await begin('Lee', { seed: 6, points: 40, money: 3000, fuel: 20, at: [275.2, -68, Math.PI / 2, 51.3] });
    await page.waitForFunction(() => document.body.dataset.pump === 'near', null, { timeout: 20000 }); await page.keyboard.press('f'); await page.waitForFunction(() => Number(document.body.dataset.fuel) > 21, null, { timeout: 40000 }); assert.match(await text('pump'), /\$|is full/); await page.screenshot({ path: `${out}/career-pump.png` }); await page.evaluate(() => { const b = document.getElementById('pumpGo'); if (b.offsetParent) b.click(); }); await page.waitForFunction(() => JSON.parse(localStorage.getItem('career')).money < 2995, null, { timeout: 60000 }); const paid = 3000 - (await saved()).money; assert.ok(paid > 9 && paid < 90, `gas for $${paid}`);
    await page.close(); console.log(`career: gas for $${paid}`);
  };
  const fourth = async () => {
    const { page, data, text, fresh, saved } = await begin('Ann', { seed: 6, points: 40, money: 3000, fuel: 0.3, at: [275.2, -68, Math.PI / 2, 51.3] });
    await page.keyboard.press('r'); await page.locator('#careerBill').waitFor(); await fresh(() => page.getByRole('button', { name: /^A can of fuel/ }).click()); assert.ok(Number(await data('fuel')) > 11); assert.ok((await saved()).money <= 2950);
    await page.keyboard.press('r'); await page.locator('#careerBill').waitFor(); await fresh(() => page.getByRole('button', { name: /^Tow it to the garage/ }).click()); await page.waitForFunction(() => document.body.dataset.visit === 'garage'); assert.ok((await saved()).money < 2830); assert.ok(Number(await data('fuel')) < 12.5, 'a tow fills no tank');
    await page.keyboard.press('k'); await page.waitForTimeout(1200); assert.ok(!await page.locator('#purse').isVisible(), 'nothing over the replay'); await page.keyboard.press('Escape'); await page.waitForTimeout(500); assert.ok(await page.locator('#purse').isVisible());
    await page.keyboard.press('n'); await page.getByRole('button', { name: /^Saves and restart/ }).click(); await page.locator('[data-slot="1"]').getByRole('button', { name: /^Restart/ }).click(); assert.ok(await saved(), 'one press is not enough'); await page.getByRole('button', { name: /^Press again/ }).click(); await page.locator('#careerName').waitFor({ timeout: 40000 }); assert.equal(await saved(), null); console.log('career: a can of fuel, a tow, and starting over'); await page.close();
  };
  const parts = { first, second, third, fourth }, part = process.env.PART; if (part) await parts[part](); else await Promise.all(more ? [third(), fourth()] : [first(), second()]);
}

const jobs = [...(wanted('career') ? [() => careerTest()] : []), ...(wanted('hunt') ? [huntTest] : []), ...(wanted('duohunt') ? [duoHuntTest] : []), ...(wanted('upkeep') ? [() => careerTest(true)] : []), ...(wanted('places') ? [placesTest] : []), ...(wanted('waypoint') ? [waypointTest] : []), ...(wanted('region') ? [regionTest] : []), ...(wanted('chassis') ? [chassisTest] : []), ...(wanted('look') ? [lookTest] : []), ...(wanted('kinds') ? [kindsTest] : []), ...(wanted('engines') ? [enginesTest] : []), ...(wanted('jobs') ? [jobsTest] : []), ...(wanted('brigade') ? [brigadeTest] : []), ...(wanted('duobrigade') ? [duoBrigadeTest] : []), ...(wanted('signals') ? [signalsTest] : []), ...(wanted('doors') ? [doorsTest] : []), ...(wanted('seats') ? [seatsTest] : []), ...(wanted('cityrace') ? [cityRaceTest] : []), ...(wanted('fuel') ? [fuelTest] : []), ...(wanted('fire') ? [fireTest] : []), ...(wanted('pedal') ? [pedalTest] : []), ...(wanted('city') ? [cityTest] : []), ...(wanted('duocity') ? [duoCityTest] : []), ...(wanted('duocable') ? [duoCableTest] : []), ...(wanted('parkcable') ? [parkCableTest] : []), ...(wanted('cable') ? [cableTest] : []), ...(wanted('duoderby') ? [duoDerbyTest] : []), ...(wanted('derby') ? [derbyTest] : []), ...(wanted('duorace') ? [duoRaceTest] : []), ...(wanted('saved') ? [savedTest] : []), ...(wanted('duo') ? [duoTest] : []), ...(wanted('drag') ? [dragTest] : []), ...(wanted('race') ? [raceTest] : []), ...(wanted('works') ? [worksTest] : []), ...(wanted('drive') ? [driveTest] : []), ...(wanted('keys') ? [keysTest] : []), ...(wanted('replay') ? [replayTest] : []), ...(wanted('dummies') ? [dummiesTest] : []), ...(wanted('breakdown') ? [breakdownTest] : []), ...(wanted('trailer') ? [trailerTest] : []), ...(wanted('yard') ? [yardTest] : []), ...(wanted('real') ? [realTest] : []), ...(wanted('vehicles') ? [vehicleTest] : []), ...(wanted('service') ? [serviceTest] : []), ...(wanted('tank') ? [tankTest] : []), ...(wanted('garage') ? [garageTest] : []), ...(wanted('track') ? [trackTest] : []), ...(wanted('offroad') ? [offroadTest] : []), ...(wanted('duorough') ? [duoRoughTest] : []), ...(wanted('park') ? [parkTest] : []), ...(wanted('build') ? [buildTest] : []), ...(wanted('center') ? [centerTest] : []), ...[['1', 'wall', 0.55], ['2', 'offset', 0.6], ['3', 'overlap', 0.9], ['4', 'pole', 0.8], ['5', 'angled', 0.7], ['6', 'side', 0.8], ['7', 'rear', 0.6], ['8', 'roll', 1.2], ['9', 'headon', 0.7], ['', 'rearend', 0.7], ['', 'tbone', 0.7]].filter(c => wanted(c[1])).map(c => () => crashTest(c))];
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
if (wanted('phone')) {
const phone = await open({ width: 390, height: 800 }, { hasTouch: true, isMobile: true });
await settle(phone, 0.3);
await phone.screenshot({ path: `${out}/phone-menu.png` });
await phone.locator('#go [data-v=drive]').tap();
const gas = await phone.locator('[data-k=gas]').boundingBox();
const touch = await phone.context().newCDPSession(phone);
await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x + 30, y: gas.y + 30 }] });
await phone.waitForFunction(() => Number(document.getElementById('v').textContent) > 8, null, { timeout: 30000 });
await phone.screenshot({ path: `${out}/phone.png` });
await phone.locator('#steering [data-v=mouse]').tap(); await phone.evaluate(() => scrollTo(0, 0)); await phone.screenshot({ path: `${out}/phone-wheel.png` });
await phone.locator('.picks .tuneOpen').tap(); await phone.screenshot({ path: `${out}/phone-tune.png` }); await phone.locator('#tuneClose').tap();
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on a phone');
}
assert.deepEqual(errors, []);
await browser.close(); server.close();
console.log('browser test passed');
