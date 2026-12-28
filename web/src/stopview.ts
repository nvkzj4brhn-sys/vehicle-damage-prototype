// Draws the people at the bus stops: those who wait, get on, get off and walk away. In the physics' z-up space, and only from what busstops.ts says.
import * as THREE from 'three';
import { haltsOf, passengers, type Bump, type Halt } from './busstops.ts';
import { person, type Person } from './jobview.ts';
import type { Land } from './land.ts';

const LOOKS = 10, MOST = 14, FAR = 170; // different people, how many of each at once, and m up to which they are drawn

export class StopView {
  readonly group = new THREE.Group(); private paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); private halts: Halt[] = []; private land?: Land;
  private looks: { who: Person; body: THREE.InstancedMesh; limbs: THREE.InstancedMesh[] }[] = []; private went = new Map<number, { far: number; at: number }>();
  /** How many are drawn, for tests. */
  count = 0;

  private look(k: number) {
    const known = this.looks[k]; if (known) return known; const who = person(k), one = (g: THREE.BufferGeometry) => { const m = new THREE.InstancedMesh(g, this.paint, MOST); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m); return m; };
    return this.looks[k] = { who, body: one(who.body), limbs: who.limbs.map(l => one(l.shape)) };
  }
  /** `t`: the time of the picture, s. `cars`: whom they get out of the way of. `eye`: where one looks from. `now`: ms, for what moves by itself. `not`: a place where others wait already, because of a job. */
  update(land: Land, visits: Float64Array | undefined, t: number, cars: Bump[], eye: number[], now: number, ground: (x: number, y: number, z: number) => number, not?: number[]) {
    if (land !== this.land) { this.land = land; this.halts = haltsOf(land); this.went.clear(); }
    for (const l of this.looks) if (l) for (const m of [l.body, ...l.limbs]) m.count = 0;
    this.count = 0; const root = new THREE.Matrix4(), joint = new THREE.Matrix4(), all = new THREE.Matrix4(), e = new THREE.Euler(), s = now / 1000;
    for (const p of passengers(this.halts, visits, t, cars)) {
      if (Math.hypot(p.x - eye[0], p.y - eye[1]) > FAR || (not && Math.hypot(p.x - not[0], p.y - not[1]) < 30)) continue; const l = this.look(p.look % LOOKS), i = l.body.count; if (i >= MOST) continue;
      let w = this.went.get(p.id); if (!w) this.went.set(p.id, w = { far: p.far, at: -1e9 }); if (Math.abs(p.far - w.far) > 1e-4) { w.at = now; w.far = p.far; } const walks = now - w.at < 120, u = p.far * 4.2;
      root.makeRotationZ(p.yaw).setPosition(p.x, p.y, ground(p.x, p.y, p.z + 0.6) + p.up); l.body.setMatrixAt(i, root); l.body.count = i + 1; this.count++;
      l.who.limbs.forEach((q, k) => { joint.makeRotationFromEuler(e.set(0, walks ? -Math.sin(u) * q.way * (q.arm ? 0.45 : 0.55) : q.arm ? Math.sin(s * 1.3 + p.id) * 0.03 : 0, 0)).setPosition(q.at[0], q.at[1], q.at[2]); l.limbs[k].setMatrixAt(i, all.multiplyMatrices(root, joint)); l.limbs[k].count = i + 1; });
    }
    for (const l of this.looks) if (l) for (const m of [l.body, ...l.limbs]) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; }
  }
}
