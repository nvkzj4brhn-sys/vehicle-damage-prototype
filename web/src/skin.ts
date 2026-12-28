// Makes the visible body follow the beam structure. No graphics here, so it can be tested on its own.
//
// Every structure node carries a rotation, estimated from how its neighbours have moved. Each skin point follows its
// nearest nodes of the same part, blended smoothly, so nearby points always move alike: no cracks and no spikes.
import { buildYard, yardAt, type Yard } from './yard.ts';
import { levelAt } from './city.ts';
import { groundAt, HALF, placeIn, TREE_CELL, TREE_SIDE, type Land } from './land.ts';
import { swung, type Leaf } from './doors.ts';
import type { Preset } from './presets.ts';
import type { Laid } from './site.ts';
import type { CarFile } from './sim.ts';
import { FAST, PLAIN } from './generated/skin.ts';

// The loops over all points are compiled C++, web/src/skin.cpp. FAST uses the processor's vector instructions, PLAIN is for older browsers.
const bytes = [FAST, PLAIN].map(s => Uint8Array.from(atob(s), c => c.charCodeAt(0))).find(b => WebAssembly.validate(b))!;
const code = await WebAssembly.compile(bytes);

export interface BodyMesh { kind: string; part: string; pane: string; pos: number[]; idx: number[]; uv?: number[]; /** Of a door that opens by itself, see doors.ts. `door`: which one. */ leaf?: Leaf & { door: number } }
export interface SkinMesh {
  kind: string; pane: string;
  rest: Float32Array; pos: Float32Array; normal: Float32Array;
  idx: Uint32Array;        // triangles to draw this frame
  nodes: number[];         // structure nodes this mesh follows
  matrix: Float32Array;    // where to draw it (4x4, by columns): moves `pos` along while the shape stays the same
  fresh: boolean;          // `pos` and the rest were rebuilt in the last update
  hidden: number;          // torn triangles this frame
  pushed: number;          // farthest any point was moved to keep it out of an obstacle, metres
  twin: Uint32Array;       // first point at the same place: points are doubled where the texture has a border, but share their shading
  /** Glass only: 0 = whole, 1 = cracked, 2 = gone */
  damage: number;
  bindNode: Uint16Array; bindWeight: Float32Array;
  allIdx: Uint32Array; restEdge: Float32Array;
  split: Uint8Array;       // 1 where the structure under a point has come apart
  tearAt: Float32Array;    // squared edge length at which each triangle edge tears
  crush: Float32Array;     // how badly the metal is bent, per point: 0 = not at all, wrinkles from 0.004, sharp folds from 0.1 on, 0.7 = the most
  wrinkle: Float32Array;   // fixed crumple direction per point
  leaf?: BodyMesh['leaf'];
}

export const FOLLOW = 6;                        // nodes per skin point
const APART = 0.6 ** 2;                    // m2 between two points whose beam has broken: they no longer turn together
const TEAR = 2.4, TEAR_MIN = 0.18;       // a triangle edge this many times longer, and this much longer, is torn
const STIFF = 0.0008;                    // a part whose nodes all kept their places within this, metres, is moved as one solid piece
const CRACK = 0.012, SHATTER = 0.05;     // average edge stretch of a window
const WRINKLE = 0.085, WRINKLE_FULL = 0.4;

const SHOVED = 0.5; // and one obstacle could push it into the next by this much
const NEAR = 0.2; // the skin lies at most this far outside its nodes
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

interface Bound { node: Uint16Array; weight: Float32Array; twin: Uint32Array; wrinkle: Float32Array }
const bound = new WeakMap<CarFile, Map<BodyMesh, Bound>>(); // which nodes each point follows: slow to find, and the same for every car of one structure

export class Skin {
  private native: any;                   // the compiled code, with its own memory: the lists it works on live there
  private free: number;                  // first unused byte of that memory
  private moves: Float32Array;           // per node: its rotation by columns, where that puts the origin, and its strain
  private sums: Float32Array;            // work space for shading
  readonly meshes: SkinMesh[];
  private rest: Float32Array;            // node rest positions
  private quat: Float32Array;            // node rotations, kept between frames as the starting guess
  private rot: Float32Array;             // the same as 3x3 matrices
  private nearStart: Uint32Array;        // neighbours of node i are entries nearStart[i] .. nearStart[i + 1]
  private nearNode: Uint16Array;
  private nearOff: Float32Array;
  private nearBeam: Uint16Array;
  hold: Float32Array;           // 1 = firmly part of its panel, 0 = a scrap torn off it, which the skin ignores
  private fresh = true;
  private skipped = false;               // the last update rebuilt nothing
  private shaped = new Map<number[], { nodes: Float32Array; broken: number; turn: number[] }>(); // per part, the structure its meshes were last built from
  private smooth: Float32Array;
  private smooth2: Float32Array;
  private nodeBeams: number[][];
  private partBeams: Map<number[], number[]>;
  private land?: Land;
  private yard?: Yard;
  private nearby: Skin['solids'] = []; // those that any part of the car could touch in this picture
  private around = new Float64Array(4); // work space: the rectangle a part covers
  private tops = new Map<number[], number>(); // highest ground below each part, in this picture
  private fixed = 0;           // how many of the solids are not trees
  private treesAt = [1e9, 0];
  /** `apart`: surely more than this margin away from everything in a rectangle [x from, y from, x to, y to]. Most are, and need no look at the points one by one. */
  private solids: { x: number; y: number; reach: number; apart: (r: ArrayLike<number>, margin: number) => boolean; close: (x: number, y: number) => boolean; push: (p: Float32Array, i: number, nodeX: number, nodeY: number) => void }[] = [];

  constructor(car: CarFile, body: BodyMesh[]) {
    const n = car.nodes.length, index = new Map(car.nodes.map((v, i) => [v.id, i]));
    this.rest = Float32Array.from(car.nodes.flatMap(v => v.pos));
    this.quat = new Float32Array(n * 4); this.rot = new Float32Array(n * 9);
    this.native = new WebAssembly.Instance(code).exports;
    this.free = this.native.__heap_base.value;
    // Room for everything at once: memory that grows later would cut off the lists already in it.
    const points = body.reduce((s, m) => s + m.pos.length / 3, 0), corners = body.reduce((s, m) => s + m.idx.length, 0);
    this.native.memory.grow(Math.ceil((points * (5 * 12 + 4 + 4 + 4 + 1 + FOLLOW * 6 + 16) + corners * 16 + n * 80 + body.length * 200) / 65536) + 1);
    this.moves = this.list(Float32Array, n * 16); this.hold = this.list(Float32Array, n).fill(1);
    this.sums = this.list(Float32Array, Math.max(...body.map(m => m.pos.length / 3)) * 4);
    this.reset();
    const near: { node: number; beam: number; off: number[] }[][] = car.nodes.map(() => []);
    this.nodeBeams = car.nodes.map(() => []);
    car.beams.forEach((b, k) => {
      const i = index.get(b.a)!, j = index.get(b.b)!;
      if (car.nodes[i].part !== car.nodes[j].part) return; // a broken hinge does not crumple the panel
      this.nodeBeams[i].push(k); this.nodeBeams[j].push(k);
      const d = [0, 1, 2].map(a => this.rest[j * 3 + a] - this.rest[i * 3 + a]);
      near[i].push({ node: j, beam: k, off: d }); near[j].push({ node: i, beam: k, off: d.map(v => -v) });
    });
    this.nearStart = new Uint32Array(n + 1);
    near.forEach((l, i) => { this.nearStart[i + 1] = this.nearStart[i] + l.length; });
    this.nearNode = Uint16Array.from(near.flat().map(e => e.node)); this.nearOff = Float32Array.from(near.flat().flatMap(e => e.off));
    this.nearBeam = Uint16Array.from(near.flat().map(e => e.beam));
    this.smooth = new Float32Array(n * 4); this.smooth2 = new Float32Array(n * 4);
    const byPart = new Map<string, number[]>();
    car.nodes.forEach((v, i) => byPart.set(v.part, [...(byPart.get(v.part) ?? []), i]));
    const known = bound.get(car) ?? bound.set(car, new Map()).get(car)!;
    this.meshes = body.map(m => this.bind(m, byPart.get(m.part) ?? [], known));
    this.reset();
    this.partBeams = new Map([...byPart.values()].map(l => [l, [...new Set(l.flatMap(i => this.nodeBeams[i]))]]));
  }

  /** A list in the compiled code's memory. */
  private list<T extends Float32Array | Uint32Array | Uint16Array | Uint8Array>(type: { new (b: ArrayBuffer, at: number, n: number): T; BYTES_PER_ELEMENT: number }, from: number | ArrayLike<number>): T {
    const n = typeof from === 'number' ? from : from.length, l = new type(this.native.memory.buffer, this.free, n);
    this.free = (this.free + n * type.BYTES_PER_ELEMENT + 15) & ~15;
    if (typeof from !== 'number') l.set(from);
    return l;
  }

  private bind(m: BodyMesh, nodes: number[], known: Map<BodyMesh, Bound>): SkinMesh {
    if (nodes.length <= FOLLOW) throw new Error(`Body file: part "${m.part}" has too few structure nodes`);
    const F = Float32Array, count = m.pos.length / 3, rest = this.list(F, m.pos), allIdx = this.list(Uint32Array, m.idx);
    const bindNode = this.list(Uint16Array, count * FOLLOW), bindWeight = this.list(F, count * FOLLOW);
    const old = known.get(m);
    if (old) { bindNode.set(old.node); bindWeight.set(old.weight); }
    else {
      const at = Float64Array.from(nodes.flatMap(i => [this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2]])), best = new Float64Array(FOLLOW + 1), who = new Int32Array(FOLLOW + 1), w = new Float64Array(FOLLOW);
      for (let v = 0; v < count; v++) {
        const x = rest[v * 3], y = rest[v * 3 + 1], z = rest[v * 3 + 2]; best.fill(Infinity);
        for (let q = 0, o = 0; q < nodes.length; q++, o += 3) { // the nearest ones, in order
          const dx = x - at[o], dy = y - at[o + 1], dz = z - at[o + 2], d = dx * dx + dy * dy + dz * dz; if (d >= best[FOLLOW]) continue;
          let k = FOLLOW; for (; k > 0 && best[k - 1] > d; k--) { best[k] = best[k - 1]; who[k] = who[k - 1]; }
          best[k] = d; who[k] = nodes[q];
        }
        const reach = Math.sqrt(best[FOLLOW]); // weights fade to zero here, so swapping one node for the next is seamless
        let sum = 0; for (let k = 0; k < FOLLOW; k++) sum += w[k] = (1 - Math.sqrt(best[k]) / reach) ** 2 / (best[k] + 0.003) + 1e-6;
        for (let k = 0; k < FOLLOW; k++) { bindNode[v * FOLLOW + k] = who[k]; bindWeight[v * FOLLOW + k] = w[k] / sum; }
      }
    }
    const twin = this.list(Uint32Array, old?.twin ?? count), wrinkle = this.list(F, old?.wrinkle ?? count * 3), sin = (v: number) => Math.asin(Math.sin(v)) / (Math.PI / 2), cos = (v: number) => sin(v + Math.PI / 2); // zigzags: sheet metal folds along creases
    if (!old) { const first = new Map<string, number>(); for (let v = 0; v < count; v++) { const k = `${m.pos[v * 3]},${m.pos[v * 3 + 1]},${m.pos[v * 3 + 2]}`; if (!first.has(k)) first.set(k, v); twin[v] = first.get(k)!; } }
    const restEdge = this.list(F, allIdx.length);
    for (let t = 0; t < allIdx.length; t++) restEdge[t] = dist(rest, allIdx[t], allIdx[t % 3 === 2 ? t - 2 : t + 1]);
    // Depends only on the rest position, so points that share a place crumple together and seams stay closed.
    if (!old) for (let v = 0; v < count * 3; v += 3) {
      const a = rest[v], b = rest[v + 1], c = rest[v + 2];
      wrinkle[v] = WRINKLE * sin(41 * b + 17 * c + 3 * sin(23 * a)) * cos(29 * c);
      wrinkle[v + 1] = WRINKLE * sin(37 * a + 19 * c + 2 * sin(27 * b)) * 0.8;
      wrinkle[v + 2] = WRINKLE * sin(43 * a + 2.5 * sin(21 * b)) * cos(31 * b);
    }
    if (!old) known.set(m, { node: bindNode.slice(), weight: bindWeight.slice(), twin: twin.slice(), wrinkle: wrinkle.slice() });
    return {
      nodes, matrix: Float32Array.from(IDENTITY), fresh: true, twin, wrinkle, leaf: m.leaf, tearAt: this.list(F, restEdge.map(l => Math.max(l * TEAR, l + TEAR_MIN) ** 2)), kind: m.kind, pane: m.pane, rest, pos: this.list(F, rest), normal: this.list(F, count * 3), idx: this.list(Uint32Array, allIdx),
      crush: this.list(F, count), split: this.list(Uint8Array, count), hidden: 0, pushed: 0, damage: 0, bindNode, bindWeight, allIdx, restEdge,
    };
  }

  /** The time of the picture being made, and whether it belongs to a replay: then windows break when they did, also when it is played again from an earlier moment. */
  clock = 0; replay = false;
  /** For each mesh: when that window cracked and when it broke. */
  private broke = new Float64Array(0);
  private upright = true;                // at the start the car may face any way, but in a replay it may also lie on its roof
  /** A window is broken by something other than its frame: a splinter or pressure. `level`: 1 cracked, 2 gone. */
  breakPane(i: number, level: 1 | 2, when: number) { for (let k = 0; k < level; k++) this.broke[i * 2 + k] = Math.min(this.broke[i * 2 + k], when); }
  /** Whether a window still has to be shown broken. */
  get due() { return this.swings() || this.meshes.some((m, i) => m.kind === 'glass' && m.damage < this.brokenAt(i)); }
  private brokenAt(i: number) { return this.clock >= this.broke[i * 2 + 1] ? 2 : this.clock >= this.broke[i * 2] ? 1 : 0; }
  /** How far each door stands open, 0 to 1, see doors.ts: wanted, and as the skin shows it. */
  doors: ArrayLike<number> = []; private shown: number[] = [];
  private swings(door?: number) { for (let d = 0; d < 2; d++) if ((door === undefined || d === door) && (this.doors[d] ?? 0) !== (this.shown[d] ?? 0) && this.meshes.some(m => m.leaf?.door === d)) return true; return false; }
  /** Another moment of the same run: the shape must be found anew, but the windows are remembered. */
  rewind() { this.reset(this.broke); this.upright = false; }
  /** Forget earlier damage and rotations, for a new run. `broke`: of a car that was shown before. */
  reset(broke = new Float64Array((this.meshes?.length ?? 0) * 2).fill(Infinity)) {
    this.broke = broke; this.upright = true;
    this.fresh = true; this.shaped.clear(); this.shown.length = 0;
    for (let i = 0; i < this.quat.length; i += 4) { this.quat[i] = this.quat[i + 1] = this.quat[i + 2] = 0; this.quat[i + 3] = 1; }
    this.meshes?.forEach((m, i) => { m.damage = m.kind === 'glass' ? this.brokenAt(i) : 0; });
  }

  /** Obstacles the skin must not poke into: the physics stops the nodes, but the skin sits a little outside them. */
  setObstacles(p: Preset, land?: Land, laid?: Laid) {
    this.solids = []; this.land = land; this.yard = !land && p.yard ? buildYard() : undefined; this.treesAt = [1e9, 0];
    if (land) p = { ...p, boxes: [...land.buildings, ...land.walls].map(b => ({ ...b, height: b.base + b.height })) };
    if (laid) p = { ...p, boxes: [...p.boxes, ...laid.blocks.map(b => ({ ...b, height: b.top }))], poles: [...p.poles, ...laid.posts], ramps: [...p.ramps ?? [], ...laid.slopes] };
    for (const b of p.boxes) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      this.solids.push({ x: b.x, y: b.y, reach: Math.hypot(b.halfX, b.halfY), apart: beside(b.x, b.y, c, s, -b.halfX, b.halfX, b.halfY), close: (px, py) => Math.abs(c * (px - b.x) + s * (py - b.y)) < b.halfX + NEAR && Math.abs(c * (py - b.y) - s * (px - b.x)) < b.halfY + NEAR, push: (q, i) => {
        const dx = q[i] - b.x, dy = q[i + 1] - b.y, x = c * dx + s * dy, y = -s * dx + c * dy;
        const px = b.halfX - Math.abs(x), py = b.halfY - Math.abs(y), pz = b.height - q[i + 2];
        if (px <= 0 || py <= 0 || pz <= 0 || q[i + 2] < (b.bottom ?? -1e9)) return;
        if (pz < px && pz < py) q[i + 2] += pz;
        else if (px < py) { const m = x > 0 ? px : -px; q[i] += c * m; q[i + 1] += s * m; }
        else { const m = y > 0 ? py : -py; q[i] -= s * m; q[i + 1] += c * m; }
      } });
    }
    for (const o of p.poles) this.addPole(o);
    for (const r of p.ramps ?? []) {
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
      this.solids.push({ x: r.x, y: r.y, reach: Math.hypot(r.length, r.halfWidth), apart: beside(r.x, r.y, c, s, 0, r.length, r.halfWidth), close: (px, py) => { const x = c * (px - r.x) + s * (py - r.y); return x > -NEAR && x < r.length + NEAR && Math.abs(c * (py - r.y) - s * (px - r.x)) < r.halfWidth + NEAR; }, push: (q, i) => {
        const dx = q[i] - r.x, dy = q[i + 1] - r.y, x = c * dx + s * dy, y = -s * dx + c * dy;
        const up = (r.z ?? 0) + x / r.length * r.height - q[i + 2], end = r.length - x, side = r.halfWidth - Math.abs(y);
        if (x <= 0 || end <= 0 || side <= 0 || up <= 0 || (r.drop && q[i + 2] < r.z! - r.drop)) return;
        if (up < end && up < side) q[i + 2] += up; // onto the slope, or out through the nearer wall
        else if (end < side) { q[i] += c * end; q[i + 1] += s * end; }
        else { const m = y > 0 ? side : -side; q[i] -= s * m; q[i + 1] += c * m; }
      } });
    }
    this.fixed = this.solids.length;
  }
  private addPole(o: { x: number; y: number; radius: number; bottom?: number; top?: number }) {
    this.solids.push({ x: o.x, y: o.y, reach: o.radius, apart: (r, m) => o.x + o.radius + m < r[0] || o.x - o.radius - m > r[2] || o.y + o.radius + m < r[1] || o.y - o.radius - m > r[3], close: (px, py) => Math.hypot(px - o.x, py - o.y) < o.radius + NEAR, push: (q, i, nodeX, nodeY) => {
      const dx = q[i] - o.x, dy = q[i + 1] - o.y;
      if (dx * dx + dy * dy >= o.radius * o.radius || (o.top !== undefined && (q[i + 2] > o.top || q[i + 2] < o.bottom!))) return;
      // Out on the side of the structure behind it, or a deep dent would show metal behind the pole.
      const nx = nodeX - o.x, ny = nodeY - o.y, l = Math.hypot(nx, ny) || 1, along = (dx * nx + dy * ny) / l, side = (dy * nx - dx * ny) / l;
      const move = Math.sqrt(o.radius * o.radius - side * side) - along;
      q[i] += nx / l * move; q[i + 1] += ny / l * move;
    } });
  }
  /** In the park: the trees around the car are what it could touch. */
  private findTrees(x: number, y: number) {
    if (!this.land || Math.hypot(x - this.treesAt[0], y - this.treesAt[1]) < 3) return;
    this.treesAt = [x, y]; this.solids.length = this.fixed;
    const here = placeIn(this.land, x, y), { trees } = here.land, dx = x - here.x, dy = y - here.y, cell = (v: number) => Math.min(TREE_SIDE - 1, Math.max(0, Math.floor((v + HALF) / TREE_CELL)));
    for (let j = cell(here.y - 11); j <= cell(here.y + 11); j++) for (let i = cell(here.x - 11); i <= cell(here.x + 11); i++) { const q = (j * TREE_SIDE + i) * 3; if (trees[q + 2] > 0) this.addPole({ x: trees[q] + dx, y: trees[q + 1] + dy, radius: trees[q + 2] }); }
  }

  /** `lazy`: parts that only moved, without changing shape, get a new `matrix` instead of new points. Saves most of the work. */
  update(nodes: Float32Array, beamStrain: Float32Array, lazy = false) {
    this.findTrees(nodes[0], nodes[1]);
    const r = this.around; r[0] = r[1] = Infinity; r[2] = r[3] = -Infinity;
    for (let i = 0; i < nodes.length; i += 3) { const x = nodes[i], y = nodes[i + 1]; if (x < r[0]) r[0] = x; if (x > r[2]) r[2] = x; if (y < r[1]) r[1] = y; if (y > r[3]) r[3] = y; }
    this.nearby = this.solids.filter(o => !o.apart(r, 1.5)); // a race track has hundreds of solids
    const moved = new Map<number[], boolean>();
    const glass = new Set<number[]>(); this.meshes.forEach((m, i) => { if (m.kind === 'glass' && (this.replay ? m.damage !== this.brokenAt(i) : m.damage < this.brokenAt(i))) glass.add(m.nodes); });
    for (const m of this.meshes) {
      if (!moved.has(m.nodes)) moved.set(m.nodes, lazy && !this.fresh && !glass.has(m.nodes) && !(m.leaf && this.swings(m.leaf.door)) && this.carry(m, nodes, beamStrain));
      m.fresh = !moved.get(m.nodes);
    }
    if (![...moved.values()].includes(false)) { this.skipped = true; return; }
    const catchUp = this.fresh || this.skipped; this.skipped = false;
    if (this.fresh) this.face(nodes);
    this.nodeBeams.forEach((list, i) => {
      let s = 0, held = 0;
      for (let k = 0; k < list.length; k++) { const b = list[k]; s += beamStrain[b] < 0 ? WRINKLE_FULL : Math.min(beamStrain[b], WRINKLE_FULL); if (beamStrain[b] >= 0) held++; }
      this.hold[i] = Math.min(1, Math.max(0.001, (held / list.length - 0.45) / 0.3));
      this.moves[i * 16 + 15] = s / list.length / WRINKLE_FULL;
    });
    // Each round only turns part of the way. After a start or a pause, finish the turn before the shape is kept.
    for (let i = catchUp ? 5 : 1; i > 0; i--) this.rotations(nodes, beamStrain);
    this.tops.clear();
    for (const [i, m] of this.meshes.entries()) if (m.fresh) { this.deform(m, nodes, i); m.matrix.set(IDENTITY); }
    for (const m of this.meshes) if (m.fresh && m.leaf) this.swing(m, nodes); for (const m of this.meshes) if (m.fresh && m.leaf) this.shown[m.leaf.door] = this.doors[m.leaf.door] ?? 0;
    if (lazy) for (const [part, still] of moved) if (!still) this.shaped.set(part, { nodes: nodes.slice(), broken: this.broken(part, beamStrain), turn: [0, 0, 0, 1] });
  }
  private broken(part: number[], beamStrain: Float32Array) { let n = 0; for (const b of this.partBeams.get(part)!) if (beamStrain[b] < 0) n++; return n; }

  /** If this mesh's part only moved since it was last built, work out how and return true. */
  private carry(m: SkinMesh, p: Float32Array, beamStrain: Float32Array): boolean {
    const was = this.shaped.get(m.nodes), list = m.nodes, n = list.length;
    if (!was || was.broken !== this.broken(list, beamStrain) || this.nearSolid(list, p)) return false;
    const q = was.nodes; let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
    for (const i of list) { const o = i * 3; ax += q[o]; ay += q[o + 1]; az += q[o + 2]; bx += p[o]; by += p[o + 1]; bz += p[o + 2]; }
    ax /= n; ay /= n; az /= n; bx /= n; by /= n; bz /= n;
    const c = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const i of list) {
      const o = i * 3, x = q[o] - ax, y = q[o + 1] - ay, z = q[o + 2] - az, u = p[o] - bx, v = p[o + 1] - by, w = p[o + 2] - bz;
      c[0] += u * x; c[1] += u * y; c[2] += u * z; c[3] += v * x; c[4] += v * y; c[5] += v * z; c[6] += w * x; c[7] += w * y; c[8] += w * z;
    }
    turnToward(was.turn, 0, c);
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = matrixOf(was.turn, 0);
    const tx = bx - r0 * ax - r1 * ay - r2 * az, ty = by - r3 * ax - r4 * ay - r5 * az, tz = bz - r6 * ax - r7 * ay - r8 * az;
    for (const i of list) {
      const o = i * 3, x = q[o], y = q[o + 1], z = q[o + 2];
      const dx = r0 * x + r1 * y + r2 * z + tx - p[o], dy = r3 * x + r4 * y + r5 * z + ty - p[o + 1], dz = r6 * x + r7 * y + r8 * z + tz - p[o + 2];
      if (dx * dx + dy * dy + dz * dz > STIFF * STIFF) return false;
    }
    for (const mesh of this.meshes) if (mesh.nodes === list) mesh.matrix.set([r0, r3, r6, 0, r1, r4, r7, 0, r2, r5, r8, 0, tx, ty, tz, 1]);
    return true;
  }
  /** Whether an obstacle might touch this part, so that its skin must be kept out of it point by point. */
  private nearSolid(list: number[], p: Float32Array) {
    const r = this.around; r[0] = r[1] = Infinity; r[2] = r[3] = -Infinity; let low = Infinity;
    for (const i of list) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; if (x < r[0]) r[0] = x; if (x > r[2]) r[2] = x; if (y < r[1]) r[1] = y; if (y > r[3]) r[3] = y; if (z < low) low = z; }
    if (this.yard && this.overYard(p, list[0]) && low < highest(this.yard, r) + 0.1 && list.some(i => { const g = yardAt(this.yard!, p[i * 3], p[i * 3 + 1], SPOT)[0]; return g > 0 && p[i * 3 + 2] < g + 0.1; })) return true; // a rock could stand up between its points
    const x = p[list[0] * 3], y = p[list[0] * 3 + 1];
    return this.nearby.some(o => !o.apart(r, NEAR) && Math.hypot(o.x - x, o.y - y) < o.reach + 9 && list.some(i => o.close(p[i * 3], p[i * 3 + 1])));
  }
  private overYard(p: Float32Array, node: number) {
    const { left, low, along, across, cell } = this.yard!, x = p[node * 3], y = p[node * 3 + 1];
    return x > left - 8 && y > low - 8 && x < left + along * cell + 8 && y < low + across * cell + 8;
  }

  /** Start from the way the car faces: the search below cannot find a half turn by itself. */
  private face(p: Float32Array) {
    let s = 0, c = 0;
    for (let i = 3; i < p.length; i += 3) {
      const x = this.rest[i] - this.rest[0], y = this.rest[i + 1] - this.rest[1], u = p[i] - p[0], v = p[i + 1] - p[1];
      s += x * v - y * u; c += x * u + y * v;
    }
    const half = Math.atan2(s, c) / 2;
    let best = [0, 0, Math.sin(half), Math.cos(half)];
    if (!this.upright) { // try it on its wheels, on either side and on its roof
      const n = p.length / 3, m = [0, 0, 0, 0, 0, 0], a = [0, 0, 0, 0, 0, 0, 0, 0, 0]; let most = -Infinity;
      for (let i = 0; i < p.length; i++) { m[i % 3] += p[i] / n; m[3 + i % 3] += this.rest[i] / n; }
      for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) a[r * 3 + q] += (p[i + r] - m[r]) * (this.rest[i + q] - m[3 + q]);
      for (let k = 0; k < 4; k++) {
        const s1 = Math.sin(k * Math.PI / 4), c1 = Math.cos(k * Math.PI / 4), q = [Math.cos(half) * s1, Math.sin(half) * s1, Math.sin(half) * c1, Math.cos(half) * c1];
        turnToward(q, 0, a); const fits = matrixOf(q, 0).reduce((sum, v, i) => sum + v * a[i], 0); if (fits > most) { most = fits; best = q; }
      }
    }
    for (let i = 0; i < this.quat.length; i += 4) this.quat.set(best, i);
    this.fresh = false;
  }

  /** Best rotation of each node's surroundings (Mueller et al. 2016), warm-started from the last frame. */
  private rotations(p: Float32Array, beamStrain: Float32Array) {
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], Q = this.quat, n = Q.length / 4, start = this.nearStart, node = this.nearNode, off = this.nearOff;
    for (let i = 0; i < n; i++) {
      let a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0, a8 = 0;
      const px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2];
      for (let e = start[i]; e < start[i + 1]; e++) {
        if (beamStrain[this.nearBeam[e]] < 0) continue;
        const j = node[e] * 3, dx = p[j] - px, dy = p[j + 1] - py, dz = p[j + 2] - pz, x = off[e * 3], y = off[e * 3 + 1], z = off[e * 3 + 2];
        a0 += dx * x; a1 += dx * y; a2 += dx * z; a3 += dy * x; a4 += dy * y; a5 += dy * z; a6 += dz * x; a7 += dz * y; a8 += dz * z;
      }
      A[0] = a0; A[1] = a1; A[2] = a2; A[3] = a3; A[4] = a4; A[5] = a5; A[6] = a6; A[7] = a7; A[8] = a8;
      turnToward(Q, i * 4, A);
    }
    // Crushed nodes can twist sharply against each other. Averaging with the neighbours keeps the skin in one piece.
    let from = Q;
    for (let pass = 0; pass < 2; pass++) {
      const out = pass ? this.smooth2 : this.smooth;
      for (let i = 0; i < n; i++) {
        const o = i * 4, x = from[o], y = from[o + 1], z = from[o + 2], w = from[o + 3], own = 4;
        let sx = x * own, sy = y * own, sz = z * own, sw = w * own;
        for (let e = start[i]; e < start[i + 1]; e++) {
          if (beamStrain[this.nearBeam[e]] < 0) { const q = node[e] * 3, u = p[q] - p[i * 3], v = p[q + 1] - p[i * 3 + 1], t = p[q + 2] - p[i * 3 + 2]; if (u * u + v * v + t * t > APART) continue; } // blown off, and turns in its own way
          const j = node[e] * 4, k = x * from[j] + y * from[j + 1] + z * from[j + 2] + w * from[j + 3] < 0 ? -1 : 1;
          sx += k * from[j]; sy += k * from[j + 1]; sz += k * from[j + 2]; sw += k * from[j + 3];
        }
        const k = 1 / (Math.sqrt(sx * sx + sy * sy + sz * sz + sw * sw) || 1);
        out[o] = sx * k; out[o + 1] = sy * k; out[o + 2] = sz * k; out[o + 3] = sw * k;
      }
      from = out;
    }
    const R = this.rot;
    for (let i = 0; i < n; i++) {
      const x = from[i * 4], y = from[i * 4 + 1], z = from[i * 4 + 2], w = from[i * 4 + 3], o = i * 9;
      R[o] = 1 - 2 * (y * y + z * z); R[o + 1] = 2 * (x * y - w * z); R[o + 2] = 2 * (x * z + w * y);
      R[o + 3] = 2 * (x * y + w * z); R[o + 4] = 1 - 2 * (x * x + z * z); R[o + 5] = 2 * (y * z - w * x);
      R[o + 6] = 2 * (x * z - w * y); R[o + 7] = 2 * (y * z + w * x); R[o + 8] = 1 - 2 * (x * x + y * y);
      const a = this.rest[i * 3], b = this.rest[i * 3 + 1], c = this.rest[i * 3 + 2], M = this.moves;
      for (let k = 0; k < 3; k++) {
        const r = R[o + k * 3], s = R[o + k * 3 + 1], t = R[o + k * 3 + 2], to = i * 16 + k;
        M[to] = r; M[to + 4] = s; M[to + 8] = t; M[to + 12] = p[i * 3 + k] - r * a - s * b - t * c;
      }
    }
  }

  /** Turns a leaf of a door on its way, as one stiff piece, dents and all. The structure below stays where it is: it only says where the door sits. */
  private swing(m: SkinMesh, p: Float32Array) {
    const open = this.doors[m.leaf!.door] ?? 0; if (!open) return; const { turn: [r0, r1, r2, r3, r4, r5, r6, r7, r8], from: [ax, ay, az], to: [bx, by, bz] } = this.seat(m.nodes, p), [c, s, u, v] = swung(m.leaf!, open), { pos, normal } = m;
    for (let o = 0; o < pos.length; o += 3) {
      const x = pos[o] - bx, y = pos[o + 1] - by, z = pos[o + 2] - bz, h = r0 * x + r3 * y + r6 * z + ax, k = r1 * x + r4 * y + r7 * z + ay, l = r2 * x + r5 * y + r8 * z, e = c * h - s * k + u - ax, f = s * h + c * k + v - ay; // as if the car stood level and whole, and back
      pos[o] = r0 * e + r1 * f + r2 * l + bx; pos[o + 1] = r3 * e + r4 * f + r5 * l + by; pos[o + 2] = r6 * e + r7 * f + r8 * l + bz;
      const nx = normal[o], ny = normal[o + 1], nz = normal[o + 2], a = r0 * nx + r3 * ny + r6 * nz, b = r1 * nx + r4 * ny + r7 * nz, w = r2 * nx + r5 * ny + r8 * nz, g = c * a - s * b, q = s * a + c * b;
      normal[o] = r0 * g + r1 * q + r2 * w; normal[o + 1] = r3 * g + r4 * q + r5 * w; normal[o + 2] = r6 * g + r7 * q + r8 * w;
    }
  }
  /** How a part sits now against the undamaged car: turned, by rows, and where its middle was and is. */
  seat(list: number[], p: Float32Array) {
    const from = [0, 0, 0], to = [0, 0, 0], n = list.length, a = [0, 0, 0, 0, 0, 0, 0, 0, 0], turn = Array.from(this.quat.subarray(list[0] * 4, list[0] * 4 + 4)); for (const i of list) for (let k = 0; k < 3; k++) { from[k] += this.rest[i * 3 + k] / n; to[k] += p[i * 3 + k] / n; }
    for (const i of list) for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) a[r * 3 + q] += (p[i * 3 + r] - to[r]) * (this.rest[i * 3 + q] - from[q]);
    turnToward(turn, 0, a); return { turn: matrixOf(turn, 0), from, to };
  }

  private deform(m: SkinMesh, p: Float32Array, at0: number) {
    const at = m.bindNode[0] * 3; // any node of this part: loose parts can lie far from the car
    const { pos, bindNode } = m, glass = m.kind === 'glass', count = pos.length / 3, corners = m.idx.length, ptr = (l: { byteOffset: number }) => l.byteOffset;
    this.native.place(count, ptr(m.rest), ptr(bindNode), ptr(m.bindWeight), ptr(this.moves), ptr(this.hold), ptr(m.wrinkle), glass ? 0 : 1, ptr(pos), ptr(m.crush), ptr(m.split));
    // Tears are judged on the car's own shape. Moving points out of an obstacle can stretch a triangle around its corner,
    // but such a triangle lies inside the solid obstacle, out of sight.
    m.hidden = this.native.tears(corners, ptr(pos), ptr(m.allIdx), ptr(m.tearAt), ptr(m.split), ptr(m.idx));
    m.pushed = 0;
    let near = this.nearby.filter(o => Math.hypot(o.x - p[at], o.y - p[at + 1]) < o.reach + 8); // the truck is over 6 m long
    const over = this.yard && this.overYard(p, m.nodes[0]) ? this.yard : undefined, r = this.around;
    if (near.length || over) {
      r[0] = r[1] = Infinity; r[2] = r[3] = -Infinity;
      for (let o = 0; o < pos.length; o += 3) { const x = pos[o], y = pos[o + 1]; if (x < r[0]) r[0] = x; if (x > r[2]) r[2] = x; if (y < r[1]) r[1] = y; if (y > r[3]) r[3] = y; }
      near = near.filter(o => !o.apart(r, SHOVED)); // along a race track there are dozens, and none of them touches
    }
    if (near.length) for (let o = 0; o < pos.length; o += 3) {
      const x = pos[o], y = pos[o + 1], z = pos[o + 2];
      for (let k = 0; k < near.length; k++) near[k].push(pos, o, p[bindNode[o / 3 * FOLLOW] * 3], p[bindNode[o / 3 * FOLLOW] * 3 + 1]);
      m.pushed = Math.max(m.pushed, Math.abs(pos[o] - x), Math.abs(pos[o + 1] - y), Math.abs(pos[o + 2] - z));
    }
    if (over) for (let o = 0, top = Math.min(14, highest(over, r, near.length ? Infinity : 0) + 0.01); o < pos.length; o += 3) if (pos[o + 2] < top) {
      let g = yardAt(over, pos[o], pos[o + 1], SPOT)[0]; if (!(g > 0 && pos[o + 2] < g + 0.01)) continue;
      const sx = SPOT[1], sy = SPOT[2], out = (g + 0.01 - pos[o + 2]) / (1 + sx * sx + sy * sy); // straight out of a steep stone, not up along it
      if (sx * sx + sy * sy > 0.5) { pos[o] -= sx * out; pos[o + 1] -= sy * out; pos[o + 2] += out; g = yardAt(over, pos[o], pos[o + 1], SPOT)[0]; }
      if (g > 0 && pos[o + 2] < g + 0.01) pos[o + 2] = g + 0.01;
    }
    if (this.land) { // nor below hilly ground
      const { land } = this, height = land.height, g = SPOT, find = land.city ? (x: number, y: number, z: number) => { g[0] = levelAt(land, x, y, z); } : (x: number, y: number) => { groundAt(height, x, y, g); }; let top = this.tops.get(m.nodes);
      if (top === undefined) { // the same for all skin of one part
        top = -Infinity; for (const i of m.nodes) { find(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); if (g[0] > top) top = g[0]; }
        this.tops.set(m.nodes, top += 0.15);
      }
      for (let o = 0; o < pos.length; o += 3) if (pos[o + 2] < top) { find(pos[o], pos[o + 1], pos[o + 2]); if (pos[o + 2] < g[0] + 0.01) pos[o + 2] = g[0] + 0.01; }
    }
    this.native.normals(count, corners, ptr(pos), ptr(m.idx), ptr(m.twin), ptr(this.sums), ptr(m.normal));
    if (glass) {
      const stretch = this.native.stretch(corners, ptr(pos), ptr(m.allIdx), ptr(m.restEdge));
      const now = this.replay ? this.brokenAt(at0) : Math.max(m.damage, this.brokenAt(at0), stretch > SHATTER || m.hidden ? 2 : stretch > CRACK ? 1 : 0); // glass never heals
      if (!this.replay) for (let k = m.damage; k < now; k++) this.broke[at0 * 2 + k] = Math.min(this.broke[at0 * 2 + k], this.clock);
      m.damage = now;
      if (m.damage === 2) m.idx.fill(0);
    }
  }
}
const SPOT = [0, 0, 0];
/** Of a turned rectangle: see `apart`. */
const beside = (x: number, y: number, c: number, s: number, from: number, to: number, half: number) => (r: ArrayLike<number>, m: number) => {
  const dx = (r[0] + r[2]) / 2 - x, dy = (r[1] + r[3]) / 2 - y, w = (r[2] - r[0]) / 2, h = (r[3] - r[1]) / 2;
  const u = c * dx + s * dy, v = c * dy - s * dx, reachU = Math.abs(c) * w + Math.abs(s) * h + m, reachV = Math.abs(s) * w + Math.abs(c) * h + m;
  return u + reachU < from || u - reachU > to || Math.abs(v) - reachV > half;
};
/** At least the highest ground of the yard within a rectangle, or `most` where looking would take longer than it saves. */
function highest(l: Yard, r: ArrayLike<number>, most = 0) {
  const cell = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v / l.cell)));
  const i0 = cell(r[0] - l.left, l.along), i1 = cell(r[2] - l.left + l.cell, l.along), j0 = cell(r[1] - l.low, l.across), j1 = cell(r[3] - l.low + l.cell, l.across);
  if (most || !((i1 - i0) * (j1 - j0) < 1500)) return Infinity;
  let top = 0; for (let j = j0; j <= j1; j++) for (let o = j * l.along + i0, end = o + i1 - i0; o <= end; o++) if (l.height[o] > top) top = l.height[o];
  return top;
}
function dist(p: Float32Array, i: number, j: number) {
  const x = p[i * 3] - p[j * 3], y = p[i * 3 + 1] - p[j * 3 + 1], z = p[i * 3 + 2] - p[j * 3 + 2];
  return Math.sqrt(x * x + y * y + z * z);
}
/** Turns the rotation at Q[o] (a quaternion) toward the one that best explains the movement summed up in `a` (Mueller et al. 2016). */
function turnToward(Q: Float32Array | number[], o: number, a: number[]) {
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a;
  let x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3];
  for (let it = 0; it < 100; it++) { // nearly always done after a few; nodes in a flat, folded piece need more, and without them the skin would lag behind a hit
    const r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y - w * z), r2 = 2 * (x * z + w * y);
    const r3 = 2 * (x * y + w * z), r4 = 1 - 2 * (x * x + z * z), r5 = 2 * (y * z - w * x);
    const r6 = 2 * (x * z - w * y), r7 = 2 * (y * z + w * x), r8 = 1 - 2 * (x * x + y * y);
    let cx = r3 * a6 - r6 * a3 + r4 * a7 - r7 * a4 + r5 * a8 - r8 * a5;
    let cy = r6 * a0 - r0 * a6 + r7 * a1 - r1 * a7 + r8 * a2 - r2 * a8;
    let cz = r0 * a3 - r3 * a0 + r1 * a4 - r4 * a1 + r2 * a5 - r5 * a2;
    const d = 1 / (Math.abs(r0 * a0 + r3 * a3 + r6 * a6 + r1 * a1 + r4 * a4 + r7 * a7 + r2 * a2 + r5 * a5 + r8 * a8) + 1e-9);
    cx *= d; cy *= d; cz *= d;
    const l = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (l < 1e-3) break;
    const half = Math.min(l, 1) / 2, h = Math.sin(half) / l, qx = cx * h, qy = cy * h, qz = cz * h, qw = Math.cos(half);
    const nx = qw * x + qx * w + qy * z - qz * y, ny = qw * y - qx * z + qy * w + qz * x;
    const nz = qw * z + qx * y - qy * x + qz * w, nw = qw * w - qx * x - qy * y - qz * z, k = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    x = nx * k; y = ny * k; z = nz * k; w = nw * k;
  }
  Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; Q[o + 3] = w;
}
function matrixOf(Q: ArrayLike<number>, o: number) {
  const x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3];
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}
