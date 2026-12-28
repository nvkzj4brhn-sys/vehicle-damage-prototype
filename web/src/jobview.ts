// The picture of a job in the city: where to stop, the light above it, the people at the curb, goods on pallets and the warning triangle. In the physics' z-up space, and only from what jobs.ts says.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Bay, Figure, JobState } from './jobs.ts';

const dice = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const TOPS = ['#b8392f', '#2f5d8a', '#d9a441', '#3f6b4a', '#e8e4da', '#5a4a6b', '#c96f3b', '#2b2f36', '#7a9cb0'], LEGS = ['#27303f', '#4a4238', '#1d1f22', '#5b6470', '#7d7463'], SKIN = ['#e8b998', '#c98f67', '#8a5a3c', '#f0cbb0', '#5e3d2a'], HAIR = ['#2a1d14', '#0f0d0c', '#6b4a2b', '#b08a4e', '#8f8f8c'], SHOES = '#1b1a19';
const HIGH = 70, YELLOW = '#f7c600';

/** One mesh with a colour at every point. */
function painted(g: THREE.BufferGeometry, color: string) { const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; }
const joined = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map(g => (g.index ? g.toNonIndexed() : g)))!;
/** A round limb from one point to another. `fine`: how many sides it has. */
function limb(a: number[], b: number[], r0: number, r1: number, color: string, fine = 10) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, fine, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return joined([painted(g, color), ...([[a, r0], [b, r1]] as const).map(([p, r]) => painted(new THREE.SphereGeometry(r, fine, fine < 10 ? 4 : 7).translate(p[0], p[1], p[2]), color))]);
}
const ball = (x: number, y: number, z: number, a: number, b: number, c: number, color: string, fine = 14) => painted(new THREE.SphereGeometry(1, fine, Math.round(fine * 0.72)).scale(a, b, c).translate(x, y, z), color);
const block = (x: number, y: number, z: number, a: number, b: number, c: number, color: string) => painted(new THREE.BoxGeometry(a, b, c).translate(x, y, z), color);

/** What somebody wears and looks like. */
function clothes(look: number) {
  const pick = <T,>(l: T[], k: number) => l[Math.floor(dice(look, k) * l.length)]; return { pick, top: pick(TOPS, 1), legs: pick(LEGS, 2), skin: pick(SKIN, 3), hair: pick(HAIR, 4), short: dice(look, 5) < 0.4, skirt: dice(look, 6) < 0.25, bag: dice(look, 7) < 0.45, long: dice(look, 8) < 0.45 };
}
const BAGS = ['#5b3a22', '#23262b', '#7a2f2a'];
/** The same person once more for inside a bus, in one coarse piece: on a seat, with the hips at 0, or standing on 0 with a hand at the rail. They look along x, more or less. */
export function passenger(look: number, sits: boolean): THREE.BufferGeometry {
  const { pick, top, legs, skin, hair, short, skirt, bag, long } = clothes(look), all: THREE.BufferGeometry[] = [], up = sits ? 0.09 - 0.95 : 0, F = 7, lower = short || skirt ? skin : legs, turn = (dice(look, 11) - 0.5) * 1.1, torso: THREE.BufferGeometry[] = [], head: THREE.BufferGeometry[] = [];
  torso.push(painted(new THREE.CylinderGeometry(0.175, 0.145, 0.44, 10).rotateX(Math.PI / 2).scale(0.68, 1.06, 1).translate(0, 0, 1.18), top), ball(0, 0, 1.4, 0.125, 0.2, 0.075, top, 10), ball(0, 0, 0.95, 0.125, 0.165, 0.1, skirt ? top : legs, 10));
  head.push(limb([0, 0, 1.43], [0.01, 0, 1.52], 0.052, 0.05, skin, F), ball(0.012, 0, 1.625, 0.092, 0.076, 0.118, skin, 10), ball(0.1, 0, 1.615, 0.017, 0.014, 0.022, skin, 5), ball(-0.021, 0, 1.664, 0.101, 0.09, 0.105, hair, 12)); if (long) head.push(ball(-0.06, 0, 1.55, 0.055, 0.082, 0.13, hair, 8));
  for (const s of [1, -1]) head.push(ball(0.082, 0.03 * s, 1.638, 0.011, 0.011, 0.011, '#1a1614', 5)); for (const g of head) g.rotateZ(turn); torso.push(...head);
  for (const s of [1, -1]) {
    if (sits) { // hands in the lap, feet on the floor 0.45 m below the seat
      const hip = [0.02, 0.085 * s, 0.09], knee = [0.4, 0.105 * s, 0.1], foot = [0.41, 0.105 * s, -0.36]; all.push(limb(hip, knee, 0.082, 0.06, skirt ? (dice(look, 12) < 0.5 ? skin : top) : legs, F), limb(knee, foot, 0.056, 0.042, lower, F), block(0.46, 0.105 * s, -0.405, 0.25, 0.09, 0.085, SHOES));
      torso.push(limb([0, 0.2 * s, 1.39], [0.05, 0.225 * s, 1.12], 0.05, 0.043, top, F), limb([0.05, 0.225 * s, 1.12], [0.27, 0.09 * s, 1.06], 0.038, 0.03, short ? skin : top, F), ball(0.29, 0.07 * s, 1.06, 0.045, 0.03, 0.026, skin, 6));
    } else {
      all.push(limb([0, 0.085 * s, 0.92], [0, 0.1 * s, 0.5], 0.078, 0.056, skirt ? skin : legs, F), limb([0, 0.1 * s, 0.5], [-0.01, 0.11 * s, 0.1], 0.055, 0.042, lower, F), block(0.045, 0.11 * s, 0.045, 0.25, 0.09, 0.085, SHOES));
      const high = s > 0, elbow = high ? [0.12, 0.3, 1.62] : [0, 0.235 * s, 1.11], hand = high ? [0.1, 0.34, 1.86] : [0.03, 0.235 * s, 0.86]; all.push(limb([0, 0.2 * s, 1.39], elbow, 0.05, 0.043, top, F), limb(elbow, hand, 0.038, 0.03, short ? skin : top, F), ball(hand[0], hand[1], hand[2], 0.036, 0.03, 0.045, skin, 6));
    }
  }
  if (skirt) all.push(sits ? painted(new THREE.CylinderGeometry(0.1, 0.13, 0.34, 10).rotateZ(-Math.PI / 2).scale(1, 1.35, 0.8).translate(0.2, 0, 0.09), top) : painted(new THREE.CylinderGeometry(0.14, 0.215, 0.42, 10).rotateX(Math.PI / 2).scale(0.85, 1, 1).translate(0, 0, 0.78), top)); // around the thighs, or down to the knees
  if (bag) all.push(sits ? block(0.27, 0, 0.3, 0.14, 0.3, 0.22, pick(BAGS, 9)) : block(0.03, -0.31, 0.62, 0.3, 0.09, 0.24, pick(BAGS, 9)));
  for (const g of torso) { g.translate(0, 0, up); if (sits) g.rotateY(-0.09); } // leaning back
  const g = joined([...all, ...torso]); g.scale(0.96, sits ? 0.88 : 0.96, 0.96); return g; // two side by side must fit on one bench
}
/** A person who looks along x: the body, and the limbs that swing, each around its own joint. */
export interface Person { body: THREE.BufferGeometry; limbs: { at: number[]; shape: THREE.BufferGeometry; way: number; arm: boolean }[] }
export function person(look: number): Person {
  const { pick, top, legs, skin, hair, short, skirt, bag, long } = clothes(look), body: THREE.BufferGeometry[] = [];
  body.push(painted(new THREE.CylinderGeometry(0.175, 0.145, 0.44, 14).rotateX(Math.PI / 2).scale(0.68, 1.06, 1).translate(0, 0, 1.18), top), ball(0, 0, 1.4, 0.125, 0.2, 0.075, top), ball(0, 0, 0.95, 0.125, 0.165, 0.1, skirt ? top : legs));
  if (skirt) body.push(painted(new THREE.CylinderGeometry(0.14, 0.215, 0.42, 14).rotateX(Math.PI / 2).scale(0.85, 1, 1).translate(0, 0, 0.78), top));
  body.push(limb([0, 0, 1.43], [0.01, 0, 1.52], 0.052, 0.05, skin), ball(0.012, 0, 1.625, 0.092, 0.076, 0.118, skin), ball(0.1, 0, 1.615, 0.017, 0.014, 0.022, skin), ball(-0.014, 0, 1.655, 0.098, 0.084, 0.102, hair)); if (long) body.push(ball(-0.06, 0, 1.55, 0.055, 0.082, 0.13, hair));
  for (const s of [1, -1]) body.push(ball(0.082, 0.03 * s, 1.638, 0.011, 0.011, 0.011, '#1a1614'));
  if (bag) body.push(block(0.03, -0.31, 0.77, 0.3, 0.09, 0.24, pick(BAGS, 9)));
  const limbs = [1, -1].flatMap(s => [
    { at: [0, 0.082 * s, 0.92], way: s, arm: false, shape: joined([limb([0, 0, 0], [0, 0, -0.42], 0.078, 0.056, skirt ? skin : legs), limb([0, 0, -0.42], [-0.01, 0, -0.82], 0.055, 0.042, short || skirt ? skin : legs), block(0.045, 0, -0.875, 0.25, 0.09, 0.085, SHOES)]) },
    { at: [0, 0.215 * s, 1.39], way: -s, arm: true, shape: joined([limb([0, 0, 0], [0, 0.02 * s, -0.28], 0.05, 0.043, top), limb([0, 0.02 * s, -0.28], [0.03, 0.02 * s, -0.53], 0.038, 0.03, short ? skin : top), ball(0.035, 0.02 * s, -0.585, 0.034, 0.024, 0.05, skin)]) },
  ]);
  return { body: joined(body), limbs };
}
/** Pallets along the curb. `whole`: what share of the goods is not broken. */
function pile(whole: number, seed: number, count = 6): THREE.BufferGeometry {
  const all: THREE.BufferGeometry[] = [], browns = ['#b98d5a', '#a87c4c', '#c49b69', '#9c7346'];
  for (let k = 0; k < count; k++) {
    const x = (k - (count - 1) / 2) * 1.35; for (const y of [-0.4, 0, 0.4]) all.push(block(x, y, 0.05, 1.2, 0.1, 0.1, '#8b6b43')); all.push(block(x, 0, 0.12, 1.2, 0.95, 0.03, '#a17f52')); const bad = (k + 0.5) / count > whole;
    for (let z = 0; z < (bad ? 1 : 2 + Math.floor(dice(seed, k) * 2)); z++) for (const a of [-0.29, 0.29]) for (const b of [-0.235, 0.235]) { const u = dice(seed + k * 9 + z, a * 7 + b), g = new THREE.BoxGeometry(0.56, 0.45, 0.42); if (bad) g.rotateZ((u - 0.5) * 1.6).rotateY((dice(u, 3) - 0.5) * 1.1); g.translate(x + a * (bad ? 1.35 : 1), b * (bad ? 1.5 : 1), 0.345 + z * 0.425 - (bad ? 0.03 : 0)); all.push(painted(g, browns[Math.floor(u * 4)]), painted(new THREE.BoxGeometry(bad ? 0.02 : 0.57, 0.06, 0.425).translate(x + a, b, 0.345 + z * 0.425), bad ? '#7d5c36' : '#d8c08f')); }
  }
  return joined(all);
}
function triangle(): THREE.BufferGeometry {
  const bar = (a: number[], b: number[], wide: number, color: string, x: number) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.BoxGeometry(0.014, l + wide * 0.6, wide); g.rotateX(Math.atan2(b[1] - a[1], b[0] - a[0])); return painted(g.translate(x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), color); }, P = [[-0.26, 0.08], [0.26, 0.08], [0, 0.53]];
  return joined([...[0, 1, 2].flatMap(k => [bar(P[k], P[(k + 1) % 3], 0.062, '#e02a1c', 0), bar(P[k].map((v, i) => v * 0.8 + [0, 0.23][i] * 0.2), P[(k + 1) % 3].map((v, i) => v * 0.8 + [0, 0.23][i] * 0.2), 0.03, '#f6f0e8', 0.004)]), block(0, 0, 0.03, 0.34, 0.05, 0.03, '#2a2a2a')]);
}

export class JobView {
  readonly group = new THREE.Group(); private paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); private shown = new Map<number, { root: THREE.Group; limbs: THREE.Object3D[]; look: number }>(); private people = new Map<number, Person>();
  private marks: THREE.Mesh; private beam: THREE.Mesh; private pin: THREE.Mesh; private laid = '';
  constructor() {
    this.marks = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: YELLOW, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); this.marks.renderOrder = 3; this.marks.frustumCulled = false;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { strong: { value: 1 }, tone: { value: new THREE.Color(YELLOW) } }, vertexShader: 'varying float h; varying float e; void main() { h = position.z; vec4 p = modelViewMatrix * vec4(position, 1.); e = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float strong; uniform vec3 tone; varying float h; varying float e; void main() { gl_FragColor = vec4(tone, strong * pow(1. - h, 1.4) * (.2 + .8 * e) * .5); }' }));
    this.beam.frustumCulled = false; this.beam.renderOrder = 8; this.pin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: YELLOW })); this.group.add(this.marks, this.beam, this.pin); this.group.visible = false;
  }
  /** A dashed frame on the road with an arrow in it. `ground`: how high the road is. */
  private lay(b: Bay, ground: (x: number, y: number, z: number) => number) {
    const key = `${b.x.toFixed(1)},${b.y.toFixed(1)},${b.long}`; if (key === this.laid) return; this.laid = key; const pos: number[] = [], c = Math.cos(b.heading), s = Math.sin(b.heading), at = (u: number, v: number) => { const x = b.x + u * c - v * s, y = b.y + u * s + v * c; return [x, y, ground(x, y, b.z + 1) + 0.025]; };
    const quad = (u0: number, v0: number, u1: number, v1: number) => { const p = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]; for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...p[k]); }, L = b.long / 2, W = b.wide / 2, w = 0.07;
    for (const v of [-W, W]) for (let u = -L; u < L - 0.1; u += 1.6) quad(u, v - w, Math.min(L, u + 1), v + w); for (const u of [-L, L]) quad(u - w, -W, u + w, W); for (let u = -L + 1.5; u < L - 1; u += 3) for (const v of [-1, 1]) for (let k = 0; k < 4; k++) { const a = at(u + 0.9 - k * 0.22, v * k * 0.3), d = at(u + 0.9 - (k + 1) * 0.22, v * (k + 1) * 0.3), e = at(u + 0.55 - (k + 1) * 0.22, v * (k + 1) * 0.3), f = at(u + 0.55 - k * 0.22, v * k * 0.3); for (const p of [a, d, e, a, e, f]) pos.push(...p); }
    this.marks.geometry.dispose(); this.marks.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  }
  private one(f: Figure) {
    let o = this.shown.get(f.id); if (o) return o; const root = new THREE.Group(), add = (g: THREE.BufferGeometry, to: THREE.Object3D) => { const m = new THREE.Mesh(g, this.paint); m.castShadow = m.receiveShadow = true; to.add(m); return m; }, limbs: THREE.Object3D[] = [];
    if (f.what === 1) add(pile(f.look, f.id, f.count), root); else if (f.what === 2) add(triangle(), root); else { const k = f.look % 24; let p = this.people.get(k); if (!p) this.people.set(k, p = person(k)); add(p.body, root); for (const l of p.limbs) { const j = new THREE.Group(); j.position.set(l.at[0], l.at[1], l.at[2]); add(l.shape, j); root.add(j); limbs.push(j); } }
    this.shown.set(f.id, o = { root, limbs, look: f.look % 24 }); this.group.add(root); return o;
  }
  private drop(id: number) { const o = this.shown.get(id)!; this.group.remove(o.root); if (!o.limbs.length) o.root.traverse(m => (m as THREE.Mesh).geometry?.dispose()); this.shown.delete(id); }
  /** `eye`: where one looks from; `me`: the player's car. `now`: ms, for what moves by itself. */
  update(s: JobState | undefined, eye: number[], me: number[], now: number, ground: (x: number, y: number, z: number) => number) {
    this.group.visible = !!s; if (!s) { for (const id of [...this.shown.keys()]) this.drop(id); return; } const at = s.mark ?? (s.bay && [s.bay.x, s.bay.y, s.bay.z]), t = now / 1000;
    this.marks.visible = !!s.bay; if (s.bay) this.lay(s.bay, ground); this.beam.visible = !!at; this.pin.visible = !!s.mark;
    if (at) { const far = Math.hypot(at[0] - me[0], at[1] - me[1]), from = Math.hypot(at[0] - eye[0], at[1] - eye[1]), wide = Math.max(0.9, Math.min(3.2, from / 110)); this.beam.position.set(at[0], at[1], s.mark ? at[2] - 1 : at[2]); this.beam.scale.set(wide, wide, HIGH); (this.beam.material as THREE.ShaderMaterial).uniforms.strong.value = Math.max(0, Math.min(1, (far - 9) / 30)); this.beam.visible = far > 9; if (s.mark) { this.pin.position.set(at[0], at[1], at[2] + 0.5 + 0.18 * Math.sin(t * 3)); this.pin.rotation.z = t * 1.4; } }
    const left = new Set(this.shown.keys());
    for (const f of s.figures) {
      left.delete(f.id); const o = this.one(f), near = Math.hypot(f.x - me[0], f.y - me[1]); const p = o.root.position, ease = o.root.userData.seen && Math.hypot(p.x - f.x, p.y - f.y) < 2 ? 0.25 : 1; o.root.userData.seen = true; p.set(p.x + (f.x - p.x) * ease, p.y + (f.y - p.y) * ease, f.what ? f.z : ground(f.x, f.y, f.z + 0.6) + (f.up ?? 0)); o.root.rotation.z = f.yaw; o.root.visible = Math.hypot(f.x - eye[0], f.y - eye[1]) < 260; if (!o.limbs.length) continue;
      const was = (o.root.userData.step as number | undefined) ?? f.step, walks = f.step !== was || now - (o.root.userData.at ?? -1e9) < 120; if (f.step !== was) o.root.userData.at = now; o.root.userData.step = f.step; const u = f.step * 4.2, idle = Math.sin(t * 1.3 + f.id) * 0.03, waves = !walks && near < 45 && near > 7 && f.look % 3 === 0;
      this.people.get(o.look)!.limbs.forEach((l, k) => { const j = o.limbs[k]; j.rotation.set(0, walks ? -Math.sin(u) * l.way * (l.arm ? 0.45 : 0.55) : l.arm ? idle : 0, 0); if (l.arm && l.way < 0 && waves) j.rotation.set(2.55 + 0.25 * Math.sin(t * 7), 0, 0); });
    }
    for (const id of left) this.drop(id);
  }
}
