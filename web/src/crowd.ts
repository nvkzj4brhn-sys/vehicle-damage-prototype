// Draws the traffic that is only gliding along: all cars of a kind in one go. Near ones have the full body, far ones a coarse copy.
import * as THREE from 'three';
import { PACK, PAINTS, MOST, WHITE } from './traffic.ts';

const NEAR = 48, NEAR_MOST = 16, CELL = 0.12; // m, cars, m
export interface Piece { kind: string; geometry: THREE.BufferGeometry; material: THREE.Material; order: number; shadow: boolean }
export interface WheelPiece { geometry: THREE.BufferGeometry; material: THREE.Material; left: THREE.Matrix4; right: THREE.Matrix4 }

/** Paint of each car, for materials that read `tint`. */
const tints = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
const FLAT: Record<string, string> = { paint: '#d0d0d0', trim: '#2a2c2e', plate: '#d8d8d2', tail: '#8e1210', lamp: '#dfe3e6', glass: '#1a2126', liner: '#101112', seam: '#0a0b0b' };

export class Crowd {
  readonly group = new THREE.Group();
  private near: THREE.InstancedMesh[] = []; private wheels: THREE.InstancedMesh[] = []; private wheelPieces: WheelPiece[];
  private far: THREE.InstancedMesh;
  private places: number[][]; // of the wheels
  private colors = [...PAINTS, '#e9ebec'].map(c => new THREE.Color(c));
  private at = new Float32Array(0); private count = 0;
  /** Smaller on slow devices. */
  reach = NEAR;

  constructor(pieces: Piece[], wheels: WheelPiece[], places: number[][]) {
    this.wheelPieces = wheels; this.places = places;
    const tint = tints(NEAR_MOST);
    for (const p of pieces) {
      const g = p.geometry; if (p.kind === 'paint') g.setAttribute('tint', tint);
      this.near.push(this.add(g, p.material, NEAR_MOST, p.order, p.shadow));
    }
    for (const w of wheels) this.wheels.push(this.add(w.geometry, w.material, NEAR_MOST * 4, 1, false));
    const coarse = simplify(pieces.filter(p => FLAT[p.kind]), places); coarse.setAttribute('tint', tints(MOST + 20));
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tint; attribute vec4 look; varying vec3 vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = mix(look.rgb, look.rgb * tint, look.a);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLook;').replace('#include <map_fragment>', 'diffuseColor.rgb *= vLook;');
    };
    this.far = this.add(coarse, m, MOST + 20, 1, false);
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, most: number, order: number, shadow: boolean) {
    const mesh = new THREE.InstancedMesh(g, m, most);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); mesh.count = 1; // one invisible car, so that everything is ready in time
    mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.renderOrder = order;
    this.group.add(mesh);
    return mesh;
  }

  /** Between two states of the physics, `u` of the way. */
  set(a: Float32Array | undefined, b: Float32Array, u: number) {
    if (this.at.length !== b.length) this.at = new Float32Array(b.length);
    this.at.set(b); this.count = b.length / PACK;
    if (!a || a.length !== b.length || u >= 1) return;
    for (let o = 0; o < b.length; o += PACK) {
      if (a[o + 12] !== b[o + 12] || Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) > 15) continue; // somewhere else now
      for (let k = 0; k < 11; k++) if (k !== 9) this.at[o + k] = a[o + k] + (b[o + k] - a[o + k]) * u;
      const turn = b[o + 9] - a[o + 9]; this.at[o + 9] = a[o + 9] + (turn < -Math.PI ? turn + Math.PI * 2 : turn) * u;
    }
  }
  /** x, y of every car, and 1 for police on patrol, 2 in a chase. */
  *spots() { for (let k = 0; k < this.count; k++) yield [this.at[k * PACK], this.at[k * PACK + 1], this.at[k * PACK + 15]]; }
  /** Police cars: place, way ahead, way up, slot or -1, and whether the lights are on. */
  *police() { for (let o = 0; o < this.count * PACK; o += PACK) if (this.at[o + 15] > 0) yield { p: this.at.subarray(o, o + 9), slot: this.at[o + 11], on: this.at[o + 15] > 1 }; }

  /** Picks what can be seen from the camera (x, y, z in physics axes) looking along (dx, dy). */
  draw(x: number, y: number, dx: number, dy: number) {
    const p = this.at, M = new THREE.Matrix4(), W = new THREE.Matrix4(), T = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    const list: { o: number; d: number }[] = [];
    for (let k = 0; k < this.count; k++) { const o = k * PACK, ax = p[o] - x, ay = p[o + 1] - y; if (p[o + 11] >= 0) continue; const d = Math.hypot(ax, ay); if (d > 2600 || (d > 60 && ax * dx + ay * dy < d * 0.3)) continue; list.push({ o, d }); }
    list.sort((a, b) => a.d - b.d);
    let near = 0, far = 0;
    const tintNear = this.near.find(m => m.geometry.attributes.tint)!.geometry.attributes.tint as THREE.InstancedBufferAttribute, tintFar = this.far.geometry.attributes.tint as THREE.InstancedBufferAttribute;
    for (const { o, d } of list) {
      X.set(p[o + 3], p[o + 4], p[o + 5]).normalize(); Z.set(p[o + 6], p[o + 7], p[o + 8]); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y);
      M.makeBasis(X, Y, Z).setPosition(p[o], p[o + 1], p[o + 2]);
      const c = this.colors[p[o + 14]] ?? this.colors[0];
      if (d < this.reach && near < NEAR_MOST) {
        for (const m of this.near) m.setMatrixAt(near, M);
        tintNear.setXYZ(near, p[o + 14] === WHITE ? -1 : c.r, c.g, c.b); // below 0: police, see `livery` in scene.ts
        this.places.forEach((w, i) => {
          const s = i < 2 ? p[o + 10] : 0, a = p[o + 9]; // front wheels steer
          W.makeRotationZ(s).multiply(T.makeRotationY(a)).setPosition(w[0], w[1], w[2]).premultiply(M);
          this.wheels.forEach((m, k) => m.setMatrixAt(near * 4 + i, T.multiplyMatrices(W, w[1] > 0 ? this.wheelPieces[k].left : this.wheelPieces[k].right)));
        });
        near++;
      } else { this.far.setMatrixAt(far, M); tintFar.setXYZ(far, c.r, c.g, c.b); far++; }
    }
    const show = (m: THREE.InstancedMesh, n: number) => { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; };
    for (const m of this.near) show(m, near);
    for (const m of this.wheels) show(m, near * 4);
    show(this.far, far); tintNear.needsUpdate = near > 0; tintFar.needsUpdate = far > 0;
  }
}

/** One coarse mesh from many fine ones: points in the same small cube become one. */
function simplify(pieces: Piece[], places: number[][]) {
  const pos: number[] = [], normal: number[] = [], look: number[] = [], idx: number[] = [];
  for (const p of pieces) {
    const P = p.geometry.attributes.position, N = p.geometry.attributes.normal, from = p.geometry.index!, c = new THREE.Color(FLAT[p.kind]), cells = new Map<string, number>(), to: number[] = [], sum: number[] = [], base = pos.length / 3;
    for (let v = 0; v < P.count; v++) {
      const key = [P.getX(v), P.getY(v), P.getZ(v)].map(q => Math.round(q / CELL)).join(); let i = cells.get(key);
      if (i === undefined) { cells.set(key, i = cells.size); sum.push(0, 0, 0, 0, 0, 0, 0); }
      to.push(i); [P.getX(v), P.getY(v), P.getZ(v), N.getX(v), N.getY(v), N.getZ(v), 1].forEach((q, k) => { sum[i! * 7 + k] += q; });
    }
    for (let i = 0; i < cells.size; i++) {
      const s = sum.slice(i * 7, i * 7 + 7), l = Math.hypot(s[3], s[4], s[5]) || 1;
      pos.push(s[0] / s[6], s[1] / s[6], s[2] / s[6]); normal.push(s[3] / l, s[4] / l, s[5] / l); look.push(c.r, c.g, c.b, p.kind === 'paint' ? 1 : 0);
    }
    const seen = new Set<string>();
    for (let t = 0; t < from.count; t += 3) {
      const [a, b, d] = [0, 1, 2].map(k => to[from.getX(t + k)]); if (a === b || b === d || a === d) continue;
      const key = [a, b, d].sort((q, r) => q - r).join(); if (seen.has(key)) continue; seen.add(key); idx.push(base + a, base + b, base + d);
    }
  }
  for (const w of places) for (const part of [{ r: 0.31, wide: 0.2, c: '#141516' }, { r: 0.2, wide: 0.206, c: '#8d9094' }]) {
    const g = new THREE.CylinderGeometry(part.r, part.r, part.wide, 12), c = new THREE.Color(part.c), base = pos.length / 3;
    for (let v = 0; v < g.attributes.position.count; v++) { pos.push(g.attributes.position.getX(v) + w[0], g.attributes.position.getY(v) + w[1], g.attributes.position.getZ(v) + w[2]); normal.push(g.attributes.normal.getX(v), g.attributes.normal.getY(v), g.attributes.normal.getZ(v)); look.push(c.r, c.g, c.b, 0); }
    for (let k = 0; k < g.index!.count; k++) idx.push(base + g.index!.getX(k));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(look, 4)); g.setIndex(idx);
  return g;
}
