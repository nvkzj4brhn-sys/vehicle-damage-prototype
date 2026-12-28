// Draws the people inside the buses: the player's own, those of the traffic that glide along, and those that are real and may be bent. Only from what aboard.ts says. In the physics' z-up space.
import * as THREE from 'three';
import { FACES, ROW } from './aboard.ts';
import { PLACES } from './garage/bus.ts';
import { passenger } from './jobview.ts';
import type { BodyMesh } from './skin.ts';

const ROOF = 2.86, MOST = 40, FAR = 85; // m: how high it is inside; people who look alike at once; m up to which they are drawn: farther off the windows of a bus are dark
/** Points that go along with the body of a bus, and are never seen themselves: for each place where one sits, a little ahead of that, a little above it, and the roof. */
export const seatMarks: BodyMesh = { kind: 'anchor', part: 'body', pane: 'seats', idx: [], pos: PLACES.flatMap(p => [p.x, p.y, p.z, p.x + 0.3, p.y, p.z, p.x, p.y, p.z + 0.3, p.x, p.y * 0.95, ROOF]) };

export class SeatView {
  readonly group = new THREE.Group(); private paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); private looks = new Map<number, THREE.InstancedMesh>();
  private own?: Uint8Array; private rows = new Map<number, Uint8Array>(); private eye = new THREE.Vector3();
  /** How many are drawn: in the player's own bus, and in others. For tests. */
  count = [0, 0];
  /** `own`: who sits in the player's bus. `buses`: in those of the traffic, `ROW` numbers for each. */
  set(own: Uint8Array | undefined, buses: Uint8Array | undefined) { this.own = own; this.rows.clear(); for (let o = 0; o + ROW <= (buses?.length ?? 0); o += ROW) this.rows.set(buses![o], buses!.subarray(o + 1, o + ROW)); }
  get any() { return !!this.own || this.rows.size > 0; }
  /** Now come the buses of one picture. `eye`: where one looks from. */
  begin(eye: THREE.Vector3) { this.eye.copy(eye); this.count = [0, 0]; for (const m of this.looks.values()) m.count = 0; }
  /** The player's bus. */
  mine(marks: ArrayLike<number>, at: THREE.Matrix4) { if (this.own) this.count[0] += this.put(this.own, 0, marks, at); }
  /** Number `k` of the traffic. `life`: how often it was replaced: right after that the list may still be of the one before. */
  theirs(k: number, life: number, marks: ArrayLike<number>, at: THREE.Matrix4) { const r = this.rows.get(k); if (r && r[0] === life) this.count[1] += this.put(r, 1, marks, at); }
  end() { for (const m of this.looks.values()) { m.visible = m.count > 0; if (m.visible) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } } }

  private look(key: number) {
    let m = this.looks.get(key); if (m) return m; m = new THREE.InstancedMesh(passenger(key >> 1, !(key & 1)), this.paint, MOST); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; m.renderOrder = 3; this.group.add(m); this.looks.set(key, m); return m;
  }
  private a = new THREE.Vector3(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3(); private roof = new THREE.Vector3(); private M = new THREE.Matrix4();
  private put(who: Uint8Array, from: number, marks: ArrayLike<number>, at: THREE.Matrix4): number {
    const { a, x, y, z, roof, M } = this, read = (v: THREE.Vector3, i: number) => v.set(marks[i], marks[i + 1], marks[i + 2]).applyMatrix4(at); let n = 0;
    if (read(a, 0).distanceTo(this.eye) > FAR + 8) return 0;
    PLACES.forEach((p, k) => {
      const face = who[from + k]; if (!face || face > FACES) return; const o = k * 12, m = this.look((face - 1) * 2 + +(p.bench < 0)); if (m.count >= MOST) return;
      read(a, o); read(x, o + 3).sub(a).normalize(); read(z, o + 6).sub(a).normalize(); y.crossVectors(z, x).normalize(); z.crossVectors(x, y); const high = read(roof, o + 9).sub(a).dot(z), low = Math.min(1, Math.max(0.35, high / (ROOF - p.z) * 1.02)), need = (p.bench < 0 ? 1.9 : 0.95) / (ROOF - p.z), tall = Math.min(1, low / Math.min(1, need + 0.06)); // under a roof that has been pressed down they duck
      if (!Number.isFinite(a.x + x.x + z.x)) return; m.setMatrixAt(m.count++, M.makeBasis(x, y, z.multiplyScalar(tall)).setPosition(a)); n++;
    }); return n;
  }
}
