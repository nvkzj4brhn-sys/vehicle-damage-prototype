// Who runs into whom on a map: for every placed car that ignores everybody, what is the first thing in its way. The crash test center has its own, see `lookAhead` in center.ts.
import { angle, apart, outline, RING, type Item, type Shape } from './center.ts';
import type { Height, Taken } from './site.ts';

/** `a` runs into `b`, or into what `what` stands for: a place in `WHAT` of site.ts, or `PARKED`. `t`: after how many seconds, if it sets off at once; `far`: after how many metres; x, y: where, and `at`: where `a` is then. */
export interface Meeting { a: Item; b?: Item; what?: number; t?: number; far: number; x: number; y: number; at: { x: number; y: number; turn: number } }
export const PARKED = 5, REACH = 700; // one of the parked cars of the city; and how far a car goes before it stops by itself, m
const STEP = 0.5, CLOSE = 0.06, TICK = 0.02;

/** Whether it goes its own way, whatever is there. */
export const heedless = (i: Item) => i.kind === 'car' && !i.me && !!i.speed && i.auto !== 'road';
/** Whether it drives from the first moment on, at full speed. */
export const atOnce = (i: Item) => heedless(i) && i.auto === 'line';
/** How far it has got from where it stood after `far` metres, and how far it has turned. */
export function gone(i: Item, far: number) {
  const a = angle(i.dir), c = Math.cos(a), s = Math.sin(a); if (i.auto !== 'ring') return { x: far * c, y: far * s, turn: 0 };
  const r = (i.ring ?? RING) / 2, turn = far / r; return { x: r * (Math.sin(a + turn) - s), y: r * (c - Math.cos(a + turn)), turn };
}
/** Its outlines there. */
const moved = (i: Item, own: Shape[], far: number): Shape[] => {
  const g = gone(i, far), c = Math.cos(g.turn), s = Math.sin(g.turn); return own.map(o => { const u = o.x - i.x, v = o.y - i.y; return { ...o, x: i.x + g.x + c * u - s * v, y: i.y + g.y + s * u + c * v, yaw: o.yaw + g.turn }; });
};
const wide = (s: Shape) => Math.hypot(s.a, s.b);

/** `keep`: the nearest place that is still on the map; `stalls`: x, y, z and yaw of the parked cars. */
export function forecast(items: Item[], height: Height, keep: (x: number, y: number) => [number, number], taken?: Taken, stalls?: Float32Array): Meeting[] {
  const goers = items.filter(heedless); if (!goers.length) return [];
  // Whoever drives in the traffic is somewhere else by then. All others stand still, also those that wait for the player.
  const still = items.filter(i => !atOnce(i) && !(i.kind === 'car' && i.speed && i.auto)).flatMap(i => outline(i).map(s => ({ i, s, r: wide(s) }))), shapes = new Map(goers.map(i => [i, outline(i)])), found: Meeting[] = [];
  const cars: Shape[] = []; if (stalls) for (let k = 0; k < stalls.length; k += 4) cars.push({ x: stalls[k], y: stalls[k + 1], a: 2.3, b: 0.9, yaw: stalls[k + 3], round: false });
  for (const a of goers) {
    const own = shapes.get(a)!, r = Math.max(...own.map(o => Math.hypot(o.x - a.x, o.y - a.y) + wide(o))), most = a.auto === 'ring' ? Math.PI * (a.ring ?? RING) : REACH, end = gone(a, a.auto === 'ring' ? most / 2 : most), l2 = end.x ** 2 + end.y ** 2 || 1, reach = a.auto === 'ring' ? (a.ring ?? RING) / 2 : 0;
    const near = (x: number, y: number, more: number) => { const u = Math.min(1, Math.max(0, ((x - a.x) * end.x + (y - a.y) * end.y) / l2)); return Math.hypot(x - a.x - u * end.x, y - a.y - u * end.y) < r + more + reach + 1; }; // whether it is anywhere near the way
    const heights = cars.length ? stalls! : undefined, some = still.filter(o => o.i !== a && near(o.s.x, o.s.y, o.r)), parked = cars.flatMap((s, k) => (near(s.x, s.y, 2.5) ? [{ s, z: heights![k * 4 + 2] }] : [])); let z = a.z ?? height(a.x, a.y);
    const look = (far: number): { b?: Item; what?: number; s?: Shape } | undefined => {
      const now = moved(a, own, far); for (const p of now) {
        const h = height(p.x, p.y, z + 1.5); for (const o of some) if (Math.hypot(o.s.x - p.x, o.s.y - p.y) < wide(p) + o.r + CLOSE && !(o.i.kind === 'ramp' && Math.cos(p.yaw - o.s.yaw) > 0.5) && apart(p, o.s) < CLOSE && Math.abs((o.i.z ?? height(o.s.x, o.s.y, h + 2)) - h) < 2) return { b: o.i, s: o.s };
        for (const o of parked) if (Math.abs(o.z - h) < 2 && Math.hypot(o.s.x - p.x, o.s.y - p.y) < wide(p) + 2.6 && apart(p, o.s) < CLOSE) return { what: PARKED, s: o.s };
        const what = taken?.at(p, h); if (what !== undefined) return { what };
      }
    };
    for (let far = 0; far <= most; far += STEP) {
      const g = gone(a, far); if (keep(a.x + g.x, a.y + g.y).some((v, k) => v !== (k ? a.y + g.y : a.x + g.x))) break; let hit = look(far);
      if (!hit) { z = height(a.x + g.x, a.y + g.y, z + 1.5); continue; }
      let from = Math.max(0, far - STEP), to = far; while (to - from > 0.03) { const mid = (from + to) / 2, h = look(mid); if (h) { hit = h; to = mid; } else from = mid; }
      found.push(meeting(a, to, hit)); break;
    }
  }
  const quick = goers.filter(atOnce);
  quick.forEach((a, k) => { for (const b of quick.slice(k + 1)) { const t = meet(a, b, shapes.get(a)!, shapes.get(b)!); if (t !== undefined) { const v = a.speed! / 3.6, w = b.speed! / 3.6, p = gone(a, v * t), q = gone(b, w * t), x = (a.x + p.x + b.x + q.x) / 2, y = (a.y + p.y + b.y + q.y) / 2; found.push({ a, b, t, far: v * t, x, y, at: { x: a.x + p.x, y: a.y + p.y, turn: 0 } }, { a: b, b: a, t, far: w * t, x, y, at: { x: b.x + q.x, y: b.y + q.y, turn: 0 } }); } } });
  // The earliest first: whoever has been hit is not there any more where the others would have met it.
  const out: Meeting[] = [], over = new Map<Item, number>(); found.sort((p, q) => (p.t ?? 1e9) - (q.t ?? 1e9));
  for (const m of found) { if (over.has(m.a) || (m.b && over.has(m.b) && over.get(m.b) !== m.t)) continue; out.push(m); over.set(m.a, m.t ?? 1e9); }
  return goers.flatMap(a => out.find(m => m.a === a) ?? []);
}
function meeting(a: Item, far: number, hit: { b?: Item; what?: number; s?: Shape }): Meeting {
  const g = gone(a, far), at = { x: a.x + g.x, y: a.y + g.y, turn: g.turn }, front = outline(a)[0], c = Math.cos(angle(a.dir) + g.turn), s = Math.sin(angle(a.dir) + g.turn), nose = front.a, small = hit.s && wide(hit.s) < 3;
  return { a, b: hit.b, what: hit.what, t: atOnce(a) ? far / (a.speed! / 3.6) : undefined, far, at, x: small ? (at.x + hit.s!.x) / 2 : at.x + c * nose, y: small ? (at.y + hit.s!.y) / 2 : at.y + s * nose };
}
/** After how many seconds two that drive straight on touch, if they do before one of them stops. */
function meet(a: Item, b: Item, own: Shape[], others: Shape[]): number | undefined {
  const v = a.speed! / 3.6, w = b.speed! / 3.6, most = Math.min(REACH / v, REACH / w), va = gone(a, v), vb = gone(b, w), x = vb.x - va.x, y = vb.y - va.y; let first: number | undefined;
  for (const p of own) for (const q of others) {
    const dx = q.x - p.x, dy = q.y - p.y, r = wide(p) + wide(q) + CLOSE, e = x * x + y * y, f = dx * x + dy * y, d = f * f - e * (dx * dx + dy * dy - r * r); if (e < 1e-6 || d < 0) continue;
    for (let t = Math.max(0, (-f - Math.sqrt(d)) / e), end = Math.min(most, first ?? most, (-f + Math.sqrt(d)) / e); t <= end; t += TICK) if (apart({ ...p, x: p.x + va.x * t, y: p.y + va.y * t }, { ...q, x: q.x + vb.x * t, y: q.y + vb.y * t }) < CLOSE) { first = t; break; }
  }
  return first;
}
