// What breakable obstacles are made of: pieces, and the bonds that hold them together until something hits them hard enough.
export type BreakKind = 'bricks' | 'fence' | 'light' | 'barrel' | 'crates' | 'rail' | 'concrete';
/** Metres; `yaw` is the way it faces, radians. `hold`: strength of the bonds, 1 = usual. `mass` in kg, for a barrel. */
export interface BreakDef { kind: BreakKind; x: number; y: number; yaw: number; long: number; high: number; hold: number; mass: number }
export type Stuff = 'brick' | 'wood' | 'steel' | 'plastic' | 'lamp';
/** `half`: half its size along its own axes. Round pieces stand along z, with their radius in x. */
export interface PieceDef { at: number[]; half: number[]; yaw: number; mass: number; stuff: Stuff; round?: boolean; shape?: 'rail' | 'post' | 'concrete'; ends?: number; tilt?: number; ground?: number }
/** Between pieces `a` and `b`, or the ground if b = -1. Torn at four places at +-u +-v from its middle, each holding `strength` newtons. */
export interface BondDef { a: number; b: number; at: number[]; u: number[]; v: number[]; strength: number }

/** Metal between two pieces that bends and stays bent, or between one and the ground (a = -1). Places in their own axes, on the ground from the obstacle's middle. Nm/rad, Nm, rad, N; `along`: N/m when pulled lengthwise. */
export interface LinkDef { a: number; b: number; onA: number[]; onB: number[]; stiff: number; yield: number; snap: number; strength: number; along: number }
/** A guardrail as along European highways: a W-shaped beam of 3 mm steel, 31 cm high with its top at 75 cm, on posts every 2 m. */
export const RAIL = { deep: 0.083, high: 0.31, top: 0.75, post: 2, gap: 0.1 };
/** A concrete barrier with the New Jersey profile, 81 cm high and 61 cm wide at its foot. Its corners from the ground up; the same numbers are in pieces.cpp. */
export const CONCRETE = { long: 4, perMetre: 607, foot: 0.298, profile: [[0.305, 0], [0.305, 0.075], [0.127, 0.33], [0.075, 0.81]] };
export const BRICK_THICK = 0.2, FENCE_THICK = 0.17, LIGHT_RADIUS = 0.08, BARREL = { radius: 0.29, high: 0.88 }, CRATE = 0.7;
const MOST_BRICKS = 110; // in one wall: larger walls get larger bricks

export function build(d: BreakDef): { pieces: PieceDef[]; bonds: BondDef[]; links: LinkDef[] } {
  const pieces: PieceDef[] = [], bonds: BondDef[] = [], links: LinkDef[] = [], { long: L, high: H } = d;
  const add = (at: number[], half: number[], mass: number, stuff: Stuff, round = false) => pieces.push({ at, half, yaw: d.yaw, mass, stuff, round }) - 1;
  const bond = (a: number, b: number, at: number[], u: number[], v: number[], strength: number) => bonds.push({ a, b, at, u, v, strength: strength * d.hold });
  // Here x is the way it faces and y runs along it.
  if (d.kind === 'bricks') {
    const size = Math.max(1, Math.sqrt(L * H / (0.5 * 0.25 * MOST_BRICKS))), rows = Math.max(1, Math.round(H / (0.25 * size))), high = H / rows, across = Math.max(1, Math.round(L / (0.5 * size))), wide = L / across, gap = 0.004;
    let below: { i: number; from: number; to: number }[] = [];
    for (let r = 0; r < rows; r++) {
      const cuts = r % 2 ? [0, ...Array.from({ length: across }, (_, k) => (k + 0.5) * wide), L] : Array.from({ length: across + 1 }, (_, k) => k * wide), z = (r + 0.5) * high, row: typeof below = [];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const from = cuts[k] - L / 2, to = cuts[k + 1] - L / 2, w = to - from, i = add([0, (from + to) / 2, z], [BRICK_THICK / 2, w / 2 - gap, high / 2 - gap], w * high * BRICK_THICK * 1900, 'brick');
        if (row.length) bond(row.at(-1)!.i, i, [0, from, z], [0.07, 0, 0], [0, 0, high * 0.35], high * BRICK_THICK * 1.2e5 / 4);
        const under = r ? below : [{ i: -1, from: -L, to: L }];
        for (const b of under) { const lo = Math.max(from, b.from), hi = Math.min(to, b.to); if (hi - lo > 0.05) bond(i, b.i, [0, (lo + hi) / 2, r * high], [0.07, 0, 0], [0, (hi - lo) * 0.35, 0], (hi - lo) * BRICK_THICK * 2.5e5 / 4); }
        row.push({ i, from, to });
      }
      below = row;
    }
  } else if (d.kind === 'fence') {
    const spans = Math.max(1, Math.round(L / 2)), wide = L / spans, rails = Math.max(2, Math.round(H / 0.38)), t = 0.015, x = 0.05 + t + 0.003;
    const posts = Array.from({ length: spans + 1 }, (_, k) => { const y = k * wide - L / 2, i = add([0, y, H / 2], [0.05, 0.05, H / 2], 0.01 * H * 750, 'wood'); bond(i, -1, [0, y, 0], [0.14, 0, 0], [0, 0.14, 0], 7000); return i; });
    for (let r = 0; r < rails; r++) for (let k = 0; k < spans; k++) {
      const z = H - 0.1 - r * (H - 0.3) / (rails - 1), y = k * wide - L / 2, half = [t, wide / 4 - 0.004, 0.06], mass = wide / 2 * 0.12 * t * 2 * 600;
      const one = add([x, y + wide / 4, z], half, mass, 'wood'), two = add([x, y + wide * 3 / 4, z], half, mass, 'wood');
      bond(one, two, [x, y + wide / 2, z], [0.08, 0, 0], [0, 0, 0.05], 2200);
      bond(posts[k], one, [0.053, y, z], [0, 0.04, 0], [0, 0, 0.05], 1500); bond(posts[k + 1], two, [0.053, y + wide, z], [0, 0.04, 0], [0, 0, 0.05], 1500);
    }
  } else if (d.kind === 'light') {
    const pole = add([0, 0, H / 2], [LIGHT_RADIUS, LIGHT_RADIUS, H / 2], 11 * H, 'steel', true), arm = add([0.6, 0, H - 0.1], [0.52, 0.035, 0.035], 6, 'steel'), lamp = add([1.3, 0, H - 0.1], [0.28, 0.14, 0.06], 9, 'lamp');
    bond(pole, -1, [0, 0, 0], [0.13, 0, 0], [0, 0.13, 0], 11000);
    bond(pole, arm, [0.08, 0, H - 0.1], [0, 0.07, 0], [0, 0, 0.09], 5000);
    bond(arm, lamp, [1.08, 0, H - 0.1], [0, 0.07, 0], [0, 0, 0.07], 2500);
  } else if (d.kind === 'rail') {
    // The posts bend over where they leave the ground, and the bolts let go of the beam before a post can pull it down. The beam itself bends, stays in one piece and leads the car along.
    const n = Math.max(2, Math.round(L / 2)) * 2, wide = L / n, z = RAIL.top - RAIL.high / 2, back = -RAIL.deep / 2 - RAIL.gap, tall = 0.36, h = d.hold;
    for (let k = 0; k < n; k++) { const i = add([0, (k + 0.5) * wide - L / 2, z], [RAIL.deep / 2, wide / 2, RAIL.high / 2], 11.2 * wide, 'steel'); pieces[i].shape = 'rail'; pieces[i].ends = (k ? 0 : 1) + (k < n - 1 ? 0 : 2); }
    for (let k = 0; k + 1 < n; k++) links.push({ a: k, b: k + 1, onA: [0, wide / 2, 0], onB: [0, -wide / 2, 0], stiff: 2e5, yield: 8000 * h, snap: 2, strength: 3.5e5 * h, along: 1.2e7 });
    for (const [b, s] of [[0, -1], [n - 1, 1]]) links.push({ a: -1, b, onA: [0, s * L / 2, z], onB: [0, s * wide / 2, 0], stiff: 500, yield: 1e9, snap: 9, strength: 2.2e5 * h, along: 0 }); // both ends are anchored in the ground
    for (let k = 0; k < n; k += 2) for (const last of k + 2 >= n && n > 4 ? [0, 1] : [0]) {
      const on = k + last, y = (on + 0.5) * wide - L / 2, i = add([back - 0.05, y, tall], [0.05, 0.03, tall], 7.5, 'steel'); pieces[i].shape = 'post';
      links.push({ a: -1, b: i, onA: [back - 0.05, y, 0], onB: [0, 0, -tall], stiff: 2.5e5, yield: 10000 * h, snap: 1.5, strength: 6e4 * h, along: 0 });
      bond(on, i, [back / 2 - RAIL.deep / 4, y, z], [0, 0.05, 0], [0, 0, 0.06], 3500);
    }
  } else if (d.kind === 'concrete') {
    // Nothing holds it down but its weight; the units hang together. Its slope lifts the wheels that run up on it, which takes speed out of the car and turns it back.
    const n = Math.max(1, Math.round(L / CONCRETE.long)), wide = L / n, h = d.hold;
    for (let k = 0; k < n; k++) { const i = add([0, (k + 0.5) * wide - L / 2, CONCRETE.foot], [0.305, wide / 2 - 0.004, 0.512], CONCRETE.perMetre * wide, 'brick'); pieces[i].shape = 'concrete'; pieces[i].ends = (k ? 0 : 1) + (k < n - 1 ? 0 : 2); }
    for (let k = 0; k + 1 < n; k++) links.push({ a: k, b: k + 1, onA: [0, wide / 2, 0.1], onB: [0, -wide / 2, 0.1], stiff: 1.5e6, yield: 1.5e5 * h, snap: 0.6, strength: 6e5 * h, along: 0 });
  } else if (d.kind === 'barrel') add([0, 0, BARREL.high / 2], [BARREL.radius, BARREL.radius, BARREL.high / 2], d.mass, 'plastic', true);
  else {
    const across = Math.max(1, Math.round(L / CRATE)), layers = Math.max(1, Math.round(H / CRATE)), h = CRATE / 2 - 0.004, t = 0.016;
    for (let r = 0; r < layers; r++) for (let k = 0; k < across; k++) {
      const c = [0, (k - (across - 1) / 2) * CRATE, r * CRATE + h + 0.001], at = (x: number, y: number, z: number) => [c[0] + x, c[1] + y, c[2] + z], e = h - t, m = 4;
      const [bottom, top] = [-1, 1].map(s => add(at(0, 0, s * e), [h, h, t], m, 'wood')), [front, back] = [-1, 1].map(s => add(at(s * e, 0, 0), [t, h, h - 2 * t - 0.001], m, 'wood')), [left, right] = [-1, 1].map(s => add(at(0, s * e, 0), [h - 2 * t - 0.001, t, h - 2 * t - 0.001], m, 'wood'));
      for (const [lid, s] of [[bottom, -1], [top, 1]]) {
        for (const [side, q] of [[front, -1], [back, 1]]) bond(lid, side, at(q * e, 0, s * (h - 2 * t)), [0.05, 0, 0], [0, h * 0.8, 0], 700);
        for (const [side, q] of [[left, -1], [right, 1]]) bond(lid, side, at(0, q * e, s * (h - 2 * t)), [0, 0.05, 0], [h * 0.8, 0, 0], 700);
      }
      for (const [side, p] of [[front, -1], [back, 1]]) for (const [other, q] of [[left, -1], [right, 1]]) bond(side, other, at(p * (h - 2 * t), q * e, 0), [0, 0.05, 0], [0, 0, h * 0.8], 700);
    }
  }
  const c = Math.cos(d.yaw), s = Math.sin(d.yaw), turn = ([x, y, z]: number[], dx = 0, dy = 0) => [dx + c * x - s * y, dy + s * x + c * y, z];
  for (const p of pieces) p.at = turn(p.at, d.x, d.y);
  for (const b of bonds) { b.at = turn(b.at, d.x, d.y); b.u = turn(b.u); b.v = turn(b.v); }
  for (const l of links) if (l.a < 0) l.onA = turn(l.onA, d.x, d.y);
  return { pieces, bonds, links };
}

/** A guardrail along a line on the ground: places of its joints about a metre apart, in the order in which its road side is on the right. Otherwise as the straight one above. */
export function railAlong(line: number[][], ground: (x: number, y: number) => number, hold = 1): { pieces: PieceDef[]; bonds: BondDef[]; links: LinkDef[] } {
  const pieces: PieceDef[] = [], bonds: BondDef[] = [], links: LinkDef[] = [], n = line.length - 1, z = RAIL.top - RAIL.high / 2, back = -RAIL.deep / 2 - RAIL.gap, tall = 0.36, wide: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = line[k], b = line[k + 1], flat = Math.hypot(b[0] - a[0], b[1] - a[1]), long = Math.hypot(flat, b[2] - a[2]); wide.push(long);
    pieces.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + z], half: [RAIL.deep / 2, long / 2, RAIL.high / 2], yaw: Math.atan2(a[0] - b[0], b[1] - a[1]), tilt: Math.atan2(b[2] - a[2], flat), ground: (a[2] + b[2]) / 2, mass: 11.2 * long, stuff: 'steel', shape: 'rail', ends: (k ? 0 : 1) + (k < n - 1 ? 0 : 2) });
  }
  for (let k = 0; k + 1 < n; k++) links.push({ a: k, b: k + 1, onA: [0, wide[k] / 2, 0], onB: [0, -wide[k + 1] / 2, 0], stiff: 2e5, yield: 8000 * hold, snap: 2, strength: 3.5e5 * hold, along: 1.2e7 });
  for (const [b, s, p] of [[0, -1, line[0]], [n - 1, 1, line[n]]] as [number, number, number[]][]) links.push({ a: -1, b, onA: [p[0], p[1], p[2] + z], onB: [0, s * wide[b] / 2, 0], stiff: 500, yield: 1e9, snap: 9, strength: 2.2e5 * hold, along: 0 });
  for (let on = 0; on < n; on += on + 2 >= n && on < n - 1 ? 1 : 2) {
    const r = pieces[on], c = Math.cos(r.yaw), s = Math.sin(r.yaw), x = r.at[0] + c * (back - 0.05), y = r.at[1] + s * (back - 0.05), g = ground(x, y) + 0.03, h = Math.max(0.25, r.ground! + 2 * tall - g) / 2; // on falling ground it is longer
    const i = pieces.push({ at: [x, y, g + h], half: [0.05, 0.03, h], yaw: r.yaw, ground: g, mass: 7.5 * h / tall, stuff: 'steel', shape: 'post' }) - 1;
    links.push({ a: -1, b: i, onA: [x, y, g], onB: [0, 0, -h], stiff: 2.5e5, yield: 10000 * hold, snap: 1.5, strength: 6e4 * hold, along: 0 });
    const b = back / 2 - RAIL.deep / 4; bonds.push({ a: on, b: i, at: [r.at[0] + c * b, r.at[1] + s * b, r.at[2]], u: [-s * 0.05, c * 0.05, 0], v: [0, 0, 0.06], strength: 14000 * hold }); // four times the straight one's: in a bend the taut beam pulls at every post, and would tear from one after the other and snap across the road
  }
  return { pieces, bonds, links };
}
