// Gears for the drag strip: what a car would do with them, worked out in a moment instead of driven, and which suit a distance best.
import { carOf } from './garage/index.ts';
import { cogLimits, cogsOf, electric, gearsOf, rebuilt, type Upgrades } from './upgrades.ts';
import { tuneOf, type Setup, type Vehicle } from './vehicles.ts';

/** Set on the strip, for the strip: the ratio of every gear, and the final drive in percent of what the car has. */
export interface Gearing { cogs?: number[]; final?: number }
/** t: s, v: m/s at the finish, and the gear and the revs it gets there with. `held`: s at the rev limit with no gear left. */
export interface Guess { t: number; v: number; gear: number; rpm: number; gears: number; redline: number; held: number; spins: number }

/** What does not change with the gears. */
function carFor(v: Vehicle, more: Upgrades, air?: Setup['air']) {
  const t = tuneOf(v, { aids: 'all', manual: false, more, air }), body = rebuilt(v, more).body, wheels = carOf(v.id, 'basic').wheels, wheel = wheels[t.driveF > 0.5 ? 0 : 2].radius * (more.tireSize ?? 100) / 100;
  return { t, body, R: wheel * ROLLS, curve: Array.from({ length: 8 }, (_, i) => t[`torque${i}`]), cogs: Array.from({ length: t.gears }, (_, i) => t[`gear${i + 1}`]) };
}
function go(c: ReturnType<typeof carFor>, cogs: number[], final: number, length: number, dt = 0.01): Guess {
  const { t, body, R, curve } = c, m = body.mass, G = 9.81, front = body.front, tall = body.cog, base = 2.7 * (m > 5000 ? 1.4 : 1), ratio = cogs.map(g => g * final), red = t.redline, idle = t.idle;
  let x = 0, v = 0, gear = 0, shift = 0, boost = 0, a = 0, time = 0, start = -1, held = 0, spins = 0, bottle = 1, rpm = idle;
  while (x < length + 0.3 && time < 90) {
    const road = v / R * 9.5493, turns = road * ratio[gear]; if (shift <= 0 && gear < ratio.length - 1 && turns > red * 0.95) { gear++; shift = t.shiftTime + 0.05; }
    const slips = turns < 1.15 * idle; rpm = slips ? Math.max(turns, idle + 0.3 * (red - idle)) : turns; if (rpm > red * 0.995 && gear === ratio.length - 1) held += dt;
    const at = Math.min(6.999, rpm / red * 7), i = Math.floor(at); let pull = rpm > red ? 0 : curve[i] + (at - i) * (curve[i + 1] - curve[i]);
    if (t.blown > 0) { const awake = Math.min(2.5, Math.max(0.15, rpm / Math.max(1, t.spool))), wants = Math.min(1, 0.25 + awake) * (shift > 0 ? 0 : 1); boost += (wants - boost) * Math.min(1, dt * (wants > boost ? awake / t.lag : 1 / (0.25 + 0.5 * t.lag))); pull *= 1 - t.blown * (1 - Math.min(1, boost * 1.02)); }
    if (t.nitro > 0 && v > 8 && bottle > 0) { pull *= 1 + t.nitro; bottle -= dt / t.nitroFor; }
    let force = shift > 0 ? 0 : pull * Math.min(1, time / CLOSES) * ratio[gear] / R * 0.92 * 0.97;
    const down = Math.max(0, -(t.liftF + t.liftR)) * v * v, load = m * G + down, back = Math.min(1, Math.max(0, 1 - front + a / G * tall / base)), hold = load * (t.driveF >= 1 ? (1 - back) * t.gripF : t.driveF <= 0 ? back * t.gripR : (t.gripF + t.gripR) / 2) * GRIPS;
    if (force > hold) { force = hold; spins += dt; }
    if (t.eMotor > 0) force += Math.min(t.eTorque / R, (v > 8 ? 1 : t.eShare || 0.75) * t.eMotor / Math.max(1, v), load * (1 - back) * t.gripF * 0.9) * Math.min(1, Math.max(0, (v - Math.max(1, t.eFrom)) / 4)); // a hybrid's motor turns the front wheels as well
    a = (force - (t.drag + 0.05) * v * v - m * 0.12) / (m * 1.05); v = Math.max(0, v + a * dt); x += v * dt; time += dt; shift -= dt; if (start < 0 && x >= 0.3048) start = time;
  }
  return { t: time - Math.max(0, start), v, gear: gear + 1, rpm: Math.min(rpm, red), gears: ratio.length, redline: red, held, spins };
}
/** How much of its radius a loaded tire rolls on, what share of the grip a launch uses, and s until the clutch has closed; found by comparing with the simulation. */
const ROLLS = 0.9, GRIPS = 1.05, CLOSES = 1.3;
/** Everything as set up, over this many metres. */
/** The gears with which this car should be quickest over this distance: the first as short as the tires bear, the last just long enough, and those between closer and closer. The final drive stays as it is. Nothing if those it has are as good: a gain below 1% is less than these sums can tell. */
export function suggest(v: Vehicle, more: Upgrades, length: number, air?: Setup['air']): number[] | undefined {
  if (electric(v)) return; const c = carFor(v, more, air), n = c.cogs.length, [low, high] = cogLimits(v), final = c.t.final, all = (first: number, last: number, bend: number) => Array.from({ length: n }, (_, i) => first * (last / first) ** ((i / (n - 1)) ** bend));
  let best = [Math.min(high, c.cogs[0]), Math.max(low, c.cogs[n - 1]), 0.9], least = Infinity; const cost = (p: number[]) => { const g = go(c, all(p[0], p[1], p[2]), final, length, 0.03); return g.t + 0.004 * g.spins; };
  for (let i = 0; i < 9; i++) for (let k = 0; k < 9; k++) { const p = [low * 1.6 * (high / low / 1.6) ** (i / 8), low * (c.cogs[0] * 0.8 / low) ** (k / 8), 0.9]; if (p[1] > p[0] / 1.05 ** (n - 1)) continue; const t = cost(p); if (t < least) { least = t; best = p; } }
  for (const by of [0.08, 0.03, 0.01]) for (let turn = 0; turn < 3; turn++) for (const j of [0, 1, 2]) for (const way of [1 - by, 1 + by]) { const p = [...best]; p[j] *= way; if (p[0] > high || p[1] < low || p[2] < 0.7 || p[2] > 1.1 || p[1] > p[0] / 1.05 ** (n - 1)) continue; const t = cost(p); if (t < least - 1e-4) { least = t; best = p; } }
  const list = cogsOf(v, all(best[0], best[1], best[2])) ?? gearsOf(v, {}); return go(c, list, final, length).t < go(c, c.cogs, final, length).t * 0.99 ? list : undefined;
}
export function guess(v: Vehicle, more: Upgrades, length: number, air?: Setup['air']): Guess { const c = carFor(v, more, air); return go(c, c.cogs, c.t.final, length); }
