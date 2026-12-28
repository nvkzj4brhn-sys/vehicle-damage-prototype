// What wheels have pressed into mud and sand, for the picture. The physics (soft.cpp) says which places became deeper, and when: so the replay can take it back.
// Small fine pieces of ground lie where a wheel has been; the wide ground has a hole there.
import * as THREE from 'three';
import { beside } from './longroad.ts';
import { groundAt, type Land } from './land.ts';
import { patchAt, sandy, SOFT, TONES } from './offroad.ts';

const CELL = 0.1, TILE = 40, MANY = SOFT.size / (CELL * TILE), SIDE = TILE * MANY, UNIT = 0.0005, WIDE = CELL * TILE; // as in the physics
const LOG = 600000, NEAR = 22, FAR = 105, RING = TILE + 1, EDGE = TILE + 3, RIM = TILE * 4;     // changes that can be taken back; m up to which every place is drawn, and up to which any

export class Ruts {
  readonly tiles = new Map<number, Int16Array>(); readonly dirty = new Set<number>(); emptied = false; fresh = true; // fresh: the physics has to be told that all is smooth again
  private t = new Float32Array(LOG); private at = new Uint32Array(LOG); private was = new Int16Array(LOG); private now = new Int16Array(LOG); private count = 0; private cursor = 0; private seen = 0; // seen: how many have been shown once, so that `was` is known
  /** All is smooth. */
  clear() { this.tiles.clear(); this.dirty.clear(); this.count = this.cursor = this.seen = 0; this.emptied = this.fresh = true; }
  /** The same place once more: what is there stays. */
  again() { this.time = Infinity; this.count = this.cursor = this.seen = 0; }
  /** Triples of column, row and depth + 32768. */
  add(list: Uint16Array, time: number, whole = false) {
    if (whole) { const f = this.fresh; this.clear(); this.fresh = f; }
    const n = Math.floor(list.length / 3); if (n > LOG / 2) { for (let o = 0; o + 2 < list.length; o += 3) this.set(list[o] + list[o + 1] * SIDE, list[o + 2] - 32768); return; }
    if (this.count + n > LOG) { const cut = Math.max(LOG >> 2, this.count + n - LOG); while (this.cursor < cut) this.step(); for (const l of [this.t, this.at, this.was, this.now]) l.copyWithin(0, cut, this.count); this.count -= cut; this.cursor -= cut; this.seen -= cut; }
    for (let k = 0, o = 0; k < n; k++, o += 3) { if (list[o] >= SIDE || list[o + 1] >= SIDE) continue; const i = this.count++; this.t[i] = time; this.at[i] = list[o] + list[o + 1] * SIDE; this.now[i] = list[o + 2] - 32768; }
  }
  private step() { const i = this.cursor++, was = this.set(this.at[i], this.now[i]); if (i >= this.seen) { this.was[i] = was; this.seen = i + 1; } }
  /** Shows the ground as it was at this time, s of the run. */
  set time(t: number) { while (this.cursor < this.count && this.t[this.cursor] <= t) this.step(); while (this.cursor > 0 && this.t[this.cursor - 1] > t) { const i = --this.cursor; this.set(this.at[i], this.was[i]); } }
  private tile(k: number) { let l = this.tiles.get(k); if (!l) this.tiles.set(k, l = new Int16Array(TILE * TILE)); return l; }
  private set(at: number, to: number) {
    const i = at % SIDE, j = Math.floor(at / SIDE), a = Math.floor(i / TILE), b = Math.floor(j / TILE), u = i - a * TILE, v = j - b * TILE, l = this.tile(b * MANY + a), o = v * TILE + u, was = l[o]; l[o] = to;
    for (let q = v < 2 && b ? -1 : 0; q <= +(v === TILE - 1 && b < MANY - 1); q++) for (let p = u < 2 && a ? -1 : 0; p <= +(u === TILE - 1 && a < MANY - 1); p++) { const k = (b + q) * MANY + a + p; if ((p < 0 && !u) || (q < 0 && !v)) this.tile(k); this.dirty.add(k); } // the neighbours show the edge as well
    return was;
  }
  /** How far the ground is pressed down in a corner of the fine grid, m. */
  corner(i: number, j: number) { if (i < 0 || j < 0 || i >= SIDE || j >= SIDE) return 0; const a = Math.floor(i / TILE), b = Math.floor(j / TILE), l = this.tiles.get(b * MANY + a); return l ? l[(j - b * TILE) * TILE + i - a * TILE] * UNIT : 0; }
  press(x: number, y: number) { return this.corner(Math.round((x - SOFT.left) / CELL), Math.round((y - SOFT.low) / CELL)); }
  /** Everything there is, for a friend who joins. */
  whole(): Uint16Array {
    this.time = Infinity; const out: number[] = []; for (const [k, l] of this.tiles) { const a = (k % MANY) * TILE, b = Math.floor(k / MANY) * TILE; for (let o = 0; o < l.length; o++) if (l[o]) out.push(a + o % TILE, b + Math.floor(o / TILE), l[o] + 32768); } return Uint16Array.from(out);
  }
}

/** Where the fine pieces lie, for the ground below them: it is left out there. */
const holes = new Uint8Array(MANY * MANY), mask = new THREE.DataTexture(holes, MANY, MANY, THREE.RedFormat); mask.needsUpdate = true;
const IN = (0.05 / (MANY * WIDE)).toFixed(8); // it goes on a little under their edge, so that not a dot stays open
export const HOLE = { uniforms: { rutHoles: { value: mask } }, head: 'uniform sampler2D rutHoles;', test: (place: string, [dx, dy]: number[] = [0, 0]) => `{ vec2 r = (vec2(${place}.x, -${place}.z) - vec2(${(SOFT.left + dx).toFixed(1)}, ${(SOFT.low + dy).toFixed(1)})) / ${(MANY * WIDE).toFixed(1)}; if (r.x > 0.0 && r.y > 0.0 && r.x < 1.0 && r.y < 1.0 && min(min(texture2D(rutHoles, r + vec2(${IN}, ${IN})).r, texture2D(rutHoles, r - vec2(${IN}, ${IN})).r), min(texture2D(rutHoles, r + vec2(${IN}, -${IN})).r, texture2D(rutHoles, r - vec2(${IN}, -${IN})).r)) > 0.5) discard; }` };

type Sort = 'mud' | 'sand' | 'site'; // of the lanes, of the dunes, of an obstacle on the long road
interface Piece { mesh: THREE.Mesh; base: Float32Array; sort: Sort; x: number; y: number }
/** `hue`: the color of the ground at a place that is not sand; gives back what lies there. */
export class RutView {
  readonly group = new THREE.Group(); private ruts: Ruts; private land: Land; private looks: Record<Sort, THREE.Material>; private order: number; private hue: (x: number, y: number, h: number, out: THREE.Color) => number;
  private pieces = new Map<number, Piece>(); private free: Record<Sort, THREE.BufferGeometry[]> = { sand: [], mud: [], site: [] }; private fine: THREE.BufferAttribute; private rough: THREE.BufferAttribute; private rim: number[] = []; private turn = 0; private from = [1e9, 0];
  constructor(ruts: Ruts, land: Land, looks: Record<Sort, THREE.Material>, order: number, hue: (x: number, y: number, h: number, out: THREE.Color) => number) {
    this.ruts = ruts; this.land = land; this.looks = looks; this.order = order; this.hue = hue;
    for (let i = 0; i < TILE; i++) this.rim.push(i); for (let j = 0; j < TILE; j++) this.rim.push(j * RING + TILE); for (let i = TILE; i > 0; i--) this.rim.push(TILE * RING + i); for (let j = TILE; j > 0; j--) this.rim.push(j * RING);
    const index = (s: number) => { const l: number[] = []; for (let j = 0; j < TILE; j += s) for (let i = 0; i < TILE; i += s) { const a = j * RING + i, b = a + s, c = a + s * RING, d = c + s; l.push(a, b, c, b, d, c); } this.rim.forEach((a, k) => { const b = this.rim[(k + 1) % RIM], p = RING * RING + k, q = RING * RING + (k + 1) % RIM; l.push(a, p, b, b, p, q); }); return new THREE.Uint16BufferAttribute(l, 1); };
    this.fine = index(1); this.rough = index(4);
  }
  /** How many pieces there are, for tests. */
  get count() { return this.pieces.size; }
  /** Before another map is shown: the holes belong to all of them. */
  empty() { for (const k of [...this.pieces.keys()]) this.drop(k); this.from = [1e9, 0]; }
  private drop(k: number) { const p = this.pieces.get(k)!; this.group.remove(p.mesh); const l = this.free[p.sort]; if (l.length < 40) l.push(p.mesh.geometry); else p.mesh.geometry.dispose(); this.pieces.delete(k); holes[k] = 0; mask.needsUpdate = true; }
  private make(k: number) {
    const x = SOFT.left + (k % MANY) * WIDE, y = SOFT.low + Math.floor(k / MANY) * WIDE, site = patchAt(this.land.patches, x + WIDE / 2, y + WIDE / 2)?.site, sort: Sort = site !== undefined ? 'site' : sandy(x + WIDE / 2, y + WIDE / 2) > 0.1 ? 'sand' : 'mud', sand = sort === 'sand', total = RING * RING + RIM, base = new Float32Array(EDGE * EDGE), g = [0, 0, 0], c = new THREE.Color();
    for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) base[j * EDGE + i] = groundAt(this.land.height, x + (i - 1) * CELL, y + (j - 1) * CELL, g)[0];
    const shape = this.free[sort].pop() ?? new THREE.BufferGeometry();
    if (!shape.attributes.position) { shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3)); shape.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(total * 4), 4, true)); shape.setAttribute('pressed', new THREE.BufferAttribute(new Float32Array(total), 1)); if (sand) shape.setAttribute('woods', new THREE.BufferAttribute(new Float32Array(total), 1)); else if (site !== undefined) for (const [n, wide] of [['woods', 1], ['beside', 1], ['paint', 4]] as const) shape.setAttribute(n, new THREE.BufferAttribute(new Float32Array(total * wide), wide)); else { shape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(total * 3), 3)); shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(total * 2), 2)); } }
    const a = shape.attributes as Record<string, THREE.BufferAttribute>, own = (v: number) => (v < RING * RING ? v : this.rim[v - RING * RING]);
    for (let v = 0; v < total; v++) {
      const o = own(v), i = o % RING, j = Math.floor(o / RING), px = x + i * CELL, py = y + j * CELL; a.position.array[v * 3] = i * CELL; a.position.array[v * 3 + 1] = j * CELL;
      if (sand) a.woods.array[v] = this.woods(px, py); else if (site !== undefined) { const s = this.hue(px, py, base[(j + 1) * EDGE + i + 1], c); a.paint.array.set([c.r, c.g, c.b, +(s !== TONES.sand && s !== TONES.road && s !== TONES.dune)], v * 4); a.woods.array[v] = +(s === TONES.dune); a.beside.array[v] = beside(site, px, py); } else { const h = base[(j + 1) * EDGE + i + 1]; this.hue(px, py, h, c); a.color.array.set([c.r, c.g, c.b], v * 3); a.uv.array.set([(px + h * 0.7) / 2.5, (py + h * 0.7) / 2.5], v * 2); }
    }
    for (const n of sand ? ['woods'] : site !== undefined ? ['woods', 'paint', 'beside'] : ['color', 'uv']) a[n].needsUpdate = true;
    const mid = base[Math.floor(EDGE * EDGE / 2)]; shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(WIDE / 2, WIDE / 2, mid), 5); shape.setIndex(this.fine);
    const mesh = new THREE.Mesh(shape, this.looks[sort]); mesh.position.set(x, y, 0); mesh.receiveShadow = true; mesh.renderOrder = this.order; this.group.add(mesh);
    const p: Piece = { mesh, base, sort, x: x + WIDE / 2, y: y + WIDE / 2 }; this.pieces.set(k, p); this.shape(k, p); holes[k] = 255; mask.needsUpdate = true;
  }
  /** As the picture of the wide ground has it: between its corners. */
  private woods(x: number, y: number) { const f = 2, i = Math.floor(x / f) * f, j = Math.floor(y / f) * f, u = (x - i) / f, v = (y - j) / f; return (1 - v) * ((1 - u) * sandy(i, j) + u * sandy(i + f, j)) + v * ((1 - u) * sandy(i, j + f) + u * sandy(i + f, j + f)); }
  private heights = new Float32Array(EDGE * EDGE); private pressed = new Float32Array(EDGE * EDGE);
  private shape(k: number, p: Piece) {
    const { heights: h, pressed: d, ruts } = this, a = p.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>, pos = a.position.array, nor = a.normal.array, dark = a.pressed.array, i0 = (k % MANY) * TILE, j0 = Math.floor(k / MANY) * TILE, own = ruts.tiles.get(k);
    for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) { const o = j * EDGE + i, at = i > 0 && j > 0 && i <= TILE && j <= TILE && own ? own[(j - 1) * TILE + i - 1] * UNIT : ruts.corner(i0 + i - 1, j0 + j - 1); d[o] = at; h[o] = p.base[o] - at; }
    for (let j = 0, v = 0; j < RING; j++) for (let i = 0; i < RING; i++, v++) { const o = (j + 1) * EDGE + i + 1, sx = (h[o - 1] - h[o + 1]) / (2 * CELL), sy = (h[o - EDGE] - h[o + EDGE]) / (2 * CELL), n = 127 / Math.sqrt(sx * sx + sy * sy + 1); pos[v * 3 + 2] = h[o]; nor[v * 4] = sx * n; nor[v * 4 + 1] = sy * n; nor[v * 4 + 2] = n; dark[v] = d[o] / 0.16; }
    this.rim.forEach((o, q) => { const v = RING * RING + q; pos[v * 3 + 2] = pos[o * 3 + 2] - 0.2; nor[v * 4] = nor[o * 4]; nor[v * 4 + 1] = nor[o * 4 + 1]; nor[v * 4 + 2] = nor[o * 4 + 2]; dark[v] = dark[o]; }); // hangs down, hiding gaps
    a.position.needsUpdate = a.normal.needsUpdate = a.pressed.needsUpdate = true;
  }
  /** Before each picture. `all`: everything at once, before a drive begins. */
  look(x: number, y: number, all: boolean) {
    const { ruts, pieces } = this; if (ruts.emptied) { ruts.emptied = false; for (const k of [...pieces.keys()]) this.drop(k); }
    if (!ruts.tiles.size) return; const far = (k: number) => Math.hypot(SOFT.left + (k % MANY + 0.5) * WIDE - x, SOFT.low + (Math.floor(k / MANY) + 0.5) * WIDE - y); let room = all ? 1e9 : 5; const wait: [number, number][] = [];
    for (const k of ruts.dirty) { const p = pieces.get(k); if (p) this.shape(k, p); else { const d = far(k); if (d < FAR) { wait.push([d, k]); continue; } } ruts.dirty.delete(k); }
    if (all || ++this.turn % 12 === 0 || Math.hypot(this.from[0] - x, this.from[1] - y) > 8) { // the camera has moved
      this.from = [x, y]; for (const [k, p] of pieces) { const d = Math.hypot(p.x - x, p.y - y); if (d > FAR + 12) this.drop(k); else { const want = d < NEAR ? this.fine : d > NEAR + 4 ? this.rough : undefined; if (want && p.mesh.geometry.index !== want) p.mesh.geometry.setIndex(want); } }
      for (const k of ruts.tiles.keys()) if (!pieces.has(k) && !ruts.dirty.has(k)) { const d = far(k); if (d < FAR) { wait.push([d, k]); ruts.dirty.add(k); } }
    }
    if (wait.length) { wait.sort((a, b) => a[0] - b[0]); for (const [, k] of wait) { if (room-- <= 0) break; this.make(k); ruts.dirty.delete(k); } }
  }
}

const CLODS = 900, G = 9.81;
/** Mud and sand that the wheels throw up. Goes by the time of the physics, like steam.ts. */
export class Spray {
  readonly points: THREE.Points; private time = -1; private next = 0; private due = new Map<string, number>(); private shown = false;
  private live = new Float32Array(CLODS * 8); private place = new Float32Array(CLODS * 3); private look = new Float32Array(CLODS * 4); private uniforms = { tall: { value: 800 } }; // live: x y z, vx vy vz, age, sand
  constructor(order: number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.place, 3)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 4)); this.clear();
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: 'attribute vec4 look; uniform float tall; varying vec4 l; void main() { l = look; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = l.y > 0. ? projectionMatrix * p : vec4(2., 2., 2., 1.); gl_PointSize = clamp(look.x * tall * .5 * projectionMatrix[1][1] / max(.3, -p.z), 1., 90.); }',
      fragmentShader: 'varying vec4 l; void main() { float r = length(gl_PointCoord - .5) * 2., a = l.y * (l.z > .5 ? pow(max(0., 1. - r * r), 1.5) : smoothstep(1., .7, r)); if (a < .01) discard; gl_FragColor = vec4(mix(vec3(.075, .045, .028), vec3(.60, .42, .26), l.z) * l.w, a);\n#include <colorspace_fragment>\n}' });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = order; this.points.visible = false;
  }
  clear() { for (let i = 0; i < CLODS; i++) this.live[i * 8 + 6] = 9; this.look.fill(0); this.time = -1; this.due.clear(); this.shown = false; if (this.points) this.points.visible = false; }
  /** Each wheel: where it touches, which way its tread throws, how fast, how much per second, and whether it is sand. */
  update(time: number, wheels: { id: string; at: number[]; dir: number[]; v: number; many: number; sand: boolean }[], floor: (x: number, y: number) => number, tall: number) {
    const gone = time - this.time, dt = this.time < 0 || gone < 0 || gone > 0.5 ? 0 : gone; if (gone < 0 || gone > 0.5) this.clear(); this.time = time; const l = this.live;
    for (const w of wheels) {
      let due = (this.due.get(w.id) ?? 0) + w.many * dt; for (; due >= 1; due--) { const i = this.next, o = i * 8, r = () => Math.random() - 0.5, up = 0.25 + 0.75 * Math.random(), v = w.v * (0.35 + 0.65 * Math.random()); this.next = (i + 1) % CLODS;
        l.set([w.at[0] + r() * 0.16, w.at[1] + r() * 0.16, w.at[2] + 0.05, w.dir[0] * v * 0.8 + r() * v * 0.3, w.dir[1] * v * 0.8 + r() * v * 0.3, 0.6 + v * up * 0.55, 0, +w.sand], o); this.look[i * 4] = w.sand ? 0.35 + 0.5 * Math.random() : 0.035 + 0.11 * Math.random() ** 2; this.look[i * 4 + 2] = +w.sand; this.look[i * 4 + 3] = 0.75 + 0.5 * Math.random(); }
      this.due.set(w.id, due);
    }
    let any = false; for (let i = 0; i < CLODS; i++) { const o = i * 8, sand = l[o + 7] > 0.5, life = sand ? 0.9 : 1.6; if (l[o + 6] > life) { this.look[i * 4 + 1] = 0; continue; } any = true; l[o + 6] += dt; const t = l[o + 6] / life, slow = Math.exp(-(sand ? 2.6 : 0.3) * dt); l[o + 3] *= slow; l[o + 4] *= slow; l[o + 5] = (l[o + 5] - G * (sand ? 0.45 : 1) * dt) * slow; for (let k = 0; k < 3; k++) l[o + k] += l[o + 3 + k] * dt;
      if (l[o + 2] < floor(l[o], l[o + 1])) l[o + 6] = 9; this.place.set([l[o], l[o + 1], l[o + 2]], i * 3); if (sand) this.look[i * 4] += dt * 0.7; this.look[i * 4 + 1] = l[o + 6] > life ? 0 : sand ? 0.42 * (1 - t) ** 1.4 : 1; }
    this.points.visible = any; if (any || this.shown) { const a = this.points.geometry.attributes; a.position.needsUpdate = a.look.needsUpdate = true; } this.shown = any; this.uniforms.tall.value = tall;
  }
}
/** What wheels stand on here: 0 firm ground, 1 mud, 2 sand. */
export function softAt(land: Land, x: number, y: number) {
  const p = patchAt(land.patches, x, y); if (p) { const s = p.stone[Math.round((y - p.low) / p.cell) * p.along + Math.round((x - p.left) / p.cell)]; return s === TONES.mud ? 1 : s === TONES.dune ? 2 : 0; }
  return x < -205 && x > -560 && y > -250 && y < 125 && sandy(x, y) > 0.6 ? 2 : 0;
}
