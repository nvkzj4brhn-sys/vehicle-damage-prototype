// The picture of the indicators and brake lights: the amber and the red glass of the lamps light up, with a glow around them that shows from far away. The glass is that of the body (skin.ts),
// so it dents and comes off with it. Cars that only glide have undamaged lamps, drawn in one go by crowd.ts. In the physics' z-up space.
import * as THREE from 'three';
import type { BodyMesh } from './skin.ts';
import type { Skin } from './skin.ts';

/** What this needs of a drawn car. */
export interface Blinking { model: { vehicle: string }; shape: BodyMesh[]; skin: Skin; body: THREE.Group; meshes: THREE.Mesh[] }
interface Lamp { mesh: number; side: number; back: boolean; glass: THREE.Mesh; from: number[]; torn: boolean; on: number[]; all: number[] }
interface Lights { lamps: Lamp[]; red: { mesh: number; glass: THREE.Mesh }[] }
/** The lamps of a kind of car that glides: glass for the left and the right indicator and for the brake lights, and where the glow of each lamp comes from, in the car's own axes. */
export interface LampLook { amber: THREE.BufferGeometry[]; red?: { geometry: THREE.BufferGeometry; map: THREE.Texture | null }; spots: { side: number; back: boolean; at: THREE.Vector3; way: THREE.Vector3 }[] }
/** Adds a glow. `far`: m from the eye. */
export type Glow = (at: THREE.Vector3, way: THREE.Vector3, red: boolean, far: number) => void;
const MOST = 400, SEEN = 600; // glows at once; m

/** Where the amber glass is painted in tall tail lamps, as shares of their height, and in those of trailers, as shares from the inner end to the outer one. Elsewhere it is the upper third or the outer end. */
const BANDS: Record<string, [number, number]> = { hatch: [0.2, 0.44], rally: [0.2, 0.44], suv: [0.2, 0.44], pickup: [0.2, 0.44], van: [0.2, 0.44], towtruck: [0.2, 0.44], bus: [0.5, 0.75], firetruck: [0.5, 0.75], semi: [0.24, 0.49], cargo: [0.24, 0.49], caravan: [0.24, 0.49] };
/** The part of a lamp that blinks: the outer end of a wide one, a band of a tall one. As a direction and from where to where along it. */
export function amberOf(vehicle: string, rest: ArrayLike<number>, verts: Iterable<number>): { axis: 1 | 2; from: number; to: number } {
  const b = [Infinity, -Infinity, Infinity, -Infinity]; for (const v of verts) { const y = Math.abs(rest[v * 3 + 1]), z = rest[v * 3 + 2]; b[0] = Math.min(b[0], y); b[1] = Math.max(b[1], y); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z); }
  const wide = b[1] - b[0], tall = b[3] - b[2]; const [low, high] = BANDS[vehicle] ?? [0.64, 1];
  return tall > wide * 1.25 ? { axis: 2, from: b[2] + tall * low, to: b[2] + tall * high } : /semi|cargo|caravan/.test(vehicle) ? { axis: 1, from: b[0] + wide * low, to: b[0] + wide * high } : { axis: 1, from: b[1] - Math.min(0.17, wide * 0.3), to: b[1] };
}
/** The lamps of a body that have an indicator, front and back: mesh, side (0 left, 1 right), its corners and where they are in the list of triangles. A trailer has some only at the back; its small ones along the sides just show how long it is. */
export function lampsWith(shape: { kind: string; part: string; pos: ArrayLike<number>; idx: ArrayLike<number> }[], trailer: boolean): { mesh: number; side: number; back: boolean; idx: number[]; from: number[] }[] {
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

const PLACE = 'vec4 at = vec4(position, 1.);\n#ifdef USE_INSTANCING\nat = instanceMatrix * at;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * at;', OVER = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } as const;
/** Ribbed amber glass, alight. `along`: 0 to 1 across the part that blinks, `face`: m along the ribs. */
export const amberGlass = () => new THREE.ShaderMaterial({
  ...OVER, vertexShader: `attribute float along; attribute vec2 face; varying float a; varying vec2 f; void main() { a = along; f = face; ${PLACE} }`,
  fragmentShader: `varying float a; varying vec2 f;
    void main() {
      if (a < 0. || a > 1.) discard;
      float ribs = .5 + .5 * cos(f.x * 420.), mid = 1. - abs(a * 2. - 1.); // brightest in the middle
      gl_FragColor = vec4(mix(vec3(1., .34, .01), vec3(1., .72, .22), smoothstep(.1, 1., mid) * .8 + ribs * .2), 1.);
      #include <colorspace_fragment>
    }`,
});
const NONE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); NONE.needsUpdate = true;
/** The brake lights: whatever is red in the picture of the lamps lights up. */
export const redGlass = (map: THREE.Texture | null) => new THREE.ShaderMaterial({
  ...OVER, uniforms: { map: { value: map ?? NONE } }, vertexShader: `varying vec2 u; void main() { u = uv; ${PLACE} }`,
  fragmentShader: `uniform sampler2D map; varying vec2 u;
    void main() {
      vec3 t = texture2D(map, u).rgb; float red = (t.r - max(t.g, t.b)) / (t.r + .004);
      if (red < .78 || t.r < .012) discard;
      gl_FragColor = vec4(mix(vec3(.9, .012, .008), vec3(1., .11, .06), smoothstep(.02, .5, t.r)), 1.);
      #include <colorspace_fragment>
    }`,
});
/** Where a glow comes from: the middle of some points of a mesh, and which way they look. */
function middle(pos: ArrayLike<number>, normal: ArrayLike<number>, on: number[], at: THREE.Vector3, way: THREE.Vector3) {
  at.set(0, 0, 0); way.set(0, 0, 0); for (const v of on) { at.x += pos[v * 3]; at.y += pos[v * 3 + 1]; at.z += pos[v * 3 + 2]; way.x += normal[v * 3]; way.y += normal[v * 3 + 1]; way.z += normal[v * 3 + 2]; } at.multiplyScalar(1 / on.length);
}
/** For the shader: how far each point of the lamps in a mesh is across the part that blinks, and along its ribs. */
function across(vehicle: string, rest: ArrayLike<number>, own: Iterable<number>) {
  const { axis, from, to } = amberOf(vehicle, rest, own), n = rest.length / 3, along = new Float32Array(n).fill(-1), face = new Float32Array(n * 2);
  for (const v of own) { along[v] = (Math.abs(rest[v * 3 + axis]) - from) / (to - from); face[v * 2] = rest[v * 3 + (axis === 1 ? 2 : 1)]; face[v * 2 + 1] = rest[v * 3]; } return { along, face };
}
/** The lamps of a car as its skin stands now, for all that glide. `red`: its rear lamps as one mesh. */
export function lampLook(c: Blinking, red?: LampLook['red']): LampLook {
  const sides: { pos: number[]; along: number[]; face: number[] }[] = [0, 1].map(() => ({ pos: [], along: [], face: [] })), spots: LampLook['spots'] = [];
  for (const { mesh, side, back, idx } of lampsWith(c.shape, false)) {
    const m = c.skin.meshes[mesh], own = [...new Set(idx)], { along, face } = across(c.model.vehicle, m.rest, own), s = sides[side], at = new THREE.Vector3(), way = new THREE.Vector3(); middle(m.pos, m.normal, own, at, way); spots.push({ side, back, at, way: way.normalize() });
    for (const v of idx) { s.pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); s.along.push(along[v]); s.face.push(face[v * 2], face[v * 2 + 1]); }
  }
  return { red, spots, amber: sides.map(s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(s.along, 1)); g.setAttribute('face', new THREE.Float32BufferAttribute(s.face, 2)); return g; }) };
}

export class SignalView {
  readonly group = new THREE.Group(); private sets = new WeakMap<object, Lights>(); private shown = new Set<THREE.Mesh>(); private points: THREE.Points; private place = new Float32Array(MOST * 3); private look = new Float32Array(MOST * 3); private n = 0;
  private amber = amberGlass(); private reds = new Map<THREE.Texture | null, THREE.ShaderMaterial>(); private eye = new THREE.Vector3(); private to = new THREE.Vector3();
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.place, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 3).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { tall: { value: 800 } }, // light that is added
      vertexShader: 'attribute vec3 look; uniform float tall; varying vec2 l; void main() { l = look.yz; vec4 p = modelViewMatrix * vec4(position, 1.); p.xyz *= 1. - min(.3, .2 / length(p.xyz)); gl_Position = projectionMatrix * p; gl_PointSize = clamp(look.x * projectionMatrix[1][1] * tall * .5 / max(.1, -p.z), 2.5, 400.); }',
      fragmentShader: 'varying vec2 l; void main() { float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float a = l.x * pow(1. - r, 2.2); gl_FragColor = vec4(mix(vec3(1., .5, .06), vec3(1., .05, .03), l.y) * a + a * a * mix(.25, .12, l.y), 1.); }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 9; this.points.visible = false; this.group.add(this.points);
    for (const m of [this.amber, this.redOf(null)]) { const one = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(9, 3)), m); one.frustumCulled = one.visible = false; this.group.add(one); } // never seen: so that the first flash need not wait for the graphics card
  }
  private redOf(map: THREE.Texture | null) { let m = this.reds.get(map); if (!m) this.reds.set(map, m = redGlass(map)); return m; }
  private lightsOf(c: Blinking, trailer: boolean): Lights {
    let l = this.sets.get(c); if (l) return l; this.sets.set(c, l = { lamps: [], red: [] });
    const add = (mesh: number, g: THREE.BufferGeometry, material: THREE.Material) => { const glass = new THREE.Mesh(g, material); glass.matrixAutoUpdate = false; glass.frustumCulled = false; glass.visible = false; glass.renderOrder = c.meshes[mesh].renderOrder; c.body.add(glass); return glass; };
    for (const { mesh, side, back, idx, from } of lampsWith(c.shape, trailer)) {
      const m = c.skin.meshes[mesh], own = new Set(idx), { along, face } = across(c.model.vehicle, m.rest, own), g = new THREE.BufferGeometry(); g.setAttribute('position', c.meshes[mesh].geometry.attributes.position); g.setAttribute('along', new THREE.BufferAttribute(along, 1)); g.setAttribute('face', new THREE.BufferAttribute(face, 2)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
      const on = [...own].filter(v => along[v] >= -0.2 && along[v] <= 1.2); l.lamps.push({ mesh, side, back, glass: add(mesh, g, this.amber), from, torn: false, on: on.length ? on : [...own], all: [...own] });
    }
    c.shape.forEach((m, mesh) => { if (m.kind === 'tail') l!.red.push({ mesh, glass: add(mesh, c.meshes[mesh].geometry, this.redOf((c.meshes[mesh].material as THREE.MeshStandardMaterial).map ?? null)) }); });
    return l;
  }
  private show(glass: THREE.Mesh, M: THREE.Matrix4) { glass.matrix.copy(M); glass.matrixWorldNeedsUpdate = true; glass.visible = true; this.shown.add(glass); }
  /** After the cars have their shapes: those whose lamps are alight now. `eye`: where one looks from. Then come those that glide, and `flush`. */
  update(list: { car: Blinking; left: boolean; right: boolean; red: boolean; trailer: boolean }[], eye: number[]) {
    for (const m of this.shown) m.visible = false; this.shown.clear(); this.n = 0; this.eye.fromArray(eye); const p = new THREE.Vector3(), way = new THREE.Vector3(), M = new THREE.Matrix4();
    for (const { car, left, right, red, trailer } of list) {
      const { lamps, red: tails } = this.lightsOf(car, trailer); if (red) for (const r of tails) this.show(r.glass, M.fromArray(car.skin.meshes[r.mesh].matrix));
      for (const l of lamps) {
        const m = car.skin.meshes[l.mesh], blinks = l.side ? right : left; if (!blinks && !(red && l.back)) continue; M.fromArray(m.matrix);
        if (blinks) {
          this.show(l.glass, M); if (m.hidden || l.torn) { const g = l.glass.geometry.index!, a = g.array as Uint32Array; l.from.forEach((o, i) => { a[i] = m.idx[o]; }); g.needsUpdate = true; l.torn = m.hidden > 0; } // torn glass is gone here too
        }
        const shine = (on: number[], color: boolean) => { middle(m.pos, m.normal, on, p, way); p.applyMatrix4(M); this.glow(p, way.transformDirection(M), color, p.distanceTo(this.eye)); }; if (red && l.back) shine(l.all, true); if (blinks) shine(l.on, false);
      }
    }
  }
  readonly glow: Glow = (at, way, red, far) => {
    if (far > SEEN || !Number.isFinite(at.x)) return; const seen = Math.min(1, Math.max(0, (this.to.copy(this.eye).sub(at).normalize().dot(way) + 0.35) / 0.6)); if (seen < 0.02) return; // from behind it is dark
    const put = (size: number, strong: number) => { if (this.n >= MOST) return; this.place.set([at.x, at.y, at.z], this.n * 3); this.look.set([size, strong * seen, +red], this.n * 3); this.n++; };
    if (red) { put(0.36, 0.55); if (far < 120) put(1.2, 0.16); } else { put(0.42, 0.85); if (far < 200) put(1.5, 0.3); }
  };
  /** Before the picture is drawn. `tall`: its height, dots. */
  flush(tall: number) { const g = this.points.geometry; this.points.visible = this.n > 0; if (!this.n) return; g.setDrawRange(0, this.n); for (const k of ['position', 'look']) { const a = g.attributes[k] as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 3); a.needsUpdate = true; } (this.points.material as THREE.ShaderMaterial).uniforms.tall.value = tall; }
}

/** An arrow for the dashboard, pointing to -x, as high as `h`. */
export function arrowShape(h: number): THREE.BufferGeometry { const s = new THREE.Shape(([[-0.62, 0], [0, 0.5], [0, 0.22], [0.55, 0.22], [0.55, -0.22], [0, -0.22], [0, -0.5]] as const).map(([x, y]) => new THREE.Vector2(x * h, y * h))); return new THREE.ShapeGeometry(s); }
