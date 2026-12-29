// How the traffic finds its way through the city: which way to go at a junction, where to stop, and when to go on. Traffic lights, stop and yield signs, level crossings, left turns
// that wait for those who come towards them, and the ramps of the highway. Used by the drivers in traffic.ts. Also the parked cars, which are only pictures until something is about to touch them.
import { ASPHALT, AVENUE, BOULEVARD, DIRT, HALF_WIDTH, HIGHWAY, HOME, RAMP, STREET, TRACK, type Land } from './land.ts';
import { LINK, useful } from './crossways.ts';
import { lightAt, type City, type Meeting } from './city.ts';
import type { Shape } from './fleet.ts';
import { turnFrom, turns, type Turn } from './signals.ts';
import { crossed, crosses } from './siren.ts';
import type { Driver, Thing, Traffic } from './traffic.ts';

/** Two lanes or more each way. */
export const wide = (kind: number) => kind === HIGHWAY || kind === AVENUE || kind === BOULEVARD;
/** How often a road of this sort is chosen, and driven on. */
const LIKED: Record<number, number> = { [HIGHWAY]: 1, [STREET]: 0.6, [HOME]: 0.22, [AVENUE]: 0.9, [BOULEVARD]: 1, [RAMP]: 0.55, [ASPHALT]: 1, [DIRT]: 0.35 };
const RAILS = 9.6, ONTO = 1.6; // m from the middle of the tracks to where one stops; s between two cars where a ramp joins the highway

/** A junction or a level crossing on the way of a driver. All but the last are metres along that way, where the middle of the car is then. */
export interface Stop {
  at: number; wait: number; out: number;   // the line; where a left turn waits in the middle of the junction; past it all
  kind: 'junction' | 'rails' | 'ramp'; node: number; crossing: number;
  rule: number; light: number; group: number; turn: number; // turn: 1 left, -1 right
  x: number; y: number; hx: number; hy: number; road: number; // its middle, and how this driver comes to it
  go: boolean; clear: boolean; waited: number; stood: number; into?: number; // into: the highway a ramp leads to
}

/** What is needed from the traffic. */
type Roads = Pick<Traffic, 'cars' | 'dice' | 'sirens'> & { rolls(c: Driver): number; lane(c: Driver, road: number, i: number, dir: number, fast: boolean): [number, number, number, number]; add(c: Driver, x: number, y: number, road: number, way: number, z?: number, most?: number): void; heavy(c: Driver): boolean; paceOn(kind: number): number; line(c: Driver, road: number): boolean; passes(c: Driver): void };
interface Exit { meeting?: Meeting; dir: number; turn: number; weight: number; right: boolean; slant: number }

export class CityWays {
  /** Seconds, for the traffic lights. */
  time = 0;
  /** Whether a level crossing is closed. Set by whoever runs the trains. */
  closed: (crossing: number) => boolean = () => false;
  readonly parking: Parking;
  private land: Land; private city: City; private traffic: Roads; private slow = new Map<number, number[]>(); private over = new Map<number, { i: number; k: number }[]>();

  /** Paved, but it ends on dirt roads, where trucks and buses would block the way: they stay out. */
  private dusty = new Set<number>(); private home = new Set<number>(); // home: the dirt roads they end on, so the way back out, which most take who come by it

  constructor(land: Land, traffic: Roads) {
    const { meetings } = land.city!, late = land.areas?.[2]?.road ?? Infinity; // from there on: the highway around the motor park and the roads to it
    meetings.forEach((all, r) => { if (all.some(m => m.node === LINK) && land.roads[r].kind === ASPHALT && all.some(m => land.roads[m.other].kind === DIRT) && all.every(m => m.node === LINK || m.other >= late || land.roads[m.other].kind === DIRT)) { this.dusty.add(r); for (const m of all) if (m.node !== LINK && m.other < late) this.home.add(m.other); } });
    for (const r of [...this.dusty]) for (const m of meetings[r]) if (m.other >= late) this.dusty.add(m.other); // a link that leads nowhere else
    this.land = land; this.city = land.city!; this.traffic = traffic; this.parking = new Parking(this.city.stalls);
    for (const h of this.city.humps) { const l = this.slow.get(h.road); if (l) l.push(h.i); else this.slow.set(h.road, [h.i]); }
    this.city.crossings.forEach((c, k) => { const l = this.over.get(c.road); if (l) l.push({ i: c.i, k }); else this.over.set(c.road, [{ i: c.i, k }]); });
  }

  /** Whether a road goes on to another junction from point `i`. */
  leads(road: number, i: number, dir: number) { const r = this.land.roads[road]; return (!r.oneway || dir > 0) && (r.closed || this.city.meetings[road].some(m => (m.i - i) * dir > 5 && useful(this.land.roads, road, m))); }
  /** Whether the next thing on this road is the place where its two lanes become one, at the edge of the city: one keeps to the right there. */
  narrows(road: number, i: number, dir: number) { let best = Infinity, link = false; for (const m of this.city.meetings[road]) { const d = (m.i - i) * dir; if (d > 0 && d < best) { best = d; link = m.node === LINK; } } return link; }
  /** Whether that way is not for this vehicle: too big for where it ends. */
  barred(c: Driver, road: number, i: number, dir: number) { return this.dusty.size > 0 && this.traffic.heavy(c) && !c.crew?.busy && (this.dusty.has(road) || (this.narrows(road, i, dir) && this.city.meetings[road].some(m => m.node === LINK && this.dusty.has(m.other)))); }
  /** The same for the fire brigade, which also drives into streets that end somewhere. */
  private takes(c: Driver, road: number, i: number, dir: number) { const r = this.land.roads[road]; return (this.leads(road, i, dir) && !this.barred(c, road, i, dir)) || (!!c.crew?.busy && !r.oneway && (dir > 0 ? r.points.length / 3 - 1 - i : i) > 9); }
  /** How likely a car is on this road at the start. */
  liked(road: number) { return LIKED[this.land.roads[road].kind] ?? 0; }
  /** Not on or right before a level crossing or a junction. */
  free(road: number, i: number, dir: number) { return !(this.over.get(road) ?? []).some(c => Math.abs(c.i - i) < 16) && !this.city.meetings[road].some(m => { const d = (m.i - i) * dir; return d > -9 && d < (m.light >= 0 ? 24 : 12); }); }

  // --- Planning --------------------------------------------------------------------------------------------------------
  /** Goes on with the plan of a driver, up to the next junction and round it. */
  plan(c: Driver) {
    const { roads } = this.land, e = c.end, r = roads[e.road], p = r.points, n = p.length / 3, round = n - 1, ahead = (i: number) => (r.closed ? (((i - e.i) * e.dir) % round + round) % round : (i - e.i) * e.dir), T = this.traffic;
    let far = Infinity, rails = -1, meet: Meeting[] = [];
    for (const m of this.city.meetings[e.road]) { const d = ahead(m.i); if (d <= 0) continue; if (d < far) { far = d; meet = [m]; } else if (d === far) meet.push(m); }
    for (const o of this.over.get(e.road) ?? []) { const d = ahead(o.i); if (d > 0 && d < far) { far = d; rails = o.k; } }
    const humps = this.slow.get(e.road), nose = c.type.shape.nose, tail = c.type.shape.tail, last = () => c.d[c.d.length - 1];
    const walk = (steps: number) => { for (let k = 0; k < steps; k++) { if (c.crew && !r.closed && (e.i + e.dir < 0 || e.i + e.dir > n - 1)) return; e.i += e.dir; if (r.closed) e.i = (e.i + round) % round; const [x, y] = T.lane(c, e.road, e.i, e.dir, e.fast), i = Math.min(Math.max(e.i, 0), n - 1); T.add(c, x, y, e.road, e.dir, p[i * 3 + 2], humps?.some(h => Math.abs(h - e.i) < 3) ? 4.6 : 99); T.passes(c); } };
    if (!c.d.length) { walk(1); return; }
    if (far > 42) { walk(Math.min(20, far - 41)); return; }
    const node = e.i + e.dir * far, k = ((r.closed ? (node + round) % round : node)) * 3, q = Math.min(Math.max(k / 3 + 1, 1), n - 1) * 3, step = Math.hypot(p[q] - p[q - 3], p[q + 1] - p[q - 2]) || 2, x = p[k], y = p[k + 1];
    const [, , hx, hy] = T.lane(c, e.road, k / 3, e.dir, false), start = last();
    const stop: Stop = { at: 0, wait: 0, out: 0, kind: 'junction', node: 0, crossing: rails, rule: 0, light: -1, group: 0, turn: 0, x, y, hx, hy, road: e.road, go: false, clear: true, waited: 0, stood: 0 }, line = (l: number) => Math.max(start - 1, start + far * step - l - nose - 0.3);
    if (rails >= 0) { stop.kind = 'rails'; stop.at = stop.wait = line(RAILS); stop.out = start + far * step + RAILS - 1; c.stops.push(stop); walk(far); return; }
    const pick = this.choose(c, meet, hx, hy, k / 3), rule = meet[0].rule[e.dir > 0 ? 1 : 0], m = pick.meeting ?? meet[0], o = roads[m.other], ring = !!(r.free || o.free); if (m.node === LINK) return this.link(c, m, far, walk);
    Object.assign(stop, { node: m.node, rule: rule.stop, light: m.light, group: rule.group, turn: pick.turn, at: line(Math.max(rule.line, 1)) }); stop.wait = stop.at;
    if (!pick.meeting) { // straight on
      walk(far); stop.out = last() + (ring ? 0 : HALF_WIDTH[o.kind] + 2 + tail);
      if (!ring) c.stops.push(stop);
      return;
    }
    const w = HALF_WIDTH[o.kind] / pick.slant, big = T.heavy(c) ? 2 : 0, before = ring ? (r.free ? (meet[0].end && e.fast ? 90 : 34) : 18) : r.kind === HIGHWAY ? 28 : w + (pick.right ? 3.4 + big : 1), after = ring ? (r.free ? 14 : 36) : o.kind === HIGHWAY ? 28 : HALF_WIDTH[r.kind] / pick.slant + (pick.right ? 3.4 + big : 2);
    const from = Math.max(0, far - Math.ceil(before / step)); walk(from);
    const a = c.x.length - 1, [, , tx, ty] = T.lane(c, e.road, e.i, e.dir, e.fast), on = o.points.length / 3, i1 = m.j + pick.dir * Math.ceil(after / 2), to = o.closed ? (i1 + on - 1) % (on - 1) : Math.min(Math.max(i1, 0), on - 1), fast = wide(o.kind) && !ring && (pick.turn > 0 ? T.rolls(c) < 0.75 : T.rolls(c) < 0.2) && !T.heavy(c) && !this.narrows(m.other, m.j, pick.dir);
    const [x1, y1, ux, uy] = T.lane(c, m.other, to, pick.dir, fast), x0 = c.x[a], y0 = c.y[a], z0 = c.z[a], z1 = o.points[to * 3 + 2], l = Math.hypot(x1 - x0, y1 - y0), h = l * (ring ? 0.42 : pick.right ? 0.48 : 0.27), // two who turn left towards each other pass on the near side of the middle
      steps = Math.max(2, Math.ceil(l / 1.5));
    const curve = c.d[a], leaves = !!r.free, turn: Turn | undefined = ring || turns(tx, ty, ux, uy) ? { from: turnFrom(curve, T.paceOn(r.kind), c.stops[c.stops.length - 1]?.out), to: 0, way: ring ? (leaves ? 2 : 1) : pick.turn > 0 ? 1 : 2 } : undefined; e.road = m.other; e.i = to; e.dir = pick.dir; e.fast = fast;
    for (let s = 1; s <= steps; s++) {
      const u = s / steps, v = 1 - u, b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u, first = u < 0.5;
      T.add(c, b0 * x0 + b1 * (x0 + tx * h) + b2 * (x1 - ux * h) + b3 * x1, b0 * y0 + b1 * (y0 + ty * h) + b2 * (y1 - uy * h) + b3 * y1, first ? stop.road : m.other, first ? (r.oneway ? 1 : c.way[a]) : pick.dir, z0 + (z1 - z0) * u);
    }
    stop.out = last() + tail - 1; if (turn) { turn.to = last(); c.turns.push(turn); }
    if (ring) { if (o.free) { stop.into = m.other; stop.kind = 'ramp'; stop.at = stop.wait = curve - 1; c.stops.push(stop); } return; }
    if (stop.turn > 0) { stop.clear = false; stop.wait = Math.max(stop.at, curve + before - 4.4 - nose); }
    c.stops.push(stop);
  }
  /** From the boulevard onto the country road, or back: `far` points up to where they meet, and while the road is still wide from one lane into the other. */
  private link(c: Driver, m: Meeting, far: number, walk: (steps: number) => void) {
    const e = c.end, T = this.traffic, out = this.land.roads[m.other].kind === ASPHALT, N = 45, road = out ? m.other : e.road, p = this.land.roads[road].points, put = (i: number, dir: number, off: number, u: number) => { const [x, y, tx, ty] = T.lane(c, road, i, dir, false); T.add(c, x + off * u * ty, y - off * u * tx, road, dir, p[i * 3 + 2]); };
    const beside = (i: number, dir: number, from: number, k: number, way: number, fast: boolean) => { const [x, y, tx, ty] = T.lane(c, road, i, dir, false), [a, b] = T.lane(c, from, k, way, fast); return (a - x) * ty - (b - y) * tx; }, soft = (u: number) => u * u * (3 - 2 * u);
    if (out) { walk(far); const off = beside(0, 1, e.road, m.i, e.dir, e.fast); for (let i = 1; i <= N; i++) put(i, 1, off, 1 - soft(i / N)); Object.assign(e, { road, i: N, dir: 1, fast: false }); }
    else { const way = m.j < this.land.roads[m.other].points.length / 6 ? 1 : -1, fast = !T.heavy(c) && T.rolls(c) < 0.4, off = beside(0, -1, m.other, m.j, way, fast), n = e.i; for (let i = n - 1; i >= 0; i--) put(i, -1, off, soft((n - i) / n)); Object.assign(e, { road: m.other, i: m.j, dir: way, fast }); }
  }
  /** Which way to go. Whoever wants to turn left has to be in the left lane already, and the other way round, so nobody has to cut across. */
  private choose(c: Driver, meet: Meeting[], hx: number, hy: number, i: number): Exit {
    const all = this.exits(c, meet, hx, hy, i), T = this.traffic; if (!all.length) return { dir: c.end.dir, turn: 0, weight: 1, right: false, slant: 1 };
    if (c.crew?.busy) return all[c.crew.pick(all.map(a => (a.meeting ? { road: a.meeting.other, i: a.meeting.j, dir: a.dir } : { road: c.end.road, i, dir: a.dir })))];
    let left = T.rolls(c) * all.reduce((s, a) => s + a.weight, 0); return all.find(a => (left -= a.weight) <= 0) ?? all[0];
  }
  /** Where one can go on from point `i` of the road, on which one drives along (hx, hy). Those with blue lights may turn from any lane. */
  exits(c: Driver, meet: Meeting[], hx: number, hy: number, i: number): Exit[] {
    const e = c.end, { roads } = this.land, r = roads[e.road], T = this.traffic, all: Exit[] = [], ends = meet[0].end || !this.takes(c, e.road, i, e.dir); // or it goes nowhere from here
    const lone = e.fast && !c.crew?.busy && wide(r.kind) && !ends && this.narrows(e.road, i, e.dir); // the left lane ends behind this junction
    if (!ends && !(lone && meet.some(m => m.node < 1e5))) all.push({ dir: e.dir, turn: 0, weight: r.free ? 1.6 : 1.5 * (LIKED[r.kind] ?? 1) + 0.3, right: false, slant: 1 });
    for (const m of meet) for (const dir of [1, -1]) {
      const o = roads[m.other], n = o.points.length / 3; if (!this.takes(c, m.other, m.j, dir) || (!c.crew?.busy && !useful(roads, e.road, m))) continue;
      const [, , ux, uy] = T.lane(c, m.other, o.closed ? m.j : Math.min(Math.max(m.j + dir * 5, 1), n - 2), dir, false), cross = hx * uy - hy * ux, along = hx * ux + hy * uy, ring = !!(r.free || o.free);
      if (ring ? along < 0.7 || (e.fast && !ends) : along < -0.78) continue;
      const left = cross > 0; if (wide(r.kind) && !ends && !ring && left !== e.fast && !c.crew?.busy) continue; if (left && !ring && !c.crew?.busy && (r.kind === HIGHWAY || o.kind === HIGHWAY)) continue; // a strip of grass lies in the middle
      all.push({ meeting: m, dir, turn: ring ? 0 : left ? 1 : -1, weight: (LIKED[o.kind] ?? 0.5) * (this.home.has(m.other) ? 5 : 1) * (left ? 0.8 : 1) * (T.heavy(c) && (o.kind === HOME || o.kind === STREET || o.kind === DIRT) ? 0.05 : 1) * (T.line(c, m.other) ? 1 : 0.02) * (wide(r.kind) && ends && left !== e.fast ? 0.02 : 1), right: !left && !ring, slant: Math.max(0.6, Math.abs(cross)) });
    }
    return all;
  }

  // --- Junctions -------------------------------------------------------------------------------------------------------
  /** How hard a driver has to brake for the next junction or crossing, at most `a`. `slowing`: how hard they like to. `look`: what stands on their way. */
  heed(c: Driver, a: number, v: number, slowing: number, dt: number, things: Thing[], look: (far: number) => { gap: number; speed: number; what?: Thing }): number {
    const halt = (d: number) => (d < 0.4 ? -3 : v * v / 2 / d > 0.48 * slowing ? -v * v / 2 / Math.max(d - 0.2, 0.1) : v > 2.5 ? 0 : 0.6);
    const { sirens } = this.traffic; for (const s of c.stops) {
      const d = s.at - c.at, need = v * v / 2 / slowing;
      if (d > 90) break; if (c.at > s.out) continue;
      if (!s.go || (d > 0 && s.light >= 0)) { // the lights may still change before the line
        if (d < -2.5) s.go = true;
        else if (d < need + 7) { if (v < 0.5) { s.waited += dt; if (d < 2.5) s.stood += dt; } s.go = this.may(c, s, d, v, things, look); }
      }
      if (sirens.length && s.kind === 'junction' && d > -0.5 && d < need + 12 && v * v / 2 / Math.max(d, 0.1) < 5 && crosses(sirens, s.x, s.y, c.pz, s.hx, s.hy, s.turn > 0)) return Math.min(a, halt(d)); // a fire engine: even at a green light
      if (!s.go) return d < need + 12 ? Math.min(a, halt(d)) : a;
      if (!s.clear) { const w = s.wait - c.at; if (w < need + 5) { s.clear = this.gap(c, s, things, true); if (!s.clear) return Math.min(a, halt(w)); } }
    }
    return a;
  }
  /** Whether a red light, or trains, keep the cars ahead standing: nothing to overtake. */
  held(c: Driver, far: number) { return c.stops.some(s => !s.go && s.at > c.at - 3 && s.at - c.at < far); }
  private may(c: Driver, s: Stop, d: number, v: number, things: Thing[], look: (far: number) => { gap: number; speed: number; what?: Thing }) {
    if (s.kind === 'rails') { if (this.closed(s.crossing)) return d > 0 && v * v / 2 / Math.max(d, 0.1) > 6; return this.room(c, s, look); }
    if (s.kind === 'ramp') return this.join(c, s, d, v, things);
    if (s.light >= 0) { const now = lightAt(this.city.lights[s.light], s.group, this.time); if (now > 1 || (now === 1 && v * v / 2 / Math.max(d, 0.1) < 3.3)) return !!c.room?.behind && c.room.heard > 1.6 && d < 4 && (Math.abs(c.room.goal - c.aside) > 0.5 || c.room.held > 2.5) && !crossed(c, s.x, s.y, 4, things) && this.room(c, s, look); } // a fire engine right behind that cannot get past: over the red light with care
    if (s.waited < 45 && !this.room(c, s, look)) return false;
    if (s.rule === 2 && s.stood < 0.5) return false;
    return s.waited > 40 || (s.light >= 0 && !s.clear) || this.gap(c, s, things, false);
  }
  /** Whether there is room behind the junction, so that nobody has to stop in the middle of it. */
  private room(c: Driver, s: Stop, look: (far: number) => { gap: number; speed: number; what?: Thing }) { const far = s.out - c.at + c.type.shape.nose + 2, q = look(far); return !q.what || q.speed > 1.6 || q.gap > far - 0.5 - c.type.shape.nose + c.type.shape.tail; }
  /** Whether nobody with the right of way is in the way. `turning`: a left turn in the middle of the junction that waits for those who come towards it. */
  private gap(c: Driver, s: Stop, things: Thing[], turning: boolean) {
    const way = Math.max(2, s.out - c.at), time = (c.v > 3 ? way / Math.max(c.v, 5) : Math.sqrt(2 * way / c.type.pull)) + (s.waited > 15 ? 0.3 : 1.2);
    for (const t of things) {
      const dx = s.x - t.x, dy = s.y - t.y, d = Math.hypot(dx, dy); if (t.car === c || d > 90 || Math.abs((t.z ?? c.pz) - c.pz) > 4) continue;
      const v = Math.hypot(t.vx, t.vy), o = t.car, q = o?.stops.find(q => q.node === s.node && q.kind === 'junction' && o.at < q.out);
      if (!o || o.wreck || o.crew?.blue || o.cop && o.cop.job !== 'patrol') { // somebody who may do anything
        if (v < 1) continue; const facing = t.hx * s.hx + t.hy * s.hy; if (facing > 0.7) continue; // the same way
        if (s.light >= 0 && !(turning && facing < -0.7) && d > 13 && !t.racing) continue; // the lights are red for them
        if (d < 12 || ((dx * t.vx + dy * t.vy) / d / v > 0.6 && (d - 8) / Math.max(v, 3) < time)) return false;
        continue;
      }
      if (!q || (o.on[o.near] === s.road && q.road === s.road && q.hx * s.hx + q.hy * s.hy > 0.8)) continue; // not on their way, or right behind or before this car
      const inside = o.at > q.at + 1; if (inside && !q.clear) continue; // waits in the middle
      if (v < 0.3 && o.blocked?.car === c) continue; // stands because of this one: each would wait for the other
      if (!inside) {
        if (s.light >= 0) { if (!turning || q.turn > 0 || q.hx * s.hx + q.hy * s.hy > -0.7 || !(q.go || lightAt(this.city.lights[q.light], q.group, this.time) === 0)) continue; }
        else { // who comes first: by the signs, then those going straight on before those turning left, then whoever has waited longer
          if (q.rule > s.rule) continue;
          if (q.rule === s.rule) { const face = q.hx * s.hx + q.hy * s.hy < -0.7, mine = +(face && s.turn > 0), theirs = +(face && q.turn > 0); if (theirs > mine) continue; if (theirs === mine && !q.go && (s.rule !== 2 ? face || q.waited < s.waited || (q.waited === s.waited && o.id > c.id) : q.stood < s.stood || (q.stood === s.stood && o.id > c.id))) continue; }
        }
        if (q.at - o.at > 4 && v < 0.5) continue;
        if ((q.at - o.at) / Math.max(v, q.rule === 2 ? 1.5 : 3.5) > time) continue;
      }
      if (this.meet(c, s, o, q)) return false;
    }
    return true;
  }
  /** Whether the ways of two cars through a junction touch. */
  private meet(c: Driver, s: Stop, o: Driver, q: Stop) {
    const near = (c.type.shape.side + o.type.shape.side + 0.35) ** 2, a1 = s.out - c.type.shape.tail + 2, b1 = q.out - o.type.shape.tail + 2;
    for (let i = c.near; i < c.d.length && c.d[i] < a1; i++) { if (c.d[i] < s.at + c.type.shape.nose) continue; for (let j = o.near; j < o.d.length && o.d[j] < b1; j++) if ((c.x[i] - o.x[j]) ** 2 + (c.y[i] - o.y[j]) ** 2 < near) return true; }
    return false;
  }
  /** From a ramp onto the highway, between two cars that are there already. */
  private join(c: Driver, s: Stop, d: number, v: number, things: Thing[]) {
    if (s.waited > 25) return true; const mine = Math.max(0, d) / Math.max(v, 6);
    for (const t of things) {
      if (t.car === c || Math.abs((t.z ?? c.pz) - c.pz) > 4) continue; const on = (s.x - t.x) * s.hx + (s.y - t.y) * s.hy, left = s.hx * (t.y - s.y) - s.hy * (t.x - s.x), u = t.vx * s.hx + t.vy * s.hy;
      if (left > 5.5 || left < -4 || on > 220 || on < -45 || u < 3 || (t.car && t.car.on[t.car.near] !== s.into)) continue;
      const theirs = on / u; if (v < 6 ? theirs > -0.6 && theirs < 5 : Math.abs(theirs - mine) < ONTO + Math.max(0, u - v) * 0.06) return false;
    }
    return true;
  }
}

// --- Parked cars -----------------------------------------------------------------------------------------------------------
const SPOT = 24; // m
export const PARKED = -2; // the id of a parked car that nothing has touched
/** Every parked car has its own kind and paint, always the same. */
export const parkedKind = (k: number) => { const u = ((k * 7919 + 13) % 101) / 101; return u < 0.4 ? 0 : u < 0.7 ? 1 : u < 0.95 ? 2 : 3; };
export const parkedPaint = (k: number, paints: number) => (k * 5471 + 3) % 97 % paints;
export class Parking {
  /** Those that are real now, or have been pushed away: not where they were parked. */
  readonly moved = new Set<number>();
  private cells = new Map<number, number[]>(); private at: Float32Array;
  constructor(stalls: Float32Array) { this.at = stalls; for (let k = 0; k * 4 < stalls.length; k++) { const key = this.key(stalls[k * 4], stalls[k * 4 + 1]), l = this.cells.get(key); if (l) l.push(k); else this.cells.set(key, [k]); } }
  private key(x: number, y: number) { return Math.floor(x / SPOT) * 4096 + Math.floor(y / SPOT); }
  /** x, y, z and yaw of a parked car. */
  of(k: number) { return this.at.subarray(k * 4, k * 4 + 4); }
  private standing = new Map<number, Thing>();
  /** The parked cars within `far` metres that are still where they were parked, as things in the way. */
  near(x: number, y: number, far: number, shape: (kind: number) => Shape): Thing[] {
    const out: Thing[] = [];
    for (let i = Math.floor((x - far) / SPOT); i <= Math.floor((x + far) / SPOT); i++) for (let j = Math.floor((y - far) / SPOT); j <= Math.floor((y + far) / SPOT); j++) for (const k of this.cells.get(i * 4096 + j) ?? []) {
      const [a, b, z, yaw] = this.of(k); if (this.moved.has(k) || (a - x) ** 2 + (b - y) ** 2 > far * far) continue;
      let t = this.standing.get(k); if (!t) this.standing.set(k, t = { x: a, y: b, z, vx: 0, vy: 0, hx: Math.cos(yaw), hy: Math.sin(yaw), shape: shape(parkedKind(k)), id: PARKED }); out.push(t);
    }
    return out;
  }
  /** The parked cars that a shell in the air is about to pass or hit. */
  *shot(shells: Float32Array): Generator<number> {
    for (let o = 0; o < shells.length; o += 7) {
      const [x, y, z, vx, vy, vz] = shells.subarray(o, o + 6), l = Math.hypot(vx, vy) || 1, far = 20 + l * 0.05, seen = new Set<number>();
      for (let d = -10; d < far + SPOT / 2; d += SPOT / 2) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const key = this.key(x + vx / l * d + a * SPOT / 2, y + vy / l * d + b * SPOT / 2); if (seen.has(key)) continue; seen.add(key);
        for (const k of this.cells.get(key) ?? []) { const [px, py, pz] = this.of(k), dx = px - x, dy = py - y, on = (dx * vx + dy * vy) / l; if (!this.moved.has(k) && on > -6 && on < far && Math.abs(dx * vy - dy * vx) / l < 4.5 && Math.abs(z + vz * on / l - pz - 0.8) < 5) yield k; } }
    }
  }
  /** The parked cars that something will touch within a moment. */
  *hit(t: Thing, shape: (kind: number) => Shape): Generator<number> {
    const v = Math.hypot(t.vx, t.vy), far = 8 + v * 0.3, s = t.shape, on = Math.max(0, t.vx * t.hx + t.vy * t.hy), back = Math.max(0, -(t.vx * t.hx + t.vy * t.hy)), across = t.hx * t.vy - t.hy * t.vx, SOON = 0.24, a0 = -s.tail - 0.35 - back * SOON, a1 = s.nose + 0.35 + on * SOON, b0 = -s.side - 0.3 + Math.min(0, across) * SOON, b1 = s.side + 0.3 + Math.max(0, across) * SOON;
    for (let i = Math.floor((t.x - far) / SPOT); i <= Math.floor((t.x + far) / SPOT); i++) for (let j = Math.floor((t.y - far) / SPOT); j <= Math.floor((t.y + far) / SPOT); j++) for (const k of this.cells.get(i * 4096 + j) ?? []) {
      const [x, y, z, yaw] = this.of(k), dx = x - t.x, dy = y - t.y; if (dx * dx + dy * dy > (far + 4) ** 2 || this.moved.has(k) || (t.z ?? z) - z > 2.4 || z - (t.z ?? z) > 1.5) continue; // on another floor of a garage
      if (boxes(dx * t.hx + dy * t.hy, t.hx * dy - t.hy * dx, Math.cos(yaw) * t.hx + Math.sin(yaw) * t.hy, t.hx * Math.sin(yaw) - t.hy * Math.cos(yaw), shape(parkedKind(k)), a0, a1, b0, b1)) yield k;
    }
  }
}
/** Whether a car of this shape at (x, y), pointing along (hx, hy), would stand clear of all of these by `room` metres. */
export const fits = (x: number, y: number, hx: number, hy: number, s: Shape, things: Thing[], room = 0.2) => !things.some(t => { const dx = t.x - x, dy = t.y - y; return dx * dx + dy * dy < 100 && boxes(dx * hx + dy * hy, hx * dy - hy * dx, t.hx * hx + t.hy * hy, hx * t.hy - hy * t.hx, t.shape, -s.tail - room, s.nose + room, -s.side - room, s.side + room); });
/** Whether a car at (x, y), pointing along (c, s), touches the upright box a0…a1, b0…b1. */
function boxes(x: number, y: number, c: number, s: number, { nose, tail, side }: Shape, a0: number, a1: number, b0: number, b1: number) {
  const long = (nose + tail) / 2, m = (nose - tail) / 2, mx = x + c * m, my = y + s * m, A = (a1 - a0) / 2, B = (b1 - b0) / 2, dx = mx - (a0 + a1) / 2, dy = my - (b0 + b1) / 2, C = Math.abs(c), S = Math.abs(s);
  return Math.abs(dx) < A + long * C + side * S && Math.abs(dy) < B + long * S + side * C && Math.abs(dx * c + dy * s) < long + A * C + B * S && Math.abs(dy * c - dx * s) < side + A * S + B * C;
}
