// What stands beside the roads of the nature park: warning signs ahead of sharp bends and crests, arrow boards around the outside of bends, and
// guardrails where the ground falls away. Worked out from the roads themselves, the same for the physics and for the picture.
import { railAlong, type BondDef, type LinkDef, type PieceDef } from './breakable.ts';
import { areaAt, ASPHALT, CELL, groundAt, HALF, HALF_WIDTH, HIGHWAY, SIDE, TRACK, TREE_CELL, TREE_SIDE, type Land, type Road } from './land.ts';

import type { Thing } from './citylots.ts';
import { looseOf } from './venues.ts';

/** `left`, `right`: a bend that way; `twistLeft`: several, the first to the left; `crest`: the road beyond cannot be seen; `arrowLeft`: a board that shows which way it goes on; `bus`: buses stop here. */
export type SignKind = 'left' | 'right' | 'twistLeft' | 'twistRight' | 'crest' | 'arrowLeft' | 'arrowRight' | 'bus';
/** `yaw`: the way its front looks. `up`: the middle of its plate, above the ground at its foot. */
export interface Sign { kind: SignKind; x: number; y: number; z: number; yaw: number; up: number; road: string }
/** One thing that sleeps until a car comes near. `sign`: what is on its second piece. */
export interface Fixture { pieces: PieceDef[]; bonds: BondDef[]; links: LinkDef[]; sign?: Sign; /** Of a gas station and the like, see cityprops.ts. */ thing?: Thing }
export interface Bend { road: Road; from: number; to: number; side: number; radius: number; turn: number; drop: number }
export interface Roadside { bends: Bend[]; crests: { road: Road; at: number }[]; signs: Sign[]; rails: { road: Road; line: number[][] }[]; fixtures: Fixture[] }

const OVER = 6;                       // road points, 2 m each, over which a bend is measured
const SHARP = 60, TURN = 25 * Math.PI / 180, DROP = 3; // m; and how far the ground must fall within some metres of the road
const CREST = 260, RISE = 0.055;      // the radius of a crest that hides what is behind it, and by how much the slope changes
const AHEAD = [0, 70, 45, 0];         // m from a sign to what it warns of, by sort of road
export const RAIL_OFF = 0.95;         // m from the edge of the road
const PLATE = 0.45, BOARD = 0.36, POLE = 0.03;
const STOPS = 520, ROOM = 16, EVEN = 90; // m along the country road from one bus stop to the next; m a bus needs before and after it; and how straight the road is there, m of radius

const known = new WeakMap<Land, Roadside>();
export function roadside(land: Land): Roadside { let r = known.get(land); if (!r) known.set(land, r = land.areas ? whole(land) : build(land)); return r; }
/** Of the region: the two roads over the passes, and what stands in the areas beside the city, in the numbers of the world. */
function whole(land: Land): Roadside {
  const all = build(land, [...land.roads.slice(land.areas![0].road - 2, land.areas![0].road), ...land.roads.slice(land.areas![2].road)]);
  for (const { land: l, dx, dy } of land.areas!) { const r = roadside(l); all.signs.push(...r.signs.map(s => ({ ...s, x: s.x + dx, y: s.y + dy }))); all.fixtures.push(...r.fixtures.map(f => ({ ...f, pieces: f.pieces.map(p => ({ ...p, at: [p.at[0] + dx, p.at[1] + dy, p.at[2]] as PieceDef['at'] })), bonds: f.bonds.map(b => ({ ...b, at: [b.at[0] + dx, b.at[1] + dy, b.at[2]] as BondDef['at'] })), sign: f.sign && { ...f.sign, x: f.sign.x + dx, y: f.sign.y + dy } }))); }
  return all;
}

function build(land: Land, roads = land.roads): Roadside {
  const bends: Bend[] = [], crests: Roadside['crests'] = [], signs: Sign[] = [], rails: Roadside['rails'] = [], height = (x: number, y: number) => groundAt(land.height, x, y)[0];
  const firm = (x: number, y: number) => { const a = areaAt(land.areas, x, y); return a ? firmOf(a.land, x - a.dx, y - a.dy) : firmOf(land, x, y); }, firmOf = (land: Land, x: number, y: number) => land.firm[Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)];
  if (land.race || land.patches) return { bends, crests, signs, rails, fixtures: looseOf(land, height) };
  for (const road of roads) {
    if (road.kind === HIGHWAY) continue;
    const p = road.points, n = p.length / 3, half = HALF_WIDTH[road.kind], wrap = (i: number) => (road.closed ? (i + n - 1) % (n - 1) : Math.max(0, Math.min(n - 1, i)));
    const at = (i: number) => { const o = wrap(i) * 3; return [p[o], p[o + 1], p[o + 2]]; };
    const way = (i: number) => { const a = at(i - 1), b = at(i + 1); return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    /** A place beside the road, `off` metres to its left. */
    const beside = (i: number, off: number) => { const q = at(i), h = way(i); return [q[0] - Math.sin(h) * off, q[1] + Math.cos(h) * off]; };
    const free = (i: number, off: number) => { const [x, y] = beside(i, off); return firm(x, y) < 75 && !onRoad(land, road, x, y); };
    const mine: Bend[] = [], tops: { from: number; to: number; rise: number }[] = [];
    for (let i = OVER; i < n - OVER; i++) {
      const a = at(i - OVER), b = at(i), c = at(i + OVER), t = angle(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])), r = 2 * OVER / Math.max(1e-6, Math.abs(t));
      if (r < SHARP) { let last = mine.at(-1); if (!last || Math.sign(t) !== last.side || i - last.to > 8) mine.push(last = { road, from: i, to: i, side: Math.sign(t), radius: r, turn: 0, drop: 0 }); last.to = i; last.radius = Math.min(last.radius, r); }
      const g = (b[2] - a[2]) / (2 * OVER), k = (c[2] - b[2]) / (2 * OVER), hill = (g - k) / (2 * OVER);
      if (hill > 1 / CREST) { let last = tops.at(-1); if (!last || i - last.to > 8) tops.push(last = { from: i, to: i, rise: 0 }); last.to = i; last.rise = Math.max(last.rise, g - k); }
    }
    for (const b of mine) {
      b.turn = Math.abs(angle(way(b.to) - way(b.from)));
      for (let i = b.from; i <= b.to; i++) b.drop = Math.max(b.drop, fall(i, -b.side));
    }
    /** How far the ground lies below the road within some metres of it. */
    function fall(i: number, side: number) { let d = 0; for (const m of [6, 10, 14]) { const [x, y] = beside(i, side * (half + m)); d = Math.max(d, at(i)[2] - height(x, y)); } return d; }
    const sharp = mine.filter(b => b.turn > TURN); bends.push(...sharp);
    const stand = (kind: SignKind, i: number, off: number, yaw: number, up: number) => {
      if (!road.closed && (i < 2 || i > n - 3) || !free(i, off)) return;
      const [x, y] = beside(i, off); if (signs.some(s => Math.hypot(s.x - x, s.y - y) < 5)) return;
      const z = height(x, y); if (z < at(i)[2] - 4) return;
      signs.push({ kind, x, y, z, yaw, up: up + Math.max(0, at(i)[2] - z), road: road.name });
    };
    /** Ahead of road point `i`, on the right of whoever comes along the road's points (`dir` 1) or against them. */
    const warn = (kind: SignKind, i: number, dir: number, ahead = AHEAD[road.kind]) => { const spots = [0, 3, -3, 6, 9, -6], leafy = (m: number) => { const [x, y] = beside(i - dir * Math.round(ahead / 2 + m), -dir * (half + 1.35)); return branches(land, x, y); }; for (const more of [...spots.filter(m => !leafy(m)), ...spots.filter(leafy)]) { const k = i - dir * Math.round(ahead / 2 + more), before = signs.length; stand(kind, k, -dir * (half + 1.35), way(k) + (dir > 0 ? Math.PI : 0), 1.9); if (signs.length > before) return; } };

    // ---- guardrails: around the outside of a bend, and on for as long as the ground falls away
    for (const b of sharp) {
      if (b.drop < DROP || road.kind === TRACK) continue;
      const out = -b.side; let from = b.from - 6, to = b.to + 6;
      for (let k = 0; k < 20 && fall(from - 1, out) > DROP; k++) from--; for (let k = 0; k < 20 && fall(to + 1, out) > DROP; k++) to++;
      if (!road.closed) { from = Math.max(2, from); to = Math.min(n - 3, to); }
      let run: number[] = []; const lay = () => { if (run.length >= 7) line(run, out); run = []; };
      for (let i = from; i <= to; i++) if (free(i, out * (half + 3)) && free(i, out * (half + 5)) && !rails.some(r => r.line.some(q => { const [x, y] = beside(i, out * (half + RAIL_OFF)); return Math.hypot(q[0] - x, q[1] - y) < 3; }))) run.push(i); else lay();
      lay();
    }
    function line(run: number[], out: number) {
      const rough = run.map((i, k) => { const near = Math.min(k, run.length - 1 - k), [x, y] = beside(i, out * (half + RAIL_OFF + 0.7 * Math.max(0, 1 - near / 3) ** 2)); return [x, y]; }); // its ends lead away from the road
      const fine: number[][] = []; let left = 0;
      for (let k = 0; k + 1 < rough.length; k++) { const a = rough[k], b = rough[k + 1], long = Math.hypot(b[0] - a[0], b[1] - a[1]); let s = left; for (; s < long; s += 1) fine.push([a[0] + (b[0] - a[0]) * s / long, a[1] + (b[1] - a[1]) * s / long]); left = s - long; }
      let z = fine.map(([x, y]) => height(x, y)); for (let r = 0; r < 4; r++) z = z.map((v, k) => ((z[k - 1] ?? v) + 2 * v + (z[k + 1] ?? v)) / 4);
      const done = fine.map((q, k) => [...q, z[k]]); if (out < 0) done.reverse(); // so that it faces the road
      rails.push({ road, line: done });
    }

    // ---- arrow boards around the outside
    for (const b of sharp) {
      if (b.radius > 45 && b.drop < DROP || (road.kind === TRACK && b.drop < DROP)) continue;
      const out = -b.side, long = (b.to - b.from) * 2, count = Math.max(2, Math.min(7, Math.round(long / Math.max(7, b.radius * 0.35)) + 1));
      for (let k = 0; k < count; k++) { const i = Math.round(b.from + (b.to - b.from) * k / (count - 1)); stand(b.side > 0 ? 'arrowLeft' : 'arrowRight', i, out * (half + 1.9), way(i) + Math.PI, 1.25); }
    }

    // ---- warnings. Bends that follow each other closely share one.
    if (AHEAD[road.kind]) {
      for (const dir of [1, -1]) {
        const list = dir > 0 ? sharp : sharp.slice().reverse(); let end = NaN;
        list.forEach((b, k) => {
          const start = dir > 0 ? b.from : b.to, stop = dir > 0 ? b.to : b.from, next = list[k + 1], close = Math.abs(start - end) * 2 < AHEAD[road.kind] + 10; end = stop;
          if (close) return;
          const twist = next && Math.abs((dir > 0 ? next.from : next.to) - stop) * 2 < AHEAD[road.kind] + 10, left = b.side * dir > 0; // the way it turns for whoever comes from here
          warn(twist ? (left ? 'twistLeft' : 'twistRight') : left ? 'left' : 'right', start, dir);
        });
      }
      for (const t of tops) if (t.rise > RISE) { const i = (t.from + t.to) >> 1; crests.push({ road, at: i }); warn('crest', i, 1); warn('crest', i, -1); }
    }
  }
  // ---- bus stops along the country roads, where they are straight and there is room to stand: one on each side
  for (const road of roads) {
    if (road.kind !== ASPHALT || land.areas) continue; const p = road.points, n = p.length / 3, half = HALF_WIDTH[road.kind], at = (i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], way = (i: number) => Math.atan2(p[i * 3 + 4] - p[i * 3 - 2], p[i * 3 + 3] - p[i * 3 - 3]);
    const good = (i: number, dir: number) => {
      const reach = ROOM / 2 + 4; if (i < reach + 12 || i > n - reach - 13) return false;
      for (let k = i - reach; k <= i + reach; k += 3) { const [x, y, z] = at(k), h = way(k), t = Math.abs(angle(way(k + 3) - way(k - 3))) / 12; if (t > 1 / EVEN || land.roads.some(o => o !== road && nearer(o, x, y, 14 + HALF_WIDTH[o.kind]))) return false; if (Math.abs(k - i) < 5) for (const m of [half + 0.6, half + 1.6, half + 2.4]) { const sx = x + Math.sin(h) * m * dir, sy = y - Math.cos(h) * m * dir; if (Math.abs(height(sx, sy) - z) > 0.7 || firm(sx, sy) > 75 || branches(land, sx, sy) || rails.some(r => r.line.some(q => Math.hypot(q[0] - sx, q[1] - sy) < 2))) return false; } }
      return true;
    };
    for (const dir of [1, -1]) { let last = -1e9; for (let i = 0; i < n; i++) { const k = dir > 0 ? i : n - 1 - i; if (i - last < STOPS / 2 || !good(k, dir)) continue; last = i; const h = way(k), m = half + 1.35, x = at(k)[0] + Math.sin(h) * m * dir, y = at(k)[1] - Math.cos(h) * m * dir; if (signs.some(s => Math.hypot(s.x - x, s.y - y) < 12)) { last = i - STOPS / 2 + 12; continue; } signs.push({ kind: 'bus', x, y, z: height(x, y), yaw: h + (dir > 0 ? Math.PI : 0), up: 2.2, road: road.name }); } }
  }
  const fixtures: Fixture[] = [...rails.map(r => railAlong(r.line, height)), ...signs.map(post), ...looseOf(land, height)];
  return { bends, crests, signs, rails, fixtures };
}

/** A sign on a steel tube that shears off at its foot, as such posts are made to. The plate is its second piece. */
function post(s: Sign): Fixture {
  const board = s.kind.startsWith('arrow') || s.kind === 'bus', size = board ? BOARD : PLATE, h = (s.up + size) / 2, c = Math.cos(s.yaw), n = Math.sin(s.yaw), out = POLE + 0.012;
  const pole: PieceDef = { at: [s.x, s.y, s.z + h], half: [POLE, POLE, h], yaw: s.yaw, ground: s.z, mass: 2.6 * 2 * h, stuff: 'steel', round: true }, plate: PieceDef = { at: [s.x + c * out, s.y + n * out, s.z + s.up], half: [0.01, size, size], yaw: s.yaw, ground: s.z, mass: board ? 2.5 : 3, stuff: 'steel' };
  return { sign: s, pieces: [pole, plate], links: [], bonds: [{ a: 0, b: -1, at: [s.x, s.y, s.z], u: [0.07 * c, 0.07 * n, 0], v: [-0.07 * n, 0.07 * c, 0], strength: 5000 }, { a: 0, b: 1, at: [s.x + c * POLE, s.y + n * POLE, s.z + s.up], u: [-0.05 * n, 0.05 * c, 0], v: [0, 0, size * 0.6], strength: 1200 }] };
}

/** Whether a tree is so close that its branches could hide what stands here. */
function branches(land: Land, x: number, y: number): boolean {
  const a = areaAt(land.areas, x, y); if (a) return branches(a.land, x - a.dx, y - a.dy);
  const ci = Math.floor((x + HALF) / TREE_CELL), cj = Math.floor((y + HALF) / TREE_CELL);
  for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const q = (j * TREE_SIDE + i) * 3; if (land.trees[q + 2] > 0 && Math.hypot(land.trees[q] - x, land.trees[q + 1] - y) < 4.2) return true; }
  return false;
}
function angle(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
/** Whether a place lies on, or close to, another road than this one, or on another part of it. */
function onRoad(land: Land, own: Road, x: number, y: number) {
  for (const r of land.roads) { const p = r.points, near = HALF_WIDTH[r.kind] + (r === own ? 0.3 : 1.2); for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - x) < near && Math.abs(p[i + 1] - y) < near && Math.hypot(p[i] - x, p[i + 1] - y) < near) return true; }
  return false;
}
function nearer(r: Road, x: number, y: number, than: number) { const p = r.points; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - x) < than && Math.abs(p[i + 1] - y) < than && Math.hypot(p[i] - x, p[i + 1] - y) < than) return true; return false; }
