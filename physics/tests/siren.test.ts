// A fire engine with its siren on: whoever is ahead of it or comes towards it pulls over and stops until it is past, a gap opens between two lanes, and those who would cross its way hold at a green light.
import assert from 'node:assert/strict';
import test from 'node:test';
import { lightAt } from '../../web/src/city.ts';
import { kindOf, SEDAN } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { parkLand, Sim } from '../../web/src/sim.ts';
import { crosses, heard, type Siren } from '../../web/src/siren.ts';
import { Driver, Traffic } from '../../web/src/traffic.ts';

const place = (id: string) => ({ ...PRESETS.find(p => p.id === id)!, other: undefined }); for (const id of ['park', 'city']) await Sim.create(carOf('sedan', 'basic'), place(id), 0);
const city = parkLand(2)!, park = parkLand(0)!, engine = (x: number, y: number, hx: number, hy: number, v = 14): Siren => ({ x, y, z: 0, hx, hy, v, nose: 4.5, tail: 4.5, still: 0 });
const at = (px: number, py: number, hx: number, hy: number, v = 12) => Object.assign(new Driver(), { px, py, hx, hy, v, type: kindOf(SEDAN) });

test('who hears it: ahead and oncoming, not behind it, beside the road, on a bridge or once it has stood for a while', () => {
  const s = engine(0, 0, 1, 0); assert.deepEqual(heard(at(30, 0, 1, 0), [s]), { stop: true, behind: true, waits: false }); assert.equal(heard(at(90, 0, 1, 0), [s])?.stop, false); assert.equal(heard(at(40, 4, -1, 0), [s])?.behind, false); assert.ok(heard(at(40, 4, -1, 0), [s])?.stop);
  for (const c of [at(-15, 0, 1, 0), at(400, 0, 1, 0), at(30, 40, 1, 0), at(30, 0, 0, 1), Object.assign(at(30, 0, 1, 0), { pz: 6 })]) assert.equal(heard(c, [s]), undefined); assert.equal(heard(at(30, 0, 1, 0), [{ ...s, v: 0, still: 9 }]), undefined); assert.ok(heard(at(15, 0, 1, 0), [{ ...s, v: 0, still: 2 }])!.waits);
  assert.ok(crosses([s], 50, 0, 0, 0, 1)); assert.ok(!crosses([s], 50, 0, 0, 1, 0), 'the same way'); assert.ok(!crosses([s], -50, 0, 0, 0, 1), 'it is past'); assert.ok(crosses([s], 50, 0, 0, -1, 0, true) && !crosses([s], 50, 0, 0, -1, 0), 'only who turns left waits for one that comes towards them');
});

/** Traffic, and somebody on such a road with a good piece of their way before them. */
function follow(land: typeof city, seed: number, kinds: number[]) {
  const t = new Traffic(land, [], seed); t.restart(land.start.x, land.start.y); t.setCount(130, undefined, 60); const pick = t.cars.filter(c => !c.cop && c.v > 4 && kinds.includes(land.roads[c.on[c.near]].kind) && c.d.at(-1)! - c.at > 70)[seed % 4]; assert.ok(pick);
  return { t, pick };
}
for (const [name, land, kinds] of [['city street', city, [4, 5]], ['country road', park, [1]], ['boulevard', city, [7]]] as const) test(`${name}: the car ahead pulls over, stops, lets it past and drives on`, async t => {
  const { t: traffic, pick: c } = follow(land, 3, [...kinds]), start = c.at - 45, path = { x: c.x.slice(), y: c.y.slice(), z: c.z.slice(), d: c.d.slice() }; let on = start, still = -1, over = 0, passed = -1, again = -1, calm = 0; const side0 = c.aside, add = traffic.sirens;
  const spot = (d: number) => { let k = path.d.findIndex(v => v > d); if (k < 1) k = d < 0 ? 1 : path.d.length - 1; const u = (d - path.d[k - 1]) / (path.d[k] - path.d[k - 1]), dx = path.x[k] - path.x[k - 1], dy = path.y[k] - path.y[k - 1], l = Math.hypot(dx, dy) || 1; return { x: path.x[k - 1] + dx * u, y: path.y[k - 1] + dy * u, z: path.z[k] ?? 0, hx: dx / l, hy: dy / l }; };
  // The engine itself is only heard here, not seen, and its place is set from outside.
  const listen = Object.getPrototypeOf(traffic).listen; assert.equal(typeof listen, 'function'); (traffic as unknown as { listen: () => void }).listen = () => { add.length = 0; const s = spot(on); if (on < path.d.at(-1)! - 5) add.push({ ...s, v: 13, nose: 4.5, tail: 4.5, still: 0 }); };
  for (let k = 0; k < 2600; k++) { const time = k / 100; on += 0.13; traffic.step(0.01); if (traffic.ways) traffic.ways.time += 0.01; const s = spot(Math.min(on, path.d.at(-1)! - 1)), ahead = (c.px - s.x) * s.hx + (c.py - s.y) * s.hy; if (still < 0 && c.v < 0.4 && ahead > -8) still = time; over = Math.min(over, c.aside - side0); if (Math.abs(c.aside) > Math.abs(calm)) calm = c.aside; if (passed < 0 && ahead < -9) passed = time; if (passed > 0 && again < 0 && c.v > 3 && time > passed + 0.5) again = time; }
  t.diagnostic(`it moves over ${calm.toFixed(2)} m, stands after ${still.toFixed(1)} s, is passed after ${passed.toFixed(1)} s and drives on after ${again.toFixed(1)} s`); assert.ok(Math.abs(calm) > 0.7 && Math.abs(calm) < 1.6 && passed > 0); assert.ok(name !== 'city street' && name !== 'country road' || calm < 0, 'to the right'); assert.ok(again > passed && again < passed + 14, 'and then it goes on'); assert.equal(c.room, undefined);
});

test('at a green light those who would cross its way hold until it is through', t => {
  let tried = 0, held = 0, went = 0; {
    const traffic = new Traffic(city, [], 11); traffic.restart(city.start.x, city.start.y); traffic.setCount(150, undefined, 60); for (let k = 0; k < 3000 && tried < 400; k++) {
      traffic.step(0.01); traffic.ways!.time += 0.01; if (k % 50) continue;
      for (const c of traffic.cars) { const s = c.stops[0]; if (!s || s.kind !== 'junction' || s.light < 0 || c.off || c.cop || c.crew || c.v < 3 || c.v ** 2 / 2 / (s.at - c.at) > 4.5 || s.at - c.at < 12 || s.at - c.at > 30 || lightAt(city.city!.lights[s.light], s.group, traffic.ways!.time) || lightAt(city.city!.lights[s.light], s.group, traffic.ways!.time + 4)) continue;
        tried++; const a = traffic.ways!.heed(c, 1, c.v, 2.5, 0.01, [], () => ({ gap: 99, speed: 0 })); { traffic.sirens.push(engine(s.x + 45 * s.hy, s.y - 45 * s.hx, -s.hy, s.hx)); traffic.sirens[0].z = c.pz; const b = traffic.ways!.heed(c, 1, c.v, 2.5, 0.01, [], () => ({ gap: 99, speed: 0 })); traffic.sirens.length = 0; if (a > 0.7) { went++; if (b < a - 0.3 || s.at - c.at > c.v ** 2 / 5 + 12) held++; } } }
    }
  }
  t.diagnostic(`${went} would have driven on at a green light, ${held} of them hold for it`); assert.ok(went > 5 && held === went);
});
