// The engine from the workshop as it sits in the car on the maps: the same picture as in the workshop, joined into a few pieces, moving with the engine block of the physics. And the lid over it, which can be opened.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarFile } from './sim.ts';
import type { EngineDesign } from './engine/design.ts';
import { buildEngine } from './engine/shape.ts';
import { FORMS } from './garage/forms.ts';

/** What covers the engine, and the line it turns around: the hood at its rear edge, a lid over an engine in the rear at its front one. Trucks and the bus have none. */
export function lidOf(vehicle: string): { part: string; x: number; way: number } | undefined {
  const F = FORMS[vehicle]; if (!F) return;
  return F.engine.x[0] > 0 ? { part: 'hood', x: F.hood[0], way: -1 } : { part: 'trunk', x: F.lid.range[1], way: 1 };
}
/** The eight points of the block as where it is and which way it faces: rest shape and now by the same rule, so that one over the other is its movement. */
function frame(at: (i: number, k: number) => number, corners: number[][], out: THREE.Matrix4) {
  const mean = (side: number, to: number) => { const v = new THREE.Vector3(); let n = 0; corners.forEach((c, i) => { if (to && c[side] !== to) return; v.x += at(i, 0); v.y += at(i, 1); v.z += at(i, 2); n++; }); return v.multiplyScalar(1 / n); };
  const x = mean(0, 1).sub(mean(0, -1)).normalize(), y = mean(1, 1).sub(mean(1, -1)), z = x.clone().cross(y).normalize(); y.copy(z).cross(x);
  return out.makeBasis(x, y, z).setPosition(mean(0, 0));
}
/** The engine block of a car: how it has moved since the car was new. */
export class Block {
  private nodes: number[]; private corners: number[][]; private back = new THREE.Matrix4(); private now = new THREE.Matrix4(); readonly moved = new THREE.Matrix4(); readonly mid: number[]; readonly low: number; readonly high: number; readonly wide: number;
  constructor(car: CarFile) {
    const block = car.nodes.map((n, i) => ({ n, i })).filter(o => o.n.part === 'engine'), of = (k: number) => block.map(o => o.n.pos[k]); this.mid = [0, 1, 2].map(k => of(k).reduce((a, b) => a + b, 0) / block.length); this.low = Math.min(...of(2)); this.high = Math.max(...of(2)); this.wide = Math.max(...of(1));
    this.nodes = block.map(o => o.i * 3); this.corners = block.map(o => o.n.pos.map((p, k) => (p > this.mid[k] ? 1 : -1))); frame((i, k) => block[i].n.pos[k], this.corners, this.back).invert();
  }
  update(pos: ArrayLike<number>) { frame((i, k) => pos[this.nodes[i] + k], this.corners, this.now); return this.moved.multiplyMatrices(this.now, this.back); }
}
export class EngineInCar {
  readonly group = new THREE.Group();
  /** `lid`: how high the lid is over it; an engine that stands higher is made to fit. */
  constructor(d: EngineDesign, block: Block, lid = Infinity) {
    const { mid, low, high, wide } = block;
    const e = buildEngine(d); e.cooling(false); e.turn(40); e.group.updateMatrixWorld(true); const unseen: THREE.Object3D[] = []; e.group.traverse(o => { if (!o.visible) unseen.push(o); }); for (const o of unseen) o.removeFromParent();
    const box = new THREE.Box3().setFromObject(e.group), top = lid - 0.012, heavy = wide > 0.3, z = low + (heavy ? (high - low) * 0.42 : 0.045), size = Math.min(1, Math.max(0.5, (top - z) / Math.max(0.05, box.max.z))), flat = size ** 0.45; // rather flatter than smaller
    const place = new THREE.Matrix4().makeTranslation(mid[0] - (box.min.x + box.max.x) / 2 * flat, mid[1], z).multiply(new THREE.Matrix4().makeScale(flat, flat, size));
    const piles = new Map<string, { m: THREE.Material; list: THREE.BufferGeometry[] }>();
    e.group.traverse(o => {
      const q = o as THREE.Mesh; if (!q.isMesh) return; const m = q.material as THREE.MeshStandardMaterial, g = (q.geometry.index ? q.geometry.toNonIndexed() : q.geometry.clone()).applyMatrix4(q.matrixWorld).applyMatrix4(place); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', ...(m.map || m.bumpMap ? ['uv'] : []), ...(m.vertexColors ? ['color'] : [])].includes(k)) g.deleteAttribute(k);
      if (q.matrixWorld.determinant() < 0) { const p = g.attributes.position; for (const a of Object.values(g.attributes)) for (let t = 0; t < p.count; t += 3) for (let k = 0; k < a.itemSize; k++) { const s = a.array[(t + 1) * a.itemSize + k]; (a.array as Float32Array)[(t + 1) * a.itemSize + k] = a.array[(t + 2) * a.itemSize + k]; (a.array as Float32Array)[(t + 2) * a.itemSize + k] = s; } }
      const key = m.uuid + Object.keys(g.attributes).sort().join(), pile = piles.get(key); if (pile) pile.list.push(g); else piles.set(key, { m, list: [g] });
    });
    for (const { m, list } of piles.values()) { const all = mergeGeometries(list)!; for (const g of list) g.dispose(); const q = new THREE.Mesh(all, m.clone()); q.receiveShadow = true; q.frustumCulled = false; this.group.add(q); }
    this.maps = [...new Set([...piles.values()].flatMap(p => { const m = p.m as THREE.MeshStandardMaterial; return m.map ? [m.map] : []; }))].map(t => { const c = t.clone(); c.needsUpdate = true; return [t, c] as const; }); for (const q of this.group.children as THREE.Mesh[]) { const m = q.material as THREE.MeshStandardMaterial, own = this.maps.find(([t]) => t === m.map); if (own) m.map = own[1]; }
    e.dispose(); this.group.matrixAutoUpdate = false;
  }
  private maps: (readonly [THREE.Texture, THREE.Texture])[];
  update(moved: THREE.Matrix4) { this.group.matrix.copy(moved); this.group.matrixWorldNeedsUpdate = true; }
  dispose() { this.group.removeFromParent(); for (const q of this.group.children as THREE.Mesh[]) { q.geometry.dispose(); (q.material as THREE.Material).dispose(); } for (const [, t] of this.maps) t.dispose(); }
}
/** The lid turned open by `angle`, seen from the car as it is: `moved` is how the engine bay has moved. */
export function opened(moved: THREE.Matrix4, x: number, z: number, angle: number) {
  return moved.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, z)).multiply(new THREE.Matrix4().makeRotationY(angle)).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z)).multiply(moved.clone().invert());
}
