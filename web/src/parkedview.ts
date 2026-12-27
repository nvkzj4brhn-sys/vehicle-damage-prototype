// Draws the thousands of cars parked in the city. The nearest are handed to the traffic, which has the full bodies; the others are coarse copies, and far away boxes in the outline of the car. Which can be seen is only looked at again after the camera has moved some way.
import * as THREE from 'three';
import { groundAt, type Land } from './land.ts';
import { coarser, sendFirst, type Crowd } from './crowd.ts';
import { parkedKind, parkedPaint } from './cityways.ts';
import { Squares, type Eye } from './cityview.ts';
import { PACK, PAINTS } from './traffic.ts';

const NEAR = 60, MID = 130, FAR = 850, KINDS = 4;
interface Level { mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; count: number }

export class ParkedView {
  readonly group = new THREE.Group();
  /** Those near enough for their full shape, in the way of `Traffic.pack`. */
  near = new Float32Array(0);
  private all: Float32Array; private tints: Float32Array; private cells = new Squares<number[]>(50, () => []); private gone = new Set<number>(); private levels: Level[][]; private shade: THREE.InstancedMesh; private fresh = true; private told = '';

  constructor(land: Land, crowd: Crowd) {
    const at = land.city!.stalls, n = at.length / 4, M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), colors = PAINTS.map(c => new THREE.Color(c)), counts = Array(KINDS).fill(0);
    this.all = new Float32Array(n * 16); this.tints = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const [x, y, z, yaw] = at.subarray(k * 4, k * 4 + 4), e = 2, hx = (groundAt(land.height, x + e, y)[0] - groundAt(land.height, x - e, y)[0]) / (2 * e), hy = (groundAt(land.height, x, y + e)[0] - groundAt(land.height, x, y - e)[0]) / (2 * e);
      Z.set(-hx, -hy, 1).normalize(); X.set(Math.cos(yaw), Math.sin(yaw), 0); Y.crossVectors(Z, X).normalize(); X.crossVectors(Y, Z); M.makeBasis(X, Y, Z).setPosition(x, y, z).toArray(this.all, k * 16);
      const c = colors[parkedPaint(k, PAINTS.length)]; this.tints.set([c.r, c.g, c.b], k * 3); this.cells.at(x, y).push(k); counts[parkedKind(k)]++;
    }
    const shapes = crowd.shapes(), most = (i: number, k: number) => Math.min(counts[k], i ? 2600 : 420);
    this.levels = [0, 1].map(i => shapes.slice(0, KINDS).map((q, k) => { const g = q!, own = i ? outline(g) : coarser(g, 0.2), tint = new THREE.InstancedBufferAttribute(new Float32Array(most(i, k) * 3), 3).setUsage(THREE.DynamicDrawUsage); own.setAttribute('tint', tint); return { mesh: this.add(own, crowd.plain, most(i, k), 1), tint, count: 0 }; }));
    // A soft dark patch below each, so that they stand on the ground.
    const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d')!, d = g.createImageData(64, 32); for (let j = 0; j < 32; j++) for (let i = 0; i < 64; i++) { const u = Math.max(0, Math.abs(i - 31.5) / 32 - 0.72) / 0.28, v = Math.max(0, Math.abs(j - 15.5) / 16 - 0.55) / 0.45; d.data[(j * 64 + i) * 4 + 3] = 190 * Math.max(0, 1 - Math.hypot(u, v)) ** 1.3; } g.putImageData(d, 0, 0);
    this.shade = this.add(new THREE.PlaneGeometry(5.1, 2.35).translate(0, 0, 0.02), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }), 1400, 4.4);
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, n: number, order: number) { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); o.count = 1; o.frustumCulled = false; o.receiveShadow = true; o.renderOrder = order; this.group.add(o); return o; }

  /** `empty`: parked cars that have been hit; the traffic draws them itself. */
  update(e: Eye, empty: number[] | undefined) {
    const told = empty?.join() ?? ''; if (told !== this.told) { this.told = told; this.gone = new Set(empty); this.fresh = true; }
    if (!this.cells.due(e, this.fresh)) return; this.fresh = false;
    const near: number[] = [], { all, tints } = this; let dark = 0; for (const l of this.levels) for (const f of l) f.count = 0;
    this.cells.see(e, FAR, list => { for (const k of list) {
      if (this.gone.has(k)) continue; const o = k * 16, d = Math.hypot(all[o + 12] - e.x, all[o + 13] - e.y), kind = parkedKind(k), M = all.subarray(o, o + 16);
      if (d < 260 && dark < 1400) (this.shade.instanceMatrix.array as Float32Array).set(M, dark++ * 16); if (d < NEAR) { near.push(k); continue; } if (d > FAR) continue;
      let f = this.levels[+(d > MID)][kind]; if (f.count >= f.mesh.instanceMatrix.count) f = this.levels[1][kind]; if (f.count >= f.mesh.instanceMatrix.count) continue;
      (f.mesh.instanceMatrix.array as Float32Array).set(M, f.count * 16); (f.tint.array as Float32Array).set(tints.subarray(k * 3, k * 3 + 3), f.count * 3); f.count++;
    } });
    for (const l of this.levels) for (const f of l) { f.mesh.count = f.count; f.mesh.visible = f.count > 0; if (f.count) { sendFirst(f.mesh.instanceMatrix, f.count); sendFirst(f.tint, f.count); } } this.shade.count = dark; this.shade.visible = dark > 0; if (dark) sendFirst(this.shade.instanceMatrix, dark);
    this.near = new Float32Array(near.length * PACK); near.forEach((k, i) => { const o = k * 16, q = i * PACK; for (let a = 0; a < 3; a++) { this.near[q + a] = all[o + 12 + a]; this.near[q + 3 + a] = all[o + a]; this.near[q + 6 + a] = all[o + 8 + a]; } this.near[q + 9] = k % 6; this.near[q + 11] = -1; this.near[q + 14] = parkedPaint(k, PAINTS.length); this.near[q + 16] = parkedKind(k); });
  }
}

/** A few boxes in the outline of a car: painted below and on the roof, dark where its windows are. */
function outline(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const P = from.attributes.position, L = from.attributes.look, box = new THREE.Box3().setFromBufferAttribute(P as THREE.BufferAttribute), N = 10, step = (box.max.x - box.min.x) / N, top = Array(N).fill(0), glass = Array(N).fill(9), half = box.max.y - 0.1;
  for (let v = 0; v < P.count; v++) { const i = Math.min(N - 1, Math.floor((P.getX(v) - box.min.x) / step)), z = P.getZ(v); if (z > top[i]) top[i] = z; if (L.getW(v) === 0 && L.getX(v) < 0.02 && L.getZ(v) > L.getX(v) * 1.2 && z > 0.75) glass[i] = Math.min(glass[i], z); }
  const belt = Math.min(Math.max(...top) * 0.66, 1.25), pos: number[] = [], normal: number[] = [], look: number[] = [], idx: number[] = [], dark = new THREE.Color('#1a2126'), black = new THREE.Color('#1b1d1e');
  const face = (p: number[][], n: number[], c: THREE.Color | undefined) => { const k = pos.length / 3; for (const q of p) { pos.push(...q); normal.push(...n); look.push(...(c ? [c.r, c.g, c.b, 0] : [0.62, 0.62, 0.62, 1])); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const x = (i: number) => box.min.x + i * step, high = (i: number) => (i <= 0 ? top[0] : i >= N ? top[N - 1] : Math.max(top[i - 1], top[i]) * 0.5 + Math.min(top[i - 1], top[i]) * 0.5), low = 0.3, wide = (z: number) => half - Math.max(0, z - belt) * 0.32;
  for (let i = 0; i < N; i++) {
    const a = x(i), b = x(i + 1), p = high(i), q = high(i + 1), pb = Math.min(p, belt), qb = Math.min(q, belt), steep = Math.abs(p - q) > step * 0.35 && Math.max(p, q) > belt, l = Math.hypot(step, q - p);
    for (const s of [1, -1]) { const lower = [[a, s * half, low], [b, s * half, low], [b, s * half, qb], [a, s * half, pb]], upper = [[a, s * half, pb], [b, s * half, qb], [b, s * wide(q), q], [a, s * wide(p), p]]; if (s > 0) { lower.reverse(); upper.reverse(); } face(lower, [0, s, 0], undefined); if (p > belt || q > belt) face(upper, [0, s * 0.95, 0.3], dark); }
    face([[a, -wide(p), p], [b, -wide(q), q], [b, wide(q), q], [a, wide(p), p]], [-(q - p) / l, 0, step / l], steep ? dark : undefined);
  }
  face([[x(0), half, low], [x(0), -half, low], [x(0), -wide(top[0]), top[0]], [x(0), wide(top[0]), top[0]]], [-1, 0, 0], undefined); face([[x(N), -half, low], [x(N), half, low], [x(N), wide(top[N - 1]), top[N - 1]], [x(N), -wide(top[N - 1]), top[N - 1]]], [1, 0, 0], undefined);
  for (const w of [box.min.x + (box.max.x - box.min.x) * 0.2, box.min.x + (box.max.x - box.min.x) * 0.8]) for (const s of [1, -1]) { const e = 0.3, y = s * (half + 0.02), p = [[w - e, y, 0], [w + e, y, 0], [w + e, y, 0.56], [w - e, y, 0.56]]; if (s > 0) p.reverse(); face(p, [0, s, 0], black); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(look, 4)); g.setIndex(idx); return g;
}
