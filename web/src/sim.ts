// Typed wrapper around the C++ physics: loads a car file, builds a crash test, steps it.
import createPhysics from './generated/physics.mjs';
import type { Preset } from './presets.ts';

export const DT = 1 / 2000;

export interface CarFile {
  name: string;
  materials: Record<string, { k: number; damping: number; yield: number; break: number; wear?: number }>;
  nodes: { id: string; pos: number[]; mass: number; part: string; zone: string; radius: number }[];
  /** Beams that share a `joint` name let go together: a hinge, latch or mount. */
  beams: { a: string; b: string; material: string; joint?: string }[];
  /** Detachable parts, by the `part` name on their nodes. Everything else is body. */
  parts: { id: string; label: string }[];
  struts: { a: string; b: string; k: number; damping: number; preload: number; travel: number; break: number }[];
  wheels: {
    name: string; right: string; left: string; top: string; bottom: string; torqueMounts: string[]; radius: number; width: number;
    inertia: number; brake: number; driven: boolean; handbrake: boolean; steerRod: number; steerSign: number; links: number[];
  }[];
  frame: { front: string; back: string };
  engine: string[];
}

const STATS = ['time', 'impactTime', 'peakG', 'brokenBeams', 'vx', 'vy', 'startEnergy', 'kinetic', 'stored',
  'plastic', 'damping', 'fracture', 'friction', 'error',
  'forward', 'rpm', 'gear', 'engine', 'spin0', 'spin1', 'spin2', 'spin3'] as const;
export type Stats = Record<(typeof STATS)[number], number> & { dent: number };

export interface Controls { gas: number; brake: number; steer: number; handbrake: number }
export const NO_INPUT: Controls = { gas: 0, brake: 0, steer: 0, handbrake: 0 };

export class Sim {
  readonly nodeCount: number;
  readonly beamCount: number;
  readonly partCount: number;
  private p: any;
  private measureDent: (pos: Float32Array, strain: Float32Array) => number;

  private constructor(p: any, car: CarFile, preset: Preset, speedKmh: number, dt: number) {
    this.p = p;
    this.nodeCount = car.nodes.length;
    this.beamCount = car.beams.length + car.struts.length; // struts follow the beams
    this.partCount = car.parts.length;
    p._sim_create();
    const partIndex = new Map([['body', 0], ...car.parts.map((q, i) => [q.id, i + 1] as [string, number])]);
    const joints = new Map<string, number>();

    const c = Math.cos(preset.heading), s = Math.sin(preset.heading);
    const placed = car.nodes.map(n => [c * n.pos[0] - s * n.pos[1], s * n.pos[0] + c * n.pos[1], n.pos[2]]);
    const obstacleX = preset.drive ? 0 : nearestX(preset, placed);
    const index = new Map<string, number>();
    car.nodes.forEach((n, i) => {
      if (index.has(n.id)) throw new Error(`Car file: duplicate node "${n.id}"`);
      if (!(n.mass > 0)) throw new Error(`Car file: node "${n.id}" needs a positive mass`);
      index.set(n.id, i);
      p._sim_node(placed[i][0] + obstacleX - preset.gap, placed[i][1], placed[i][2], n.mass, n.radius);
      const part = partIndex.get(n.part);
      if (part === undefined) throw new Error(`Car file: node "${n.id}" belongs to unknown part "${n.part}"`);
      p._sim_part(i, part);
    });
    for (const b of car.beams) {
      const i = index.get(b.a), j = index.get(b.b), m = car.materials[b.material];
      if (i === undefined || j === undefined) throw new Error(`Car file: beam ${b.a}-${b.b} uses an unknown node`);
      if (!m) throw new Error(`Car file: unknown material "${b.material}"`);
      const beam = p._sim_beam(i, j, m.k, m.damping, m.yield, m.break);
      if (m.wear) p._sim_wear(beam, m.wear);
      if (b.joint) { if (!joints.has(b.joint)) joints.set(b.joint, joints.size); p._sim_joint(beam, joints.get(b.joint)); }
    }
    const id = (n: string) => {
      const i = index.get(n);
      if (i === undefined) throw new Error(`Car file: unknown node "${n}"`);
      return i;
    };
    for (const t of car.struts) p._sim_strut(id(t.a), id(t.b), t.k, t.damping, t.preload, t.travel, t.break);
    car.wheels.forEach((w, i) => {
      p._sim_wheel(id(w.right), id(w.left), id(w.top), id(w.bottom), id(w.torqueMounts[0]), id(w.torqueMounts[1]),
        w.radius, w.inertia, w.brake, +w.driven, +w.handbrake, w.steerRod, w.steerSign);
      for (const l of w.links) p._sim_wheel_link(i, l);
    });
    p._sim_frame(id(car.frame.front), id(car.frame.back));
    for (const n of car.engine) p._sim_engine_node(id(n));
    if (!preset.drive) p._sim_coast();
    const omega = p._sim_max_frequency();
    if (dt * omega >= 2) throw new Error(`Car file: too stiff or too light to simulate (needs a time step under ${(2000 / omega).toFixed(2)} ms)`);
    for (const b of preset.boxes) p._sim_box(b.x, b.y, b.halfX, b.halfY, b.height, b.yaw);
    for (const r of preset.ramps ?? []) p._sim_ramp(r.x, r.y, r.length, r.halfWidth, r.height, r.yaw);
    for (const o of preset.poles) p._sim_pole(o.x, o.y, o.radius);
    p._sim_start(speedKmh / 3.6, 0);
    this.measureDent = dentMeter(car);
  }

  static async create(car: CarFile, preset: Preset, speedKmh: number, dt = DT) {
    physics ??= createPhysics();
    return new Sim(await physics, car, preset, speedKmh, dt);
  }

  /** Pedals and handbrake 0..1; steer -1 (right) to 1 (left). */
  controls(c: Controls) { this.p._sim_controls(c.gas, c.brake, c.steer, c.handbrake); }
  step(n: number, dt = DT) { this.p._sim_step(dt, n); }
  positions(): Float32Array { return this.copy(this.p._sim_positions(), this.nodeCount * 3); }
  /** Permanent strain per beam; -1 means broken. */
  strain(): Float32Array { return this.copy(this.p._sim_strain(), this.beamCount); }
  /** One state per entry of the car's `parts`: 0 fixed, 1 hanging loose, 2 off. */
  parts(): number[] { const at = this.p._sim_parts() >> 2; return [...this.p.HEAP32.slice(at + 1, at + 1 + this.partCount)]; }
  stats(pos = this.positions()): Stats {
    const at = this.p._sim_stats() >> 3;
    const out: any = { dent: this.measureDent(pos, this.strain()) };
    STATS.forEach((k, i) => { out[k] = this.p.HEAPF64[at + i]; });
    return out;
  }
  maxFrequency(): number { return this.p._sim_max_frequency(); }
  private copy(ptr: number, n: number) { return this.p.HEAPF32.slice(ptr >> 2, (ptr >> 2) + n) as Float32Array; }
}
let physics: Promise<any> | undefined;

/** x offset that puts the car's nearest node exactly at the obstacle, given travel along +x. */
function nearestX(preset: Preset, placed: number[][]): number {
  let best = Infinity;
  for (const [x, y] of placed) {
    for (const o of preset.poles) if (Math.abs(y - o.y) < o.radius + 0.35) best = Math.min(best, o.x - o.radius - x);
    for (const b of preset.boxes) {
      // Walk from the left until the point is inside the box; 1 cm resolution is plenty.
      for (let q = b.x - 6; q < b.x + 6; q += 0.01) {
        const dx = q - b.x, dy = y - b.y, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
        if (Math.abs(c * dx + s * dy) < b.halfX && Math.abs(-s * dx + c * dy) < b.halfY) { best = Math.min(best, q - x); break; }
      }
    }
  }
  return Number.isFinite(best) ? best : 0;
}

/** Deepest movement of any body node relative to the passenger cabin, in metres. Scraps torn mostly off the body don't count. */
function dentMeter(car: CarFile) {
  const cabin = car.nodes.flatMap((n, i) => (n.zone === 'cabin' && n.pos[2] < 0.6 ? [i] : []));
  const body = car.nodes.flatMap((n, i) => (n.part === 'body' ? [i] : []));
  const pick = (f: (p: number[]) => boolean) => cabin.filter(i => f(car.nodes[i].pos));
  const [front, back, left, right] = [pick(p => p[0] > 0), pick(p => p[0] < -0.6), pick(p => p[1] > 0), pick(p => p[1] < 0)];
  const mean = (p: ArrayLike<number>, ids: number[]) => {
    const m = [0, 0, 0];
    for (const i of ids) for (let k = 0; k < 3; k++) m[k] += p[i * 3 + k] / ids.length;
    return m;
  };
  const sub = (a: number[], b: number[]) => a.map((v, k) => v - b[k]);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: number[]) => { const l = Math.sqrt(dot(a, a)); return a.map(v => v / l); };
  const locals = (p: ArrayLike<number>) => {
    const o = mean(p, cabin), x = unit(sub(mean(p, front), mean(p, back)));
    const z = unit(cross(x, sub(mean(p, left), mean(p, right)))), y = cross(z, x);
    return body.map(i => { const d = sub([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], o); return [dot(d, x), dot(d, y), dot(d, z)]; });
  };
  const rest = locals(car.nodes.flatMap(n => n.pos));
  const id = new Map(car.nodes.map((n, i) => [n.id, i])), own: number[][] = car.nodes.map(() => []);
  car.beams.forEach((b, k) => { for (const n of [b.a, b.b]) own[id.get(n)!].push(k); });
  return (pos: Float32Array, strain: Float32Array) => {
    let worst = 0;
    locals(pos).forEach((l, i) => {
      const beams = own[body[i]];
      if (beams.filter(k => strain[k] >= 0).length >= beams.length * 0.6) worst = Math.max(worst, Math.hypot(l[0] - rest[i][0], l[1] - rest[i][1], l[2] - rest[i][2]));
    });
    return worst;
  };
}
