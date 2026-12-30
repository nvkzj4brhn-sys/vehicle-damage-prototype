// How a crash bar looks: black steel tubes with rubber strips, bolted to the strong beam behind the front bumper, so that it goes wherever that beam goes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boltsOf } from './crashbar.ts';
import type { CarFile } from './sim.ts';

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3(), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
/** Where the beam is and how it lies: x ahead, y left, z up. `bolts` as `boltsOf` gives them. */
function basis(pos: ArrayLike<number>, bolts: number[], out = new THREE.Matrix4()) {
  X.set(0, 0, 0); Y.set(0, 0, 0); Z.set(0, 0, 0); O.set(0, 0, 0); const half = bolts.length / 2;
  bolts.forEach((n, i) => { const x = pos[n * 3], y = pos[n * 3 + 1], z = pos[n * 3 + 2], left = i < half ? -1 : 1, up = i % 2 ? 1 : -1; O.x += x; O.y += y; O.z += z; Y.x += left * x; Y.y += left * y; Y.z += left * z; Z.x += up * x; Z.y += up * y; Z.z += up * z; });
  O.multiplyScalar(1 / bolts.length); Y.normalize(); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); return out.makeBasis(X, Y, Z).setPosition(O);
}
/** The bar in the car's own axes, as built. `kind`: see BARS in crashbar.ts. */
function shapeOf(car: CarFile, kind: string) {
  const skin = car.nodes.filter(n => n.part === 'frontBumper').map(n => n.pos), bolts = boltsOf(car).map(i => car.nodes[i].pos), nose = Math.max(...skin.map(p => p[0])), low = Math.min(...skin.map(p => p[2])), high = Math.max(...skin.map(p => p[2])), wide = Math.max(...skin.map(p => p[1])), tall = high - low, deep = Math.max(...bolts.map(p => p[0])) - 0.02, ram = kind === 'ram';
  const outline = skin.filter(p => p[1] >= -0.01).sort((a, b) => a[1] - b[1]).filter((p, i, l) => !l.some(q => Math.abs(q[1] - p[1]) < 0.05 && q[0] > p[0] + 1e-6)), ahead = (y: number) => { const i = Math.max(1, outline.findIndex(p => p[1] >= y)), a = outline[i - 1], b = outline[i] ?? a; return a[0] + (b[0] - a[0]) * Math.min(1, Math.max(0, (y - a[1]) / Math.max(1e-3, b[1] - a[1]))); };
  const parts: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, gray: number) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); q.setAttribute('color', new THREE.Float32BufferAttribute(new Array(q.attributes.position.count * 3).fill(gray), 3)); parts.push(q); };
  const tube = (r: number, ...p: number[][]) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(...q)), false, 'catmullrom', 0.25), p.length * 5, r, 10), 0.035), box = (gray: number, x: number, y: number, z: number, at: number[]) => add(new THREE.BoxGeometry(x, y, z).translate(at[0], at[1], at[2]), gray);
  const x = nose + 0.075, y = wide * 0.33, foot = low + tall * 0.12, top = high + tall * (ram ? 0.62 : 0.42), r = ram ? 0.026 : 0.021;
  for (const s of [-1, 1]) {
    // An upright of flat steel with a rubber strip on it: this is what pushes.
    box(0.035, 0.05, 0.05, top - foot, [x - 0.01, s * y, (top + foot) / 2]); box(0.012, 0.03, 0.062, (top - foot) * 0.86, [x + 0.028, s * y, (top + foot) / 2 + 0.01]);
    tube(0.02, [x - 0.02, s * y, foot + 0.04], [deep, s * y, foot + tall * 0.35]); tube(0.02, [x - 0.02, s * y, low + tall * 0.75], [deep, s * y, low + tall * 0.75]);
    const out = wide * 0.84, back = (q: number) => Math.max(ahead(q), nose * (1 - Math.min(0.99, q / wide / 1.09) ** 5) ** 0.2) + 0.075; // the drawn body is rounder than its points
    if (ram) { for (const [a, b] of [[top - 0.03, high + tall * 0.3], [low + tall * 0.55, low + tall * 0.55]]) tube(0.021, [x - 0.01, s * y, a], [back(wide * 0.62), s * wide * 0.62, (a + b) / 2], [back(out) + 0.02, s * out, b]); tube(0.021, [back(out) + 0.02, s * out, high + tall * 0.3], [back(out) + 0.02, s * out, low + tall * 0.55]); }
  }
  for (const z of ram ? [top - 0.03, high + tall * 0.08, low + tall * 0.55, foot + 0.03] : [top - 0.03, low + tall * 0.62, foot + 0.03]) tube(r, [x - 0.005, -y, z], [x + 0.01, 0, z], [x - 0.005, y, z]);
  return mergeGeometries(parts)!;
}
const shapes = new WeakMap<CarFile, Map<string, { shape: THREE.BufferGeometry; back: THREE.Matrix4; bolts: number[] }>>();
function barOf(car: CarFile, kind: string) {
  let all = shapes.get(car); if (!all) shapes.set(car, all = new Map()); let it = all.get(kind);
  if (!it) { const bolts = boltsOf(car); all.set(kind, it = { shape: shapeOf(car, kind), bolts, back: basis(car.nodes.flatMap(n => n.pos), bolts).invert() }); } return it;
}
/** On one car that is drawn node by node. Nothing for a vehicle without such a beam. */
export class CrashBar {
  readonly mesh: THREE.Mesh; private it: ReturnType<typeof barOf>;
  private constructor(car: CarFile, kind: string) { this.it = barOf(car, kind); const m = this.mesh = new THREE.Mesh(this.it.shape, material); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; }
  static on(car: CarFile, kind?: string) { return kind && kind !== 'stock' && boltsOf(car).length >= 4 && car.nodes.some(n => n.part === 'frontBumper') ? new CrashBar(car, kind) : undefined; }
  update(pos: Float32Array) { basis(pos, this.it.bolts, this.mesh.matrix).multiply(this.it.back); this.mesh.matrixWorldNeedsUpdate = true; }
}
const MOST = 20;
/** On all police cars of the traffic at once. */
export class CrashBars {
  readonly mesh: THREE.InstancedMesh; private it: ReturnType<typeof barOf>; private still: THREE.Matrix4;
  /** `settled`: node places of an undamaged car on level ground. */
  constructor(car: CarFile, settled: Float32Array) {
    this.it = barOf(car, 'push'); this.still = basis(settled, this.it.bolts).multiply(this.it.back); const m = this.mesh = new THREE.InstancedMesh(this.it.shape, material, MOST); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.castShadow = true; m.frustumCulled = false;
  }
  set(cars: Iterable<{ p: Float32Array; slot: number }>, real: (Float32Array | undefined)[]) {
    const M = new THREE.Matrix4(); let k = 0; for (const { p, slot } of cars) {
      if (k >= MOST) break; const r = slot >= 0 ? real[slot] : undefined;
      if (r) basis(r, this.it.bolts, M).multiply(this.it.back); else { X.set(p[3], p[4], p[5]).normalize(); Z.set(p[6], p[7], p[8]); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z).setPosition(p[0], p[1], p[2]).multiply(this.still); }
      this.mesh.setMatrixAt(k++, M);
    } this.mesh.count = k; this.mesh.visible = k > 0; if (k) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
