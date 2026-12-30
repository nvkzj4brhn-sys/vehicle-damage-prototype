// The engine from the workshop as it sits in the car on the maps: the same picture as in the workshop, joined into a few pieces, moving with the engine block of the physics. And the lid over it, which can be opened.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarFile } from './sim.ts';
import type { EngineDesign } from './engine/design.ts';
import { buildEngine } from './engine/shape.ts';
import { FORMS, formOf } from './garage/forms.ts';
import type { BodyMesh } from './skin.ts';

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
/** The bay of an engine: from the wall of the cabin (`back`) to the radiator (`front`), how far to each side, and how high the lid or the body is over each place. */
export interface Room { front: number; back: number; side: number; lid(x: number, y: number): number }
const GAP = 0.018, CELL = 0.02, rooms = new Map<string, Room | undefined>();
/** `body`: the shape of the car. Trucks and the bus have room enough. */
export function roomOf(vehicle: string, body: BodyMesh[]): Room | undefined {
  if (rooms.has(vehicle)) return rooms.get(vehicle); const F = FORMS[vehicle]; if (!F) { rooms.set(vehicle, undefined); return; }
  const ahead = F.engine.x[0] > 0, [from, to] = ahead ? [formOf(vehicle).base.front - 0.012, F.engine.x[1] + 0.028] : [0.1 - F.halfLength, F.engine.x[1] + 0.1], over = F.engine.z[1] - 0.02, x0 = from - 0.1, n = Math.ceil((to + 0.1 - x0) / CELL) + 1, m = Math.ceil(1.6 / CELL) + 1, field = new Float32Array(n * m).fill(1e3);
  for (const { kind, pos, idx } of body) if (kind === 'paint' || kind === 'trim') for (let t = 0; t < idx.length; t += 3) { // the lowest metal over each place
    const [a, b, c] = [0, 1, 2].map(k => idx[t + k] * 3), xs = [pos[a], pos[b], pos[c]]; if (Math.max(...xs) < x0 || Math.min(...xs) > to + 0.1) continue; const long = Math.max(Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1]), Math.hypot(pos[b] - pos[c], pos[b + 1] - pos[c + 1]), Math.hypot(pos[a] - pos[c], pos[a + 1] - pos[c + 1])), k = Math.ceil(long / CELL * 1.6) + 1;
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, v = j / k, w = 1 - u - v, z = pos[a + 2] * w + pos[b + 2] * u + pos[c + 2] * v; if (z < over) continue; const p = Math.round((pos[a] * w + pos[b] * u + pos[c] * v - x0) / CELL), q = Math.round((pos[a + 1] * w + pos[b + 1] * u + pos[c + 1] * v + 0.8) / CELL); if (p >= 0 && p < n && q >= 0 && q < m && z < field[p * m + q]) field[p * m + q] = z; }
  }
  const at = (p: number, q: number) => (p < 0 || q < 0 || p >= n || q >= m ? 1e3 : field[p * m + q]), lid = (x: number, y: number) => { const p = Math.floor((x - x0) / CELL), q = Math.floor((y + 0.8) / CELL); return Math.min(at(p, q), at(p + 1, q), at(p, q + 1), at(p + 1, q + 1)); }, room = { front: to, back: from, side: ahead ? 0.465 + (formOf(vehicle).wider ?? 0) : 0.5, lid }; rooms.set(vehicle, room); return room;
}
/** Where an engine sits in a car, and how large it is drawn there. `group`: the engine as the workshop makes it, with its radiator left out and nothing taken apart. */
export function seat(group: THREE.Group, block: Block, room?: Room): THREE.Matrix4 {
  const { mid, low, high, wide } = block, box = new THREE.Box3().setFromObject(group), heavy = wide > 0.3, z = low + (heavy ? (high - low) * 0.42 : 0.045), core = room ? new THREE.Box3().setFromObject(group.children[0]) : box; core.expandByPoint(new THREE.Vector3(box.max.x, 0, 0));
  // Its front goes right behind the radiator, its block before the wall of the cabin; only the exhaust runs on through that wall. What is still too long, too wide or too high for the bay is drawn a little smaller, and the last bit that would stick out is pressed flat.
  const long = room ? Math.min(1, (room.front - room.back) / (core.max.x - core.min.x)) : 1, side = room ? Math.min(1, room.side / Math.max(box.max.y, -box.min.y)) : 1, at = room ? (mid[0] > 0 ? room.front - box.max.x * long : Math.min(mid[0] - (box.min.x + box.max.x) / 2 * long, room.front - box.max.x * long)) : mid[0] - (box.min.x + box.max.x) / 2;
  let size = 1; if (room) { const need: number[] = [], v = new THREE.Vector3(); group.traverse(o => { const q = o as THREE.Mesh; if (!q.isMesh) return; const p = q.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld); if (v.z > 0.08) need.push((room.lid(at + v.x * long, mid[1] + v.y * side) - GAP - z) / v.z); } }); need.sort((a, b) => a - b); size = Math.min(1, Math.max(0.55, need[Math.floor(need.length * 0.02)] ?? 1)); }
  return new THREE.Matrix4().makeTranslation(at, mid[1], z).multiply(new THREE.Matrix4().makeScale(long, side, size));
}
export class EngineInCar {
  readonly group = new THREE.Group();
  /** `room`: the bay it has to fit into. */
  constructor(d: EngineDesign, block: Block, room?: Room) {
    const e = buildEngine(d); e.cooling(false); e.turn(40); e.group.updateMatrixWorld(true); const unseen: THREE.Object3D[] = []; e.group.traverse(o => { if (!o.visible) unseen.push(o); }); for (const o of unseen) o.removeFromParent();
    const place = seat(e.group, block, room);
    const piles = new Map<string, { m: THREE.Material; list: THREE.BufferGeometry[] }>();
    e.group.traverse(o => {
      const q = o as THREE.Mesh; if (!q.isMesh) return; const m = q.material as THREE.MeshStandardMaterial, g = (q.geometry.index ? q.geometry.toNonIndexed() : q.geometry.clone()).applyMatrix4(q.matrixWorld).applyMatrix4(place); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', ...(m.map || m.bumpMap ? ['uv'] : []), ...(m.vertexColors ? ['color'] : [])].includes(k)) g.deleteAttribute(k);
      if (q.matrixWorld.determinant() < 0) { const p = g.attributes.position; for (const a of Object.values(g.attributes)) for (let t = 0; t < p.count; t += 3) for (let k = 0; k < a.itemSize; k++) { const s = a.array[(t + 1) * a.itemSize + k]; (a.array as Float32Array)[(t + 1) * a.itemSize + k] = a.array[(t + 2) * a.itemSize + k]; (a.array as Float32Array)[(t + 2) * a.itemSize + k] = s; } }
      if (room && !this.press(g, room)) { g.dispose(); return; }
      const key = m.uuid + Object.keys(g.attributes).sort().join(), pile = piles.get(key); if (pile) pile.list.push(g); else piles.set(key, { m, list: [g] });
    });
    for (const { m, list } of piles.values()) { const all = mergeGeometries(list)!; for (const g of list) g.dispose(); const q = new THREE.Mesh(all, m.clone()); q.receiveShadow = true; q.frustumCulled = false; this.group.add(q); }
    this.maps = [...new Set([...piles.values()].flatMap(p => { const m = p.m as THREE.MeshStandardMaterial; return m.map ? [m.map] : []; }))].map(t => { const c = t.clone(); c.needsUpdate = true; return [t, c] as const; }); for (const q of this.group.children as THREE.Mesh[]) { const m = q.material as THREE.MeshStandardMaterial, own = this.maps.find(([t]) => t === m.map); if (own) m.map = own[1]; }
    e.dispose(); this.group.matrixAutoUpdate = false;
  }
  /** Keeps every point under the lid and behind the radiator, and leaves out what lies behind the wall. False if nothing is left. */
  private press(g: THREE.BufferGeometry, room: Room) {
    const p = g.attributes.position, a = p.array as Float32Array, keep: number[] = []; for (let i = 0; i < a.length; i += 3) { if (a[i] > room.front) a[i] = room.front; const top = room.lid(a[i], a[i + 1]) - GAP; if (a[i + 2] > top) a[i + 2] = top; }
    for (let t = 0; t < p.count; t += 3) if (Math.max(a[t * 3], a[t * 3 + 3], a[t * 3 + 6]) > room.back) keep.push(t, t + 1, t + 2); if (keep.length === p.count) return true; if (!keep.length) return false;
    for (const k of Object.keys(g.attributes)) { const q = g.attributes[k], n = q.itemSize, out = new Float32Array(keep.length * n); keep.forEach((v, i) => { for (let c = 0; c < n; c++) out[i * n + c] = q.array[v * n + c]; }); g.setAttribute(k, new THREE.BufferAttribute(out, n)); } for (let i = 0; i < keep.length; i++) if (g.attributes.position.getX(i) < room.back) g.attributes.position.setX(i, room.back); return true;
  }
  private maps: (readonly [THREE.Texture, THREE.Texture])[];
  update(moved: THREE.Matrix4) { this.group.matrix.copy(moved); this.group.matrixWorldNeedsUpdate = true; }
  dispose() { this.group.removeFromParent(); for (const q of this.group.children as THREE.Mesh[]) { q.geometry.dispose(); (q.material as THREE.Material).dispose(); } for (const [, t] of this.maps) t.dispose(); }
}
/** The lid turned open by `angle`, seen from the car as it is: `moved` is how the engine bay has moved. */
export function opened(moved: THREE.Matrix4, x: number, z: number, angle: number) {
  return moved.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, z)).multiply(new THREE.Matrix4().makeRotationY(angle)).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z)).multiply(moved.clone().invert());
}
