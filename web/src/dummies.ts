// Crash test dummies: how a Hybrid III is built, how it sits in each car, and what its instruments may say at most. The physics is in dummy.cpp.
import { roomOf } from './garage/cabin.ts';
import type { CarFile } from './sim.ts';

type V = number[]; type Q = number[];
/** Who sits in the cars. `count`: per car, as many as it has seats. */
export interface Riders { count: number; belts: boolean; bags: boolean; /** Curtains at the windows, bags in the sides of the seats and one between the front seats. */ sides?: boolean }
export const MOST_RIDERS = 5;
/** Places of the 15 pieces in the lists. */
export const PIECES = ['pelvis', 'chest', 'sternum', 'neck', 'head', 'armL', 'handL', 'armR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const;
/** Numbers per dummy in a list from the physics, and where they start: belts, airbag, instruments, the three bags at its sides with their length. */
export const EACH = 200, BELTS = 105, BAG = 132, READ = 140, SIDES = 164, SIDE = 12;
export const R = { hic15: 0, hic36: 1, head3: 2, tension: 3, compression: 4, shear: 5, nij: 6, extension: 7, chest3: 8, chest: 9, viscous: 10, femurL: 11, femurR: 13, headNow: 12, chestNow: 14, neckNow: 15, chestIn: 16, thighNow: 17, beltNow: 18, belt: 19, fired: 20, thrown: 21, inside: 22, side: 23 } as const;
/** What the law allows for a man of average size: in the US (FMVSS 208) and in Europe (UN R94). `per`: what the physics' number is divided by. */
export const LIMITS: { id: string; part: string; name: string; unit: string; at: (keyof typeof R)[]; per: number; us?: number; un?: number; digits: number }[] = [
  { id: 'hic15', part: 'Head', name: 'HIC 15 ms', unit: '', at: ['hic15'], per: 1, us: 700, digits: 0 },
  { id: 'hic36', part: 'Head', name: 'HIC 36 ms', unit: '', at: ['hic36'], per: 1, un: 1000, digits: 0 },
  { id: 'head3', part: 'Head', name: '3 ms', unit: 'g', at: ['head3'], per: 1, un: 80, digits: 0 },
  { id: 'nij', part: 'Neck', name: 'Nij', unit: '', at: ['nij'], per: 1, us: 1, digits: 2 },
  { id: 'tension', part: 'Neck', name: 'Pull', unit: 'kN', at: ['tension'], per: 1000, us: 4.17, un: 3.3, digits: 1 },
  { id: 'compression', part: 'Neck', name: 'Push', unit: 'kN', at: ['compression'], per: 1000, us: 4, digits: 1 },
  { id: 'extension', part: 'Neck', name: 'Bent back', unit: 'Nm', at: ['extension'], per: 1, un: 57, digits: 0 },
  { id: 'chest3', part: 'Chest', name: '3 ms', unit: 'g', at: ['chest3'], per: 1, us: 60, digits: 0 },
  { id: 'chest', part: 'Chest', name: 'Pressed in', unit: 'mm', at: ['chest'], per: 1, us: 63, un: 42, digits: 0 },
  { id: 'viscous', part: 'Chest', name: 'V*C', unit: 'm/s', at: ['viscous'], per: 1, un: 1, digits: 2 },
  { id: 'femur', part: 'Thighs', name: 'Push', unit: 'kN', at: ['femurL', 'femurR'], per: 1000, us: 10, un: 9.07, digits: 1 },
];
export const valueOf = (d: ArrayLike<number>, o: number, l: typeof LIMITS[number]) => Math.max(...l.at.map(k => d[o + READ + R[k]])) / l.per;
/** The worst value as a share of its strictest limit. */
export const worstOf = (d: ArrayLike<number>, o: number) => Math.max(...LIMITS.map(l => valueOf(d, o, l) / Math.min(l.us ?? Infinity, l.un ?? Infinity)));

const SEAT_NAMES = ['driver', 'front passenger', 'rear right', 'rear left', 'rear middle'], BUS_SEATS = ['driver', 'passenger on the right', 'passenger on the left'];
export const seatName = (vehicle: string, i: number) => (vehicle === 'bus' ? BUS_SEATS : SEAT_NAMES)[i];
/** Between two states, `u` of the way from `a` to `b`. */
export function between(a: Float32Array | undefined, b: Float32Array, u: number): Float32Array {
  if (!a || a.length !== b.length || u >= 1) return b;
  const out = b.slice();
  for (let o = 0; o < b.length; o += EACH) {
    for (let p = 0; p < BELTS; p += 7) {
      const i = o + p; let same = 0; for (let k = 3; k < 7; k++) same += a[i + k] * b[i + k];
      const s = same < 0 ? -1 : 1; let l = 0;
      for (let k = 0; k < 7; k++) { out[i + k] = k < 3 ? a[i + k] + (b[i + k] - a[i + k]) * u : a[i + k] * s * (1 - u) + b[i + k] * u; if (k > 2) l += out[i + k] ** 2; }
      l = Math.sqrt(l) || 1; for (let k = 3; k < 7; k++) out[i + k] /= l;
    }
    if (a[o + READ + R.inside] === b[o + READ + R.inside]) for (let i = o + BELTS; i < o + EACH; i++) if (i < o + READ || i >= o + SIDES) out[i] = a[i] + (b[i] - a[i]) * u;
  }
  return out;
}

// ---- vectors, and turns as quaternions x y z w
const add = (a: V, b: V, k = 1) => a.map((v, i) => v + b[i] * k), len = (a: V) => Math.hypot(...a), unit = (a: V) => { const l = len(a) || 1; return a.map(v => v / l); };
const cross = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const times = (p: Q, q: Q): Q => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
const back = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
const spin = (q: Q, v: V): V => { const u = q.slice(0, 3), t = cross(u, v).map(x => 2 * x); return add(add(v, t, q[3]), cross(u, t)); };
const nod = (a: number): Q => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], face = (a: number): Q => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const swing = (a: V, b: V): Q => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [...c.map(v => v / l), w / l]; };
const vectorOf = (q: Q): V => { const s = Math.hypot(q[0], q[1], q[2]), w = q[3] < 0 ? -1 : 1, g = s > 1e-9 ? 2 * Math.atan2(s, q[3] * w) / s * w : 0; return [q[0] * g, q[1] * g, q[2] * g]; };

// ---- the dummy itself, standing straight, counted from the middle between its hips: x ahead, y to its left, z up. Weights are those of 49 CFR 572, together 77.7 kg.
interface Limb { at: V; half: V; mass: number; balls: number[][] } // balls: place in the limb, radius, N/m
export const HEADBALLS = [[0.02, 0, 0.035, 0.078, 4.4e6], [-0.022, 0, 0.037, 0.078, 4.4e6], [0.03, 0, -0.055, 0.055, 4.4e6]];
export const KNEE = 2.5e6;
const HEAD = 4.4e6, SHOULDER = 0.427, WAIST = 0.15, SPINE = 0.505, SKULL = 0.625, THIGH = 0.43, SHIN = 0.43, ARM = 0.27;
const two = (x: number, y: number, z: number, r: number, k: number) => [[x, y, z, r, k], [x, -y, z, r, k]];
const BODY: Limb[] = [
  { at: [0, 0, 0.04], half: [0.11, 0.17, 0.11], mass: 23.04, balls: [...two(-0.035, 0.09, -0.035, 0.1, 1e5), ...two(0.01, 0.1, 0, 0.095, 1e5)] },
  { at: [-0.035, 0, 0.32], half: [0.07, 0.15, 0.16], mass: 15.99, balls: [...two(-0.02, 0.09, 0.09, 0.08, 1.2e5), ...two(-0.02, 0.09, -0.08, 0.08, 1.2e5), ...two(0.015, 0.16, 0.1, 0.06, 1e5)] },
  { at: [0.085, 0, 0.33], half: [0.025, 0.12, 0.11], mass: 1.2, balls: [...two(-0.005, 0.07, 0.07, 0.03, 1.5e5), ...two(-0.005, 0.07, -0.07, 0.03, 1.5e5)] },
  { at: [-0.01, 0, 0.565], half: [0.04, 0.04, 0.05], mass: 1.54, balls: [] },
  { at: [0.018, 0, 0.681], half: [0.098, 0.077, 0.115], mass: 4.54, balls: [[0.02, 0, 0.035, 0.078, HEAD], [-0.022, 0, 0.037, 0.078, HEAD], [0.03, 0, -0.055, 0.055, HEAD]] },
];
const arm = (y: number): Limb[] => [
  { at: [-0.02, y * 0.205, SHOULDER - ARM / 2], half: [0.045, 0.045, 0.14], mass: 2.0, balls: [[0, 0, -0.02, 0.045, 8e4], [0, 0, -0.125, 0.043, 1.5e5]] },
  { at: [-0.02, y * 0.205, SHOULDER - ARM - 0.16], half: [0.04, 0.04, 0.17], mass: 2.27, balls: [[0, 0, -0.04, 0.038, 8e4], [0, 0, -0.14, 0.04, 8e4]] },
];
const leg = (y: number): Limb[] => [
  { at: [0, y * 0.09, -THIGH / 2], half: [0.07, 0.07, 0.2], mass: 5.99, balls: [[0, 0, 0.1, 0.075, 6e4], [0, 0, -0.06, 0.07, 6e4], [0, 0, -THIGH / 2, 0.055, KNEE]] },
  { at: [0, y * 0.09, -THIGH - SHIN / 2], half: [0.05, 0.05, 0.2], mass: 4.29, balls: [[0, 0, 0.13, 0.05, 3e5], [0, 0, -0.02, 0.05, 2e5], [0, 0, -0.18, 0.042, 2e5]] },
  { at: [0.055, y * 0.09, -THIGH - SHIN - 0.045], half: [0.13, 0.045, 0.04], mass: 1.16, balls: [[-0.085, 0, -0.005, 0.035, 1.5e5], [0.09, 0, -0.005, 0.035, 1.5e5]] },
];
BODY.push(...arm(1), ...arm(-1), ...leg(1), ...leg(-1));
/** From the soles to the hips. */
export const HIPS = THIGH + SHIN + 0.085;

interface Hinge { a: number; b: number; at: V; soft: V; lo: V; hi: V; stop: number; damp: number; rub: number; ribs?: V }
const JOINTS: Hinge[] = [
  { a: 0, b: 1, at: [-0.02, 0, WAIST], soft: [500, 380, 300], lo: [-0.4, -0.35, -0.5], hi: [0.4, 0.8, 0.5], stop: 1500, damp: 14, rub: 0 },
  { a: 1, b: 2, at: [0.085, 0, 0.33], soft: [900, 900, 900], lo: [-1, -1, -1], hi: [1, 1, 1], stop: 0, damp: 2, rub: 0, ribs: [35500, 940, 0.09] }, // the ribs
  { a: 1, b: 3, at: [-0.02, 0, SPINE], soft: [95, 120, 60], lo: [-0.6, -0.75, -0.6], hi: [0.6, 0.55, 0.6], stop: 400, damp: 1.6, rub: 0 },
  { a: 3, b: 4, at: [0, 0, SKULL], soft: [75, 63, 50], lo: [-0.5, -0.8, -0.8], hi: [0.5, 0.5, 0.8], stop: 400, damp: 1.4, rub: 0 },
  ...[1, -1].flatMap((y, k): Hinge[] => [
    { a: 1, b: 5 + k * 2, at: [-0.02, y * 0.19, SHOULDER], soft: [4, 4, 4], lo: [-1.6, -2.7, -1.4], hi: [1.6, 0.9, 1.4], stop: 250, damp: 0.4, rub: 10 },
    { a: 5 + k * 2, b: 6 + k * 2, at: [-0.02, y * 0.205, SHOULDER - ARM], soft: [3, 3, 3], lo: [-1.2, -2.4, -1.2], hi: [1.2, 0.05, 1.2], stop: 200, damp: 0.2, rub: 4 },
  ]),
  ...[1, -1].flatMap((y, k): Hinge[] => [
    { a: 0, b: 9 + k * 3, at: [0, y * 0.09, 0], soft: [6, 6, 6], lo: [-0.7, -2.1, -0.6], hi: [0.7, 0.35, 0.6], stop: 500, damp: 1, rub: 26 },
    { a: 9 + k * 3, b: 10 + k * 3, at: [0, y * 0.09, -THIGH], soft: [4, 4, 4], lo: [-0.12, -0.03, -0.2], hi: [0.12, 2.3, 0.2], stop: 500, damp: 0.6, rub: 12 },
    { a: 10 + k * 3, b: 11 + k * 3, at: [0, y * 0.09, -THIGH - SHIN], soft: [6, 6, 6], lo: [-0.35, -0.7, -0.3], hi: [0.35, 0.75, 0.3], stop: 120, damp: 0.3, rub: 4 },
  ]),
];
type Pose = { at: V; q: Q }[];

/** Hangs every limb on the one before it. `turns`: how each limb is turned in the car. */
function pose(hip: V, turns: Q[]): Pose {
  const out: Pose = []; out[0] = { at: add(hip, spin(turns[0], BODY[0].at)), q: turns[0] };
  for (const j of JOINTS) { const a = out[j.a], joint = add(a.at, spin(a.q, add(j.at, BODY[j.a].at, -1))); out[j.b] = { at: add(joint, spin(turns[j.b], add(BODY[j.b].at, j.at, -1))), q: turns[j.b] }; }
  return out;
}
/** Arms bent so that the hands get to where they should be, or as near as they reach. */
function reach(turns: Q[], hip: V, hands: V[]) {
  const p = pose(hip, turns), fore = 0.3;
  hands.forEach((h, k) => {
    const j = JOINTS.find(o => o.b === 5 + k * 2)!, s = add(p[1].at, spin(p[1].q, add(add(j.at, BODY[1].at, -1), [0, (k ? -1 : 1) * 0.015, 0]))), to = add(h, s, -1), d = Math.min(ARM + fore - 0.004, Math.max(0.12, len(to))), way = unit(to);
    const along = (ARM * ARM - fore * fore + d * d) / (2 * d), out = Math.sqrt(Math.max(0, ARM * ARM - along * along)), down = [0, k ? -0.35 : 0.35, -1], bend = unit(add(down, way, -dot(down, way)));
    const upper = unit(add(way.map(v => v * along), bend, out)), lower = unit(add(way.map(v => v * d), upper, -ARM));
    turns[5 + k * 2] = swing([0, 0, -1], upper); turns[6 + k * 2] = times(swing(upper, lower), turns[5 + k * 2]);
  });
  return turns;
}
const NEUTRAL: Q = [0, 0, 0, 1];

// ---- in the cars
/** For each dummy, whether it sits under a windscreen so low that its airbag has to be drawn smaller than it works. */
export const cramped = (vehicles: string[], aboard: number[] = []) => aboard.flatMap((n, k) => Array<boolean>(n).fill(vehicles[k] === 'sports' || vehicles[k] === 'proto'));
export interface Seat { hip: V; lean: number; y: number; front: boolean; pose: Pose; plates: PlateDef[]; bag?: { at: V; out: V; radius: number; thick: number }; anchors: { ring: V; lap: V; buckle: V }; side: number; sides: { piece: number; mask: number; form: number; at: V; wide: number; high: number; most: number; k: number }[] }
/** `on`: 0 the floor, 1 the dashboard. `mask`: which kinds of limb meet it. `wide` along `u`. */
interface PlateDef { on: number; mask: number; at: V; out: V; u: V; wide: number; high: number; k: number; yield?: number; travel?: number }
const bit = (...k: number[]) => k.reduce((m, i) => m | 1 << i, 0), TRUNK = bit(0, 1, 2, 7), HARD = bit(1, 2, 3, 4, 6);
const seats = new Map<string, Seat[]>();
/** Every place in a car, the driver's first. */
/** For tests on the bench: the physics' own dummy, standing in the air with its hips there. */
export const bench = (p: any, z: number) => { const made = body(p, pose([0, 0, z], BODY.map(() => NEUTRAL))); p._sim_dummy(15, -1, -1, 0, 0); return made; };
export function seatsOf(id: string): Seat[] {
  if (id === 'tank') return []; // nobody can look inside
  let s = seats.get(id); if (!s) seats.set(id, s = arrange(id));
  return s;
}
function arrange(id: string): Seat[] {
  const room = roomOf(id), s = room.seat, w = room.wheel, all: Seat[] = [], b = room.bench, d = room.dash;
  const sit = (y: number, wide: number, given: { back: number; front: number; top: number; tall: number; lean: number }, front: boolean, driver: boolean, side: number): Seat => {
    const c = { ...given, top: given.top - Math.max(0.035, given.top + 0.093 + 0.775 * Math.cos(given.lean) + 0.03 - room.roof) }; // in a low car one sits deeper
    const cs = Math.cos(c.lean), sn = Math.sin(c.lean), out: V = [cs, 0, sn], foot: V = [c.back + 0.03, y, c.top - 0.03];  // the lower edge of the backrest
    const top = c.top + 0.005, z = top + 0.088, x = foot[0] + (0.078 + 0.132 - (z - foot[2]) * sn) / cs, hip: V = [x, y, z], ankle = room.floor + 0.09;
    const wall = front ? d.x - (driver ? 0.02 : 0) : s.back - 0.13; // the knees need some air ahead of them
    let rise = 0, bent = 0;
    for (const want of [0.75, 0.6, 0.45, 0.3, 0.15, 0, -0.15]) { // the farther the feet are ahead, the lower the knees
      const up = (ankle + SHIN * Math.cos(want) - z) / THIGH; if (up > 0.75 || up < -0.1) continue;
      rise = Math.asin(up); bent = want; if (x + THIGH * Math.cos(rise) + 0.06 < wall && x + THIGH * Math.cos(rise) + SHIN * Math.sin(want) + 0.17 < (front ? room.toes : s.back + 0.25)) break;
    }
    const t: Q[] = BODY.map(() => NEUTRAL); t[0] = t[1] = t[2] = nod(-c.lean); t[3] = nod(-c.lean * 0.5);
    for (const k of [9, 12]) { t[k] = nod(-Math.PI / 2 - rise); t[k + 1] = nod(-bent); t[k + 2] = nod(-Math.min(0.5, bent * 0.4)); }
    const knee = z + THIGH * 0.55 * Math.sin(rise) + 0.1;
    reach(t, hip, [1, -1].map(k => driver ? [w.x - 0.03 + 0.05 * Math.sin(w.tilt), y + k * (w.radius - 0.005), w.z + 0.06] : [x + THIGH * 0.5, y + k * 0.12, knee]));
    const cushion: V = [-0.1, 0, 0.995], half = wide / 2 + 0.04, plates: PlateDef[] = [
      { on: 0, mask: TRUNK, at: [(c.back + c.front) / 2, y, top], out: cushion, u: [1, 0, 0], wide: (c.front - c.back) / 2, high: half, k: 26000, yield: 0 },
      { on: 0, mask: TRUNK, at: [(c.back + c.front) / 2, y, top - 0.075], out: cushion, u: [1, 0, 0], wide: (c.front - c.back) / 2, high: half, k: 1.4e5 }, // the pan under the foam
      { on: 0, mask: bit(0, 1, 5), at: add(add(foot, out, 0.078), [-sn, 0, cs], c.tall / 2), out, u: [-sn, 0, cs], wide: c.tall / 2 + 0.05, high: half, k: 42000 },
      { on: 0, mask: bit(3, 4), at: add(add(foot, out, 0.062), [-sn, 0, cs], c.tall + 0.1), out, u: [-sn, 0, cs], wide: 0.16, high: 0.15, k: 45000, yield: 3200, travel: 0.05 },
      { on: 0, mask: bit(8, 9), at: [x + 0.5, y, room.floor + 0.012], out: [0, 0, 1], u: [1, 0, 0], wide: 0.75, high: 0.45, k: 1.2e5 },
    ];
    if (front || !y) { // whoever sits in the middle at the back can fly forward between the front seats
      plates.push({ on: 1, mask: bit(9), at: [room.toes + 0.1, y, room.floor + 0.15], out: [-0.8, 0, 0.6], u: [0, 1, 0], wide: 0.4, high: 0.3, k: 1.2e5, yield: 4500, travel: 0.12 });
      plates.push({ on: 1, mask: bit(7, 8), at: [d.x - 0.03, y, (d.low + d.top) / 2 - 0.02], out: [-0.99, 0, -0.12], u: [0, 1, 0], wide: 0.4, high: (d.top - d.low) / 2, k: 1.3e5, yield: 4200, travel: 0.13 });
      plates.push({ on: 1, mask: HARD, at: [d.x - 0.03, y, d.top - 0.06], out: [-0.97, 0, 0.25], u: [0, 1, 0], wide: 0.4, high: 0.09, k: 2.2e5, yield: 6500, travel: 0.1 });
      plates.push({ on: 1, mask: HARD, at: [d.x + 0.27, y, d.top], out: [0, 0, 1], u: [0, 1, 0], wide: 0.4, high: 0.28, k: 2.2e5, yield: 6500, travel: 0.08 });
      plates.push({ on: 1, mask: bit(7, 8, 9), at: [room.toes, y, (room.floor + d.top) / 2], out: [-1, 0, 0], u: [0, 1, 0], wide: 0.45, high: (d.top - room.floor) / 2, k: 1.5e5 }); // the wall to the engine
    }
    if (!front && y) plates.push({ on: 0, mask: bit(1, 2, 3, 4, 7, 8), at: [s.back - 0.03 - Math.sin(s.lean) * (s.tall / 2), s.y * Math.sign(y), s.top + s.tall / 2 - 0.06], out: [-Math.cos(s.lean), 0, -Math.sin(s.lean)], u: [0, 1, 0], wide: s.wide / 2, high: s.tall / 2 + 0.1, k: 1.2e5, yield: 5000, travel: 0.15 }); // the seat ahead
    const axis: V = [-Math.cos(w.tilt), 0, Math.sin(w.tilt)];
    if (driver) plates.push({ on: 1, mask: bit(1, 2, 3, 4), at: [w.x, y, w.z], out: axis, u: [0, 1, 0], wide: w.radius, high: w.radius, k: 1.7e5, yield: 5500, travel: 0.12 }); // the wheel on its collapsing column
    const bag = !front ? undefined : driver ? { at: [w.x, y, w.z], out: axis, radius: 0.3, thick: 0.31 } : { at: [d.x - 0.03, y, d.top + 0.02], out: unit([-1, 0, 0.12]), radius: 0.34, thick: 0.4 };
    if (bag && !driver) bag.thick = Math.max(0.25, Math.min(0.55, bag.at[0] - x - 0.1));
    const o = side, half2 = room.half(x) - 0.03, ring: V = [x - 0.24, o > 0 ? Math.max(half2 - 0.1, y + 0.2) : Math.min(-half2 + 0.1, y - 0.2), Math.min(room.roof - 0.13, z + 0.6)];
    // At its side: a curtain along the window, and a bag out of the edge of the backrest. Who sits in the middle has neither. Between the front seats one keeps the far one from being flung across: each has a half of it.
    const p = pose(hip, t), [chest, head] = [p[1].at, p[4].at], below = (top: number, bottom: number) => { const t = Math.min(top, room.roof - 0.035); return { z: (t + bottom) / 2, high: (t - bottom) / 2 }; }, hang = below(head[2] + 0.17, head[2] - 0.24), behind = front && b ? 0.36 : 0.16 /* the rear window is near */, mid = below(head[2] + 0.17, head[2] - 0.34), sides = !y ? [] : [
      { piece: 4, mask: bit(4), form: 1, at: [head[0] + (0.44 - behind) / 2, o * room.half(head[0]), hang.z], wide: (0.44 + behind) / 2, high: hang.high, most: 0.2, k: 1500 },
      { piece: 1, mask: bit(0, 1, 5), form: 0, at: [chest[0] + 0.03, o * room.half(chest[0]), chest[2] - 0.05], wide: 0.2, high: 0.3, most: 0.18, k: 8000 },
      ...(front && !room.alone && Math.abs(y) < 0.5 ? [{ piece: 4, mask: bit(1, 4, 5), form: 2, at: [head[0], 0, mid.z], wide: 0.24, high: mid.high, most: 0.3, k: 2500 }] : []),
    ];
    return { hip, lean: c.lean, y, front, pose: p, plates, bag, side: o, sides, anchors: { ring, lap: [x - 0.13, y + o * 0.24, z - 0.16], buckle: [x - 0.1, y - o * 0.2, z - 0.1] } };
  };
  all.push(sit(s.y, s.wide, s, true, true, 1)); if (!room.alone) all.push(sit(-s.y, s.wide, s, true, false, -1));
  if (room.riders) { const { y, wide, seat } = room.riders; all.push(sit(-y, wide, seat, false, false, -1), sit(y, wide, seat, false, false, 1)); }
  if (b) { const gap = b.half * 2 / 3; all.push(sit(-gap, gap, b, false, false, -1), sit(gap, gap, b, false, false, 1), sit(0, gap, b, false, false, 1)); }
  return all;
}

// ---- into the physics
function body(p: any, at: Pose) {
  const args = () => p.HEAPF64.subarray(p._sim_args() >> 3), first: number[] = [];
  BODY.forEach((l, i) => {
    args().set([...at[i].at, ...at[i].q, ...l.half, l.mass]); first.push(p._sim_body(3));
    for (const [x, y, z, r, k] of l.balls) p._sim_ball(first[i], x, y, z, r, k);
  });
  const joints = JOINTS.map(j => {
    const set = vectorOf(times(back(at[j.a].q), at[j.b].q));
    args().set([...add(j.at, BODY[j.a].at, -1), ...add(j.at, BODY[j.b].at, -1), ...[0, 1, 2].flatMap(k => [j.soft[k], Math.min(j.lo[k], set[k]), Math.max(j.hi[k], set[k]), set[k]]), j.stop, j.damp, j.rub, ...(j.ribs ?? [0, 0, 0])]);
    return p._sim_link(first[j.a], first[j.b], 0);
  });
  return { first: first[0], joints };
}
/** Someone who stands on the ground at height `z`, looking along `yaw`. */
export function stand(p: any, x: number, y: number, yaw: number, z = 0) {
  const q = face(yaw), t: Q[] = BODY.map(() => NEUTRAL); reach(t, [0, 0, 0], [[0.06, 0.27, -0.13], [0.06, -0.27, -0.13]]);
  const at = pose([0, 0, 0], t).map(o => ({ at: add(spin(q, o.at), [x, y, z + HIPS]), q: times(q, o.q) })), made = body(p, at);
  p._sim_dummy(15, -1, -1, 0, 0); return made;
}
/** For the picture while planning: the same, as the list the physics gives. */
export function standing(x: number, y: number, yaw: number, z = 0): number[] {
  const q = face(yaw), t: Q[] = BODY.map(() => NEUTRAL); reach(t, [0, 0, 0], [[0.06, 0.27, -0.13], [0.06, -0.27, -0.13]]);
  const all = pose([0, 0, 0], t).flatMap(o => [...add(spin(q, o.at), [x, y, z + HIPS]), ...times(q, o.q)]); return [...all, ...Array(EACH - all.length).fill(0)];
}
/** A window a head can break: a place on it, and when it cracked and broke (s), or never. */
export interface Window { car: number; at: number[]; cracked?: number; open?: number }
/** Seats them in a car that has been loaded already. Its first triangle is number `skin` of all. */
export function board(p: any, car: number, file: CarFile, skin: number, riders: Riders, windows: Window[]): number {
  const id = file.name, all = seatsOf(id).slice(0, riders.count); if (!all.length) return 0;
  const room = roomOf(id), hull = file.parts.find(q => q.hull)?.id ?? 'body', args = () => p.HEAPF64.subarray(p._sim_args() >> 3);
  const own = file.nodes.map((n, i) => ({ i, p: n.pos, ok: n.part === hull && (hull === 'cab' || (room.holds ? room.holds(n.pos) : n.zone === 'cabin')) })).filter(n => n.ok), low = Math.min(...own.map(n => n.p[2]));
  const carry = (list: typeof own, tall: boolean) => { const c = p._sim_carrier(car, +tall); for (const n of list) p._sim_carrier_node(c, n.i, ...n.p); return c; };
  const far = Math.max(...own.filter(n => n.p[2] < room.dash.top + 0.05).map(n => n.p[0]));
  const carriers = [carry(own.filter(n => n.p[2] < low + 0.06), false), carry(own.filter(n => n.p[0] > far - 0.2 && n.p[2] < room.dash.top + 0.05), true)];
  // Which triangles are windows. A windscreen is glued in and tough; the others burst.
  const at = new Map(file.nodes.map(n => [n.id, n])), panes = new Map<string, number>();
  const bus = id === 'bus'; // its points lie far apart: what opens are the upper halves of the windows, each for itself, so that nobody's legs get out through the wall below
  file.surface.forEach((t, k) => {
    const [a, b, c] = t.map(n => at.get(n)!.pos), part = at.get(t[0])!.part, n = unit(cross(add(b, a, -1), add(c, a, -1))), mid = a.map((v, i) => (v + b[i] + c[i]) / 3);
    if (mid[2] < (bus ? 1.72 : room.belt(mid[0]) + 0.05) || mid[2] > room.roof - 0.04 || (n[2] > 0.9 && Math.abs(n[0]) < 0.3) || !(part === hull || /^door|^trunk/.test(part))) return;
    const which = n[0] > 0.35 ? 'wind' : n[0] < -0.35 ? 'rear' : part + (n[1] > 0 ? 'L' : 'R') + (bus ? Math.min(a[0], b[0], c[0]).toFixed(1) : ''); if (which === 'rear' && hull === 'cab') return;
    if (!panes.has(which)) { panes.set(which, p._sim_pane(car, +(which === 'wind'))); windows.push({ car, at: mid }); }
    p._sim_pane_triangle(panes.get(which), skin + k);
  });
  for (const s of all) {
    body(p, s.pose);
    args().set([room.back, -room.half(0), room.floor, room.dash.x + 0.75, room.half(0), room.roof]); p._sim_dummy(15, car, carriers[0], +s.front, +riders.bags);
    for (const q of s.plates) { args().set([...q.at, ...q.out, ...q.u, q.wide, q.high, q.k, q.yield ?? 0, q.travel ?? 0]); p._sim_dummy_plate(p._sim_plate(carriers[q.on], q.mask)); }
    if (s === all[0]) p._sim_tape(carriers[1]);
    if (s.bag) { args().set([...s.bag.at, ...s.bag.out, s.bag.radius, s.bag.thick]); p._sim_bag(carriers[1]); }
    if (riders.sides) for (const b of s.sides) { args().set([...b.at, b.form === 2 ? s.side : -s.side, b.wide, b.high, b.most, b.k]); p._sim_side_bag(b.piece, b.mask, b.form); }
    if (!riders.belts) continue;
    const { ring, lap, buckle } = s.anchors, o = s.side, spot = (on: number, inBody: boolean, v: V) => p._sim_belt_spot(on, +inBody, ...v);
    p._sim_belt(60000, s.front ? 4500 : 0, 0.45); spot(carriers[0], false, ring); spot(1, true, [0.09, o * 0.1, 0.14]); spot(2, true, [0.028, o * 0.01, 0.01]); spot(1, true, [0.13, -o * 0.1, -0.13]); spot(carriers[0], false, buckle); // over the shoulder
    p._sim_belt(80000, 0, 0); spot(carriers[0], false, lap); spot(0, true, [0.1, o * 0.13, 0.03]); spot(0, true, [0.1, -o * 0.13, 0.03]); spot(carriers[0], false, buckle); // across the hips
  }
  return all.length;
}
