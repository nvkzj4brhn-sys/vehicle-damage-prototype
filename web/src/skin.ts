// Makes the visible body follow the beam structure. No graphics here, so it can be tested on its own.
//
// Every structure node carries a rotation, estimated from how its neighbours have moved. Each skin point follows its
// nearest nodes of the same part, blended smoothly, so nearby points always move alike: no cracks and no spikes.
import type { Preset } from './presets.ts';
import type { CarFile } from './sim.ts';

export interface BodyMesh { kind: string; part: string; pane: string; pos: number[]; idx: number[]; uv?: number[] }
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
  bindNode: Uint16Array; bindWeight: Float32Array; bindOffset: Float32Array;
  allIdx: Uint32Array; restEdge: Float32Array;
  split: Uint8Array;       // 1 where the structure under a point has come apart
  tearAt: Float32Array;    // squared edge length at which each triangle edge tears
  crush: Float32Array;     // 0 = smooth, 1 = fully crumpled, per point: drawn with sharp folds
  wrinkle: Float32Array;   // fixed crumple direction per point
}

export const FOLLOW = 6;                        // nodes per skin point
const SPLIT = 0.22;                      // beside broken structure, a point is cut off once its nodes disagree this much about its place, metres
const TEAR = 2.2, TEAR_MIN = 0.15;       // a triangle edge this many times longer, and this much longer, is torn
const STIFF = 0.0015;                    // a part whose nodes all kept their places within this, metres, is moved as one solid piece
const CRACK = 0.012, SHATTER = 0.05;     // average edge stretch of a window
const FOLD_FROM = 0.1, WRINKLE = 0.085, WRINKLE_FULL = 0.4;

const NEAR = 0.2; // the skin lies at most this far outside its nodes
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export class Skin {
  readonly meshes: SkinMesh[];
  private rest: Float32Array;            // node rest positions
  private quat: Float32Array;            // node rotations, kept between frames as the starting guess
  private shift: Float32Array;           // where each node's rotation puts the origin
  private rot: Float32Array;             // the same as 3x3 matrices
  private nearStart: Uint32Array;        // neighbours of node i are entries nearStart[i] .. nearStart[i + 1]
  private nearNode: Uint16Array;
  private nearOff: Float32Array;
  private nearBeam: Uint16Array;
  readonly hold: Float32Array;           // 1 = firmly part of its panel, 0 = a scrap torn off it, which the skin ignores
  private fresh = true;
  private skipped = false;               // the last update rebuilt nothing
  private shaped = new Map<number[], { nodes: Float32Array; broken: number; turn: number[] }>(); // per part, the structure its meshes were last built from
  private smooth: Float32Array;
  private smooth2: Float32Array;
  private nodeBeams: number[][];
  private partBeams: Map<number[], number[]>;
  private strain: Float32Array;
  private solids: { x: number; y: number; reach: number; close: (x: number, y: number) => boolean; push: (p: Float32Array, i: number, nodeX: number, nodeY: number) => void }[] = [];

  constructor(car: CarFile, body: BodyMesh[]) {
    const n = car.nodes.length, index = new Map(car.nodes.map((v, i) => [v.id, i]));
    this.rest = Float32Array.from(car.nodes.flatMap(v => v.pos));
    this.quat = new Float32Array(n * 4); this.rot = new Float32Array(n * 9); this.shift = new Float32Array(n * 3); this.strain = new Float32Array(n);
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
    this.nearBeam = Uint16Array.from(near.flat().map(e => e.beam)); this.hold = new Float32Array(n).fill(1);
    this.smooth = new Float32Array(n * 4); this.smooth2 = new Float32Array(n * 4);
    const byPart = new Map<string, number[]>();
    car.nodes.forEach((v, i) => byPart.set(v.part, [...(byPart.get(v.part) ?? []), i]));
    this.meshes = body.map(m => this.bind(m, byPart.get(m.part) ?? []));
    this.partBeams = new Map([...byPart.values()].map(l => [l, [...new Set(l.flatMap(i => this.nodeBeams[i]))]]));
  }

  private bind(m: BodyMesh, nodes: number[]): SkinMesh {
    if (nodes.length <= FOLLOW) throw new Error(`Body file: part "${m.part}" has too few structure nodes`);
    const count = m.pos.length / 3, rest = Float32Array.from(m.pos), allIdx = Uint32Array.from(m.idx);
    const bindNode = new Uint16Array(count * FOLLOW), bindWeight = new Float32Array(count * FOLLOW), bindOffset = new Float32Array(count * FOLLOW * 3);
    for (let v = 0; v < count; v++) {
      const near = nodes.map(i => ({ i, d: Math.hypot(rest[v * 3] - this.rest[i * 3], rest[v * 3 + 1] - this.rest[i * 3 + 1], rest[v * 3 + 2] - this.rest[i * 3 + 2]) }))
        .sort((a, b) => a.d - b.d);
      const reach = near[FOLLOW].d; // weights fade to zero here, so swapping one node for the next is seamless
      let sum = 0;
      const w = near.slice(0, FOLLOW).map(({ d }) => { const k = (1 - d / reach) ** 2 / (d * d + 0.003) + 1e-6; sum += k; return k; });
      for (let k = 0; k < FOLLOW; k++) {
        const s = v * FOLLOW + k, i = near[k].i;
        bindNode[s] = i; bindWeight[s] = w[k] / sum;
        for (let a = 0; a < 3; a++) bindOffset[s * 3 + a] = rest[v * 3 + a] - this.rest[i * 3 + a];
      }
    }
    const first = new Map<string, number>(), twin = Uint32Array.from({ length: count }, (_, v) => { const k = m.pos.slice(v * 3, v * 3 + 3).join(); if (!first.has(k)) first.set(k, v); return first.get(k)!; });
    const restEdge = new Float32Array(allIdx.length);
    for (let t = 0; t < allIdx.length; t++) restEdge[t] = dist(rest, allIdx[t], allIdx[t % 3 === 2 ? t - 2 : t + 1]);
    // Depends only on the rest position, so points that share a place crumple together and seams stay closed.
    const wrinkle = new Float32Array(count * 3), sin = (v: number) => Math.asin(Math.sin(v)) / (Math.PI / 2), cos = (v: number) => sin(v + Math.PI / 2); // zigzags: sheet metal folds along creases
    for (let v = 0; v < count * 3; v += 3) {
      const a = rest[v], b = rest[v + 1], c = rest[v + 2];
      wrinkle[v] = WRINKLE * sin(41 * b + 17 * c + 3 * sin(23 * a)) * cos(29 * c);
      wrinkle[v + 1] = WRINKLE * sin(37 * a + 19 * c + 2 * sin(27 * b)) * 0.8;
      wrinkle[v + 2] = WRINKLE * sin(43 * a + 2.5 * sin(21 * b)) * cos(31 * b);
    }
    return {
      nodes, matrix: Float32Array.from(IDENTITY), fresh: true, twin, wrinkle, tearAt: restEdge.map(l => Math.max(l * TEAR, l + TEAR_MIN) ** 2), kind: m.kind, pane: m.pane, rest, pos: rest.slice(), normal: new Float32Array(count * 3), idx: allIdx.slice(),
      crush: new Float32Array(count), split: new Uint8Array(count), hidden: 0, pushed: 0, damage: 0, bindNode, bindWeight, bindOffset, allIdx, restEdge,
    };
  }

  /** Forget earlier damage and rotations, for a new run. */
  reset() {
    this.fresh = true; this.shaped.clear();
    for (let i = 0; i < this.quat.length; i += 4) { this.quat[i] = this.quat[i + 1] = this.quat[i + 2] = 0; this.quat[i + 3] = 1; }
    for (const m of this.meshes ?? []) m.damage = 0;
  }

  /** Obstacles the skin must not poke into: the physics stops the nodes, but the skin sits a little outside them. */
  setObstacles(p: Preset) {
    this.solids = [];
    for (const b of p.boxes) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      this.solids.push({ x: b.x, y: b.y, reach: Math.hypot(b.halfX, b.halfY), close: (px, py) => Math.abs(c * (px - b.x) + s * (py - b.y)) < b.halfX + NEAR && Math.abs(c * (py - b.y) - s * (px - b.x)) < b.halfY + NEAR, push: (q, i) => {
        const dx = q[i] - b.x, dy = q[i + 1] - b.y, x = c * dx + s * dy, y = -s * dx + c * dy;
        const px = b.halfX - Math.abs(x), py = b.halfY - Math.abs(y), pz = b.height - q[i + 2];
        if (px <= 0 || py <= 0 || pz <= 0) return;
        if (pz < px && pz < py) q[i + 2] += pz;
        else if (px < py) { const m = x > 0 ? px : -px; q[i] += c * m; q[i + 1] += s * m; }
        else { const m = y > 0 ? py : -py; q[i] -= s * m; q[i + 1] += c * m; }
      } });
    }
    for (const o of p.poles) this.solids.push({ x: o.x, y: o.y, reach: o.radius, close: (px, py) => Math.hypot(px - o.x, py - o.y) < o.radius + NEAR, push: (q, i, nodeX, nodeY) => {
      const dx = q[i] - o.x, dy = q[i + 1] - o.y;
      if (dx * dx + dy * dy >= o.radius * o.radius) return;
      // Out on the side of the structure behind it, or a deep dent would show metal behind the pole.
      const nx = nodeX - o.x, ny = nodeY - o.y, l = Math.hypot(nx, ny) || 1, along = (dx * nx + dy * ny) / l, side = (dy * nx - dx * ny) / l;
      const move = Math.sqrt(o.radius * o.radius - side * side) - along;
      q[i] += nx / l * move; q[i + 1] += ny / l * move;
    } });
    for (const r of p.ramps ?? []) {
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
      this.solids.push({ x: r.x, y: r.y, reach: Math.hypot(r.length, r.halfWidth), close: (px, py) => { const x = c * (px - r.x) + s * (py - r.y); return x > -NEAR && x < r.length + NEAR && Math.abs(c * (py - r.y) - s * (px - r.x)) < r.halfWidth + NEAR; }, push: (q, i) => {
        const dx = q[i] - r.x, dy = q[i + 1] - r.y, x = c * dx + s * dy, y = -s * dx + c * dy;
        if (x > 0 && x < r.length && Math.abs(y) < r.halfWidth) q[i + 2] = Math.max(q[i + 2], x / r.length * r.height);
      } });
    }
  }

  /** `lazy`: parts that only moved, without changing shape, get a new `matrix` instead of new points. Saves most of the work. */
  update(nodes: Float32Array, beamStrain: Float32Array, lazy = false) {
    const moved = new Map<number[], boolean>();
    for (const m of this.meshes) {
      if (!moved.has(m.nodes)) moved.set(m.nodes, lazy && !this.fresh && this.carry(m, nodes, beamStrain));
      m.fresh = !moved.get(m.nodes);
    }
    if (![...moved.values()].includes(false)) { this.skipped = true; return; }
    const catchUp = this.fresh || this.skipped; this.skipped = false;
    if (this.fresh) this.face(nodes);
    this.nodeBeams.forEach((list, i) => {
      let s = 0, held = 0;
      for (const b of list) { s += beamStrain[b] < 0 ? WRINKLE_FULL : Math.min(beamStrain[b], WRINKLE_FULL); if (beamStrain[b] >= 0) held++; }
      this.hold[i] = Math.min(1, Math.max(0.001, (held / list.length - 0.45) / 0.3));
      this.strain[i] = s / list.length / WRINKLE_FULL;
    });
    // Each round only turns part of the way. After a start or a pause, finish the turn before the shape is kept.
    for (let i = catchUp ? 5 : 1; i > 0; i--) this.rotations(nodes, beamStrain);
    for (const m of this.meshes) if (m.fresh) { this.deform(m, nodes); m.matrix.set(IDENTITY); }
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
    return this.solids.some(o => list.some(i => o.close(p[i * 3], p[i * 3 + 1])));
  }

  /** Start from the way the car faces: the search below cannot find a half turn by itself. */
  private face(p: Float32Array) {
    let s = 0, c = 0;
    for (let i = 3; i < p.length; i += 3) {
      const x = this.rest[i] - this.rest[0], y = this.rest[i + 1] - this.rest[1], u = p[i] - p[0], v = p[i + 1] - p[1];
      s += x * v - y * u; c += x * u + y * v;
    }
    const half = Math.atan2(s, c) / 2;
    for (let i = 0; i < this.quat.length; i += 4) { this.quat[i + 2] = Math.sin(half); this.quat[i + 3] = Math.cos(half); }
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
      const a = this.rest[i * 3], b = this.rest[i * 3 + 1], c = this.rest[i * 3 + 2];
      for (let k = 0; k < 3; k++) this.shift[i * 3 + k] = p[i * 3 + k] - R[o + k * 3] * a - R[o + k * 3 + 1] * b - R[o + k * 3 + 2] * c;
    }
  }

  private deform(m: SkinMesh, p: Float32Array) {
    const whole = m.nodes.every(i => this.hold[i] === 1), T = this.shift, rest = m.rest; // nothing torn: the short way, with the same result
    const at = m.bindNode[0] * 3; // any node of this part: loose parts can lie far from the car
    const near = this.solids.filter(o => Math.hypot(o.x - p[at], o.y - p[at + 1]) < o.reach + 6); // the car is under 5 m long
    const { pos, wrinkle, bindNode, bindWeight, bindOffset } = m, R = this.rot, strain = this.strain, hold = this.hold, glass = m.kind === 'glass', count = pos.length / 3;
    for (let v = 0; v < count; v++) {
      let x = 0, y = 0, z = 0, crushed = 0, sum = 0, spread = 0;
      if (whole) {
        const a = rest[v * 3], b = rest[v * 3 + 1], c = rest[v * 3 + 2];
        for (let s = v * FOLLOW, e = s + FOLLOW; s < e; s++) {
          const i = bindNode[s], w = bindWeight[s], o = i * 9, t = i * 3;
          x += w * (R[o] * a + R[o + 1] * b + R[o + 2] * c + T[t]);
          y += w * (R[o + 3] * a + R[o + 4] * b + R[o + 5] * c + T[t + 1]);
          z += w * (R[o + 6] * a + R[o + 7] * b + R[o + 8] * c + T[t + 2]);
          crushed += w * strain[i];
        }
        sum = 1;
      } else for (let s = v * FOLLOW, e = s + FOLLOW; s < e; s++) {
        const i = bindNode[s], w = bindWeight[s] * hold[i], a = bindOffset[s * 3], b = bindOffset[s * 3 + 1], c = bindOffset[s * 3 + 2], o = i * 9;
        const px = p[i * 3] + R[o] * a + R[o + 1] * b + R[o + 2] * c, py = p[i * 3 + 1] + R[o + 3] * a + R[o + 4] * b + R[o + 5] * c;
        const pz = p[i * 3 + 2] + R[o + 6] * a + R[o + 7] * b + R[o + 8] * c;
        x += w * px; y += w * py; z += w * pz; spread += w * (px * px + py * py + pz * pz);
        crushed += w * strain[i]; sum += w;
      }
      x /= sum; y /= sum; z /= sum; crushed /= sum;
      m.split[v] = sum < 0.999 && spread / sum - x * x - y * y - z * z > SPLIT * SPLIT ? 1 : 0;
      const fold = glass ? 0 : Math.min(Math.max(crushed - FOLD_FROM, 0), 0.6); // light dents stay smooth
      m.crush[v] = fold / 0.6;
      if (fold > 0) { // crumple detail finer than the structure can carry
        const k = fold;
        x += k * wrinkle[v * 3]; y += k * wrinkle[v * 3 + 1]; z += k * wrinkle[v * 3 + 2];
      }
      const o = v * 3;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = Math.max(z, 0.01);
    }
    // Tears are judged on the car's own shape. Moving points out of an obstacle can stretch a triangle around its corner,
    // but such a triangle lies inside the solid obstacle, out of sight.
    this.tears(m);
    m.pushed = 0;
    if (near.length) for (let o = 0; o < pos.length; o += 3) {
      const x = pos[o], y = pos[o + 1], z = pos[o + 2];
      for (let k = 0; k < near.length; k++) near[k].push(pos, o, p[bindNode[o / 3 * FOLLOW] * 3], p[bindNode[o / 3 * FOLLOW] * 3 + 1]);
      m.pushed = Math.max(m.pushed, Math.abs(pos[o] - x), Math.abs(pos[o + 1] - y), Math.abs(pos[o + 2] - z));
    }
    this.normals(m);
  }

  private tears(m: SkinMesh) {
    const { pos, allIdx, idx, tearAt, split } = m;
    m.hidden = 0;
    for (let t = 0; t < allIdx.length; t += 3) {
      const i = allIdx[t], j = allIdx[t + 1], k = allIdx[t + 2], a = i * 3, b = j * 3, c = k * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], wx = vx - ux, wy = vy - uy, wz = vz - uz;
      const torn = split[i] || split[j] || split[k] || ux * ux + uy * uy + uz * uz > tearAt[t] || wx * wx + wy * wy + wz * wz > tearAt[t + 1] || vx * vx + vy * vy + vz * vz > tearAt[t + 2];
      if (torn) m.hidden++;
      idx[t] = i; idx[t + 1] = torn ? i : j; idx[t + 2] = torn ? i : k;
    }
  }

  private normals(m: SkinMesh) {
    const { pos, normal, allIdx, idx, restEdge, twin } = m;
    normal.fill(0);
    for (let t = 0; t < idx.length; t += 3) {
      if (idx[t] === idx[t + 1]) continue;
      const a = twin[idx[t]] * 3, b = twin[idx[t + 1]] * 3, c = twin[idx[t + 2]] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      normal[a] += nx; normal[a + 1] += ny; normal[a + 2] += nz;
      normal[b] += nx; normal[b + 1] += ny; normal[b + 2] += nz;
      normal[c] += nx; normal[c + 1] += ny; normal[c + 2] += nz;
    }
    for (let o = 0; o < normal.length; o += 3) {
      const l = Math.sqrt(normal[o] ** 2 + normal[o + 1] ** 2 + normal[o + 2] ** 2) || 1;
      normal[o] /= l; normal[o + 1] /= l; normal[o + 2] /= l;
    }
    for (let v = 0; v < twin.length; v++) if (twin[v] !== v) for (let a = 0; a < 3; a++) normal[v * 3 + a] = normal[twin[v] * 3 + a];
    if (m.kind === 'glass') {
      let stretch = 0;
      for (let t = 0; t < allIdx.length; t++)
        stretch += Math.abs(dist(pos, allIdx[t], allIdx[t % 3 === 2 ? t - 2 : t + 1]) - restEdge[t]) / (restEdge[t] + 0.01) / allIdx.length;
      m.damage = Math.max(m.damage, stretch > SHATTER || m.hidden ? 2 : stretch > CRACK ? 1 : 0); // glass never heals
      if (m.damage === 2) idx.fill(0);
    }
  }
}
function dist(p: Float32Array, i: number, j: number) {
  const x = p[i * 3] - p[j * 3], y = p[i * 3 + 1] - p[j * 3 + 1], z = p[i * 3 + 2] - p[j * 3 + 2];
  return Math.sqrt(x * x + y * y + z * z);
}
/** Turns the rotation at Q[o] (a quaternion) toward the one that best explains the movement summed up in `a` (Mueller et al. 2016). */
function turnToward(Q: Float32Array | number[], o: number, a: number[]) {
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a;
  let x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3];
  for (let it = 0; it < 8; it++) {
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
