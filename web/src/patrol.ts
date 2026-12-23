// What makes a car a police car: the markings on its sides and the light bar on its roof.
import * as THREE from 'three';
import type { CarFile } from './sim.ts';

const MOST = 20, WIDE = 0.52, FLASH = 640; // bars, half their width in m, ms per round: slow enough not to be a strobe
let picture: THREE.CanvasTexture | undefined;
/** One side of the car from bumper to bumper: a blue and yellow check with the word on it. Clear where the paint shows. */
export function livery() {
  if (picture) return picture;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 144;
  const g = c.getContext('2d')!; g.clearRect(0, 0, 1024, 144);
  for (let i = 0; i < 16; i++) for (const row of [0, 1]) { g.fillStyle = (i + row) % 2 ? '#0d47a8' : '#f2d21b'; g.fillRect(i * 64, 34 + row * 34, 64, 34); }
  g.fillStyle = '#0d47a8'; g.fillRect(352, 28, 320, 80); g.fillStyle = '#ffffff'; g.font = '700 66px "Barlow Semi Condensed","Arial Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLICE', 512, 71, 290);
  picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8;
  return picture;
}

export class LightBars {
  readonly group = new THREE.Group();
  private base: THREE.InstancedMesh; private red: THREE.InstancedMesh; private blue: THREE.InstancedMesh; private glow: THREE.InstancedMesh;
  private roof: number[]; private height: number; private along: number;

  /** `settled`: node places of an undamaged car on level ground. */
  constructor(car: CarFile, settled: Float32Array) {
    const ids = car.nodes.map((n, i) => ({ i, x: settled[i * 3], y: settled[i * 3 + 1], z: settled[i * 3 + 2] })), top = Math.max(...ids.map(n => n.z));
    const high = ids.filter(n => n.z > top - 0.12), pick = (sx: number, sy: number) => high.reduce((a, b) => (sx * b.x + sy * b.y > sx * a.x + sy * a.y ? b : a)).i * 3;
    this.roof = [pick(1, 1), pick(1, -1), pick(-1, 1), pick(-1, -1)];
    const mean = (k: number) => this.roof.reduce((s, i) => s + settled[i + k], 0) / 4;
    this.along = mean(0) + 0.1; this.height = top + 0.035;
    const box = (x: number, y: number, z: number, at = 0) => new THREE.BoxGeometry(x, y, z).translate(0, at, 0);
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const mesh = new THREE.InstancedMesh(g, m, MOST); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); mesh.count = 1; mesh.frustumCulled = false; this.group.add(mesh); return mesh; };
    this.base = add(box(0.2, WIDE * 2, 0.05), new THREE.MeshLambertMaterial({ color: '#16181a' }));
    const lamp = (at: number) => { const g = box(0.24, WIDE * 0.84, 0.095, at); g.translate(0, 0, 0.045); return g; };
    this.red = add(lamp(-WIDE * 0.53), new THREE.MeshBasicMaterial()); this.blue = add(lamp(WIDE * 0.53), new THREE.MeshBasicMaterial());
    for (const m of [this.red, this.blue]) for (let i = 0; i < MOST; i++) m.setColorAt(i, new THREE.Color());
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,.85)'); r.addColorStop(0.25, 'rgba(255,255,255,.32)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    // The glow always faces the viewer, and shrinks away before it could fill the picture.
    const shine = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    shine.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); mvPosition.xy += position.xy * length(instanceMatrix[0].xyz) * smoothstep(3.0, 9.0, -mvPosition.z); mvPosition.z += 0.3; gl_Position = projectionMatrix * mvPosition;'); };
    this.glow = add(new THREE.PlaneGeometry(1, 1), shine); this.glow.renderOrder = 9; for (let i = 0; i < MOST; i++) this.glow.setColorAt(i, new THREE.Color());
  }

  /** `roofs`: node places of the cars that are real, by slot: there the bar goes wherever the roof goes. */
  set(cars: Iterable<{ p: Float32Array; slot: number; on: boolean }>, roofs: (Float32Array | undefined)[], now: number, glowing: boolean) {
    const M = new THREE.Matrix4(), T = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3(), c = new THREE.Color(); let n = 0, k = 0;
    for (const { p, slot, on } of cars) {
      if (k >= MOST) break;
      const r = slot >= 0 ? roofs[slot] : undefined;
      if (r) {
        const at = (i: number) => new THREE.Vector3(r[this.roof[i]], r[this.roof[i] + 1], r[this.roof[i] + 2]), [a, b, d, e] = [0, 1, 2, 3].map(at);
        X.copy(a).add(b).sub(d).sub(e).normalize(); Y.copy(a).add(d).sub(b).sub(e).normalize(); Z.crossVectors(X, Y).normalize(); Y.crossVectors(Z, X);
        O.copy(a).add(b).add(d).add(e).multiplyScalar(0.25).addScaledVector(X, 0.1).addScaledVector(Z, 0.075);
      } else { X.set(p[3], p[4], p[5]).normalize(); Z.set(p[6], p[7], p[8]); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y); O.set(p[0], p[1], p[2]).addScaledVector(X, this.along).addScaledVector(Z, this.height); }
      M.makeBasis(X, Y, Z).setPosition(O);
      const u = (now / FLASH + k * 0.37) % 1, red = on && u < 0.5, blue = on && u >= 0.5;
      this.base.setMatrixAt(k, M); this.red.setMatrixAt(k, M); this.blue.setMatrixAt(k, M);
      this.red.setColorAt(k, c.set(red ? '#ff3b30' : '#5e100c')); this.blue.setColorAt(k, c.set(blue ? '#3d8bff' : '#0c2659'));
      if (on && glowing) { this.glow.setMatrixAt(n, T.makeScale(2.6, 2.6, 2.6).setPosition(O.addScaledVector(Y, WIDE * (red ? -0.53 : 0.53)).addScaledVector(Z, 0.06))); this.glow.setColorAt(n, c.set(red ? '#ff2a1c' : '#2468ff')); n++; }
      k++;
    }
    const show = (m: THREE.InstancedMesh, count: number) => { m.count = count; m.visible = count > 0; if (count) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } };
    show(this.base, k); show(this.red, k); show(this.blue, k); show(this.glow, n);
  }
}
