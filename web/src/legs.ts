// The suspension of a raised car, which can be seen under it: arms, rods, dampers with their springs, axle housings and shafts. Drawn between the points
// of the structure where they really are (only the springs reach less far up, so that they stay below every floor), so they move, bend away and come off with the wheel. A car on its own suspension hides all of it, and has none.
import * as THREE from 'three';
import { KITS } from './upgrades.ts';
import type { CarFile } from './sim.ts';

/** From node to node (or the middle of two), how thick, m, and up to which length it is still in one piece. */
interface Bar { a: number[]; b: number[]; thick: number; most: number; from?: number; to?: number }
const TURNS = 7, UP = new THREE.Vector3(0, 1, 0);
let tube: THREE.BufferGeometry | undefined, coil: THREE.BufferGeometry | undefined;
/** Both 1 m long and 1 m in radius, along y, from 0. */
const tubeShape = () => (tube ??= new THREE.CylinderGeometry(1, 1, 1, 10, 1).translate(0, 0.5, 0));
class Helix extends THREE.Curve<THREE.Vector3> { override getPoint(t: number, to = new THREE.Vector3()) { const a = t * TURNS * 2 * Math.PI; return to.set(Math.cos(a), t, Math.sin(a)); } }
function coilShape() {
  if (coil) return coil; const n = TURNS * 10, wire = 0.16, line = new Helix(), pos: number[] = [], idx: number[] = [], sides = 5, p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { line.getPoint(i / n, p); for (let k = 0; k < sides; k++) { const w = k / sides * 2 * Math.PI, r = 1 + wire * Math.cos(w); pos.push(p.x * r, p.y + 0.028 * Math.sin(w), p.z * r); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides; idx.push(a, a + sides, b, b, a + sides, b + sides); }
  coil = new THREE.BufferGeometry(); coil.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); coil.setIndex(idx); coil.computeVertexNormals(); return coil;
}

export class Legs {
  readonly meshes: THREE.InstancedMesh[];
  private bars: Bar[] = []; private coils: Bar[] = []; private m = new THREE.Matrix4(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private q = new THREE.Quaternion(); private s = new THREE.Vector3();
  constructor(car: CarFile, kit: string, steel: THREE.Material, bright: THREE.Material) {
    const at = new Map(car.nodes.map((n, i) => [n.id, i])), id = (n: string) => at.get(n)!, far = (a: number[], b: number[]) => { const mid = (l: number[], k: number) => l.reduce((s, i) => s + car.nodes[i].pos[k], 0) / l.length; return Math.hypot(...[0, 1, 2].map(k => mid(a, k) - mid(b, k))); };
    const stout = (car.heft ?? 1) > 2 ? 1.9 : 1, room = KITS[kit].lift + KITS[kit].wide, bar = (a: number[], b: number[], thick: number, more: Partial<Bar> = {}) => ({ a, b, thick: thick * stout, most: 1.5 * (far(a, b) + room) + 0.1, ...more });
    for (const [k, w] of car.wheels.entries()) {
      const links = w.links.map(l => car.beams[l]), rod = links.at(-1)!, top = id(w.top), bottom = id(w.bottom), hub = id(Math.abs(car.nodes[id(w.right)].pos[1]) < Math.abs(car.nodes[id(w.left)].pos[1]) ? w.right : w.left);
      for (const l of links) this.bars.push(bar([id(l.a)], [id(l.b)], l === rod ? 0.014 : l.a === w.bottom ? 0.027 : 0.021));
      this.bars.push(bar([bottom], [top], 0.04), bar([top, bottom], [hub], 0.075)); // the carrier, and down to the hub
      const strut = car.struts.find(t => t.a === w.top); if (strut) { const low = links.filter(l => l.a === w.bottom).map(l => id(l.b)), ends: number[][] = [[bottom], [id(strut.b), id(strut.b), ...low]]; this.bars.push(bar(ends[0], ends[1], 0.036, { to: 0.45 }), bar(ends[0], ends[1], 0.018, { from: 0.4 })); this.coils.push(bar(ends[0], ends[1], 0.062, { from: 0.16, to: 0.92 })); }
      const middle = [...links.filter(l => l.a === w.bottom), ...car.wheels[k ^ 1]?.links.map(l => car.beams[l]).filter(l => l.a === car.wheels[k ^ 1].bottom) ?? []].map(l => id(l.b));
      this.bars.push(bar(middle, [top, bottom], 0.026), bar(middle, [bottom], 0.095, { to: 0.22 })); // drive shaft and half of the housing in the middle
    }
    const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; return o; };
    this.meshes = [make(tubeShape(), steel, this.bars.length), make(coilShape(), bright, this.coils.length)];
  }
  update(pos: Float32Array) {
    const mid = (l: number[], v: THREE.Vector3) => { v.set(0, 0, 0); for (const i of l) { v.x += pos[i * 3]; v.y += pos[i * 3 + 1]; v.z += pos[i * 3 + 2]; } return v.divideScalar(l.length); };
    [this.bars, this.coils].forEach((list, k) => {
      list.forEach((l, i) => {
        const a = mid(l.a, this.a), way = mid(l.b, this.b).sub(a), long = way.length(), whole = long < l.most && long > 1e-3; way.divideScalar(long || 1); this.q.setFromUnitVectors(UP, way);
        const from = (l.from ?? 0) * long, part = ((l.to ?? 1) - (l.from ?? 0)) * long; a.addScaledVector(way, from); this.meshes[k].setMatrixAt(i, this.m.compose(a, this.q, whole ? this.s.set(l.thick, part, l.thick) : this.s.set(0, 0, 0)));
      }); this.meshes[k].instanceMatrix.needsUpdate = true;
    });
  }
  dispose() { for (const m of this.meshes) m.dispose(); }
}
