// Draws the traffic that is only gliding along: all cars of a kind in one go. Near ones have the full body, far ones a coarse copy.
import * as THREE from 'three';
import { swung, type Leaf } from './doors.ts';
import { alight, sides } from './signals.ts';
import { amberGlass, redGlass, type Glow, type LampLook } from './signalview.ts';
import { PACK, PAINTS, MOST, REDS, WHITE } from './traffic.ts';

const NEAR = 48, NEAR_MOST = 16, STILL_MOST = 7, CELL = 0.12; // m; full cars, and how many of them may be parked ones; m
export interface Piece { kind: string; geometry: THREE.BufferGeometry; material: THREE.Material; order: number; shadow: boolean }
/** One mesh of the wheels `on` (0 to 3: front left, front right, rear left, rear right), and how it sits on each. */
export interface WheelPiece { geometry: THREE.BufferGeometry; material: THREE.Material; on: number[]; at: THREE.Matrix4[] }
/** A leaf of a door that opens by itself, or one mesh of it. */
export interface LeafPiece extends Piece { leaf: Leaf }
/** How one kind of car looks. `places` and `tires`: of its four wheels. `seats`: where the passengers are, see seatview.ts. */
export interface KindLook { vehicle: string; pieces: Piece[]; wheels: WheelPiece[]; places: number[][]; tires: { radius: number; width: number }[]; lamps: LampLook; leaves: LeafPiece[]; seats?: number[] }
const FARS = MOST + 220;                      // room for coarse copies, also of parked cars nearby
interface Flock extends KindLook { near: THREE.InstancedMesh[]; rims: THREE.InstancedMesh[]; swings: THREE.InstancedMesh[]; far: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; tintFar: THREE.InstancedBufferAttribute; nears: number; fars: number; lit: THREE.InstancedMesh[]; lits: number[] } // lit: the glass of the left and right indicators and the brake lights, where they are alight

/** All numbers `u` of the way from `a` to `b`. A plain loop: this runs for every point of every car in every picture. */
export function mixed(a: Float32Array, b: Float32Array, u: number, out: Float32Array = new Float32Array(b.length)) {
  for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * u;
  return out;
}
/** `u` of the way from angle `a` to `b`, the short way round. */
export function blendAngle(a: number, b: number, u: number) {
  const d = ((b - a + 3 * Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * u;
}
/** Sends only the first `n` entries of a list to the graphics card, not the room kept for more. */
export function sendFirst(a: THREE.BufferAttribute, n: number) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }

/** Paint of each car, for materials that read `tint`. */
const tints = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
const FLAT: Record<string, string> = { paint: '#d0d0d0', trim: '#2a2c2e', plate: '#d8d8d2', tail: '#8e1210', lamp: '#dfe3e6', glass: '#1a2126', liner: '#101112', seam: '#0a0b0b' };

export class Crowd {
  readonly group = new THREE.Group();
  private kinds: (Flock | undefined)[] = [];
  private colors: THREE.Color[];
  private at = new Float32Array(0); private count = 0;
  /** Smaller on slow devices. */
  reach = NEAR;
  /** For coarse copies. */
  readonly plain: THREE.MeshLambertMaterial;
  /** The coarse copy of every kind. */
  shapes() { return this.kinds.map(k => k?.far.geometry); }

  /** How far a bus at x, y that looks along (hx, hy) has its doors open. */
  open?: (x: number, y: number, hx: number, hy: number) => number;
  /** The time of the picture, s, and what draws the glow around lamps. */
  clock = 0; glow?: Glow;
  constructor(looks: KindLook[], paints = [...PAINTS, '#e9ebec', REDS]) {
    this.colors = paints.map(c => new THREE.Color(c));
    const m = this.plain = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tint; attribute vec4 look; varying vec3 vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = mix(look.rgb, look.rgb * tint, look.a);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLook;').replace('#include <map_fragment>', 'diffuseColor.rgb *= vLook;');
    };
    looks.forEach((l, k) => this.put(k, l));
  }
  private amber = amberGlass();
  knows(kind: number) { return !!this.kinds[kind]; }
  /** Another kind that may be shown from now on. */
  put(kind: number, k: KindLook) {
      const tint = tints(NEAR_MOST), tintFar = tints(FARS), coarse = simplify([...k.pieces, ...k.leaves].filter(p => FLAT[p.kind]), k.places, k.tires); coarse.setAttribute('tint', tintFar);
      for (const p of k.pieces) if (p.kind === 'paint') p.geometry.setAttribute('tint', tint);
      this.kinds[kind] = { ...k, tint, tintFar, nears: 0, fars: 0, lits: [0, 0, 0], lit: [...k.lamps.amber.map(g => this.add(g, this.amber, NEAR_MOST, 1, false)), this.add(k.lamps.red?.geometry ?? k.lamps.amber[0], redGlass(k.lamps.red?.map ?? null), NEAR_MOST, 1, false)], near: k.pieces.map(p => this.add(p.geometry, p.material, NEAR_MOST, p.order, p.shadow)), swings: k.leaves.map(p => this.add(p.geometry, p.material, NEAR_MOST, p.order, p.shadow)), rims: k.wheels.map(w => this.add(w.geometry, w.material, NEAR_MOST * w.on.length, 1, false)), far: this.add(coarse, this.plain, FARS, 1, false) };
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
  /** One car of the list, of this kind: place, way ahead, way up, and its slot, or -1 while it glides. In a replay the list can be a moment older than `k`, so it looks nearby as well. */
  one(k: number, kind: number) { if (k >= 0) for (const n of [k, k - 1, k + 1, k - 2, k + 2]) { const o = n * PACK; if (n >= 0 && n < this.count && this.at[o + 16] === kind) return { p: this.at.subarray(o, o + 9), slot: this.at[o + 11] }; } return undefined; }
  /** x, y of every car, and 1 for police on patrol, 2 in a chase. */
  *spots() { for (let k = 0; k < this.count; k++) yield [this.at[k * PACK], this.at[k * PACK + 1], this.at[k * PACK + 15]]; }
  /** The real ones whose lamps are on: their slot, the way they blink and since when, and whether they brake. */
  *lamps() { for (let o = 0; o < this.count * PACK; o += PACK) if (this.at[o + 17] && this.at[o + 11] >= 0) yield { slot: this.at[o + 11], way: this.at[o + 17] & 3, since: this.at[o + 18], red: this.at[o + 17] > 3 }; }
  /** Those within 160 m of x, y, as something to hear. `tag`: tells them from those of another crowd. Whoever is stranded and stands has switched the engine off, see others.ts. */
  *motors(tag: string, x: number, y: number) { for (let k = 0, o = 0; k < this.count; k++, o += PACK) { const p = this.at; if (!(Math.abs(p[o] - x) + Math.abs(p[o + 1] - y) < 160)) continue; const l = Math.hypot(p[o + 3], p[o + 4]) || 1; yield { key: `${tag}${k}-${p[o + 12]}`, vehicle: this.kinds[p[o + 16]]?.vehicle ?? 'sedan', x: p[o], y: p[o + 1], z: p[o + 2], hx: p[o + 3] / l, hy: p[o + 4] / l, red: p[o + 17] > 3, off: (p[o + 17] & 3) === 3, slot: p[o + 11] }; } }
  /** The buses: which car of the list, how often it was replaced, and its slot, or -1 while it glides. */
  *buses() { for (let k = 0, o = 0; k < this.count; k++, o += PACK) if (this.kinds[this.at[o + 16]]?.seats) yield { k, life: this.at[o + 12] & 255, slot: this.at[o + 11] }; }
  /** Told of every bus that is drawn with its full body: which car of the list, how often it was replaced, where the places in it are, and the way there. */
  inside?: (k: number, life: number, seats: ArrayLike<number>, at: THREE.Matrix4) => void;
  /** Police cars: place, way ahead, way up, slot or -1, and whether the lights are on. */
  *police() { for (let o = 0; o < this.count * PACK; o += PACK) if (this.at[o + 15] > 0) yield { p: this.at.subarray(o, o + 9), slot: this.at[o + 11], on: this.at[o + 15] > 1 }; }

  /** Picks what can be seen from the camera (x, y, z in physics axes) looking along (dx, dy). `parked`: more cars of the same kind that only stand there. */
  draw(x: number, y: number, dx: number, dy: number, parked?: Float32Array) {
    const M = new THREE.Matrix4(), T = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    const list: { p: Float32Array; o: number; d: number }[] = [];
    for (const p of parked?.length ? [this.at, parked] : [this.at]) for (let k = 0, n = p === this.at ? this.count : p.length / PACK; k < n; k++) { const o = k * PACK, ax = p[o] - x, ay = p[o + 1] - y; if (p[o + 11] >= 0) continue; const d = Math.hypot(ax, ay); if (d > 2600 || (d > 60 && ax * dx + ay * dy < d * 0.3)) continue; list.push({ p, o, d }); }
    list.sort((a, b) => a.d - b.d);
    const spot = new THREE.Vector3(), way = new THREE.Vector3(); let near = 0, still = 0; for (const f of this.kinds) if (f) { f.nears = f.fars = 0; f.lits.fill(0); }
    for (const { p, o, d } of list) {
      X.set(p[o + 3], p[o + 4], p[o + 5]).normalize(); Z.set(p[o + 6], p[o + 7], p[o + 8]); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y);
      M.makeBasis(X, Y, Z).setPosition(p[o], p[o + 1], p[o + 2]);
      const c = this.colors[p[o + 14]] ?? this.colors[0], f = this.kinds[p[o + 16]]; if (!f) continue;
      const code = p === parked ? 0 : p[o + 17], red = code > 3, [left, right] = sides(code & 3 && alight({ way: code & 3, since: p[o + 18] }, this.clock) ? code & 3 : 0), lit = [left, right, red], shines = left || right || red, open = f.leaves.length && p !== parked && this.open ? this.open(p[o], p[o + 1], X.x, X.y) : 0;
      if (p === parked ? d < this.reach * 0.6 && still < STILL_MOST && near < NEAR_MOST : d < this.reach * (open ? 2.4 : 1) && near < NEAR_MOST) { // open doors are to be seen from farther away
        const n = f.nears++; near++; if (p === parked) still++; else if (f.seats) this.inside?.(o / PACK, p[o + 12] & 255, f.seats, M);
        for (const m of f.near) m.setMatrixAt(n, M); if (shines) lit.forEach((on, k) => { if (on) f.lit[k].setMatrixAt(f.lits[k]++, M); });
        f.leaves.forEach((l, k) => { if (open) { const [c, s, u, v] = swung(l.leaf, open); T.set(c, -s, 0, u, s, c, 0, v, 0, 0, 1, 0, 0, 0, 0, 1).premultiply(M); } f.swings[k].setMatrixAt(n, open ? T : M); });
        f.tint.setXYZ(n, p[o + 14] === WHITE ? -1 : c.r, c.g, c.b); // below 0: police, see `livery` in scene.ts
        f.places.forEach((w, i) => { // front wheels steer
          (this.turned[i] ??= new THREE.Matrix4()).makeRotationZ(i < 2 ? p[o + 10] : 0).multiply(T.makeRotationY(p[o + 9])).setPosition(w[0], w[1], w[2]).premultiply(M);
        });
        f.wheels.forEach((w, k) => w.on.forEach((i, q) => f.rims[k].setMatrixAt(n * w.on.length + q, T.multiplyMatrices(this.turned[i], w.at[q]))));
      } else if (f.fars < FARS) { f.far.setMatrixAt(f.fars, M); f.tintFar.setXYZ(f.fars++, c.r, c.g, c.b); }
      if (shines && this.glow) for (const s of f.lamps.spots) { if (!(red && s.back) && !lit[s.side]) continue; spot.copy(s.at).applyMatrix4(M); way.copy(s.way).transformDirection(M); if (red && s.back) this.glow(spot, way, true, d); if (lit[s.side]) this.glow(spot, way, false, d); }
    }
    const show = (m: THREE.InstancedMesh, n: number) => { m.count = n; m.visible = n > 0; if (n) sendFirst(m.instanceMatrix, n); };
    for (const f of this.kinds) if (f) {
      for (const m of f.near) show(m, f.nears); for (const m of f.swings) show(m, f.nears); f.lit.forEach((m, k) => show(m, f.lits[k]));
      f.rims.forEach((m, k) => show(m, f.nears * f.wheels[k].on.length));
      show(f.far, f.fars); if (f.nears) sendFirst(f.tint, f.nears); if (f.fars) sendFirst(f.tintFar, f.fars);
    }
  }
  private turned: THREE.Matrix4[] = [];
}

/** One coarse mesh from many fine ones: points in the same small cube become one. */
function simplify(pieces: Piece[], places: number[][], tires: KindLook['tires']) {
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
  for (const [i, w] of places.entries()) for (const part of [{ r: tires[i].radius, wide: tires[i].width, c: '#141516' }, { r: tires[i].radius * 0.65, wide: tires[i].width + 0.006, c: '#8d9094' }]) {
    const g = new THREE.CylinderGeometry(part.r, part.r, part.wide, 12), c = new THREE.Color(part.c), base = pos.length / 3;
    for (let v = 0; v < g.attributes.position.count; v++) { pos.push(g.attributes.position.getX(v) + w[0], g.attributes.position.getY(v) + w[1], g.attributes.position.getZ(v) + w[2]); normal.push(g.attributes.normal.getX(v), g.attributes.normal.getY(v), g.attributes.normal.getZ(v)); look.push(c.r, c.g, c.b, 0); }
    for (let k = 0; k < g.index!.count; k++) idx.push(base + g.index!.getX(k));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(look, 4)); g.setIndex(idx);
  return g;
}
/** A still coarser copy of a coarse one: points of one colour in a cube of `cell` metres become one. */
export function coarser(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const P = g.attributes.position, N = g.attributes.normal, L = g.attributes.look, ids = new Map<string, number>(), to: number[] = [], sum: number[] = [], seen = new Set<string>(), idx: number[] = [];
  for (let v = 0; v < P.count; v++) { const key = [Math.round(P.getX(v) / cell), Math.round(P.getY(v) / cell), Math.round(P.getZ(v) / cell), L.getX(v).toFixed(3), L.getW(v)].join(); let i = ids.get(key); if (i === undefined) { ids.set(key, i = ids.size); sum.push(0, 0, 0, 0, 0, 0, L.getX(v), L.getY(v), L.getZ(v), L.getW(v), 0); } to.push(i); [P.getX(v), P.getY(v), P.getZ(v), N.getX(v), N.getY(v), N.getZ(v)].forEach((q, k) => { sum[i! * 11 + k] += q; }); sum[i * 11 + 10]++; }
  for (let t = 0; t < g.index!.count; t += 3) { const [a, b, c] = [0, 1, 2].map(k => to[g.index!.getX(t + k)]); if (a === b || b === c || a === c) continue; const key = [a, b, c].sort((q, r) => q - r).join(); if (seen.has(key)) continue; seen.add(key); idx.push(a, b, c); }
  const n = ids.size, pos = new Float32Array(n * 3), normal = new Float32Array(n * 3), look = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const s = sum.slice(i * 11, i * 11 + 11), l = Math.hypot(s[3], s[4], s[5]) || 1; pos.set([s[0] / s[10], s[1] / s[10], s[2] / s[10]], i * 3); normal.set([s[3] / l, s[4] / l, s[5] / l], i * 3); look.set(s.slice(6, 10), i * 4); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); out.setAttribute('look', new THREE.BufferAttribute(look, 4)); out.setIndex(idx); return out;
}
