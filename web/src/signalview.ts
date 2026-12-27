// The picture of the indicators: the outer part of every lamp lights up amber, with a glow around it that shows from far away. The glass is that of the body (skin.ts), so it dents and
// comes off with it. In the physics' z-up space.
import * as THREE from 'three';
import type { BodyMesh } from './skin.ts';
import type { Skin } from './skin.ts';

/** What this needs of a drawn car. */
export interface Blinking { model: { vehicle: string }; shape: BodyMesh[]; skin: Skin; body: THREE.Group; meshes: THREE.Mesh[] }
interface Lamp { mesh: number; side: number; glass: THREE.Mesh; from: number[]; torn: boolean; on: number[]; normal: THREE.Vector3 }
const MOST = 48;

/** Where the amber glass is painted in tall tail lamps, as shares of their height, and in those of trailers, as shares from the inner end to the outer one. Elsewhere it is the upper third or the outer end. */
const BANDS: Record<string, [number, number]> = { hatch: [0.2, 0.44], rally: [0.2, 0.44], suv: [0.2, 0.44], pickup: [0.2, 0.44], bus: [0.5, 0.75], firetruck: [0.5, 0.75], semi: [0.24, 0.49], cargo: [0.24, 0.49], caravan: [0.24, 0.49] };
/** The part of a lamp that blinks: the outer end of a wide one, a band of a tall one. As a direction and from where to where along it. */
export function amberOf(vehicle: string, rest: ArrayLike<number>, verts: Iterable<number>): { axis: 1 | 2; from: number; to: number } {
  const b = [Infinity, -Infinity, Infinity, -Infinity]; for (const v of verts) { const y = Math.abs(rest[v * 3 + 1]), z = rest[v * 3 + 2]; b[0] = Math.min(b[0], y); b[1] = Math.max(b[1], y); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z); }
  const wide = b[1] - b[0], tall = b[3] - b[2]; const [low, high] = BANDS[vehicle] ?? [0.64, 1];
  return tall > wide * 1.25 ? { axis: 2, from: b[2] + tall * low, to: b[2] + tall * high } : /semi|cargo|caravan/.test(vehicle) ? { axis: 1, from: b[0] + wide * low, to: b[0] + wide * high } : { axis: 1, from: b[1] - Math.min(0.17, wide * 0.3), to: b[1] };
}
/** The lamps of a body that have an indicator, front and back: mesh, side (0 left, 1 right), its corners and where they are in the list of triangles. A trailer has some only at the back; its small ones along the sides just show how long it is. */
export function lampsWith(shape: { kind: string; part: string; pos: ArrayLike<number>; idx: ArrayLike<number> }[], trailer: boolean): { mesh: number; side: number; idx: number[]; from: number[] }[] {
  const all: { mesh: number; side: number; idx: number[]; from: number[]; out: number; back: boolean }[] = [];
  shape.forEach((m, i) => {
    if (m.kind !== 'tail' && (m.kind !== 'lamp' || trailer || m.part === 'hood')) return; const n = m.pos.length / 3, up = Array.from({ length: n }, (_, v) => v), root = (v: number): number => { while (up[v] !== v) v = up[v] = up[up[v]]; return v; }, at = new Map<string, number>();
    for (let v = 0; v < n; v++) { const k = [0, 1, 2].map(q => Math.round(m.pos[v * 3 + q] * 1000)).join(); if (at.has(k)) up[root(v)] = root(at.get(k)!); else at.set(k, v); } // corners that lie on each other belong together
    for (let o = 0; o < m.idx.length; o += 3) { up[root(m.idx[o + 1])] = root(m.idx[o]); up[root(m.idx[o + 2])] = root(m.idx[o]); }
    const parts = new Map<number, number[]>(); for (let o = 0; o < m.idx.length; o++) { const r = root(m.idx[o]); if (!parts.has(r)) parts.set(r, []); parts.get(r)!.push(o); }
    for (const from of parts.values()) { const idx = from.map(o => m.idx[o]); let y = 0, z = 0; for (const v of idx) { y += m.pos[v * 3 + 1] / idx.length; z += m.pos[v * 3 + 2] / idx.length; } if (Math.abs(y) > 0.02 && z < 1.5) all.push({ mesh: i, side: y > 0 ? 0 : 1, idx, from, out: Math.abs(y), back: m.kind === 'tail' }); } // lamps on the roof only shine
  });
  const best: typeof all = []; for (const back of [false, true]) for (const side of [0, 1]) { const l = all.filter(q => q.back === back && q.side === side).sort((a, b) => b.out - a.out)[0]; if (l) best.push(l); } return best;
}

export class SignalView {
  readonly group = new THREE.Group(); private sets = new WeakMap<object, Lamp[]>(); private shown = new Set<THREE.Mesh>(); private points: THREE.Points; private place = new Float32Array(MOST * 3); private look = new Float32Array(MOST * 2); private n = 0;
  private glass = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: 'attribute float along; attribute vec2 face; varying float a; varying vec2 f; void main() { a = along; f = face; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying float a; varying vec2 f;
      void main() {
        if (a < 0. || a > 1.) discard;
        float ribs = .5 + .5 * cos(f.x * 420.), mid = 1. - abs(a * 2. - 1.); // ribbed glass, brightest in the middle
        gl_FragColor = vec4(mix(vec3(1., .34, .01), vec3(1., .72, .22), smoothstep(.1, 1., mid) * .8 + ribs * .2), 1.);
        #include <colorspace_fragment>
      }`,
  });
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.place, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { tall: { value: 800 } }, // light that is added
      vertexShader: 'attribute vec2 look; uniform float tall; varying float l; void main() { l = look.y; vec4 p = modelViewMatrix * vec4(position, 1.); p.xyz *= 1. - min(.3, .2 / length(p.xyz)); gl_Position = projectionMatrix * p; gl_PointSize = clamp(look.x * projectionMatrix[1][1] * tall * .5 / max(.1, -p.z), 2.5, 400.); }',
      fragmentShader: 'varying float l; void main() { float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float a = l * pow(1. - r, 2.2); gl_FragColor = vec4(vec3(1., .5, .06) * a + a * a * .25, 1.); }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 9; this.points.visible = false; this.group.add(this.points);
  }
  private lampsOf(c: Blinking, trailer: boolean): Lamp[] {
    let l = this.sets.get(c); if (l) return l; this.sets.set(c, l = []);
    for (const { mesh, side, idx, from: at } of lampsWith(c.shape, trailer)) {
      const m = c.skin.meshes[mesh], n = m.rest.length / 3, own = new Set(idx), { axis, from, to } = amberOf(c.model.vehicle, m.rest, own), along = new Float32Array(n).fill(-1), face = new Float32Array(n * 2), from2 = c.meshes[mesh].geometry;
      for (const v of own) { along[v] = (Math.abs(m.rest[v * 3 + axis]) - from) / (to - from); face[v * 2] = m.rest[v * 3 + (axis === 1 ? 2 : 1)]; face[v * 2 + 1] = m.rest[v * 3]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', from2.attributes.position); g.setAttribute('along', new THREE.BufferAttribute(along, 1)); g.setAttribute('face', new THREE.BufferAttribute(face, 2)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
      const glass = new THREE.Mesh(g, this.glass); glass.matrixAutoUpdate = false; glass.frustumCulled = false; glass.visible = false; glass.renderOrder = c.meshes[mesh].renderOrder; c.body.add(glass);
      const on = [...own].filter(v => along[v] >= -0.2 && along[v] <= 1.2); l.push({ mesh, side, glass, from: at, torn: false, on: on.length ? on : [...own], normal: new THREE.Vector3() });
    }
    return l;
  }
  /** After the cars have their shapes: those whose lamps are alight now. `eye`: where one looks from; `tall`: the picture's height, dots. */
  update(list: { car: Blinking; left: boolean; right: boolean; trailer: boolean }[], eye: number[], tall: number) {
    for (const m of this.shown) m.visible = false; this.shown.clear(); this.n = 0; const p = new THREE.Vector3(), M = new THREE.Matrix4(), to = new THREE.Vector3();
    for (const { car, left, right, trailer } of list) for (const l of this.lampsOf(car, trailer)) {
      if (!(l.side ? right : left)) continue; const m = car.skin.meshes[l.mesh]; M.fromArray(m.matrix); l.glass.matrix.copy(M); l.glass.matrixWorldNeedsUpdate = true; l.glass.visible = true; this.shown.add(l.glass);
      if (m.hidden || l.torn) { const g = l.glass.geometry.index!, a = g.array as Uint32Array; l.from.forEach((o, i) => { a[i] = m.idx[o]; }); g.needsUpdate = true; l.torn = m.hidden > 0; } // torn glass is gone here too
      p.set(0, 0, 0); l.normal.set(0, 0, 0); for (const v of l.on) { p.x += m.pos[v * 3]; p.y += m.pos[v * 3 + 1]; p.z += m.pos[v * 3 + 2]; l.normal.x += m.normal[v * 3]; l.normal.y += m.normal[v * 3 + 1]; l.normal.z += m.normal[v * 3 + 2]; }
      p.multiplyScalar(1 / l.on.length).applyMatrix4(M); l.normal.transformDirection(M); to.set(eye[0], eye[1], eye[2]).sub(p).normalize(); const seen = Math.min(1, Math.max(0, (to.dot(l.normal) + 0.35) / 0.6)); // from behind it is dark
      for (const [size, strong] of [[0.42, 0.85], [1.5, 0.3]]) if (seen > 0.02 && this.n < MOST && Number.isFinite(p.x)) { this.place.set([p.x, p.y, p.z], this.n * 3); this.look.set([size, strong * seen], this.n * 2); this.n++; }
    }
    const g = this.points.geometry; this.points.visible = this.n > 0; if (!this.n) return; g.setDrawRange(0, this.n); g.attributes.position.needsUpdate = g.attributes.look.needsUpdate = true; (this.points.material as THREE.ShaderMaterial).uniforms.tall.value = tall;
  }
}

/** An arrow for the dashboard, pointing to -x, as high as `h`. */
export function arrowShape(h: number): THREE.BufferGeometry { const s = new THREE.Shape(([[-0.62, 0], [0, 0.5], [0, 0.22], [0.55, 0.22], [0.55, -0.22], [0, -0.22], [0, -0.5]] as const).map(([x, y]) => new THREE.Vector2(x * h, y * h))); return new THREE.ShapeGeometry(s); }
