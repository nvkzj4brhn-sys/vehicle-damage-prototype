// The cable as one sees it: a rope that hangs through while it is loose, with a drum at the car and a hook at the other end. In the physics' z-up space.
import * as THREE from 'three';
import type { Cable } from './cable.ts';

const N = 28, ROUND = 6, THICK = 0.017;
class Rope {
  readonly group = new THREE.Group(); private at = new Float32Array((N + 1) * ROUND * 3); private out = new Float32Array((N + 1) * ROUND * 3); private geometry = new THREE.BufferGeometry(); private drum: THREE.Mesh; private hook = new THREE.Group(); private skin: THREE.MeshStandardMaterial;
  constructor(order: number) {
    const id: number[] = []; for (let i = 0; i < N; i++) for (let k = 0; k < ROUND; k++) { const a = i * ROUND + k, b = i * ROUND + (k + 1) % ROUND; id.push(a, b, a + ROUND, b, b + ROUND, a + ROUND); }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.at, 3)); this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.out, 3)); this.geometry.setIndex(id);
    this.skin = new THREE.MeshStandardMaterial({ color: '#f08a1c', roughness: 0.75 }); const steel = new THREE.MeshStandardMaterial({ color: '#4a4f53', roughness: 0.45, metalness: 0.7 }), rope = new THREE.Mesh(this.geometry, this.skin);
    this.drum = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 14), steel); this.hook.add(new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 16), new THREE.MeshStandardMaterial({ color: '#b5281e', roughness: 0.5 })));
    this.group.add(rope, this.drum, this.hook); for (const m of [rope, this.drum, this.hook.children[0]] as THREE.Mesh[]) { m.castShadow = true; m.frustumCulled = false; m.renderOrder = order; } this.group.visible = false;
  }
  /** `ground`: height of the ground somewhere; a loose cable lies on it. */
  set(a: THREE.Vector3, b: THREE.Vector3, length: number, strain: number, ground: (x: number, y: number) => number) {
    const d = b.clone().sub(a), far = d.length(); if (far < 1e-3) return void (this.group.visible = false); this.group.visible = true;
    const sag = Math.min(3, Math.sqrt(Math.max(0, 3 / 8 * far * (length - far)))) + far * far * 0.0004, across = new THREE.Vector3(d.y, -d.x, 0); if (across.lengthSq() < 1e-6) across.set(1, 0, 0); across.normalize(); const up = across.clone().cross(d).normalize();
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = a.x + d.x * u, y = a.y + d.y * u; let z = a.z + d.z * u - 4 * sag * u * (1 - u); if (i && i < N) z = Math.max(z, Math.min(a.z + d.z * u, ground(x, y) + THICK));
      for (let k = 0; k < ROUND; k++) { const w = k / ROUND * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), o = (i * ROUND + k) * 3; for (const [j, v] of [across.x * c + up.x * s, across.y * c + up.y * s, across.z * c + up.z * s].entries()) { this.out[o + j] = v; this.at[o + j] = [x, y, z][j] + v * THICK; } }
    }
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.normal.needsUpdate = true; this.skin.color.set('#f08a1c').lerp(new THREE.Color('#d8261c'), Math.min(1, Math.max(0, strain * 1.4 - 0.4))); // red when it is about to snap
    this.drum.position.copy(a); this.drum.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), across); this.hook.position.copy(b); this.hook.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), across);
  }
  hide() { this.group.visible = false; }
}
export class CableView {
  readonly group = new THREE.Group(); private ropes: Rope[];
  constructor(order: number) { this.ropes = [new Rope(order), new Rope(order)]; this.group.add(...this.ropes.map(r => r.group)); }
  /** Between two moments if `u` is below 1. */
  update(now: (Cable | undefined)[] | undefined, was: (Cable | undefined)[] | undefined, u: number, ground: (x: number, y: number) => number) {
    this.ropes.forEach((r, k) => {
      const c = now?.[k], o = was?.[k]; if (!c?.held) return r.hide(); const mix = (p: number[], q?: number[]) => { const v = new THREE.Vector3(...(p as [number, number, number])); return q && o?.held && o.name === c.name && u < 1 ? new THREE.Vector3(...(q as [number, number, number])).lerp(v, u) : v; };
      r.set(mix(c.a, o?.a), mix(c.b, o?.b), c.length, c.pull / c.strength, ground);
    });
  }
}
