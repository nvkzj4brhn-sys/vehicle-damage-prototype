// Couples trailers to the cars in front of them. The physics is in physics/src/trailer.cpp.
import type { CarFile } from './sim.ts';

/** A trailer behind the car with this place in the list. */
export interface Tow { behind: number; car: CarFile }

/** Weights, adding up to 1, with which these places have their middle at `at`; as even as possible. */
function weigh(places: number[][], at: number[]): number[] {
  const rows = [places.map(() => 1), ...[0, 1, 2].map(k => places.map(p => p[k] - at[k]))], want = [1, 0, 0, 0];
  const m = rows.map((a, i) => [...rows.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) + (i === j ? 1e-9 : 0)), want[i]]); // A Aᵀ x = b, solved by elimination
  for (let i = 0; i < 4; i++) {
    let best = i; for (let r = i + 1; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best]] = [m[best], m[i]];
    for (let r = 0; r < 4; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 5; c++) m[r][c] -= f * m[i][c]; }
  }
  return places.map((_, k) => rows.reduce((s, r, i) => s + r[k] * m[i][4] / m[i][i], 0));
}

/** Where a trailer is coupled on, in the car's own axes, and the nodes that hold it with their weights. */
export function hitchOf(car: CarFile): { at: number[]; on: [number, number][] } {
  const all = car.nodes.map((n, i) => ({ i, n })).filter(({ n }) => n.part === 'body');
  if (car.trailer) { const own = new Set(car.trailer.nodes), on = all.filter(({ n }) => own.has(n.id)), w = weigh(on.map(o => o.n.pos), car.trailer.at); return { at: car.trailer.at, on: on.map((o, k) => [o.i, w[k]]) }; }
  if (car.name === 'truck') { const on = all.filter(({ n }) => n.pos[2] === 1.17 && Math.abs(n.pos[1]) < 0.5 && n.pos[0] < -1.4); return { at: [-1.85, 0, 1.17], on: on.map(o => [o.i, 1 / on.length]) }; }
  const back = Math.min(...car.nodes.map(n => n.pos[0])), at = [back - 0.13, 0, 0.42]; // the ball, just behind the bumper
  const frame = Math.min(...all.map(({ n }) => n.pos[0])), on = all.filter(({ n: { pos: [x, y, z] } }) => x < frame + 0.5 && Math.abs(y) < 0.6 && z < 0.7), w = weigh(on.map(o => o.n.pos), at);
  return { at, on: on.map((o, k) => [o.i, w[k]]) };
}

/** Node places of the trailer behind a car whose nodes are at `front`. `ground`: height of the ground somewhere. */
export function behind(car: CarFile, front: number[][], trailer: CarFile, ground: (x: number, y: number) => number): number[][] {
  const { on } = hitchOf(car), H = [0, 1, 2].map(k => on.reduce((s, [i, w]) => s + front[i][k] * w, 0)), of = (id: string) => front[car.nodes.findIndex(n => n.id === id)];
  const f = of(car.frame.front), b = of(car.frame.back); return hanging(trailer, H, Math.atan2(f[1] - b[1], f[0] - b[0]), ground);
}
/** The same for a trailer whose coupling is held at `H`, and that points along `yaw`. */
export function hanging(trailer: CarFile, H: number[], yaw: number, ground: (x: number, y: number) => number): number[][] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const [hx, , hz] = trailer.trailer!.at, far = hx - trailer.trailer!.axle, wide = 0.9, g = [-wide, wide].map(y => ground(H[0] - c * far - s * y, H[1] - s * far + c * y));
  const px = (H[2] - hz - (g[0] + g[1]) / 2) / far, py = (g[1] - g[0]) / (2 * wide);
  const lx = Math.hypot(1, px), X = [1 / lx, 0, px / lx], l = Math.hypot(px, py, 1), Z = [-px / l, -py / l, 1 / l], Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
  return trailer.nodes.map(({ pos }) => {
    const [a, q, up] = [0, 1, 2].map(k => X[k] * (pos[0] - hx) + Y[k] * pos[1] + Z[k] * (pos[2] - hz));
    return [H[0] + c * a - s * q, H[1] + s * a + c * q, H[2] + up];
  });
}

/** Couples car number `back`, a trailer, to car number `front`. Both are in the world already. */
export function couple(p: any, front: number, car: CarFile, back: number, trailer: CarFile) {
  const { semi, at } = trailer.trailer!, mass = trailer.nodes.reduce((s, n) => s + n.mass, 0);
  // A ball holds some 11 t, a kingpin some 100 t. A fifth wheel also keeps the trailer from leaning over by itself.
  const h = semi ? p._sim_hitch(front, back, 1000000, 900, 2.6e6, 3500) : p._sim_hitch(front, back, 110000, 90 + mass * 0.22, 0, 0), sides = [hitchOf(car), hitchOf(trailer)];
  sides.forEach(({ on }, side) => { for (const [i, w] of on) p._sim_hitch_node(h, side, i, w); });
  if (semi) sides.forEach(({ at: [x, y], on }, side) => {
    const own = [car, trailer][side].nodes, find = (dx: number, dy: number) => on.reduce((best, [i]) => { const d = (n: number) => -(own[n].pos[0] - x) * dx - (own[n].pos[1] - y) * dy + 0.1 * Math.hypot(own[n].pos[0] - x, own[n].pos[1] - y); return d(i) < d(best) ? i : best; }, on[0][0]);
    [find(-1, 0), find(1, 0), find(0, -1), find(0, 1)].forEach((n, k) => p._sim_hitch_axis(h, side, k, n));
  });
  // What lies right at the coupling touches the other one all the time.
  trailer.nodes.forEach((n, i) => { if (Math.hypot(n.pos[0] - at[0], n.pos[1]) < (semi ? 0.95 : 0.75) || (semi && n.pos[0] > at[0] - 2 && n.pos[2] < 1.3)) p._sim_hitch_clear(h, 1, i); });
  // The semi-trailer's floor lies a hand above the truck's frame, tanks and mudguards. Its cab still meets the trailer, and the other way round.
  if (semi) { const own = sides[0].at; car.nodes.forEach((n, i) => { if (n.pos[0] < own[0] + 2 && n.pos[2] < own[2] + 0.1) p._sim_hitch_clear(h, 0, i); }); }
  return h as number;
}
