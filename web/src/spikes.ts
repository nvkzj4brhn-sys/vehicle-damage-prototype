// What the police chase puts into the picture: spike strips on the road, and the mark over whoever has to be stopped. In the physics' z-up space.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MOST = 4;
/** One metre of a strip along x. */
function piece() {
  const g: THREE.BufferGeometry[] = [new THREE.BoxGeometry(1, 0.32, 0.025).translate(0, 0, 0.02).toNonIndexed()], paint = (q: THREE.BufferGeometry, c: string) => { const k = new THREE.Color(c); q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.attributes.position.count }, () => [k.r, k.g, k.b]).flat(), 3)); q.deleteAttribute('uv'); return q; };
  const out = [paint(g[0], '#1c1d1f'), ...[-0.4, 0.1].map(x => paint(new THREE.BoxGeometry(0.22, 0.325, 0.028).translate(x + 0.05, 0, 0.02).toNonIndexed(), '#f2c200'))];
  for (let i = 0; i < 10; i++) for (const y of [-0.09, 0.09]) out.push(paint(new THREE.ConeGeometry(0.018, 0.075, 5).rotateX(Math.PI / 2).translate(-0.45 + i * 0.1, y + (i % 2) * 0.03, 0.065).toNonIndexed(), '#c9ced2'));
  return mergeGeometries(out)!;
}
export class ChaseMarks {
  readonly group = new THREE.Group(); private strips: THREE.InstancedMesh; private mark: THREE.Group; private ring: THREE.Mesh;
  constructor() {
    this.strips = new THREE.InstancedMesh(piece(), new THREE.MeshLambertMaterial({ vertexColors: true }), MOST * 10); this.strips.count = 0; this.strips.frustumCulled = false; const red = new THREE.MeshBasicMaterial({ color: '#ff3b2e', transparent: true, opacity: 0.92, depthTest: false });
    this.mark = new THREE.Group(); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 4).rotateX(-Math.PI / 2), red); this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 28), red); this.ring.position.z = 0.75; cone.renderOrder = this.ring.renderOrder = 10; this.mark.add(cone, this.ring); this.mark.visible = false; this.group.add(this.strips, this.mark);
  }
  /** `strips`: six numbers each, see pursuit.ts. `who`: over whom the mark hangs; `eye`: from where it is seen, so that it stays as large when far away. */
  set(strips: ArrayLike<number>, who: { x: number; y: number; z: number } | undefined, eye: { x: number; y: number; z: number }, now: number) {
    let n = 0; const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
    for (let o = 0; o + 5 < strips.length; o += 6) { const [x, y, z, ux, uy, half] = [0, 1, 2, 3, 4, 5].map(k => strips[o + k]), many = Math.max(1, Math.round(half * 2)), w = half * 2 / many; X.set(ux, uy, 0); Y.set(-uy, ux, 0); for (let k = 0; k < many && n < MOST * 10; k++) { const on = -half + (k + 0.5) * w; this.strips.setMatrixAt(n++, M.makeBasis(X.clone().multiplyScalar(w), Y, Z).setPosition(x + ux * on, y + uy * on, z + 0.01)); } }
    this.strips.count = n; this.strips.visible = n > 0; if (n) this.strips.instanceMatrix.needsUpdate = true;
    this.mark.visible = !!who; if (who) { const far = Math.hypot(who.x - eye.x, who.y - eye.y, who.z - eye.z), s = Math.max(1, far / 32); this.mark.position.set(who.x, who.y, who.z + 2.2 + 0.7 * s + 0.12 * Math.sin(now / 240)); this.mark.scale.setScalar(s); this.mark.rotation.z = now / 700; }
  }
}
