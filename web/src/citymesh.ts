// The ground of the city as triangles: streets, curbs, pavements, blocks, parking lots, tracks and the highway. Every point carries what the shader in cityview.ts needs to paint it: which surface, and where on it.
// In squares, so that only what is in view is drawn.
import { BED, CURB, HUMP, place, PORTAL, RAIL_Y, SUNK, WALL, type Plan, type Rim } from './cityplan.ts';
import { GROUND, type Contents } from './citylots.ts';
import type { Hump, Strip } from './city.ts';

/** `place`: xyz. `info`: four numbers, see GROUND and cityview.ts. `look`: the way it faces, and the surface. */
export interface Chunk { place: Float32Array; info: Float32Array; look: Int8Array; index: Uint32Array; box: number[]; high: boolean }
const CHUNK = 150;
/** Triangles in the making: arrays that double when they are full. */
class Soup {
  place = new Float32Array(3 * 1024); info = new Float32Array(4 * 1024); look = new Int8Array(4 * 1024); index = new Uint32Array(3 * 1024); points = 0; corners = 0;
  add(p: P, i: I, n: P, kind: number) { const k = this.points++; if (k * 3 >= this.place.length) { this.place = twice(this.place); this.info = twice(this.info); this.look = twice(this.look); } this.place.set(p, k * 3); this.info.set(i, k * 4); const o = k * 4; this.look[o] = n[0] * 127; this.look[o + 1] = n[1] * 127; this.look[o + 2] = n[2] * 127; this.look[o + 3] = kind; return k; }
  tri(a: number, b: number, c: number) { if (this.corners + 3 > this.index.length) this.index = twice(this.index); this.index[this.corners++] = a; this.index[this.corners++] = b; this.index[this.corners++] = c; }
}
function twice<T extends Float32Array | Int8Array | Uint32Array>(a: T): T { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a as never); return b; }
type P = [number, number, number]; type I = [number, number, number, number];

export function drawGround(plan: Plan, contents: Contents, humps: Hump[], strips: Strip[], ground: (x: number, y: number) => number): Chunk[] {
  const soups = new Map<string, Soup>(), soupAt = (x: number, y: number, high = false) => { const k = `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}${high ? 'h' : ''}`; let s = soups.get(k); if (!s) soups.set(k, s = new Soup()); return s; };
  const point = (s: Soup, p: P, i: I, n: P, kind: number) => s.add(p, i, n, kind);
  /** Four corners in turn, seen from its front counterclockwise. */
  const quad = (p: P[], i: I[], n: P[] | P, kind: number, high = false) => { const s = soupAt((p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2, high), a = p.map((q, k) => point(s, q, i[k], typeof n[0] === 'number' ? n as P : (n as P[])[k], kind)); s.tri(a[0], a[1], a[2]); s.tri(a[0], a[2], a[3]); };
  const UP: P = [0, 0, 1], on = (x: number, y: number, h: number): P => [x, y, ground(x, y) + h];

  // Streets, from junction to junction. Across: metres to the left of the middle. Then how far it is from either junction, and what is painted there.
  for (const e of plan.edges) {
    const st = plan.streets[e.street], A = plan.nodes[e.a.node].arms[e.a.arm], B = plan.nodes[e.b.node].arms[e.b.arm], half = st.sort.half, lo = e.from + A.mouth, hi = e.to - B.mouth, list = e.list.filter(s => s >= lo - 1e-6 && s <= hi + 1e-6), end = (a: typeof A) => +a.crossing + 2 * a.stop, code = st.sort.id + 8 * end(A) + 64 * end(B);
    for (let k = 0; k + 1 < list.length; k++) {
      const s = list[k], t = list[k + 1], c = [place(st, s, half), place(st, s, -half), place(st, t, -half), place(st, t, half)], at = [s, s, t, t];
      quad(c.map(p => on(p.x, p.y, 0)), at.map((v, m): I => [m === 0 || m === 3 ? half : -half, v - lo, hi - v, code]), UP, GROUND.road);
    }
  }
  // Junctions: a fan around the middle.
  plan.nodes.forEach((n, id) => {
    const rim: { x: number; y: number }[] = [], back = (street: number, from: number, to: number, side: number) => { const e = plan.edges.find(e => e.street === street && e.from <= Math.min(from, to) + 1e-6 && e.to >= Math.max(from, to) - 1e-6)!, st = plan.streets[street], l = e.list.filter(s => s >= Math.min(from, to) - 1e-6 && s <= Math.max(from, to) + 1e-6); if (to < from) l.reverse(); return l.map(s => place(st, s, side * st.sort.half)); };
    n.arms.forEach((a, k) => {
      const next = n.arms[(k + 1) % n.arms.length], c = n.corners[k];
      rim.push(...back(a.street, a.s + a.dir * a.mouth, a.s + a.dir * a.trimL, a.dir), ...c.slice(1, -1), ...(c.length === 1 ? c : []), ...back(next.street, next.s + next.dir * next.trimR, next.s + next.dir * next.mouth, -next.dir));
    });
    const list = rim.filter((p, i) => { const q = rim[(i + rim.length - 1) % rim.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-3; }); if (list.length < 3 || n.arms[0].mouth === 0) return;
    const s = soupAt(n.x, n.y), info = (x: number, y: number): I => [x - n.x, y - n.y, id, 0], m = point(s, on(n.x, n.y, 0), info(n.x, n.y), UP, GROUND.joint), all = list.map(p => point(s, on(p.x, p.y, 0), info(p.x, p.y), UP, GROUND.joint)); all.forEach((v, k) => s.tri(m, v, all[(k + 1) % all.length]));
  });
  // Curbs and pavements around every block. Along the curb, metres from its edge, how far it is lowered, and whether the strip beside it is green.
  for (const b of plan.blocks) b.rim.forEach((p, i) => {
    const q = b.rim[(i + 1) % b.rim.length], last = i === b.rim.length - 1, qa = last ? p.along + Math.hypot(q.x - p.x, q.y - p.y) : q.along, green = +homely(p.x, p.y);
    const at = (r: Rim, d: number, h: number): P => on(r.x + r.nx * d, r.y + r.ny * d, h), low = (r: Rim) => r.way * (1 - r.curb / CURB), band = (d0: [number, number], d1: [number, number], h0: [number, number], h1: [number, number], kind: number, v = green) => quad([at(p, d0[0], h0[0]), at(q, d0[1], h0[1]), at(q, d1[1], h1[1]), at(p, d1[0], h1[0])], [[p.along, d0[0], low(p), v], [qa, d0[1], low(q), v], [qa, d1[1], low(q), v], [p.along, d1[0], low(p), v]], UP, kind);
    if (p.open && q.open) { // the road goes on: asphalt from curb to curb instead of a pavement
      const on1 = p.walk + 2.6, on2 = p.walk + 5.4, strip = (d0: number, d1: number, h0: number, h1: number) => quad([at(p, d0, h0), at(q, d0, h0), at(q, d1, h1), at(p, d1, h1)], [[0, d0, 0, 0], [qa - p.along, d0, 0, 0], [qa - p.along, d1, 0, 0], [0, d1, 0, 0]], UP, GROUND.joint); strip(0, on1, 0, 0.012); strip(on1, on2, 0.012, -0.08); return;
    }
    if (Math.hypot(q.x - p.x, q.y - p.y) > 1e-3) quad([at(p, 0, -0.02), at(q, 0, -0.02), at(q, 0, q.curb), at(p, 0, p.curb)], [[p.along, -0.1, low(p), 0], [qa, -0.1, low(q), 0], [qa, 0, low(q), 0], [p.along, 0, low(p), 0]], [[-p.nx, -p.ny, 0], [-q.nx, -q.ny, 0], [-q.nx, -q.ny, 0], [-p.nx, -p.ny, 0]], GROUND.curb);
    band([0, 0], [0.16, 0.16], [p.curb, q.curb], [p.curb, q.curb], GROUND.curb); band([0.16, 0.16], [p.verge, q.verge], [p.curb, q.curb], [p.path, q.path], GROUND.verge); band([p.verge, q.verge], [p.walk, q.walk], [p.path, q.path], [p.path, q.path], GROUND.walk);
    if (b.area < 0) { band([p.walk, q.walk], [p.walk + 2.6, q.walk + 2.6], [p.path, q.path], [-0.03, -0.03], GROUND.lawn); band([p.walk + 2.6, q.walk + 2.6], [p.walk + 4.4, q.walk + 4.4], [-0.03, -0.03], [-0.5, -0.5], GROUND.lawn); }
  });
  // Inside the blocks, in pieces no larger than the ground is level.
  const fill = (poly: number[][], kind: number, h: number, info: (x: number, y: number) => I, cell: number) => pieces(poly, cell, (part, cut) => {
    const s = soupAt(part[0][0], part[0][1]), all = part.map(([x, y]) => point(s, on(x, y, h), info(x, y), UP, kind)); for (const t of cut) s.tri(all[t[0]], all[t[1]], all[t[2]]);
  });
  const cellAt = (y: number) => (y > 430 ? 8 : 16), world = (x: number, y: number): I => [x, y, 0, 0];
  for (const f of contents.fills) fill(f.poly, f.kind, f.level, world, cellAt(f.poly[0][1]));
  for (const f of contents.patches) { const { ox, oy, ux, uy, a, b } = f, poly = turned(f.poly); fill(poly, f.kind, f.on + f.lift, (x, y) => [(x - ox) * ux + (y - oy) * uy, (y - oy) * ux - (x - ox) * uy, a, b], cellAt(poly[0][1])); }
  // Raised beds and islands.
  for (const s of contents.isles) {
    const rim = turned(s.rim), n = rim.length; let along = 0;
    rim.forEach((p, i) => { const q = rim[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l, o = rim[(i + n - 1) % n], r = rim[(i + 2) % n], soft = (a: number[], b: number[]) => { const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = nx + (b[1] - a[1]) / m, y = ny - (b[0] - a[0]) / m, k = Math.hypot(x, y) || 1; return [x / k, y / k]; }, np = soft(o, p), nq = soft(q, r), w = 0.16;
      quad([on(p[0], p[1], s.base - 0.02), on(q[0], q[1], s.base - 0.02), on(q[0], q[1], s.top), on(p[0], p[1], s.top)], [[along, -0.1, 0, 0], [along + l, -0.1, 0, 0], [along + l, 0, 0, 0], [along, 0, 0, 0]], [[np[0], np[1], 0], [nq[0], nq[1], 0], [nq[0], nq[1], 0], [np[0], np[1], 0]], GROUND.curb);
      quad([on(p[0], p[1], s.top), on(q[0], q[1], s.top), on(q[0] - nq[0] * w, q[1] - nq[1] * w, s.top), on(p[0] - np[0] * w, p[1] - np[1] * w, s.top)], [[along, 0, 0, 0], [along + l, 0, 0, 0], [along + l, w, 0, 0], [along, w, 0, 0]], UP, GROUND.curb); along += l; });
    fill(rim, s.kind, s.top - 0.012, world, 16);
  }
  // Bumps in the suburbs.
  for (const h of humps) { const st = plan.streets[h.street], half = st.sort.half - 0.35, N = 8, L = HUMP.long; for (let k = 0; k < N; k++) { const at = [k, k, k + 1, k + 1].map(v => -L + 2 * L * v / N), c = at.map((s, m) => { const p = place(st, h.s + s, m === 0 || m === 3 ? half : -half); return on(p.x, p.y, HUMP.high * (1 - (s / L) ** 2) + 0.008); }), p = place(st, h.s, 0), n = at.map((s): P => { const g = 2 * HUMP.high * s / L / L, l = Math.hypot(1, g); return [p.ny * g / l, -p.nx * g / l, 1 / l]; }); quad(c, at.map((s, m): I => [m === 0 || m === 3 ? half : -half, s, L, 0]), n, GROUND.paint); } }

  // The railway: a bed of stones between the crossings, then the slopes beside it.
  const stops = [-PORTAL - 5, ...contents.crossings.flatMap(c => { const w = c.half + plan.streets[c.street].sort.walk; return [c.x - w, c.x + w]; }).sort((a, b) => a - b), PORTAL + 5], city = (x: number) => x > -655 && x < 855;
  for (let k = 0; k < stops.length; k += 2) for (let x = stops[k]; x < stops[k + 1] - 1e-6;) {
    const t = Math.min(stops[k + 1], (Math.floor(x / 8 + 1e-6) + 1) * 8), up = city(x) ? CURB : 0.02, line = (d0: number, d1: number, h0: number, h1: number, kind: number) => quad([on(x, RAIL_Y + d0, h0), on(t, RAIL_Y + d0, h0), on(t, RAIL_Y + d1, h1), on(x, RAIL_Y + d1, h1)], [[x, d0, 0, 0], [t, d0, 0, 0], [t, d1, 0, 0], [x, d1, 0, 0]], UP, kind);
    line(-BED - (city(x) ? 0 : 1.2), -BED + 0.9, up, -SUNK, GROUND.gravel); line(-BED + 0.9, BED - 0.9, -SUNK, -SUNK, GROUND.bed); line(BED - 0.9, BED + (city(x) ? 0 : 1.2), -SUNK, up, GROUND.gravel); x = t;
  }
  for (const c of contents.crossings) for (const s of [-1, 1]) { const x = c.x + s * (c.half + plan.streets[c.street].sort.walk), y0 = RAIL_Y - BED - 0.2, y1 = RAIL_Y + BED + 0.2, p: P[] = [on(x, y0, -0.25), on(x, y1, -0.25), on(x, y1, 0), on(x, y0, 0)]; if (s < 0) p.reverse(); quad(p, p.map((q): I => [q[1], q[2], 0, 0]), [s, 0, 0], GROUND.curb); }

  // The highway and its ramps: what one drives on, walls, sides and below.
  for (const s of strips) for (let i = 0; i + 1 < s.rungs.length; i++) {
    const a = s.rungs[i], b = s.rungs[i + 1], at = (r: typeof a, o: number, h: number): P => [r.x + r.nx * o, r.y + r.ny * o, r.z + h], kind = s.ring ? 0 : 1;
    quad([at(a, a.hi, 0), at(a, a.lo, 0), at(b, b.lo, 0), at(b, b.hi, 0)], [[a.hi, a.along, kind, 0], [a.lo, a.along, kind, 0], [b.lo, b.along, kind, 0], [b.hi, b.along, kind, 0]], UP, GROUND.deck, true);
    const wall = (oa: number, ob: number, h0a: number, h0b: number, h1: number, sx: number, k: number) => { const p = [at(a, oa, h0a), at(b, ob, h0b), at(b, ob, h1), at(a, oa, h1)], n: P = [a.nx * sx, a.ny * sx, 0], q: I[] = [[a.along, h0a, k, 0], [b.along, h0b, k, 0], [b.along, h1, k, 0], [a.along, h1, k, 0]]; if (sx > 0) { p.reverse(); q.reverse(); } quad(p, q, n, k ? GROUND.side : GROUND.wall, true); };
    const top = (o: number, p: number, w: number) => quad([at(a, o + w, WALL), at(a, o - w, WALL), at(b, p - w, WALL), at(b, p + w, WALL)], [[a.along, w, 1, 0], [a.along, -w, 1, 0], [b.along, -w, 1, 0], [b.along, w, 1, 0]], UP, GROUND.wall, true);
    const low = Math.min(a.elev, b.elev) < 3.5, da = low ? -Math.max(0.3, a.elev + 0.5) : -1.1, db = low ? -Math.max(0.3, b.elev + 0.5) : -1.1;
    if (a.right && b.right) { wall(a.lo + 0.32, b.lo + 0.32, 0, 0, WALL, 1, 0); top(a.lo + 0.16, b.lo + 0.16, 0.16); } wall(a.lo, b.lo, da, db, a.right && b.right ? WALL : 0, -1, 1);
    if (a.left && b.left) { wall(a.hi - 0.32, b.hi - 0.32, 0, 0, WALL, -1, 0); top(a.hi - 0.16, b.hi - 0.16, 0.16); } wall(a.hi, b.hi, da, db, a.left && b.left ? WALL : 0, 1, 1);
    if (s.ring) { wall(-0.24, -0.24, 0, 0, WALL, -1, 0); wall(0.24, 0.24, 0, 0, WALL, 1, 0); top(0, 0, 0.24); }
    if (!low) quad([at(a, a.lo, -1.1), at(a, a.hi, -1.1), at(b, b.hi, -1.1), at(b, b.lo, -1.1)], [[a.along, a.lo, 2, 0], [a.along, a.hi, 2, 0], [b.along, b.hi, 2, 0], [b.along, b.lo, 2, 0]], [0, 0, -1], GROUND.side, true);
  }
  return [...soups].map(([key, s]) => { const p = s.place.slice(0, s.points * 3), box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], p[i + k]); box[k + 3] = Math.max(box[k + 3], p[i + k]); } return { place: p, info: s.info.slice(0, s.points * 4), look: s.look.slice(0, s.points * 4), index: s.index.slice(0, s.corners), box, high: key.endsWith('h') }; });
}
/** Where the strip beside the curb is grass. */
const homely = (x: number, y: number) => y > 405 || x < -668 || x > 672;
/** Counterclockwise. */
function turned(p: number[][]) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a < 0 ? p.slice().reverse() : p; }

/** Cuts an outline into squares of `cell` metres, and those along the diagonal the ground bends at. */
function pieces(poly: number[][], cell: number, put: (part: number[][], cut: number[][]) => void) {
  let whole: number[][][] | undefined; // all of it in triangles, if a piece of it is too crooked
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]), i0 = Math.floor(Math.min(...xs) / cell), i1 = Math.floor((Math.max(...xs) - 1e-6) / cell), j0 = Math.floor(Math.min(...ys) / cell), j1 = Math.floor((Math.max(...ys) - 1e-6) / cell);
  const clip = (p: number[][], keep: (q: number[]) => number) => { const out: number[][] = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], u = keep(a), v = keep(b); if (u >= 0) out.push(a); if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const t = u / (u - v); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out; };
  for (let j = j0; j <= j1; j++) {
    const row = clip(clip(poly, q => q[1] - j * cell), q => (j + 1) * cell - q[1]); if (row.length < 3) continue;
    for (let i = i0; i <= i1; i++) { const part = clean(clip(clip(row, q => q[0] - i * cell), q => (i + 1) * cell - q[0])); if (part.length < 3) continue;
      const cut = (q: number[]) => (i + 1) * cell - q[0] + (j * cell - q[1]);
      const halves = [clean(clip(part, cut)), clean(clip(part, q => -cut(q)))]; for (const t of halves) {
        if (t.length < 3) continue; if (isConvex(t)) { put(t, fan(t)); continue; }
        const cuts = ears(t); if (cuts.every(c => turn(t[c[0]], t[c[1]], t[c[2]]) > -1e-7)) { put(t, cuts); continue; }
        whole ??= ears(poly).map(c => c.map(k => poly[k])); const side = t === halves[0] ? cut : (q: number[]) => -cut(q);
        for (const w of whole) { const p = clean(clip(clip(clip(clip(clip(w, q => q[1] - j * cell), q => (j + 1) * cell - q[1]), q => q[0] - i * cell), q => (i + 1) * cell - q[0]), side)); if (p.length > 2 && isConvex(p)) put(p, fan(p)); }
      } }
  }
}
function clean(p: number[][]) { return p.filter((a, i) => { const b = p[(i + p.length - 1) % p.length]; return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 1e-5; }); }
/** Whether it bends one way only, and goes round just once. */
function isConvex(p: number[][]) { for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-6) return false; } return true; }
const turn = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), fan = (p: number[][]) => p.slice(2).map((_, k) => [0, k + 1, k + 2]);
/** Triangles of a simple outline: cuts off one corner after the other. */
export function ears(p: number[][]): number[][] {
  const left = p.map((_, i) => i), out: number[][] = [];
  for (let guard = 0; left.length > 3 && guard < 2000; guard++) {
    let cut = -1; for (let i = 0; i < left.length && cut < 0; i++) { const a = p[left[(i + left.length - 1) % left.length]], b = p[left[i]], c = p[left[(i + 1) % left.length]], t = turn(a, b, c); if (t < -1e-9) continue; if (t < 1e-9 || !left.some(k => { const q = p[k]; return q !== a && q !== b && q !== c && turn(a, b, q) > 1e-9 && turn(b, c, q) > 1e-9 && turn(c, a, q) > 1e-9; })) cut = i; }
    if (cut < 0) cut = 0; const n = left.length; out.push([left[(cut + n - 1) % n], left[cut], left[(cut + 1) % n]]); left.splice(cut, 1);
  }
  out.push(left.slice(0, 3)); return out;
}
