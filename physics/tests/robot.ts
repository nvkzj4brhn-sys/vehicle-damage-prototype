// A simple driver that follows a road of the nature park, for the tests.
import { groundAt, HALF_WIDTH, type Land, type Road } from '../../web/src/land.ts';
import type { Sim } from '../../web/src/sim.ts';

/** Drives from metre `from` to metre `to` at up to `kmh`; slower in bends. Returns how it went. */
export function follow(sim: Sim, land: Land, road: Road, front: number, back: number, from: number, to: number, kmh: number, grip = 5) {
  const p = road.points, n = p.length / 3, at = (i: number) => { const k = road.closed ? ((i % (n - 1)) + n - 1) % (n - 1) : Math.min(n - 1, Math.max(0, i)); return [p[k * 3], p[k * 3 + 1]]; };
  // One lane to the right on roads with two directions.
  const lane = (i: number) => { const [a, b] = [at(i - 1), at(i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = at(i), off = [7.7, 1.7, 0, 0][road.kind]; return [q[0] + off * (b[1] - a[1]) / l, q[1] - off * (b[0] - a[0]) / l]; };
  let i = Math.round(from / 2), worst = 0, air = 0, time = 0, top = 0;
  const end = Math.round(to / 2), limit = (to - from) / 3 + 20;
  const bend = (k: number) => { const [a, b, c] = [at(k - 3), at(k), at(k + 3)], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; return 6 / Math.max(1e-3, Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]))); };
  while (i < end && time < limit) {
    const z = sim.positions(), x = (z[front * 3] + z[back * 3]) / 2, y = (z[front * 3 + 1] + z[back * 3 + 1]) / 2, s = sim.stats(z), v = Math.hypot(s.vx, s.vy);
    const d = (k: number) => { const q = at(k); return Math.hypot(q[0] - x, q[1] - y); };
    while (i < end && d(i + 1) < d(i)) i++;
    const heading = Math.atan2(z[front * 3 + 1] - z[back * 3 + 1], z[front * 3] - z[back * 3]), aim = lane(i + Math.round(2.5 + v * 0.22));
    let off = Math.atan2(aim[1] - y, aim[0] - x) - heading; off = Math.atan2(Math.sin(off), Math.cos(off));
    let wish = kmh / 3.6;
    for (let k = 0; k < 40; k += 2) wish = Math.min(wish, Math.sqrt(grip * bend(i + k) + 2 * 3.5 * Math.max(0, k * 2 - 4)));
    sim.controls({ gas: Math.min(1, Math.max(0, (wish - v) * 0.5)), brake: v > wish + 1.5 ? 0.5 : 0, steer: Math.max(-1, Math.min(1, off * 2.2)), handbrake: 0 });
    sim.step(100); time += 0.05;
    const [mx, my] = at(i); worst = Math.max(worst, Math.hypot(mx - x, my - y) - HALF_WIDTH[road.kind]); top = Math.max(top, v * 3.6);
    if (z[front * 3 + 2] - groundAt(land.height, z[front * 3], z[front * 3 + 1])[0] > 0.75) air++;
  }
  const s = sim.stats();
  return { arrived: i >= end, reached: i * 2, off: worst, air: air * 0.05, time, top, broken: s.brokenBeams, plastic: s.plastic, impact: s.impactTime };
}
