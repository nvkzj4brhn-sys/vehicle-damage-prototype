// What the structures of the heavy vehicles are put together from: a ladder frame, boxes of sheet metal with an inner wall, cross bars, thin
// panels, doors, and wheels on arms. Used by truck.ts and service.ts. Metres and kilograms; x points forward, z up.
import type { CarFile } from '../sim.ts';

/** Everything built from this file: one structure only, twin tires at the rear, wheels of steel. */
export const HEAVY = ['truck', 'bus', 'firetruck'];
export const isHeavy = (id: string) => HEAVY.includes(id);
export type V = number[];
export const G = 9.81;
export const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function workshop() {
  const nodes: CarFile['nodes'] = [], beams: CarFile['beams'] = [], surface: string[][] = [], parts: CarFile['parts'] = [], struts: CarFile['struts'] = [], wheels: CarFile['wheels'] = [];
  const node = (pos: V, mass: number, part = 'body', zone = 'cabin') => nodes.push({ id: 'n' + nodes.length, pos: pos.map(r3), mass, part, zone, radius: 0.02 }) - 1;
  const dist = (a: number, b: number) => Math.hypot(...nodes[a].pos.map((v, k) => v - nodes[b].pos[k]));
  const join = (a: number, b: number, material: string, more: object = {}) => { beams.push({ a: 'n' + a, b: 'n' + b, material, ...more }); };
  const near = (n: number, from: number[], count: number) => [...from].sort((a, b) => dist(a, n) - dist(b, n)).slice(0, count);
  const weight = () => nodes.reduce((s, n) => s + n.mass, 0);
  /** Two triangles facing along `out`. */
  const square = (q: number[], out: V) => {
    const [a, b, , d] = q.map(i => nodes[i].pos), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
    const turned = (u[1] * w[2] - u[2] * w[1]) * out[0] + (u[2] * w[0] - u[0] * w[2]) * out[1] + (u[0] * w[1] - u[1] * w[0]) * out[2] < 0;
    const n = (turned ? [...q].reverse() : q).map(i => 'n' + i); surface.push([n[0], n[1], n[2]], [n[0], n[2], n[3]]);
  };
  /** Every square of the outside of a box of points: `at(i, j, k)` counts along x, y and z; `end` 0 or 1 says which of the two sides, `s` and `t` which square. */
  const faces = (size: V, at: (i: number, j: number, k: number) => number, use: (four: number[], axis: number, end: number, s: number, t: number) => void) => {
    for (const axis of [0, 1, 2]) for (const end of [0, 1]) {
      const [p, q] = [0, 1, 2].filter(k => k !== axis);
      for (let s = 0; s + 1 < size[p]; s++) for (let t = 0; t + 1 < size[q]; t++) {
        const c = (ds: number, dt: number) => { const v = [0, 0, 0]; v[axis] = end * (size[axis] - 1); v[p] = s + ds; v[q] = t + dt; return at(v[0], v[1], v[2]); };
        use([c(0, 0), c(1, 0), c(1, 1), c(0, 1)], axis, end, s, t);
      }
    }
  };
  const away = (axis: number, end: number) => [0, 1, 2].map(k => (k === axis ? 2 * end - 1 : 0));

  /** Two rails, joined up, with cross-members from corner to corner and long flanges over every second section against twisting and bending. Without a material a kind is left out. */
  const ladder = (X: number[], rail: number, o: { z(x: number): V; mass(x: number): number; zone(x: number): string; own(i: number): string; next(i: number): string; cross(i: number): string; flange(i: number): string }) => {
    const frame = X.map(x => [-rail, rail].map(y => o.z(x).map(z => node([x, y, z], o.mass(x), 'body', o.zone(x)))));
    frame.forEach((s, i) => {
      const own = s.flat(), next = frame[i + 1]?.flat() ?? [];
      own.forEach((a, k) => { for (const b of own.slice(k + 1)) join(a, b, o.own(i)); for (const b of next) if (nodes[a].pos[1] === nodes[b].pos[1] || nodes[a].pos[2] === nodes[b].pos[2] || Math.abs(nodes[a].pos[2] - nodes[b].pos[2]) < 0.3) join(a, b, o.next(i)); });
    });
    frame.forEach((s, i) => {
      const next = frame[i + 1], after = frame[i + 2];
      if (next) for (const j of [0, 1]) for (const k of [0, 1]) join(s[j][k], next[1 - j][1 - k], o.cross(i));
      if (after && o.flange(i)) for (const j of [0, 1]) for (const k of [0, 1]) join(s[j][k], after[j][k], o.flange(i));
    });
    faces([X.length, 2, 2], (i, j, k) => frame[i][j][k], (four, axis, end) => square(four, away(axis, end)));
    return frame;
  };
  /** Where the spring of a wheel ends: held by the frame's section `i` and the two beside it. */
  const tower = (frame: number[][][], i: number, at: V, kg: number, zone: string, material = 'frame') => {
    const n = node(at, kg, 'body', zone);
    for (const m of [frame[i - 1], frame[i], frame[i + 1]].flat(2)) if (nodes[m].pos[1] * at[1] > 0 || nodes[m].pos[2] > 0.9) join(n, m, material);
    return n;
  };
  /** A cross bar with two rows of points, held by the end of the frame. */
  const guard = (x: number, low: number, high: number, ys: number[], kg: number, zone: string, end: number[], material: string) => {
    const bar = ys.map(y => [low, high].map(z => node([x - (Math.abs(y) > 1 ? 0.06 * Math.sign(x) : 0), y, z], kg / ys.length / 2, 'body', zone))), all = bar.flat();
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (dist(a, b) < 0.95) join(a, b, material); for (const b of near(a, end, 4)) join(a, b, material); });
    for (let j = 0; j + 1 < ys.length; j++) for (const s of [-1, 1]) square([bar[j][0], bar[j + 1][0], bar[j + 1][1], bar[j][1]], [s, 0, 0]);
    return all;
  };
  /** A thin panel: rows of points, each also held by the points behind it, so that it cannot flap. */
  const sheet = (rows: V[][], kg: number, zone: string, behind: (n: number) => number[], out: (i: number, j: number) => V) => {
    const at = rows.map(r => r.map(p => node(p, kg / (rows.length * r.length), 'body', zone)));
    at.forEach((r, i) => r.forEach((n, j) => {
      for (const o of [at[i][j + 1], at[i + 1]?.[j], at[i + 1]?.[j + 1], at[i + 1]?.[j - 1]]) if (o !== undefined) join(n, o, 'skirt');
      for (const b of behind(n)) join(n, b, 'skirt');
      if (i && j) square([at[i - 1][j - 1], at[i][j - 1], n, at[i - 1][j]], out(i, j));
    }));
  };
  /**
   * A box of sheet metal, hollow inside: one layer of points all around, and behind every square one more, as a single layer has nothing that
   * keeps it flat. `at`: place and share of the weight of the point i, j, k; `how`: the beam between two of them, or none; `rib`: that of the inner wall, or none for an opening.
   */
  const shell = (size: V, at: (i: number, j: number, k: number) => { pos: V; mass: number; zone?: string }, o: { part: string; zone: string; kg: number; deep: number; inner: number; how(a: V, b: V, d: V): string; rib(axis: number, end: number, s: number, t: number): string }) => {
    const points = new Map<string, number>(), cell = new Map<number, V>(), ribs = new Map<string, number>();
    for (let i = 0; i < size[0]; i++) for (let j = 0; j < size[1]; j++) for (let k = 0; k < size[2]; k++) {
      if (i > 0 && i < size[0] - 1 && j > 0 && j < size[1] - 1 && k > 0 && k < size[2] - 1) continue;
      const p = at(i, j, k), n = node(p.pos, p.mass, o.part, p.zone ?? o.zone); points.set([i, j, k].join(), n); cell.set(n, [i, j, k]);
    }
    const walls = [...points.values()], sum = walls.reduce((s, n) => s + nodes[n].mass, 0);
    for (const n of walls) nodes[n].mass = r3(nodes[n].mass * o.kg / sum);
    walls.forEach((a, q) => { for (const b of walls.slice(q + 1)) {
      const A = cell.get(a)!, B = cell.get(b)!, d = A.map((v, k) => Math.abs(v - B[k])), total = d[0] + d[1] + d[2];
      if (Math.max(...d) === 1 && total < 3) { const m = o.how(A, B, d); if (m) join(a, b, m); }
    } });
    faces(size, (i, j, k) => points.get([i, j, k].join())!, (four, axis, end, s, t) => {
      const how = o.rib(axis, end, s, t); if (!how) return;
      square(four, away(axis, end));
      const zone = nodes[four[0]].zone, n = node([0, 1, 2].map(k => four.reduce((z, i) => z + nodes[i].pos[k], 0) / 4 + (k === axis ? (1 - 2 * end) * o.deep : 0)), o.inner, o.part, zone); ribs.set([axis, end, s, t].join(), n);
      for (const i of four) join(n, i, how);
      for (const o of [ribs.get([axis, end, s - 1, t].join()), ribs.get([axis, end, s, t - 1].join())]) if (o !== undefined) join(n, o, how);
    });
    return { points, walls, ribs, get: (i: number, j: number, k: number) => points.get([i, j, k].join())! };
  };
  /** Doors and bumpers: thin trusses with an inner point behind every square. */
  const panel = (id: string, label: string, rows: V[][], inward: V, kg: number, material: string) => {
    parts.push({ id, label });
    const first = nodes.length, w = rows[0].length, outer = rows.map(r => r.map(p => node(p, 0, id, 'panel'))), inner: number[][] = [];
    rows.forEach((_, i) => { for (let j = 0; j < w; j++) {
      if (j + 1 < w) join(outer[i][j], outer[i][j + 1], material);
      if (i + 1 < rows.length) join(outer[i][j], outer[i + 1][j], material);
      if (i + 1 < rows.length && j + 1 < w) { join(outer[i][j], outer[i + 1][j + 1], material); join(outer[i][j + 1], outer[i + 1][j], material); }
    } });
    for (let i = 0; i + 1 < rows.length; i++) { inner.push([]); for (let j = 0; j + 1 < w; j++) {
      const q = [outer[i][j], outer[i + 1][j], outer[i][j + 1], outer[i + 1][j + 1]], n = node([0, 1, 2].map(k => q.reduce((s, c) => s + nodes[c].pos[k], 0) / 4 + inward[k]), 0, id, 'panel');
      for (const c of q) join(n, c, material);
      if (j) join(n, inner[i][j - 1], material);
      if (i) join(n, inner[i - 1][j], material);
      inner[i].push(n); square([q[0], q[1], q[3], q[2]], inward.map(v => -v));
    } }
    for (let i = first; i < nodes.length; i++) nodes[i].mass = r3(kg / (nodes.length - first));
    const pin = (n: number, name: string, how: string, to: number[]) => { for (const b of near(n, to, 6)) join(n, b, how, { joint: `${id} ${name}` }); };
    /** Rubber along a door's edge, at the points `which` picks: each is held by the two points of the frame that lie deepest behind it. */
    const seal = (from: number[], s: number, which: (i: number, j: number) => boolean) => outer.forEach((row, i) => row.forEach((n, j) => {
      if (!which(i, j)) return;
      const p = nodes[n].pos, deep = (c: number) => (p[1] - nodes[c].pos[1]) * s, slant = (c: number) => (deep(c) > 0.08 && dist(c, n) < 1 ? dist(c, n) / deep(c) : 99);
      for (const c of [...from].sort((a, c) => slant(a) - slant(c)).slice(0, 2)) join(n, c, 'seal', { joint: `${id} latch` });
    }));
    return { outer, pin, seal };
  };
  /** A solid block, such as the engine: eight points, all joined, on mounts. */
  const lump = (xs: V, ys: V, zs: V, kg: number, part: string, zone: string, to: number[], count: number, solid: string, mount: string) => {
    const block = xs.flatMap(x => ys.flatMap(y => zs.map(z => node([x, y, z], kg / (xs.length * ys.length * zs.length), part, zone))));
    block.forEach((a, i) => { for (const b of block.slice(i + 1)) join(a, b, solid); for (const b of near(a, to, count)) join(a, b, mount); });
    return block;
  };
  /** Where the steering rod of the wheel at `x` on the side `s` holds on to the other rail, for wheels that turn further: the short one of the truck folds over at 43 degrees. */
  const bracket = (x: number, s: number, frame: number[][][], i: number) => { const k = s > 0 ? 0 : 1, n = node([x - 0.3, -s * 0.42, 0.38], 24, 'body', nodes[frame[i][k][0]].zone); for (const j of [i - 1, i]) for (const to of [frame[j][k][0], frame[j][k][1], frame[j][1 - k][0]]) join(n, to, 'frame'); return n; };
  /** One wheel on two arms and a rod, as in car.ts. `load`: what rests on it, N. `far`: the bracket of its rod. The rod slopes down to there, so that the outer wheel does not steer in by itself when the body leans. */
  const wheel = (name: string, label: string, s: number, frame: number[][][], i: number, tower: number, o: { x: number; hub: number; radius: number; load: number; spring: number; damping: number; front: boolean; brake: number; width?: number; out?: number; far?: number }) => {
    const part = 'wheel' + name, first = nodes.length, k = s > 0 ? 1 : 0, { x: ax, radius, front } = o;
    parts.push({ id: part, label });
    const hub = (x: number, y: number, z: number) => node([x, s * y, z], o.hub, part, 'suspension'), up = radius - 0.5;
    const inner = hub(ax, 0.88, radius), outer = hub(ax, o.out ?? 1.16, radius), top = hub(ax, 0.84, 0.76 + up), bottom = hub(ax, 0.84, 0.36 + up), steerArm = hub(ax - 0.3, 0.84, (o.far ? 0.5 : 0.38) + up);
    for (let a = first; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) join(a, b, 'upright');
    const links: number[] = [], link = (a: number, b: number, arm: string) => { links.push(beams.length); join(a, b, arm === 'steering rod' ? 'steering' : 'arm', { joint: `${part} ${arm}` }); };
    for (const d of [-1, 1]) { link(bottom, frame[i + d][k][0], 'lower arm'); link(top, frame[i + d][k][1], 'upper arm'); }
    link(steerArm, o.far ?? frame[i - 1][k][0], 'steering rod');
    struts.push({ a: 'n' + top, b: 'n' + tower, k: o.spring, damping: o.damping, preload: Math.round(o.load * 1.1), travel: 0.1, break: 0.6 });
    struts.push({ a: 'n' + steerArm, b: 'n' + frame[i][k][0], k: 5000, damping: 0, preload: 0, travel: o.far ? 0.25 : 0.17, break: 0.6 });
    if (o.far) struts.push({ a: 'n' + steerArm, b: 'n' + frame[i - 1][k][0], k: 500, damping: 0, preload: 0, travel: 0.26, break: 0.6 }); // and the stop for turning the other way
    wheels.push({
      name, right: 'n' + (s > 0 ? inner : outer), left: 'n' + (s > 0 ? outer : inner), top: 'n' + top, bottom: 'n' + bottom, torqueMounts: ['n' + frame[i - 1][k][0], 'n' + frame[i + 1][k][0]],
      radius, width: o.width ?? (front ? 0.32 : 0.6), inertia: front ? 11 : 20, brake: o.brake, driven: !front, handbrake: !front, steerRod: front ? links[4] : -1, steerSign: -s, links,
    });
  };
  return { nodes, beams, surface, parts, struts, wheels, node, dist, join, near, weight, square, faces, ladder, tower, guard, sheet, shell, panel, lump, bracket, wheel };
}
