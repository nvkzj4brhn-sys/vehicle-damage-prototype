// The fire truck's water cannon, and its blue lights. The cannon turns by itself to the nearest fire it reaches; without one it points where the driver looks. The water flies in an arc
// and takes its time; where it comes down it puts fires out, see `douse` in fire.ts. A hydrant fills the tank again.
import { CANNON } from './garage/firetruck.ts';
import type { Fire } from './fire.ts';
import type { Controls, Sim } from './sim.ts';

/** L in the tank and L/s out of it: 2,000 a minute, as such a cannon gives. */
export const TANKFUL = 2150, FLOW = 33;
export const RANGE = 52;
const PRESSURE = 26, NEAR = 4.5, FLAT = 0.09;  // m/s; m that it reaches a fire from, and from where on; rad above level that it keeps for near ones: with less pressure, or the water would hit the cab
const FILLS = 90, HOSE = 7.5, G = 9.81;                    // L/s from a hydrant (three times what is real, or it would take over a minute); m to it
const TURNS = 1.9, LIFTS = 1.1, EVERY = 0.05;              // rad/s; s between two looks at where the water comes down

/** For the picture and the panel. `way`: where the cannon points on the map, `up`: how high, `v`: how fast the water leaves it. `on`, `off`: when it was last opened and closed, `t`: when all this was (s, by its own clock; -1 never). `lights`: 1 blue lights, 2 with the siren. */
export interface WaterState { t: number; left: number; way: number; up: number; v: number; on: number; off: number; lands: number[]; flies: number; hot: boolean; hydrant: boolean; lights: number }
export const hasCannon = (vehicle: string) => vehicle === 'firetruck';

export class WaterCannon {
  readonly state: WaterState = { t: 0, left: TANKFUL, way: 0, up: FLAT, v: PRESSURE, on: -1, off: -1, lands: [0, 0, 0], flies: 0, hot: false, hydrant: false, lights: 0 };
  private time = 0; private owed = 0; private at: number[] | undefined; private fresh = true;
  /** On the way, with nobody at the cannon: it points along the truck, which looks to `way`. */
  ride(dt: number, way: number, lights: number) { const s = this.state; s.t = this.time += dt; s.way = way; s.up = FLAT; s.lights = lights; s.hot = false; if (s.on > s.off) s.off = this.time; this.fresh = false; }
  /** `hydrants`: x, y and z of each. */
  step(dt: number, sim: Sim, car: number, c: Controls, fire: Fire, hydrants: number[][]) {
    this.state.t = this.time += dt; this.owed += dt; if (this.owed < EVERY - 1e-9) return; const h = this.owed, s = this.state; this.owed = 0;
    const o = sim.of(car), n = Math.hypot(o.hx, o.hy) || 1, fx = o.hx / n, fy = o.hy / n, z = sim.heightOf(car), ahead = Math.atan2(fy, fx), speed = Math.hypot(o.vx, o.vy); if (this.fresh) { this.fresh = false; s.way = ahead; }
    const file = sim.fileOf(car), mid = (file.nodes.find(q => q.id === file.frame.front)!.pos[0] + file.nodes.find(q => q.id === file.frame.back)!.pos[0]) / 2, low = file.nodes.find(q => q.id === file.frame.front)!.pos[2], upright = n > 0.5 * Math.abs(file.nodes.find(q => q.id === file.frame.front)!.pos[0] - file.nodes.find(q => q.id === file.frame.back)!.pos[0]);
    const foot = [o.x + fx * (CANNON.at[0] - mid), o.y + fy * (CANNON.at[0] - mid), z + CANNON.at[2] - low];
    s.lights = c.lights ?? 0; s.hydrant = speed < 0.6 && hydrants.some(p => Math.hypot(p[0] - o.x, p[1] - o.y) < HOSE && Math.abs(p[2] - z) < 4); if (s.hydrant) s.left = Math.min(TANKFUL, s.left + FILLS * h);
    // Where to: the fire it already has, unless another one is clearly nearer.
    const goal = this.at = fire.nearest(foot[0], foot[1], foot[2], NEAR, RANGE, this.at); let way = c.look ?? ahead, up = 0.36, v = PRESSURE;
    if (goal) {
      const d = Math.hypot(goal[0] - foot[0], goal[1] - foot[1]), drop = foot[2] - goal[2] - 0.3; way = Math.atan2(goal[1] - foot[1], goal[0] - foot[0]); up = FLAT;
      const t = Math.sqrt(Math.max(0.05, 2 * (drop + d * Math.tan(FLAT)) / G)); v = d / Math.cos(FLAT) / t;
      if (v > PRESSURE || drop + d * Math.tan(FLAT) < 0.05) { v = PRESSURE; const q = v ** 4 - G * (G * d * d - 2 * drop * v * v); up = Math.atan((v * v - Math.sqrt(Math.max(0, q))) / (G * d)); }
    }
    const turn = Math.atan2(Math.sin(way - s.way), Math.cos(way - s.way)), close = Math.abs(turn) < 0.2; s.way += Math.max(-TURNS * h, Math.min(TURNS * h, turn)); s.up += Math.max(-LIFTS * h, Math.min(LIFTS * h, up - s.up)); s.v += Math.max(-30 * h, Math.min(30 * h, v - s.v));
    const open = !!c.boost && s.left > 0 && upright, was = s.on > s.off; if (open && !was) { s.on = this.time; s.hot = false; } if (!open && was) s.off = this.time; if (open) s.left = Math.max(0, s.left - FLOW * h);
    if (!open && this.time - s.off > s.flies) { s.hot = false; return; }
    // Along the arc until it meets something.
    let from = foot, t = 0; const cs = Math.cos(s.up) * s.v, step = 0.22; s.lands = foot; s.flies = 4;
    for (let k = 1; k <= 19; k++) {
      const q = k * step, to = [foot[0] + Math.cos(s.way) * cs * q, foot[1] + Math.sin(s.way) * cs * q, foot[2] + Math.sin(s.up) * s.v * q - G / 2 * q * q], hit = sim.trace(from, to, car); s.lands = to; s.flies = q;
      if (hit.what) { s.lands = [...hit.at]; const all = Math.hypot(...to.map((v, i) => v - from[i])) || 1; s.flies = t + step * Math.hypot(...hit.at.map((v, i) => v - from[i])) / all; break; } from = to; t = q;
    }
    if (this.time - s.on > s.flies || !open) s.hot = fire.douse(s.lands[0], s.lands[1], 1.7, h, close || !goal ? 1.1 : 0.4); // it splashes a good way around
  }
}
