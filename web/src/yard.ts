// The proving ground beside the free drive: five lanes of bumps for the suspension and three ways up a rocky hill.
// Heights on a grid of 20 cm, 0 along the edge. Used by the physics and by the picture, so that both see the same ground.
import { fillPark, TRAILS } from './crawl.ts';
import { dice, noise } from './land.ts';

export interface Yard { along: number; across: number; cell: number; left: number; low: number; height: Float32Array; stone: Uint8Array }
/** `y`: middle of the lane; `half`: half its width. `hue`: how hard it is, for the paint at its start. */
export interface Lane { name: string; y: number; from: number; to: number; half: number; hue: string; height: (x: number, side: number) => number }
/** Where a drive can begin; Repair brings the car back there. */
export const STARTS: { id: string; name: string; x: number; y: number }[] = [
  { id: 'start', name: 'Wall and ramp', x: 0, y: 0 }, { id: 'bumps', name: 'Bumps', x: 6, y: -36.4 }, { id: 'rocks', name: 'Rocks', x: 6, y: -67 },
  ...TRAILS.map(t => ({ id: t.id, name: `Rock park: ${t.name.toLowerCase()}`, x: 6, y: t.y })),
];

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
/** 1 between `a` and `b`, with ramps of length `r` outside. */
const flat = (x: number, a: number, b: number, r: number) => Math.min(ease((x - a + r) / r), ease((b + r - x) / r));
/** A round hump of this length around `at`. */
const hump = (x: number, at: number, long: number) => (Math.abs(x - at) < long / 2 ? 0.5 + 0.5 * Math.cos((x - at) / long * 2 * Math.PI) : 0);

// Suspension lanes. x runs along the lane, `side` across it, to the left positive.
const waves = (x: number) => 0.24 * flat(x, 23, 41, 3) * (0.5 - 0.5 * Math.cos((x - 20) / 6 * 2 * Math.PI)) + 0.09 * (hump(x, 52, 1.2) + hump(x, 57, 1.2) + hump(x, 62, 1.2)) + 0.12 * flat(x, 69, 72, 0.9);
const washboard = (x: number, side: number) => 0.045 * flat(x, 21, 41, 1) * (0.5 - 0.5 * Math.cos((x - 20) * 2 * Math.PI))
  + flat(x, 49, 71, 1) * Math.max(0, 0.035 + 0.075 * noise(x / 0.75, side / 0.75 + 40) + 0.03 * noise(x / 2.3 + 9, side / 2.3));
const twist = (x: number, side: number) => {
  let h = 0;
  for (let i = 0; i < 9; i++) { const at = 23 + i * 2.6 + (i > 4 ? 6 : 0), left = i % 2 ? 1 : -1; h = Math.max(h, (i > 4 ? 0.3 : 0.18) * hump(x, at, 2.8) * ease(0.5 + side * left / 0.6)); }
  return h + 0.1 * flat(x, 60, 70, 2) * (1 + Math.sin((x - 60) * 1.9 + side * 1.6));
};
const HOLES = Array.from({ length: 26 }, (_, i) => ({ x: 24 + (i >> 1) * 1.75 + dice(i, 1), side: (i % 2 ? 1 : -1) * (0.45 + 1.1 * dice(i, 2)), r: 0.35 + 0.3 * dice(i, 3), deep: 0.07 + 0.09 * dice(i, 4) }));
const potholes = (x: number, side: number) => {
  let h = 0.3;
  if (x < 50) for (const o of HOLES) { const r = Math.hypot(x - o.x, side - o.side) / o.r; if (r < 1.25) h = Math.min(h, 0.3 - o.deep * ease((1.25 - r) / 0.6)); }
  // then curbs: down, up, down, up
  for (const [a, b, d] of [[53, 57, 0.1], [61, 65, 0.16]]) if (x > a && x < b) h -= d * Math.min(clamp((x - a) / 0.2), clamp((b - x) / 0.2));
  return h * flat(x, 21, 71, 3.5);
};
const jumps = (x: number) => 0.55 * hump(x, 27, 11) + (x < 41 ? 0 : x < 48 ? 0.95 * ((x - 41) / 7) ** 1.4 : x < 54 ? 0.95 : 0.95 * ease((64 - x) / 10));

// The rocks. All of them are round boulders and ledges, none so thin that it would slip between the points of a car.
interface Way { y: number; foot: number; ledge: number; stones: number; climb: number }
const WAYS: Way[] = [{ y: -60, foot: 34, ledge: 0, stones: 0.13, climb: 0.07 }, { y: -67, foot: 37.5, ledge: 0.18, stones: 0.22, climb: 0.1 }, { y: -74, foot: 40.5, ledge: 0.3, stones: 0.34, climb: 0.13 }];
const TOP = 3, EDGE = 48;
/** Boulders of about `size` metres, up to 1 high. */
function boulders(x: number, y: number, size: number, k: number): number {
  const gx = Math.floor(x / size), gy = Math.floor(y / size); let h = 0;
  for (let j = gy - 1; j <= gy + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
    const tall = dice(i, j, k); if (tall < 0.25) continue;
    const turn = dice(i, j, k + 3) * Math.PI, dx = x - (i + 0.25 + 0.5 * dice(i, j, k + 1)) * size, dy = y - (j + 0.25 + 0.5 * dice(i, j, k + 2)) * size;
    const r = size * (0.5 + 0.22 * dice(i, j, k + 4)), u = (dx * Math.cos(turn) + dy * Math.sin(turn)) / r, v = (dy * Math.cos(turn) - dx * Math.sin(turn)) / (r * 0.8), d = (u ** 4 + v ** 4) ** 0.25; // nearly square blocks with round edges
    if (d < 1) h = Math.max(h, (0.45 + 0.55 * tall) * ease((1 - d) / 0.36) * (1 - 0.25 * u));
  }
  return h;
}
function way(w: Way, x: number, y: number): number {
  let h = TOP * clamp((x - w.foot) / (EDGE - w.foot));
  if (w.ledge) { const n = h / w.ledge, i = Math.floor(n), wobble = 0.25 * noise(y / 1.3, i * 3.7); h = Math.min(TOP, w.ledge * (i + 0.25 * (n - i) + 0.75 * ease((n - i - 0.55 - wobble) / 0.35))); } // slabs, one on the other
  const field = flat(x, 21, w.foot - 1, 1.5), slope = flat(x, w.foot + 0.5, EDGE - 1, 1);
  h += (TOP - h) * ease((x - EDGE + 0.6) / 0.6);
  const rough = w.stones * field + w.climb * slope;
  return rough > 0 ? h + rough * boulders(x, y, 1.5, Math.round(-w.y)) : h;
}
function rocks(x: number, y: number): number {
  if (y > -52 || y < -82 || x < 18 || x > 74) return 0;
  const [a, b, c] = WAYS, u = ease((a.y - 3 - y) / 1), v = ease((b.y - 3 - y) / 1), over = Math.max(0, y + 56.5, -77.5 - y); // beside the ways it slopes down
  let h = 0;
  if (x > EDGE) h = TOP * ease((71 - x) / 17); // flat on top, then down on a smooth ramp
  else for (const [w, share] of [[a, 1 - u], [b, u * (1 - v)], [c, v]] as const) if (share > 0) h += way(w, x, y) * share;
  if (over > 0) h = Math.max(0, h * clamp(1 - over / 1.2) + Math.max(0, h - over * 0.75) * clamp(over / 1.2)) + 0.1 * noise(x, y) * flat(x, 36, 60, 2) * +(h - over * 0.75 > 0.3);
  const bed = Math.min(ease((x - 18.5) / 1.5), ease((73 - x) / 1.5), ease((-53.5 - y) / 1.5), ease((y + 80.5) / 1.5)); // gravel between the stones
  return Math.max(0, h, bed * (0.035 + 0.03 * noise(x / 0.9, y / 0.9)));
}

export const LANES: Lane[] = [
  { name: 'WAVES', y: -26, from: 20, to: 74, half: 2.4, hue: '#2f7d4f', height: waves },
  { name: 'WASHBOARD', y: -31.2, from: 20, to: 74, half: 2.4, hue: '#2f7d4f', height: washboard },
  { name: 'TWIST', y: -36.4, from: 20, to: 74, half: 2.4, hue: '#1f63a8', height: twist },
  { name: 'POTHOLES', y: -41.6, from: 17, to: 75, half: 2.4, hue: '#1f63a8', height: potholes },
  { name: 'JUMPS', y: -46.8, from: 20, to: 74, half: 2.8, hue: '#b3261e', height: jumps },
];
export const ROUTES: { name: string; y: number; hue: string }[] = [{ name: 'EASY', y: -60, hue: '#2f7d4f' }, { name: 'MEDIUM', y: -67, hue: '#1f63a8' }, { name: 'HARD', y: -74, hue: '#b3261e' }];
export const ROCKY = -51;

let made: Yard | undefined;
export function buildYard(): Yard {
  if (made) return made;
  const cell = 0.2, left = 14, low = -206, along = 701, across = 921, height = new Float32Array(along * across), stone = new Uint8Array(along * across);
  fillPark({ along, across, cell, left, low, height, stone });
  const own = 600, wide = 321; // the lanes and the hill: the corner that was here first
  for (let j = own; j < across - 1; j++) for (let i = 1; i < wide - 1; i++) {
    const x = left + i * cell, y = -86 + (j - own) * cell;
    if (y < ROCKY) { height[j * along + i] = rocks(x, y); continue; }
    const lane = LANES.find(l => Math.abs(y - l.y) < l.half);
    if (lane && x > lane.from - 4 && x < lane.to + 4) height[j * along + i] = Math.max(0, lane.height(x, y - lane.y)) * ease((lane.half - Math.abs(y - lane.y)) / (lane.half > 2.5 ? 0.9 : 0.4));
  }
  // Rocks lose their sharpest edges, or a wheel would feel corners finer than the grid can show.
  const was = height.slice();
  for (let j = 1; j < across - 1 && low + j * cell < ROCKY; j++) for (let i = 1; i < along - 1; i++) {
    const o = j * along + i;
    height[o] = (4 * was[o] + 2 * (was[o - 1] + was[o + 1] + was[o - along] + was[o + along]) + was[o - along - 1] + was[o - along + 1] + was[o + along - 1] + was[o + along + 1]) / 16;
  }
  return (made = { along, across, cell, left, low, height, stone });
}
/** Height and rise along x and y, on the flat triangles that are drawn; 0 outside. */
export function yardAt(l: Yard, x: number, y: number, out = [0, 0, 0]): number[] {
  const gx = (x - l.left) / l.cell, gy = (y - l.low) / l.cell;
  if (gx < 0 || gy < 0 || gx >= l.along - 1 || gy >= l.across - 1) { out[0] = out[1] = out[2] = 0; return out; }
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, o = j * l.along + i, h = l.height, b = h[o + 1], c = h[o + l.along];
  if (u + v < 1) { const a = h[o]; out[1] = (b - a) / l.cell; out[2] = (c - a) / l.cell; out[0] = a + (b - a) * u + (c - a) * v; }
  else { const d = h[o + l.along + 1]; out[1] = (d - c) / l.cell; out[2] = (d - b) / l.cell; out[0] = d + (c - d) * (1 - u) + (b - d) * (1 - v); }
  return out;
}
