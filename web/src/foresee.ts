// Which cars of the traffic get in the way of a crash test car on a map. The traffic begins the same way each time then, so the plan can let it drive ahead and look.
import { angle, apart, outline, type Item, type Shape } from './center.ts';
import { toldTo, shapeOf } from './fleet.ts';
import { atOnce, gone, REACH } from './forecast.ts';
import type { Land } from './land.ts';
import type { Sim } from './sim.ts';
import { lay, roadAt, spaces, thingsOf, spotsOf, type Height, type Laid } from './site.ts';
import { Traffic, REAL, type Driver, type Host, type Thing } from './traffic.ts';

export const STEADY = 20260; // the seed of that traffic
const AHEAD = 15, DT = 0.01, NEAR = 1.2, DEEP = 0.25; // s that are looked ahead, m that count as close, and m that two have to overlap: with less they only brush past each other
/** Somebody of the traffic is in the way of a car, or passes it closer than `NEAR`, or so close that they may touch: `brush`. `item`: which of the placed things that car is; `kind`: what kind the other is, or `other`: which placed thing, if that joins the traffic. `t`: when; x, y: where; `way`: how the other gets there. */
export interface Crossing { item: number; t: number; close: boolean; brush?: boolean; kind: number; paint: number; other?: number; x: number; y: number; way: [number, number][]; shape: Shape }
export interface Foreseen { cars: number; crossings: Crossing[] }

/** Everybody takes their places: for the drive itself and for the look ahead alike, in the same order, or it would not be the same traffic. `own`: seats those who drive the placed cars, and says how many. */
export function begin(traffic: Traffic, at: { x: number; y: number }, how: { ground: number; count: number; patrols: number; players?: number }, own: () => number) {
  traffic.players = how.players ?? 1; traffic.strict = true; traffic.weather(how.ground); traffic.most = REAL; traffic.restart(at.x, at.y); traffic.most = Math.max(3, REAL - own()); traffic.setCount(how.count, undefined, 60); traffic.setPolice(how.patrols);
}
/** What the driver of a placed car is told. `frame`: how far the middle of its frame is off its own. */
export const seat = (car: number, tows: number[], speed: number, on: boolean, frame = { on: 0, left: 0 }): Host => ({ car, tows, pace: speed / 3.6, on, frame, idle: 0, back: 0, tries: 0, from: 0, over: 0 });

/** `items`: all that is placed, without the player's car, which stands at `me`; `meetings`: what else those cars run into, as they are gone then. `closed`: whether a level crossing is. */
export function foresee(land: Land, settled: (Float32Array | undefined)[], items: Item[], me: Item, height: Height, how: { ground: number; count: number; patrols: number; mix: number[]; closed: (k: number) => boolean }, ends: (number | undefined)[]): Foreseen {
  if (!how.count && !items.some(i => i.speed && i.auto === 'road')) return { cars: 0, crossings: [] };
  const traffic = new Traffic(land, settled, STEADY), laid: Laid = lay(items, height), cars = items.filter(i => i.kind === 'car'), still: Thing[] = thingsOf(laid); traffic.steady = true; traffic.mix = how.mix; if (traffic.ways) traffic.ways.closed = how.closed;
  const thing = (i: Item, id: number, z: number): Thing => ({ x: i.x, y: i.y, z, vx: 0, vy: 0, hx: Math.cos(angle(i.dir)), hy: Math.sin(angle(i.dir)), shape: shapeOf(i.vehicle ?? 'sedan'), player: !!i.me, id });
  const things = [me, ...cars].map((i, k) => thing(i, k, (i.z ?? height(i.x, i.y)) + 0.15)), stub = { of: (k: number) => things[k], carCount: things.length, heightOf: (k: number) => things[k].z! + 0.3 } as unknown as Sim;
  traffic.built = { things: [], spots: spotsOf(laid), taken: land.city ? spaces(land.city.stalls, items) : [] };
  begin(traffic, me, how, () => { traffic.empty(); cars.forEach((i, k) => { const at = i.speed && i.auto === 'road' ? roadAt(land, i.x, i.y, angle(i.dir), i.z ?? height(i.x, i.y)) : undefined; if (at) traffic.board(stub, i.vehicle ?? 'sedan', seat(k + 1, i.trailer ? [-1] : [], i.speed!, !!i.rolls), at); }); return traffic.own.length; });
  const joined = new Map<Driver, number>(); for (const c of traffic.own) { joined.set(c, c.host!.car); c.type = toldTo(cars[c.host!.car - 1].vehicle ?? 'sedan', c.host!.pace, c.host!.tows.length > 0); traffic.cars.push(c); } traffic.own.length = 0; // here they glide along like all others
  const seated = new Set(joined.values()), stand = things.filter((_, k) => !seated.has(k) && !(k && atOnce(cars[k - 1])));
  const goers = cars.flatMap((i, k) => (atOnce(i) ? [{ i, item: items.indexOf(i), t: things[k + 1], v: i.speed! / 3.6, own: outline(i), end: Math.min(AHEAD, ends[items.indexOf(i)] ?? 1e9, REACH / (i.speed! / 3.6)), z: things[k + 1].z! - 0.15, near: undefined as (Crossing & { off: number }) | undefined, touch: new Map<Driver, Crossing & { off: number }>(), done: false }] : []));
  for (const g of goers) { g.t.vx = g.v * g.t.hx; g.t.vy = g.v * g.t.hy; }
  const paths = new Map<Driver, [number, number][]>(), out: Crossing[] = [];
  for (let n = 1; goers.some(g => !g.done); n++) {
    const now = n * DT; for (const g of goers) if (!g.done) { const q = gone(g.i, g.v * now); g.t.x = g.i.x + q.x; g.t.y = g.i.y + q.y; if (n % 5 === 0) { g.z = height(g.t.x, g.t.y, g.z + 1.5); g.t.z = g.z + 0.15; } }
    traffic.built.things = [...still, ...stand, ...goers.map(g => g.t)]; if (traffic.ways) traffic.ways.time += DT; traffic.step(DT);
    if (n % 20 === 1) for (const c of traffic.cars) { const l = paths.get(c); if (l) l.push([c.px, c.py]); else paths.set(c, [[c.px, c.py]]); }
    for (const g of goers) if (!g.done) {
      for (const c of traffic.cars) {
        if (c.off || Math.abs(c.px - g.t.x) > 25 || Math.abs(c.py - g.t.y) > 25 || Math.abs(c.pz - g.z) > 2.5) continue; const { nose, tail, side } = c.type.shape, on = (nose - tail) / 2, s: Shape = { x: c.px + on * c.hx, y: c.py + on * c.hy, a: (nose + tail) / 2, b: side, yaw: Math.atan2(c.hy, c.hx), round: false };
        for (const o of g.own) { const off = apart({ ...o, x: o.x + g.t.x - g.i.x, y: o.y + g.t.y - g.i.y }, s); if (off > NEAR) continue;
          const seen = (): Crossing & { off: number } => ({ off, item: g.item, t: now, close: true, kind: c.kind, paint: c.paint, other: joined.has(c) ? items.indexOf(cars[joined.get(c)! - 1]) : undefined, x: (g.t.x + s.x) / 2, y: (g.t.y + s.y) / 2, way: [...paths.get(c) ?? [], [c.px, c.py]], shape: s });
          if (off < 0.06 && !g.touch.has(c)) g.touch.set(c, seen()); if (off < -DEEP) { g.near = { ...g.touch.get(c)!, close: false }; break; } if (!g.near || off < g.near.off) g.near = seen(); } if (g.near && !g.near.close) break;
      }
      const brush = [...g.touch.values()][0]; if (brush && now - brush.t > 1 && g.near?.close) { g.near = { ...brush, brush: true }; g.done = true; } // from here on nobody can say what happens
      if ((g.near && !g.near.close) || g.done || now >= g.end) { g.done = true; g.t.vx = g.t.vy = 0; if (g.near) { const { off: _, ...rest } = g.near; out.push(rest); } }
    }
  }
  return { cars: how.count, crossings: out };
}
