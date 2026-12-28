// What the player has put on a map, while it is driven: cars that set off when the player comes near or drive by themselves, and what the traffic sees of everything.
import type { Item } from './center.ts';
import { EACH } from './dummies.ts';
import { NO_INPUT, type Sim } from './sim.ts';
import { shapeOf, toldTo } from './fleet.ts';
import type { Land } from './land.ts';
import { lay, roadAt, type Foot, type Height, type Put } from './site.ts';
import type { Thing, Traffic } from './traffic.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)), LOOK = 0.4, GONE = 0.5, FAR = 700; // s between two looks at what has been knocked over; m from its place at which it is; and how far a car goes
interface Pilot { car: number; put: Put; on: boolean; hit: boolean; tow?: number; road?: boolean } // tow: the trailer behind it; road: somebody else drives it, see `follow`
export class Placed {
  /** Everything but the cars, which the traffic sees anyway. */
  readonly things: Thing[] = [];
  /** Where a car of the traffic must not appear. */
  readonly spots: { x: number; y: number }[];
  private feet: (Foot & { thing: Thing; home: number[][] })[]; private pilots: Pilot[]; private wait = 0;

  /** `first`: the number of the first car that was put there; `bits`: how many pieces come before those of the things. */
  constructor(items: Item[], height: Height, sim: Sim, first = sim.putAt, bits = sim.putBits) {
    const laid = lay(items, height), pieces = sim.pieces();
    this.feet = laid.feet.map((f, k) => {
      const { nose, side } = f.shape, n = Math.max(1, Math.ceil(nose / Math.max(side, 0.5))), rings = Array.from({ length: n }, (_, i) => nose * ((2 * i + 1) / n - 1)); // drivers see circles
      return { ...f, bits: f.bits?.map(b => b + bits), home: (f.bits ?? []).map(b => [...pieces!.subarray((b + bits) * 7, (b + bits) * 7 + 3)]), thing: { x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, hx: f.hx, hy: f.hy, shape: { ...f.shape, front: 0, rear: 0, track: 1, radius: 0.3, rings }, id: -100 - k } };
    });
    this.things.push(...this.feet.map(f => f.thing)); this.spots = [...laid.feet, ...laid.cars, ...laid.cars.filter(c => c.trailer).map(c => ({ x: c.x - 6 * Math.cos(c.heading), y: c.y - 6 * Math.sin(c.heading) }))];
    let tow = sim.carCount - laid.cars.filter(c => c.trailer).length; // theirs are the last ones on the list
    this.pilots = laid.cars.flatMap((put, k) => { const mine = put.trailer ? tow++ : undefined; return put.speed > 0 ? [{ car: first + k, put, on: !!put.auto, hit: false, tow: mine }] : []; });
  }
  /** Those that are to follow a road get a driver of the traffic; where no road is near they stay where they are. Says how many there are. */
  follow(sim: Sim, land: Land, traffic: Traffic): number {
    traffic.empty();
    for (const p of this.pilots) if (p.put.auto === 'road') {
      const { put, car } = p, at = roadAt(land, put.x, put.y, put.heading, put.z), { nodes, frame } = sim.fileOf(car), [a, b] = [frame.front, frame.back].map(id => nodes.find(n => n.id === id)!.pos);
      p.road = !!at && traffic.board(sim, put.vehicle, { car, tows: p.tow === undefined ? [] : [p.tow], pace: put.speed / 3.6, on: put.rolls, frame: { on: (a[0] + b[0]) / 2, left: (a[1] + b[1]) / 2 }, idle: 0, back: 0, tries: 0, from: 0, over: 0 }, at);
    }
    return traffic.own.length;
  }
  /** Whether any car drives along a road by itself. */
  get roams() { return this.pilots.some(p => p.put.auto === 'road'); }
  /** `to`: the players. */
  step(dt: number, sim: Sim, to: { x: number; y: number }[]) {
    for (const p of this.pilots) if (p.put.auto !== 'road') if (p.put.auto === 'ring') this.circle(p, sim); else this.steer(p, sim, to);
    if ((this.wait -= dt) > 0) return; this.wait = LOOK;
    const pieces = this.feet.some(f => f.bits) ? sim.pieces() : undefined, people = this.feet.some(f => f.dummy !== undefined) ? sim.dummies() : undefined, seated = sim.aboard.reduce((a, b) => a + b, 0); this.things.length = 0;
    for (const f of this.feet) {
      if (f.bits && pieces) { const left = f.bits.filter((b, i) => Math.hypot(pieces[b * 7] - f.home[i][0], pieces[b * 7 + 1] - f.home[i][1], pieces[b * 7 + 2] - f.home[i][2]) < GONE).length; if (left < f.bits.length / 2) continue; } // knocked down: nobody waits for that
      if (f.dummy !== undefined && people) { const o = (seated + f.dummy) * EACH; f.thing.x = people[o]; f.thing.y = people[o + 1]; }
      this.things.push(f.thing);
    }
  }
  /** Round and round to the left, no faster than the bend allows, until it is hit or for as long as it can. */
  private circle(p: Pilot, sim: Sim) {
    const { put, car } = p, o = sim.of(car), l = Math.hypot(o.hx, o.hy) || 1, hx = o.hx / l, hy = o.hy / l, v = o.vx * hx + o.vy * hy, r = put.ring / 2, dx = o.x - put.x + r * Math.sin(put.heading), dy = o.y - put.y - r * Math.cos(put.heading), d = Math.hypot(dx, dy) || 1;
    if (p.tow === undefined ? o.touched || o.hitAt >= 0 : o.change > 0.8) p.hit = true; if (o.up < 0.4 || (p.hit && !put.rolls)) return sim.command(car, { ...NO_INPUT, brake: v > 0.6 ? 1 : 0, handbrake: v > 0.6 ? 0 : 1 });
    const { front, rear } = shapeOf(put.vehicle), kind = toldTo(put.vehicle, put.speed / 3.6, !!put.trailer), want = Math.min(put.speed / 3.6, Math.sqrt(1.3 * Math.min(4.5, kind.bend) * r)), along = (dx * hy - dy * hx) / d, off = Math.atan2(-(dx * hx + dy * hy) / d, along); // off: how far it points inwards
    const turn = Math.atan((front - rear) / r) + clamp((d - r) * 0.05, -0.3, 0.3) - off * 0.9, tank = !!sim.fileOf(car).tank;
    sim.command(car, { ...NO_INPUT, gas: v > want ? 0 : clamp((want - v) * 0.7, 0.15, 1), brake: v > want + 1.5 ? 0.3 : 0, steer: tank ? clamp(turn * 2.5, -1, 1) : clamp(turn, -0.55, 0.55) });
  }
  /** It waits, or has its full speed at once, see sim.ts; then it goes straight ahead, whatever is there, and after a hit it brakes or rolls on. */
  private steer(p: Pilot, sim: Sim, to: { x: number; y: number }[]) {
    const { put, car } = p, o = sim.of(car), l = Math.hypot(o.hx, o.hy) || 1, v = (o.vx * o.hx + o.vy * o.hy) / l, c = Math.cos(put.heading), s = Math.sin(put.heading), along = (o.x - put.x) * c + (o.y - put.y) * s, left = (o.y - put.y) * c - (o.x - put.x) * s;
    if (!p.on) { if (!to.some(t => Math.hypot(t.x - put.x, t.y - put.y) < put.near) || o.touched) return; p.on = true; }
    if (o.touched || o.hitAt >= 0) p.hit = true;
    if (p.hit || along > FAR) { sim.command(car, p.hit && put.rolls ? NO_INPUT : { ...NO_INPUT, brake: v > 0.6 ? 1 : 0, handbrake: v > 0.6 ? 0 : 1 }); return; }
    const want = put.speed / 3.6, off = Math.asin(Math.max(-1, Math.min(1, (o.hy * c - o.hx * s) / l))), steer = Math.max(-0.3, Math.min(0.3, -off * 0.9 - left * 0.9 / Math.max(6, v)));
    sim.command(car, { ...NO_INPUT, gas: v > want ? 0 : Math.max(0.15, Math.min(1, (want - v) * 0.7)), brake: v > want + 1.5 ? 0.3 : 0, steer });
  }
}
