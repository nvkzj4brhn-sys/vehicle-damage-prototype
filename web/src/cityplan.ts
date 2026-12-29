// The plan of the city: its streets, how they meet, the curbs around every block, the ring highway with its ramps, and the railway.
// Streets are lines with a cross-section. Where they meet, their curbs are joined by arcs; walking along the curbs with the block on the left gives the outline of every block.
import { curve, noise } from './land.ts';
import { AVENUE, BOULEVARD, HOME, RAMP, STREET } from './roads.ts';

export const CURB = 0.14;                       // m, how high the blocks lie above the streets
export const RAIL_Y = -560, TRACKS = 2.25, BED = 6.2, PORTAL = 1424, SUNK = 0.14; // the railway runs along x: its middle, its two tracks to either side, half its width, where its tunnels begin, and how far its bed lies below the streets
/** Bumps across the streets of the suburbs, and the walls beside the highway. */
export const HUMP = { long: 1.9, high: 0.085 }, WALL = 0.95;
export const RING_HALF = 11.2, RAMP_HALF = 3.5, RAMP_OFF = 24, FOOT = 38;
/** Half the width between the curbs; from the curb to where the pavement begins and ends; and how round the corners are. All in metres. */
export interface Sort { id: number; kind: number; half: number; verge: number; walk: number; corner: number }
export const SORTS = {
  boulevard: { id: 0, kind: BOULEVARD, half: 9.6, verge: 2.0, walk: 5.2, corner: 6.5 },
  avenue: { id: 1, kind: AVENUE, half: 7, verge: 1.7, walk: 4.4, corner: 6 },
  street: { id: 2, kind: STREET, half: 5.5, verge: 1.5, walk: 3.9, corner: 5.5 },
  home: { id: 3, kind: HOME, half: 4, verge: 1.9, walk: 3.6, corner: 6 },
  ramp: { id: 4, kind: RAMP, half: 3.8, verge: 1.5, walk: 2.6, corner: 6 },
} satisfies Record<string, Sort>;
/** `join`: runs into another street. `bulb`: a round place to turn. `stub`: just ends, because a ramp goes on from there. `open`: goes on as a road out of the city. */
export type Cap = 'join' | 'bulb' | 'stub' | 'open';
/** `pts`: every `step` metres (about 2) a point, and in `left` the direction to the left there. */
export interface Street { name: string; sort: Sort; pts: number[][]; left: number[][]; step: number; long: number; caps: [Cap, Cap]; nodes: { node: number; s: number }[]; ramp?: number }
/** One way out of a node. Seen from there: where the round corners to its left and right end, and from where on it is a plain street. */
export interface Arm { street: number; s: number; dir: 1 | -1; angle: number; trimL: number; trimR: number; mouth: number; edge: number; crossing: boolean; stop: 0 | 1 | 2 | 3; light: number } // stop: 0 has the right of way, 1 gives way, 2 stops, 3 has lights. light: its group
export interface Point { x: number; y: number; nx: number; ny: number; low?: boolean } // on a curb, and which way the block lies. low: there is no curb
export interface Node { x: number; y: number; arms: Arm[]; corners: Point[][]; light: number } // corners[k]: from the left of arm k around to the right of the next one. light: number of its traffic lights, or -1
export interface Edge { street: number; from: number; to: number; a: { node: number; arm: number }; b: { node: number; arm: number }; list: number[]; drops: [Drop[], Drop[]] } // list: places along it where the outline has corners
/** A stretch where the curb is lowered. `rail`: the pavement too, for the tracks. */
export interface Drop { from: number; to: number; kind: 'walk' | 'drive' | 'rail' }
/** Of a block's outline: a place on the curb, and how high curb and pavement are there. */
export interface Rim extends Point { curb: number; path: number; way: number; verge: number; walk: number; along: number; edge: number; side: number; s: number; open?: boolean } // open: the road goes on here, out of the city; way: -1 where the curb is lowered for people, not for cars
export interface Block { rim: Rim[]; area: number; inner: number[][] } // area below 0: around the whole city. inner: where the pavement ends
/** A highway: x, y, z; how high above the ground; and the direction to the left. */
export interface Way { name: string; closed: boolean; pts: number[][]; elev: number[]; left: number[][]; step: number; long: number }
/** One ramp: leaves the highway `way`, comes down, crosses a street and goes up again. `v`: metres before or behind that street. */
export interface Ramp { way: number; side: 1 | -1; at: number; street: string; pts: { x: number; y: number; z: number; v: number; off: number; s: number; elev: number }[] }

/** One lane from one highway to the other. `from`, `to`: which highway, and which of its points it leaves or joins. `by`: while it runs beside one of them, how far to the left of its middle. */
export interface Joint { from: { way: number; i: number }; to: { way: number; i: number }; pts: { x: number; y: number; z: number; nx: number; ny: number; elev: number; by?: { way: number; off: number; i: number } }[] }
/** The lake in the southwest of the city: a square around it. */
export const LAKE = { x: -905, y: -795, size: 540 };
/** The bridge over it: from where to where, the x of its two towers, how high they rise above the road, and how far they stand from its middle. */
export const BRIDGE = { from: -1090, to: -742, towers: [-1012, -822], high: 46, out: 13.6 };

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };

// --- The ground ----------------------------------------------------------------------------------------------------------
const railHeight = (x: number) => 50 + 3 * noise(x / 1100 + 2.2, 5.4);
/** The ground before anything is built on it: nearly level in the city, with a hill under the northern suburbs, and hills all around. */
export function relief(x: number, y: number): number {
  let h = 50 + 7 * noise(x / 950 + 3.3, y / 950 + 7.7) + 20 * Math.exp(-(((y - 1010) / 330) ** 2)) * (0.8 + 0.6 * noise(x / 800 + 9, 1.5));
  h += (railHeight(x) - h) * (1 - ease((Math.abs(y - RAIL_Y) - 40) / 220));
  const out = Math.max(Math.abs(x) - 1235, y - 1265, -1215 - y);
  const hill = Math.abs(x) > PORTAL + 9 ? 1 : ease((Math.abs(y - RAIL_Y) - 8) / 24); // the tracks run level into it
  if (out > 0) h += hill * (ease(out / 260) * (9 * noise(x / 210, y / 210 + 5) + 5 + 14 * noise(x / 430 + 20, y / 430)) + 230 * ease((out - 130) / 480) * (0.7 + 0.75 * noise(x / 370 + 4, y / 370)));
  return Math.max(h, 41);
}

// --- Lines ---------------------------------------------------------------------------------------------------------------
/** Straight stretches with round corners. */
export function rounded(points: number[][], radius: number, closed = false): number[][] {
  const out: number[][] = [], n = points.length;
  for (let i = 0; i < n; i++) {
    const b = points[i]; if (!closed && (i === 0 || i === n - 1)) { out.push(b); continue; }
    const a = points[(i + n - 1) % n], c = points[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), u = [(a[0] - b[0]) / la, (a[1] - b[1]) / la], v = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc];
    const half = Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)) / 2; if (half > 1.56) { out.push(b); continue; }
    const cut = radius / Math.tan(half), m = [u[0] + v[0], u[1] + v[1]], lm = Math.hypot(m[0], m[1]), cx = b[0] + m[0] / lm * radius / Math.sin(half), cy = b[1] + m[1] / lm * radius / Math.sin(half);
    const from = Math.atan2(b[1] + u[1] * cut - cy, b[0] + u[0] * cut - cx), turn = Math.atan2(Math.sin(Math.atan2(b[1] + v[1] * cut - cy, b[0] + v[0] * cut - cx) - from), Math.cos(Math.atan2(b[1] + v[1] * cut - cy, b[0] + v[0] * cut - cx) - from)), parts = Math.max(2, Math.ceil(Math.abs(turn) * radius / 1.5));
    for (let k = 0; k <= parts; k++) out.push([cx + radius * Math.cos(from + turn * k / parts), cy + radius * Math.sin(from + turn * k / parts)]);
  }
  if (closed) out.push(out[0].slice());
  return out;
}
/** Points at equal distances of about `step` metres. */
export function resample(line: number[][], step = 2): number[][] {
  const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const long = at[at.length - 1], n = Math.max(1, Math.round(long / step)), out: number[][] = [];
  for (let k = 0, i = 0; k <= n; k++) { const s = long * k / n; while (i < line.length - 2 && at[i + 1] < s) i++; const u = (s - at[i]) / (at[i + 1] - at[i] || 1); out.push(line[i].map((v, q) => v + (line[i + 1][q] - v) * u)); }
  return out;
}
export function lefts(pts: number[][], closed = false): number[][] {
  const n = pts.length; return pts.map((_, i) => { const a = pts[i ? i - 1 : closed ? n - 2 : 0], b = pts[i < n - 1 ? i + 1 : closed ? 1 : n - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
}
/** The place `s` metres along a street and `off` to its left, and the direction to the left there. */
export function place(st: Street, s: number, off: number): Point {
  const n = st.pts.length - 1, u = s / st.step, i = clamp(Math.floor(u), 0, n - 1), f = u - i, g = clamp(f), a = st.pts[i], b = st.pts[i + 1], p = st.left[i], q = st.left[i + 1];
  let nx = p[0] + (q[0] - p[0]) * g, ny = p[1] + (q[1] - p[1]) * g; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
  return { x: a[0] + (b[0] - a[0]) * f + nx * off, y: a[1] + (b[1] - a[1]) * f + ny * off, nx, ny };
}

/** Finds what is near: things put into squares. */
export class Squares<T> {
  private cells = new Map<number, T[]>(); private size: number;
  constructor(size: number) { this.size = size; }
  private key(i: number, j: number) { return (j + 4096) * 8192 + i + 4096; }
  put(x0: number, y0: number, x1: number, y1: number, t: T) { for (let j = Math.floor(y0 / this.size); j <= Math.floor(y1 / this.size); j++) for (let i = Math.floor(x0 / this.size); i <= Math.floor(x1 / this.size); i++) { const k = this.key(i, j), c = this.cells.get(k); if (c) c.push(t); else this.cells.set(k, [t]); } }
  at(x: number, y: number): T[] { return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(y / this.size))) ?? NONE as T[]; }
  *around(x0: number, y0: number, x1: number, y1: number): Generator<T> { const seen = new Set<T>(); for (let j = Math.floor(y0 / this.size); j <= Math.floor(y1 / this.size); j++) for (let i = Math.floor(x0 / this.size); i <= Math.floor(x1 / this.size); i++) for (const t of this.cells.get(this.key(i, j)) ?? NONE as T[]) if (!seen.has(t)) { seen.add(t); yield t; } }
}
const NONE: unknown[] = [];

// --- The streets ---------------------------------------------------------------------------------------------------------
export class Plan {
  streets: Street[] = []; nodes: Node[] = []; edges: Edge[] = []; blocks: Block[] = [];
  ring: Way; ramps: Ramp[] = []; joints: Joint[] = [];
  /** All highways: the ring, and the expressway through the middle. */
  ways: Way[];
  private grid = new Squares<{ street: number; i: number }>(24);

  /** `open`: the two boulevards lead out of the city. */
  constructor(open = false) {
    const { boulevard, avenue, street, home, ramp } = SORTS, end: Cap = open ? 'open' : 'bulb';
    this.ring = makeRing(); this.ways = [this.ring, makeExpressway(this.ring)];
    const add = (name: string, sort: Sort, line: number[][], from: Cap, to: Cap) => {
      line = line.map(p => p.slice()); for (const [end, cap] of [[0, from], [line.length - 1, to]] as const) if (cap === 'join') { const q = this.nearest(line[end][0], line[end][1], 40)!; if (!q) throw new Error(`${name} meets no street`); const p = place(this.streets[q.street], q.s, 0); line[end] = [p.x, p.y]; }
      const pts = resample(line), left = lefts(pts), step = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), id = this.streets.length;
      this.streets.push({ name, sort, pts, left, step, long: step * (pts.length - 1), caps: [from, to], nodes: [] });
      for (let i = 0; i + 1 < pts.length; i++) this.grid.put(Math.min(pts[i][0], pts[i + 1][0]), Math.min(pts[i][1], pts[i + 1][1]), Math.max(pts[i][0], pts[i + 1][0]), Math.max(pts[i][1], pts[i + 1][1]), { street: id, i });
      return this.streets[id];
    };
    const NS = (name: string, sort: Sort, x: number, y0: number, y1: number, from: Cap = 'join', to: Cap = 'join') => add(name, sort, [[x, y0], [x, y1]], from, to), EW = (name: string, sort: Sort, y: number, x0: number, x1: number, from: Cap = 'join', to: Cap = 'join') => add(name, sort, [[x0, y], [x1, y]], from, to);
    // The long ones first: the others may end at them.
    const west = add('Orchard Road', home, curve([[-1080, -512], [-1080, -430], [-1084, -300], [-1072, -120], [-1080, 60], [-1078, 200], [-1052, 340], [-1003, 480], [-950, 610], [-930, 760], [-936, 950], [-905, 1085], [-800, 1178], [-640, 1196], [-390, 1180], [-180, 1202], [0, 1190], [200, 1206], [390, 1184], [620, 1200], [800, 1180], [905, 1090], [936, 950], [926, 760], [934, 620], [930, 500], [930, 400]]), 'bulb', 'stub'); west.caps[1] = 'join';
    const parkway = add('Parkway', avenue, rounded([[-1041, 390], [1060, 390], [1060, -470], [-1080, -470]], 80), 'join', 'join');
    { const q = this.nearestOn(1, 930, 390), p = place(parkway, q.s, 0), last = west.pts.length - 1; west.pts[last] = [p.x, p.y]; west.left = lefts(west.pts); }
    add('Outer Drive', avenue, rounded([[-660, 390], [-660, -960], [860, -960], [860, 390]], 60), 'join', 'join');
    NS('Central Boulevard', boulevard, 0, -1172, 1190, end, 'join'); EW('Grand Boulevard', boulevard, 0, -1076, 1290, 'join', end);
    NS('Mill Avenue', avenue, -390, -960, 1180); NS('Garden Avenue', avenue, 390, -960, 1184);
    EW('Queen Avenue', avenue, 180, -1078, 1060); EW('King Avenue', avenue, -180, -1074, 1060);
    for (const [name, x, top] of [['First Street', -520, 390], ['Second Street', -270, 390], ['Third Street', -150, 390], ['Fourth Street', 130, 390], ['Fifth Street', 250, 180], ['Sixth Street', 520, 390]] as const) NS(name, street, x, -470, top);
    NS('Exchange Street', street, 660, -470, 390);
    for (const [name, y] of [['Station Street', -370], ['Bank Street', -280], ['Market Street', -90], ['Church Street', 90]] as const) EW(name, street, y, -660, 660);
    EW('School Street', street, 280, -660, 130); EW('Park Street', street, 280, 390, 660);
    EW('Dock Street', street, -640, -660, 860); EW('Foundry Avenue', avenue, -800, -660, 860);
    // The northern suburbs.
    add('Hillside Drive', home, curve([[-931, 742], [-890, 740], [-790, 716], [-660, 722], [-520, 700], [-390, 706], [-250, 722], [-110, 700], [0, 700], [120, 706], [260, 728], [390, 708], [530, 696], [660, 716], [790, 732], [880, 744], [928, 746]]), 'join', 'join');
    add('Meadow Lane', home, curve([[-936, 958], [-880, 958], [-770, 976], [-655, 952], [-520, 940], [-390, 948], [-240, 968], [-120, 950], [0, 944], [130, 948], [260, 966], [390, 950], [520, 936], [655, 950], [780, 974], [880, 960], [936, 956]]), 'join', 'join');
    add('Linden Road', home, curve([[-660, 722], [-668, 800], [-650, 880], [-655, 952], [-662, 1030], [-645, 1110], [-640, 1196]]), 'join', 'join');
    add('Willow Road', home, curve([[660, 716], [652, 800], [668, 880], [655, 950], [648, 1030], [664, 1110], [660, 1198]]), 'join', 'join');
    const loop = (name: string, points: number[][]) => add(name, home, rounded(points, 28), 'join', 'join'), court = (name: string, points: number[][]) => add(name, home, curve(points), 'join', 'bulb');
    loop('Aspen Circle', [[-572, 706], [-566, 855], [-478, 850], [-482, 698]]); loop('Birch Circle', [[-292, 720], [-296, 868], [-112, 866], [-104, 700]]); loop('Cedar Circle', [[104, 704], [108, 862], [292, 870], [290, 726]]); loop('Dogwood Circle', [[478, 698], [474, 852], [572, 856], [570, 700]]);
    loop('Fern Circle', [[-300, 966], [-298, 1108], [-100, 1106], [-104, 948]]); loop('Holly Circle', [[100, 946], [96, 1108], [296, 1104], [300, 964]]);
    court('Maple Court', [[-795, 716], [-800, 760], [-812, 810], [-796, 870]]); court('Oak Court', [[800, 734], [794, 775], [806, 820], [792, 872]]); court('Hazel Court', [[-520, 940], [-524, 985], [-512, 1035], [-522, 1095]]); court('Ivy Court', [[520, 936], [524, 980], [514, 1030], [524, 1092]]);
    court('Juniper Court', [[-775, 975], [-778, 1010], [-790, 1050], [-780, 1100]]); court('Laurel Court', [[780, 974], [776, 1010], [788, 1050], [778, 1102]]);
    for (const [name, x, y] of [['Rose Court', -838, 723], ['Sage Court', -505, 700], ['Thyme Court', -190, 712], ['Tulip Court', 200, 716], ['Violet Court', 546, 696], ['Clover Court', 880, 742]] as const) court(name, [[x - 22, y - (name === 'Tulip Court' || name === 'Thyme Court' ? 2 : 0)], [x - 21, y - 40], [x - 12, y - 82], [x - 15, y - 118]]);
    // The western suburb.
    add('Poplar Road', home, curve([[-870, -470], [-870, -400], [-882, -290], [-866, -180], [-872, -90], [-864, 0], [-876, 90], [-868, 180], [-880, 290], [-870, 390]]), 'join', 'join');
    for (const [name, y] of [['Apple Lane', -325], ['Pear Lane', -90], ['Plum Lane', 90], ['Cherry Lane', 285]] as const) add(name, home, curve([[-985, y + 5], [-945, y + 9], [-905, y + 2], [-870, y], [-835, y + 3], [-800, y + 9], [-762, y + 4]]), 'bulb', 'bulb');
    this.meet();
    // The ramps cross their streets at ground level.
    for (const [way, at, name] of [[0, [390, 500], 'Garden Avenue'], [0, [-390, 500], 'Mill Avenue'], [0, [1180, 0], 'Grand Boulevard'], [0, [0, -1060], 'Central Boulevard'], [1, [-390, -720], 'Mill Avenue'], [1, [660, -231], 'Exchange Street']] as [number, number[], string][]) for (const side of [1, -1] as const) {
      const r = makeRamp(this.ways, way, at, side, name), low = r.pts.filter(p => Math.abs(p.v) <= FOOT + 8.01); this.ramps.push(r);
      const st = add(`${name} ${way ? (side > 0 ? 'north' : 'south') : side > 0 ? 'inner' : 'outer'} ramp`, ramp, low.map(p => [p.x, p.y]), 'stub', 'stub'); st.ramp = this.ramps.length - 1;
    }
    this.meet(); this.joints = [...makeJoints(this.ways, 0), ...makeJoints(this.ways, 1)];
    this.join(); this.rule();
  }

  /** The nearest street: which, how far along it, how far to its left, and how far from its curb, below 0 on the street itself. */
  nearest(x: number, y: number, reach = 60, but = -1) {
    let best = 1e18, street = -1, s = 0, off = 0, kerb = 1e9;
    for (const { street: k, i } of this.grid.around(x - reach, y - reach, x + reach, y + reach)) {
      if (k === but) continue; const st = this.streets[k], a = st.pts[i], b = st.pts[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey, u = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / l2), dx = x - a[0] - ex * u, dy = y - a[1] - ey * u, d = Math.hypot(dx, dy) - st.sort.half;
      if (d < best && d < reach) { best = d; street = k; s = (i + u) * st.step; off = Math.hypot(dx, dy) * (ex * dy - ey * dx >= 0 ? 1 : -1); kerb = d; }
    }
    return street < 0 ? undefined : { street, s, off, kerb };
  }
  private nearestOn(street: number, x: number, y: number) { const st = this.streets[street]; let best = 1e18, s = 0; st.pts.forEach(([a, b], i) => { const d = (a - x) ** 2 + (b - y) ** 2; if (d < best) { best = d; s = i * st.step; } }); return { s, d: Math.sqrt(best) }; }

  /** Finds all places where streets meet that are not known yet. */
  private meet() {
    const link = (x: number, y: number, a: number, s: number) => {
      let k = this.nodes.findIndex(n => Math.hypot(n.x - x, n.y - y) < 2.5); if (k < 0) k = this.nodes.push({ x, y, arms: [], corners: [], light: -1 }) - 1;
      const st = this.streets[a]; if (!st.nodes.some(o => Math.abs(o.s - s) < 5)) st.nodes.push({ node: k, s });
    };
    this.streets.forEach((st, a) => { for (const [e, cap] of st.caps.entries()) if (cap === 'join') { const [x, y] = st.pts[e ? st.pts.length - 1 : 0], q = this.nearest(x, y, 12, a)!, p = place(this.streets[q.street], q.s, 0); link(p.x, p.y, a, e ? st.long : 0); link(p.x, p.y, q.street, q.s); } });
    this.streets.forEach((st, a) => { for (let i = 0; i + 1 < st.pts.length; i++) {
      const p = st.pts[i], q = st.pts[i + 1], ex = q[0] - p[0], ey = q[1] - p[1];
      for (const o of this.grid.around(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]))) if (o.street > a) {
        const t = this.streets[o.street], r = t.pts[o.i], w = t.pts[o.i + 1], fx = w[0] - r[0], fy = w[1] - r[1], det = ex * fy - ey * fx; if (Math.abs(det) < 1e-9) continue;
        const u = ((r[0] - p[0]) * fy - (r[1] - p[1]) * fx) / det, v = ((r[0] - p[0]) * ey - (r[1] - p[1]) * ex) / det; if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        const x = p[0] + ex * u, y = p[1] + ey * u; link(x, y, a, (i + u) * st.step); link(x, y, o.street, (o.i + v) * t.step);
      }
    } });
    for (const st of this.streets) st.nodes.sort((p, q) => p.s - q.s);
  }

  /** Cuts the streets into edges between the nodes, and rounds the corners. */
  private join() {
    this.streets.forEach((st, street) => {
      for (const [e, cap] of st.caps.entries()) if (cap !== 'join') { const [x, y] = st.pts[e ? st.pts.length - 1 : 0], node = this.nodes.push({ x, y, arms: [], corners: [], light: -1 }) - 1; st.nodes[e ? 'push' : 'unshift']({ node, s: e ? st.long : 0 }); }
      const arm = (s: number, dir: 1 | -1, edge: number): Arm => { const p = place(st, s, 0), q = place(st, s + dir * 7, 0); return { street, s, dir, angle: Math.atan2(q.y - p.y, q.x - p.x), trimL: 0, trimR: 0, mouth: 0, edge, crossing: false, stop: 0, light: 0 }; };
      for (let k = 0; k + 1 < st.nodes.length; k++) {
        const p = st.nodes[k], q = st.nodes[k + 1], edge = this.edges.length; if (q.s - p.s < 25) throw new Error(`${st.name}: ${q.s - p.s} m between two nodes at ${this.nodes[p.node].x}, ${this.nodes[p.node].y}`);
        const a = { node: p.node, arm: 0 }, b = { node: q.node, arm: 0 }; this.nodes[p.node].arms.push(arm(p.s, 1, edge)); this.nodes[q.node].arms.push(arm(q.s, -1, edge));
        this.edges.push({ street, from: p.s, to: q.s, a, b, list: [], drops: [[], []] });
      }
    });
    this.nodes.forEach((n, k) => { n.arms.sort((a, b) => a.angle - b.angle); n.arms.forEach((a, i) => { (a.dir > 0 ? this.edges[a.edge].a : this.edges[a.edge].b).arm = i; }); this.round(n, k); });
  }
  half(a: Arm) { return this.streets[a.street].sort.half; }
  /** The place `t` metres out from the node and `left` to the left of whoever leaves it. */
  out(a: Arm, t: number, left: number): Point { const p = place(this.streets[a.street], a.s + a.dir * t, left * a.dir); return { x: p.x, y: p.y, nx: p.nx * a.dir, ny: p.ny * a.dir }; }
  private round(n: Node, k: number) {
    const { arms } = n;
    if (arms.length === 1) { n.corners = [this.cap(n, arms[0])]; return; }
    arms.forEach((p, i) => {
      const q = arms[(i + 1) % arms.length], open = ((q.angle - p.angle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), h = this.half(p), g = this.half(q), R = Math.max(this.streets[p.street].sort.corner, this.streets[q.street].sort.corner);
      if (open > 2.75 && open < 3.55) { const a = this.out(p, 0, h), b = this.out(q, 0, -g); n.corners.push([{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, nx: a.nx, ny: a.ny }]); return; }
      if (open > 2.75 || open < 0.7) throw new Error(`node ${k} at ${n.x.toFixed(0)}, ${n.y.toFixed(0)}: ${this.streets[p.street].name} and ${this.streets[q.street].name} meet at ${(open * 57.3).toFixed(0)} degrees`);
      const right = (x: number, y: number) => { let best = 1e18, t = 0, r = 0; for (let u = 0; u < 70; u += 2) { const a = this.out(q, u, 0), b = this.out(q, u + 2, 0), ex = b.x - a.x, ey = b.y - a.y, w = clamp(((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey)), dx = x - a.x - ex * w, dy = y - a.y - ey * w, d = dx * dx + dy * dy; if (d < best) { best = d; t = u + 2 * w; r = Math.sqrt(d) * (ex * dy - ey * dx < 0 ? 1 : -1); } } return { t, r }; };
      let lo = 0, hi = 0; for (let t = 0; t < 60; t += 0.5) { const c = this.out(p, t, h + R); if (right(c.x, c.y).r >= g + R) { hi = t; break; } lo = t; }
      if (!hi && lo > 50) throw new Error(`no corner at node ${k}`);
      for (let m = 0; m < 30; m++) { const t = (lo + hi) / 2, c = this.out(p, t, h + R); if (right(c.x, c.y).r >= g + R) hi = t; else lo = t; }
      const c = this.out(p, hi, h + R), to = right(c.x, c.y).t, a = this.out(p, hi, h), b = this.out(q, to, -g); p.trimL = hi; q.trimR = to;
      const from = Math.atan2(a.y - c.y, a.x - c.x), end = Math.atan2(b.y - c.y, b.x - c.x), turn = Math.atan2(Math.sin(end - from), Math.cos(end - from)), parts = Math.max(2, Math.ceil(Math.abs(turn) / 0.24)), list: Point[] = [];
      for (let m = 0; m <= parts; m++) { const w = from + turn * m / parts, dx = Math.cos(w), dy = Math.sin(w); list.push({ x: c.x + R * dx, y: c.y + R * dy, nx: -dx, ny: -dy }); }
      Object.assign(list[0], { x: a.x, y: a.y }); Object.assign(list[parts], { x: b.x, y: b.y }); n.corners.push(list);
    });
    for (const a of arms) a.mouth = Math.max(a.trimL, a.trimR);
  }
  private cap(n: Node, a: Arm): Point[] {
    const st = this.streets[a.street], h = st.sort.half, kind = st.caps[a.dir > 0 ? 0 : 1];
    if (kind === 'stub' || kind === 'open') { // straight across, with sharp corners
      const low = kind === 'open', l = this.out(a, 0, h), r = this.out(a, 0, -h), ex = -Math.cos(a.angle), ey = -Math.sin(a.angle), d = Math.SQRT1_2;
      return [l, { x: l.x, y: l.y, nx: (l.nx + ex) * d, ny: (l.ny + ey) * d }, { x: l.x, y: l.y, nx: ex, ny: ey, low }, { x: r.x, y: r.y, nx: ex, ny: ey, low }, { x: r.x, y: r.y, nx: (ex - r.nx) * d, ny: (ey - r.ny) * d }, { x: r.x, y: r.y, nx: -r.nx, ny: -r.ny }]; }
    const B = h + (st.sort.id === 3 ? 6 : 5.5), F = 9, t = Math.sqrt((B + F) ** 2 - (h + F) ** 2), list: Point[] = [], c = this.out(a, t, h + F), base = a.angle; a.trimL = a.trimR = a.mouth = t;
    const dir = Math.atan2(c.y - n.y, c.x - n.x), rel = Math.atan2(Math.sin(dir - base), Math.cos(dir - base)); // the first arc bends out, then around, then back
    const l = this.out(a, t, h), f0 = Math.atan2(l.y - c.y, l.x - c.x), f1 = Math.atan2(n.y - c.y, n.x - c.x), ft = Math.atan2(Math.sin(f1 - f0), Math.cos(f1 - f0)), m = Math.max(2, Math.ceil(Math.abs(ft) / 0.24)), left: number[][] = [];
    for (let k = 0; k <= m; k++) { const w = f0 + ft * k / m, dx = Math.cos(w), dy = Math.sin(w); list.push({ x: c.x + F * dx, y: c.y + F * dy, nx: -dx, ny: -dy }); left.push([w]); }
    const span = 2 * Math.PI - 2 * rel, parts = Math.ceil(span / 0.24); for (let k = 1; k < parts; k++) { const w = dir + span * k / parts; list.push({ x: n.x + B * Math.cos(w), y: n.y + B * Math.sin(w), nx: Math.cos(w), ny: Math.sin(w) }); }
    const c2 = this.out(a, t, -h - F), r = this.out(a, t, -h), g0 = Math.atan2(n.y - c2.y, n.x - c2.x), g1 = Math.atan2(r.y - c2.y, r.x - c2.x), gt = Math.atan2(Math.sin(g1 - g0), Math.cos(g1 - g0)); for (let k = 0; k <= m; k++) { const w = g0 + gt * k / m, dx = Math.cos(w), dy = Math.sin(w); list.push({ x: c2.x + F * dx, y: c2.y + F * dy, nx: -dx, ny: -dy }); }
    Object.assign(list[0], { x: l.x, y: l.y }); Object.assign(list[list.length - 1], { x: r.x, y: r.y });
    return list;
  }

  /** Who goes first at each junction, where there are lights, and where people cross. */
  private rule() {
    let lights = 0;
    for (const n of this.nodes) {
      if (n.arms.length < 3) continue;
      const sort = (a: Arm) => this.streets[a.street].sort, big = (a: Arm) => sort(a).id <= 1, names = [...new Set(n.arms.map(a => a.street))], urban = Math.abs(n.x) < 670 && n.y > -480 && n.y < 400, ramp = n.arms.some(a => sort(a).id === 4);
      const bigs = names.filter(k => this.streets[k].sort.id <= 1), boulevard = names.some(k => this.streets[k].sort.id === 0), homes = names.some(k => this.streets[k].sort.id === 3);
      if (bigs.length > 1 || (boulevard && !homes) || ramp) {
        n.light = lights++; const first = n.arms[0].angle;
        for (const a of n.arms) { a.stop = 3; a.light = Math.abs(Math.sin(a.angle - first)) > 0.7 ? 1 : 0; a.crossing = !ramp || sort(a).id !== 4; }
      } else {
        const rank = (k: number) => this.streets[k].sort.id * 2 + (this.streets[k].caps.some((_, e) => n.arms.some(a => a.street === k) && Math.hypot(this.streets[k].pts[e ? this.streets[k].pts.length - 1 : 0][0] - n.x, this.streets[k].pts[e ? this.streets[k].pts.length - 1 : 0][1] - n.y) < 3) ? 1.5 : 0) + (Math.abs(this.streets[k].left[0][0]) > 0.7 ? 0 : 0.1), first = names.reduce((p, q) => (rank(q) < rank(p) ? q : p));
        for (const a of n.arms) { a.stop = a.street === first ? 0 : urban ? 2 : 1; a.crossing = urban || (a.stop !== 0 && big(n.arms.find(b => b.street === first)!)); }
      }
    }
    this.lights = lights;
  }
  lights = 0;

  // --- Outlines of the blocks --------------------------------------------------------------------------------------------
  /** Lowers the curb beside a street. `side`: 1 left, -1 right. False if there is no room for it. */
  drop(street: number, s: number, side: number, wide: number, kind: Drop['kind'], dry = false): boolean { // dry: only asks
    const e = this.edges.find(e => e.street === street && s > e.from && s < e.to); if (!e) return false;
    const a = this.nodes[e.a.node].arms[e.a.arm], b = this.nodes[e.b.node].arms[e.b.arm], list = e.drops[side > 0 ? 0 : 1];
    if (kind === 'drive' && (s - wide < e.from + a.mouth + (a.crossing ? 6 : 1.5) || s + wide > e.to - b.mouth - (b.crossing ? 6 : 1.5) || list.some(d => s - wide < d.to + 1.8 && s + wide > d.from - 1.8))) return false;
    if (!dry) list.push({ from: s - wide, to: s + wide, kind }); return true;
  }
  /** Works out where the outlines have their corners, and then the outlines. Again after curbs have been lowered. */
  outline() {
    this.blocks = [];
    for (const e of this.edges) {
      const a = this.nodes[e.a.node].arms[e.a.arm], b = this.nodes[e.b.node].arms[e.b.arm], st = this.streets[e.street], fixed = new Set([e.from + a.trimL, e.from + a.trimR, e.from + a.mouth, e.to - b.trimL, e.to - b.trimR, e.to - b.mouth]);
      for (const list of e.drops) { for (let i = list.length; i--;) if (list[i].kind === 'walk') list.splice(i, 1); if (a.crossing) list.push({ from: e.from + a.mouth + 1.0, to: e.from + a.mouth + 3.8, kind: 'walk' }); if (b.crossing) list.push({ from: e.to - b.mouth - 3.8, to: e.to - b.mouth - 1.0, kind: 'walk' }); }
      for (const list of e.drops) for (const d of list) for (const s of [d.from - FLARE[d.kind], d.from, d.to, d.to + FLARE[d.kind]]) fixed.add(s);
      const lo = Math.min(e.from + a.trimL, e.from + a.trimR), hi = Math.max(e.to - b.trimL, e.to - b.trimR), sure = [...fixed].filter(s => s >= lo - 1e-6 && s <= hi + 1e-6).sort((p, q) => p - q).filter((s, i, all) => !i || s - all[i - 1] > 1e-6), out: number[] = [];
      sure.forEach((s, i) => { out.push(s); const t = sure[i + 1]; if (t === undefined) return; let bend = 0; for (let u = s; u < t; u += st.step) { const p = place(st, u, 0), q = place(st, Math.min(t, u + st.step), 0); bend += Math.abs(p.nx * q.ny - p.ny * q.nx); } const n = Math.max(Math.ceil((t - s) / 10), Math.ceil(bend / 0.09)); for (let k = 1; k < n; k++) out.push(s + (t - s) * k / n); });
      e.list = out;
    }
    const done = new Set<number>();
    this.edges.forEach((_, first) => { for (const start of [1, -1]) {
      if (done.has(first * 2 + +(start < 0))) continue;
      const rim: Rim[] = []; let k = first, side = start, along = 0;
      const push = (p: Point, o: { curb: number; path: number; way: number; verge: number; walk: number; edge: number; side: number; s: number; open?: boolean }) => { const l = rim[rim.length - 1]; if (l) { const d = Math.hypot(p.x - l.x, p.y - l.y); along += d; if (d < 1e-4 && Math.abs(p.nx - l.nx) + Math.abs(p.ny - l.ny) < 1e-3) return; } rim.push({ x: p.x, y: p.y, nx: p.nx, ny: p.ny, along, ...o }); };
      do {
        done.add(k * 2 + +(side < 0));
        const e = this.edges[k], st = this.streets[e.street], A = this.nodes[e.a.node].arms[e.a.arm], B = this.nodes[e.b.node].arms[e.b.arm], lo = e.from + (side > 0 ? A.trimL : A.trimR), hi = e.to - (side > 0 ? B.trimR : B.trimL), { verge, walk } = st.sort;
        const list = e.list.filter(s => s >= lo - 1e-6 && s <= hi + 1e-6); if (side < 0) list.reverse();
        for (const s of list) { const p = place(st, s, side * st.sort.half), l = this.lowered(e, side, s); push({ x: p.x, y: p.y, nx: p.nx * side, ny: p.ny * side }, { ...l, verge, walk, edge: k, side, s }); }
        const to = side > 0 ? e.b : e.a, n = this.nodes[to.node], i = (to.arm + n.arms.length - 1) % n.arms.length, next = n.arms[i], corner = n.corners[i], other = this.streets[next.street].sort;
        for (let q = corner.length - 1; q >= 0; q--) { const u = corner.length > 1 ? 1 - q / (corner.length - 1) : 0; push(corner[q], { curb: corner[q].low ? 0 : CURB, path: corner[q].low ? 0 : CURB, way: 1, verge: verge + (other.verge - verge) * u, walk: walk + (other.walk - walk) * u, edge: -1, side: 0, s: 0, ...(corner[q].low ? { open: true } : {}) }); }
        k = next.edge; side = next.dir;
      } while (k !== first || side !== start);
      const l = rim[rim.length - 1]; if (Math.hypot(l.x - rim[0].x, l.y - rim[0].y) < 1e-4) rim.pop();
      const inner = rim.map(p => [p.x + p.nx * p.walk, p.y + p.ny * p.walk]);
      this.blocks.push({ rim, area: area(rim.map(p => [p.x, p.y])), inner });
    } });
  }
  private lowered(e: Edge, side: number, s: number) {
    let curb = CURB, path = CURB, way = 1;
    for (const d of e.drops[side > 0 ? 0 : 1]) { const f = FLARE[d.kind], u = clamp(1 - Math.max(d.from - s, s - d.to) / f); curb = Math.min(curb, CURB + ((d.kind === 'rail' ? 0 : 0.018) - CURB) * u); if (d.kind === 'rail') path = Math.min(path, CURB * (1 - u)); if (d.kind === 'walk' && u > 0) way = -1; }
    return { curb, path, way };
  }
}
const FLARE = { walk: 0.7, drive: 0.9, rail: 2 };
export const area = (p: number[][]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]) / 2; return a; };

// --- The highway ---------------------------------------------------------------------------------------------------------
/** Around the city, counterclockwise. On pillars where it crosses streets or the railway, otherwise low. */
function makeRing(): Way {
  const pts = resample(rounded([[0, -1060], [1180, -1060], [1180, 500], [-1180, 500], [-1180, -1060], [0, -1060]], 300)), n = pts.length - 1, left = lefts(pts, true), step = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const at = (x: number, y: number) => { let best = 1e18, k = 0; pts.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < best && i < n) { best = d; k = i; } }); return k; };
  const LOW = 0.5, HIGH = 7, keys = [[0, -1060, HIGH], [140, -1060, HIGH], [330, -1060, LOW], [1180, -800, LOW], [1180, -612, HIGH + 0.5], [1180, -500, HIGH + 0.5], [1180, -400, HIGH], [-1180, 130, HIGH], [-1180, -50, LOW], [-1180, -330, LOW], [-1180, -512, HIGH + 0.5], [-1180, -608, HIGH + 0.5], [-1180, -890, LOW], [-330, -1060, LOW], [-140, -1060, HIGH]].map(([x, y, h]) => [at(x, y), h]).sort((a, b) => a[0] - b[0]);
  const raw = pts.map((_, i) => { let k = keys.length - 1; while (k > 0 && keys[k][0] > i) k--; const a = keys[k], b = keys[k + 1] ?? [n, keys[0][1]]; return a[1] + (b[1] - a[1]) * clamp((i - a[0]) / (b[0] - a[0] || 1)); });
  const even = (h: number[], r: number) => h.map((_, i) => { let s = 0; for (let k = -r; k <= r; k++) s += h[(i + k + n * 2) % n]; return s / (2 * r + 1); });
  const elev = even(raw, 11), ground = even(even(pts.map(([x, y]) => relief(x, y)), 20), 20);
  return { name: 'City Ring', closed: true, pts: pts.map(([x, y], i) => [x, y, ground[i] + elev[i]]), elev, left, step, long: step * n };
}
/** How far the expressway goes on beyond the middle of the ring at both of its ends, and how high above it. */
const BEYOND = 26, OVER = 6.6;
/** From the ring in the west over the lake, past the works in the south, over the railway, between the towers in the middle of the city and out to the ring in the east. */
function makeExpressway(ring: Way): Way {
  const pts = resample(rounded([[-1180 - BEYOND, -720], [-210, -720], [-210, -231], [800, -231], [985, -420], [1180 + BEYOND, -420]], 160)), n = pts.length - 1, step = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const near = (list: number[][], x: number, y: number) => { let best = 1e18, k = 0; list.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < best) { best = d; k = i; } }); return k; }, even = (h: number[], r: number) => h.map((_, i) => { let s = 0; for (let k = -r; k <= r; k++) s += h[clamp(i + k, 0, n)]; return s / (2 * r + 1); });
  const ground = even(even(pts.map(([x, y]) => relief(x, y)), 20), 20), over = (x: number, y: number) => ring.pts[near(ring.pts, x, y)][2] + OVER, DECK = 7;
  const keys = [[-1206, -720, over(-1180, -720)], [-1130, -720, over(-1180, -720)], [BRIDGE.from + 110, -720, 0, 13], [BRIDGE.to - 30, -720, 0, 13], [-600, -720, 0, DECK], [-240, -660, 0, DECK], [-210, -590, 0, DECK + 1], [-210, -530, 0, DECK + 1], [-210, -440, 0, DECK], [905, -339, 0, DECK], [1110, -420, over(1180, -420)], [1206, -420, over(1180, -420)]].map(([x, y, z, up = 0]) => { const i = near(pts, x, y); return [i, z || ground[i] + up, +(up === DECK)]; });
  const raw = pts.map((_, i) => { let k = keys.length - 2; while (k > 0 && keys[k][0] > i) k--; const [a, h, p] = keys[k], [b, g, q] = keys[k + 1]; return p && q ? ground[i] + DECK : h + (g - h) * clamp((i - a) / (b - a)); }), z = even(even(raw, 14), 8);
  return { name: 'Downtown Expressway', closed: false, pts: pts.map(([x, y], i) => [x, y, z[i]]), elev: pts.map(([x, y], i) => z[i] - relief(x, y)), left: lefts(pts), step, long: step * n };
}
/** One lane that leaves the highway, comes down beside it, crosses the street and joins the highway again. */
function makeRamp(ways: Way[], way: number, at: number[], side: 1 | -1, street: string): Ramp {
  const ring = ways[way], n = ring.pts.length - 1; let best = 1e18, mid = 0; ring.pts.forEach((p, i) => { const d = (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2; if (d < best) { best = d; mid = i; } });
  const dir = -side, LONG = 262, OUT = way ? 17.5 : RAMP_OFF, pts: Ramp['pts'] = []; // on the right of the highway one goes along with it, on the left the other way
  for (let v = -LONG; v <= LONG; v += 2) {
    const u = mid + dir * v / ring.step, i = ((Math.floor(u) % n) + n) % n, f = u - Math.floor(u), a = ring.pts[i], b = ring.pts[i + 1], p = ring.left[i], far = Math.abs(v), off = LANE + (OUT - LANE) * ease((LONG - far) / 100);
    const x = a[0] + (b[0] - a[0]) * f + p[0] * side * off, y = a[1] + (b[1] - a[1]) * f + p[1] * side * off, z = a[2] + (b[2] - a[2]) * f, free = LONG - 62, w = clamp((free - far) / (free - FOOT)), round = 0.12, down = w < round ? w * w / 2 / round : w > 1 - round ? 1 - round - (1 - w) ** 2 / 2 / round : w - round / 2; // level at both ends
    const ground = relief(x, y), low = clamp(down / (1 - round)); pts.push({ x, y, v, off, s: ((u * ring.step) % ring.long + ring.long) % ring.long, z: z + (ground - z) * low, elev: (z - ground) * (1 - low) });
  }
  return { way, side, at: mid * ring.step, street, pts };
}
/** The middle of the lane on a highway beside which a ramp begins. */
const LANE = 7.8;
/** Where the expressway ends beyond the ring: four lanes from each highway to the other. Seen from there `u` goes outwards and `w` the way the outer side of the ring drives. `end`: 0 its first point, 1 its last. */
function makeJoints(ways: Way[], end: 0 | 1): Joint[] {
  const [ring, free] = ways, last = free.pts.length - 1, e = free.pts[end ? last : 0], k = end ? 1 : -1, ux = -free.left[end ? last : 0][1] * -k, uy = free.left[end ? last : 0][0] * -k; // outwards
  const ox = e[0] - ux * BEYOND, oy = e[1] - uy * BEYOND, wx = -uy, wy = ux, spot = (u: number, w: number) => [ox + ux * u + wx * w, oy + uy * u + wy * w], EDGE = 6.9, OFF = 17.5, R = 55, r = 40;
  const nearest = (way: Way, x: number, y: number) => { let best = 1e18, i = 0; way.pts.forEach((p, q) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < best) { best = d; i = q; } }); return i; };
  /** Beside a highway from `a` to `b`, metres along `w` or `u`, the distance from its middle going from `p` to `q`. */
  const beside = (a: number, b: number, p: number, q: number, put: (s: number, off: number) => number[]) => { const N = Math.ceil(Math.abs(b - a) / 2); return Array.from({ length: N + 1 }, (_, i) => put(a + (b - a) * i / N, p + (q - p) * ease(i / N))); };
  const arc = (cu: number, cw: number, rad: number, from: number, turn: number) => { const N = Math.ceil(Math.abs(turn) * rad / 2); return Array.from({ length: N + 1 }, (_, i) => spot(cu + rad * Math.cos(from + turn * i / N), cw + rad * Math.sin(from + turn * i / N))); }, P = Math.PI;
  // Along the expressway, which may already bend there, `u` is measured along its points.
  const along = (u: number, off: number) => { const i = end ? last - (BEYOND - u) / free.step : (BEYOND - u) / free.step, a = Math.floor(i), f = i - a, p = free.pts[a], q = free.pts[a + 1], l = free.left[a]; return [p[0] + (q[0] - p[0]) * f + l[0] * off * k, p[1] + (q[1] - p[1]) * f + l[1] * off * k]; }, mid = nearest(ring, ox, oy), round = ring.pts.length - 1, ringed = (w: number, off: number) => { const i = mid + w / ring.step, a = Math.floor(i), f = i - a, q = (a + 2 * round) % round, p = ring.pts[q], b = ring.pts[q + 1], l = ring.left[q]; return [p[0] + (b[0] - p[0]) * f - l[0] * off, p[1] + (b[1] - p[1]) * f - l[1] * off]; };
  const c = OFF + R, loop = OFF + 2.5 + r, wl = -EDGE - r, big = r + 14, start = -EDGE - r - 230;
  const lines: [number, number, number[][]][] = [
    [0, 1, [...beside(c + 80, c, -LANE, -OFF, ringed).map(([x, y], i, all) => { const [a, b] = spot(-OFF, c), q = all[all.length - 1], w = ease(i / (all.length - 1)); return [x + (a - q[0]) * w, y + (b - q[1]) * w]; }), ...arc(-c, c, R, 0, -P / 2), ...beside(-c, -c - 80, OFF, LANE, along)]], // from the inner side of the ring into the city
    [1, 0, [...beside(-c - 80, -c, -LANE, -OFF, along), ...arc(-c, -c, R, P / 2, -P / 2), ...beside(-c, -c - 80, -OFF, -LANE, ringed)]], // and the other way
    [1, 0, [spot(BEYOND, -EDGE), spot(loop, -EDGE), ...arc(loop, wl, r, P / 2, -1.5 * P), spot(loop - r, 14), ...beside(16, 96, loop - r, LANE, ringed)]], // over the ring and round to its outer side
    [0, 1, [...beside(start, start + 80, LANE, OFF, ringed), ...swing(OFF, start + 86, loop + big, wl).map(([a, b]) => spot(a, b)), ...arc(loop, wl, big, 0, P / 2), spot(BEYOND, EDGE)]], // from there around it all and over the ring
  ].map(([a, b, l]) => [a as number, b as number, resample((l as number[][]).filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 0.3))]);
  return lines.map(([from, to, sharp]) => {
    const line = sharp.map((p, i) => { const r = Math.min(6, i, sharp.length - 1 - i); let x = 0, y = 0; for (let k = -r; k <= r; k++) { x += sharp[i + k][0]; y += sharp[i + k][1]; } return r ? [x / (2 * r + 1), y / (2 * r + 1)] : p; }); // no kink where two pieces meet
    const left = lefts(line), m = line.length - 1, by = line.map(([x, y], i) => { const way = i < m / 2 ? from : to, w = ways[way], q = nearest(w, x, y), p = w.pts[q], l = w.left[q], off = (x - p[0]) * l[0] + (y - p[1]) * l[1], on = Math.abs((x - p[0]) * l[1] - (y - p[1]) * l[0]); if (on < 2 && Math.abs(off) < 19 && Math.abs(left[i][0] * l[0] + left[i][1] * l[1]) > 0.9) return { way, off, i: q }; return undefined; });
    // As high as the highway while there is no wall between them, and evenly from one to the other in between.
    const A = ways[from], B = ways[to], tied = (q: Joint['pts'][number]['by']) => !!q && Math.abs(q.off) < RING_HALF + RAMP_HALF + 0.6; let a = 0, b = m; while (tied(by[a + 1])) a++; while (tied(by[b - 1])) b--;
    const za = by[a] ? A.pts[by[a]!.i][2] : A.pts[nearest(A, ...(line[a] as [number, number]))][2], zb = by[b] ? B.pts[by[b]!.i][2] : B.pts[nearest(B, ...(line[b] as [number, number]))][2];
    const z = line.map((_, i) => { if (i <= a && by[i]) return A.pts[by[i]!.i][2]; if (i >= b && by[i]) return B.pts[by[i]!.i][2]; const w = clamp((i - a) / (b - a)), t = 0.16, down = w < t ? w * w / 2 / t : w > 1 - t ? 1 - t - (1 - w) ** 2 / 2 / t : w - t / 2; return za + (zb - za) * down / (1 - t); });
    return { from: { way: from, i: nearest(A, line[0][0], line[0][1]) }, to: { way: to, i: nearest(B, line[m][0], line[m][1]) }, pts: line.map(([x, y], i) => ({ x, y, z: z[i], nx: left[i][0], ny: left[i][1], elev: z[i] - relief(x, y), by: by[i] })) };
  });
}
/** An S from (a, b) to (c, d), at both ends straight along the second axis. */
function swing(a: number, b: number, c: number, d: number): number[][] { const N = 60; return Array.from({ length: N + 1 }, (_, i) => { const t = i / N, v = 1 - t, h = (d - b) * 0.5; return [a * (v ** 3 + 3 * v * v * t) + c * (3 * v * t * t + t ** 3), b * v ** 3 + 3 * v * v * t * (b + h) + 3 * v * t * t * (d - h) + d * t ** 3]; }); }
