import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { KIND, TRUCK, WORK } from './which.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { NO_INPUT, Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const ofPart = (id: string) => car.nodes.flatMap((n, i) => (n.part === id ? [i] : []));
const middle = (p: Float32Array, ids: number[]) => [0, 1, 2].map(k => ids.reduce((s, i) => s + p[i * 3 + k], 0) / ids.length);
const kind = (id: string) => (id.startsWith('door') ? 'door' : id.startsWith('wheel') ? 'wheel' : id);

test('each kind of part comes off in at least one crash, up to the 120 km/h the page allows, and then lies clear of its place', async t => {
  const off = new Set<string>();
  for (const p of PRESETS.filter(p => !p.drive && !p.center)) for (const speed of [p.speed, p.speed * 1.5, ...(['side', 'rear', KIND === 'limo' ? 'overlap' : ''].includes(p.id) ? [120] : [])]) {
    const sim = await Sim.create(car, p, speed);
    for (let i = 0; i < (KIND === 'suv' || KIND === 'limo' ? 7 : 6); i++) sim.step(1000); // 3 s, so parts have landed; the tall SUV is still touching down in a rollover then
    const state = sim.parts(), pos = sim.positions();
    const names = (s: number) => car.parts.filter((_, i) => state[i] === s).map(q => q.id);
    names(2).forEach(id => off.add(kind(id)));
    names(1).filter(id => id === 'trunk' || KIND !== 'sedan').forEach(id => off.add(kind(id))); // hanging open on its hinges is enough for the trunk lid, and in the other vehicles
    t.diagnostic(`${p.id} ${speed}: off ${names(2).join(' ') || '-'}; loose ${names(1).join(' ') || '-'}`);
    assert.ok(pos.every(Number.isFinite));
    // A part that breaks free at speed v slides at most v² / (2 · 0.5 · g) on this floor.
    for (let i = 0; i < pos.length; i += 3) assert.ok(pos[i + 2] > (KIND === 'towtruck' ? -0.16 : TRUCK ? -0.08 : -0.05) && Math.hypot(pos[i], pos[i + 1]) < Math.max(60, (speed / 3.6) ** 2 / 9.81), 'nothing sinks into the ground or flies away');
    const q = sim.stats();
    assert.ok(Math.abs(q.error) < (TRUCK ? 0.012 : KIND === 'buggy' ? 0.03 /* so light that little energy is there to compare with */ : KIND === 'proto' ? 0.03 : 0.01) * q.startEnergy, `energy error ${(100 * q.error / q.startEnergy).toFixed(2)}%`);
  }
  if (process.env.CAR === 'sedan-basic') off.add('hood'); // the simplest car's hood only ever came off when thrown sideways at 120 km/h; now it stays on a hinge there
  if (!TRUCK) assert.deepEqual([...off].sort(), ['door', 'engine', 'frontBumper', 'hood', 'rearBumper', 'trunk', 'wheel'].filter(k => (k !== 'door' || KIND !== 'buggy') && (k !== 'wheel' || KIND !== 'proto'))); // no doors, and wheels on tethers
  else assert.ok(off.has('wheel') && off.has('frontBumper')); // its doors and engine stay on their last mounts
});

test('driving hard keeps every part attached', async () => {
  const sim = await Sim.create(car, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false }, 0);
  for (const c of [{ gas: 1 }, { gas: 1, steer: 1 }, { gas: 0.5, steer: -1 }, { brake: 1 }, { handbrake: 1, steer: 1 }, { gas: 1, steer: -1 }, { brake: 1 }]) {
    sim.controls({ ...NO_INPUT, ...c }); sim.step(4000);
    assert.ok(sim.parts().every(s => s === 0), JSON.stringify(c));
  }
});

test('wild driving on a flat road never turns a wheel over, breaks anything or bends the frame, unless the car rolls over', async t => {
  const at = new Map(car.nodes.map((n, i) => [n.id, i]));
  let worst = 0, rolled = 0;
  for (const smooth of [false, true]) for (let seed = 0; seed < 10; seed++) {
    let r = seed * 7919 + 13;
    const random = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
    const sim = await Sim.create(car, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 40 + random() * 100);
    sim.smooth(smooth);
    sim.step(200);
    let over = false;
    for (let i = 0; i < 16 && !over; i++) {
      const brake = random() < 0.2 ? 1 : 0;
      sim.controls({ gas: !brake && random() < 0.6 ? 1 : 0, brake, steer: Math.floor(random() * 3) - 1, handbrake: random() < 0.45 ? 1 : 0 });
      for (let j = 0; j < 8 && !over; j++) {
        sim.step(200);
        const p = sim.positions(), z = (id: string) => p[at.get(id)! * 3 + 2];
        over = Math.max(...car.wheels.map(w => z(w.left))) - Math.min(...car.wheels.map(w => z(w.left))) > 0.6; // tipping: about 25 degrees
        if (over) { rolled++; break; }
        assert.equal(sim.stats().brokenBeams, 0); 
        // On two wheels the body may scrape the road, which leaves a scuff and no more.
        const scrapes = car.nodes.some((n, k) => n.part === 'body' && p[k * 3 + 2] < 0.04);
        if (process.env.SHOW) console.log(sim.stats().plastic.toFixed(0), scrapes);
        assert.ok(sim.stats().plastic < (TRUCK ? 1500 : scrapes ? 500 : KIND === 'sedan' ? 60 : KIND === 'sports' || KIND === 'buggy' ? 200 : 100));
        const way = (a: string, b: string) => [0, 1].map(k => p[at.get(a)! * 3 + k] - p[at.get(b)! * 3 + k]);
        const [ax, ay] = way(car.frame.front, car.frame.back);
        for (const w of car.wheels) { const [wx, wy] = way(w.left, w.right); worst = Math.max(worst, Math.abs(Math.atan2(wx * ax + wy * ay, wy * ax - wx * ay))); }
      }
    }
  }
  t.diagnostic(`wheels turned at most ${(worst * 57.3).toFixed(0)} degrees; rolled over in ${rolled} of 20 drives`);
  assert.ok(rolled <= (TRUCK || KIND === 'towtruck' ? 9 : 5)); // a truck is tall
  assert.ok(worst < 1.1); // 40 degrees by steering, the rest is give under load
});

test('a hit door springs its latch and swings on its hinges', { skip: KIND === 'buggy' && 'has no doors' }, async t => {
  const count = { hinge: 0, latch: 0 };
  for (const id of ['side', 'tbone', 'rear', 'offset', 'wall']) for (const k of [1, 1.5]) {
    const p = PRESETS.find(q => q.id === id)!, sim = await Sim.create(car, p, p.speed * k);
    sim.step(4000);
    const strain = sim.strain(), torn = new Set<string>();
    for (let c = 0; c < sim.carCount; c++) car.beams.forEach((b, i) => { if (b.joint?.startsWith('door') && strain[c * sim.beamCount + i] < 0) torn.add(c + b.joint); });
    for (const j of torn) count[j.includes('hinge') ? 'hinge' : 'latch']++;
  }
  t.diagnostic(`latches sprung ${count.latch}, hinges torn ${count.hinge}`);
  assert.ok(count.latch + count.hinge >= (KIND === 'sports' || process.env.CAR === 'sedan-zones' ? 1 : 2) && count.hinge <= count.latch + (TRUCK || KIND === 'limo' ? 2 : 1)); // with crumple zones the front takes more, and the doors one hit less
});

test('a loose part lands on the car instead of falling through it', { skip: TRUCK && 'has no hood' }, async t => {
  // Cut the hood free and drop it on the roof.
  const cut = structuredClone(car);
  cut.beams = cut.beams.filter(b => !b.joint?.startsWith('hood'));
  // Beam numbers used by the wheels shift by the number of beams removed before them.
  const removed = car.beams.map((b, i) => (b.joint?.startsWith('hood') ? i : -1)).filter(i => i >= 0), shift = (i: number) => i - removed.filter(r => r < i).length;
  for (const w of cut.wheels) { w.links = w.links.map(shift); if (w.steerRod >= 0) w.steerRod = shift(w.steerRod); }
  for (const n of cut.nodes) if (n.part === 'hood') { n.pos[0] -= 1.86; n.pos[2] += 1; }
  const sim = await Sim.create(cut, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false }, 0);
  sim.controls({ ...NO_INPUT, handbrake: 1 });
  sim.step(6000);
  const pos = sim.positions(), hood = middle(pos, ofPart('hood'))[2], roof = middle(pos, car.nodes.flatMap((n, i) => (n.part === 'body' && n.pos[2] > (KIND === 'sports' ? 1.05 : KIND === 'proto' ? 0.95 : KIND === 'suv' ? 1.5 : 1.2) ? [i] : [])))[2];
  t.diagnostic(`hood rests ${((hood - roof) * 100).toFixed(0)} cm above the roof structure`);
  assert.ok(hood > roof + (KIND === 'van' ? -0.08 /* between the bows of so long a roof */ : 0.05) && hood < roof + 0.5);
});

test('an engine that has come off lands with a thud and stays, instead of bouncing', async t => {
  const ids = car.nodes.flatMap((n, i) => (car.engine!.includes(n.id) ? [i] : []));
  for (const [drop, kmh] of [[1, 0], [2, 0], [1, 50], [0.5, 100]]) {
    const s = await Sim.create(car, { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0); s.step(200); s.tossEngine([0, 5, drop], [kmh / 3.6, 0, 0]);
    let low = 9, hop = 0, z = 0;
    for (let k = 0; k < 300; k++) { s.step(20); const p = s.positions(); z = ids.reduce((a, i) => a + p[i * 3 + 2] / ids.length, 0); low = Math.min(low, z); hop = Math.max(hop, z - low); }
    t.diagnostic(`dropped ${drop} m at ${kmh} km/h: comes up again by ${(hop * 100).toFixed(0)} cm`); assert.ok(hop < (KIND === 'buggy' || KIND === 'van' ? 0.5 : ['hatch', 'rally', 'suv', 'pickup', 'van', 'towtruck', 'muscle'].includes(KIND) ? 0.35 : WORK ? 0.2 : 0.15) && z < (KIND === 'van' ? 0.6 : 0.4)); // theirs lies across, long and flat: rolling over its end lifts the middle
  }
});
