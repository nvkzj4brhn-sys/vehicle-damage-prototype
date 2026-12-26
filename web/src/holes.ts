// Every hole that shells and their splinters leave, down to under 2 mm. The physics says where on its coarse structure something went through; here that is
// found on the undamaged visible body and kept there, so the hole follows the metal however it bends. Drawn as far as the time shown, so the replay is the same.
import * as THREE from 'three';
import type { BodyMesh, Skin, SkinMesh } from './skin.ts';
import type { CarFile } from './sim.ts';

export const HOLE = 18;                      // numbers per hole, see `sim_hole_list` in physics/src/api.cpp
export const WENT = { in: 0, out: 1, mark: 2, wave: 3, rip: 4 } as const;
const CHARGE = 3;                            // kg of TNT, as in physics/src/blast.cpp
const DEEP = 0.3, CELL = 0.12;               // m along its way that a hole is looked for on the visible body; size of the boxes its triangles are sorted into
const MOST = 6000, BUDGET = 3;               // holes kept per car; ms per picture for finding places
const TOUGH = 1.6, BREAKS = 26, CRACKS = 15; // kPa on a window: a windscreen, being glued from two panes, stands more
const PUNCHED = 0.012;                       // m: a hole in the windscreen from this size on cracks all of it

/** One place where a hole shows: a triangle of the visible body, where on it, and the two axes of the hole along the triangle's edges. */
interface Spot { mesh: number; tri: number; u: number; v: number; ax: [number, number, number, number]; glass: boolean }
export interface Hole {
  t: number; car: number; tri: number; u: number; v: number; way: [number, number, number]; size: number; kind: number;
  at: [number, number, number]; from: [number, number, number]; born: number;   // where the shell burst and when, -1: not known or not its first hole
  spots?: Spot[];
}
/** m from a burst that its front has reached after `age` s, and the other way round. */
const FRONT = (() => { const r = [0], dt = 2e-5; while (r.at(-1)! < 40) { const q = r.at(-1)!; r.push(q + dt * 343 * Math.sqrt(1 + 6 / 7 * Math.min(pressureAt(q), 1e4) / 101)); } return { r, dt }; })();
export const frontAt = (age: number) => FRONT.r[Math.min(FRONT.r.length - 1, Math.max(0, Math.round(age / FRONT.dt)))];
export const arrivesAt = (r: number) => { let lo = 0, hi = FRONT.r.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (FRONT.r[m] < r) lo = m + 1; else hi = m; } return lo * FRONT.dt; };
/** kPa above the air's own pressure. */
export function pressureAt(r: number) { const z = Math.max(r, 0.4) / Math.cbrt(CHARGE); return 85 / z + 300 / (z * z) + 800 / z ** 3; }

/** All holes of this run, by car: `c0` is the player's, and traffic cars go by the name that says which car is in a place at the moment. */
export class HoleLog {
  cars = new Map<string, Hole[]>(); bursts = 0;
  clear() { this.cars.clear(); }
  add(list: Float64Array | undefined, own: number, slots: { slot: number; use: string }[]) {
    if (list) for (let o = 0; o + HOLE <= list.length; o += HOLE) {
      const n = (k: number) => list[o + k], car = n(1), key = car < own ? `c${car}` : slots.find(s => s.slot === car - own)?.use; if (!key) continue;
      const all = this.cars.get(key) ?? this.cars.set(key, []).get(key)!; if (all.length >= MOST) continue;
      all.push({ t: n(0), car, tri: n(2), u: n(3), v: n(4), way: [n(5), n(6), n(7)], size: n(8), kind: n(9), at: [n(10), n(11), n(12)], born: n(13), from: [n(14), n(15), n(16)] });
    }
  }
  /** How many there are at the time `t`: through the metal, only dents, and the smallest and largest hole, mm. */
  count(t: number) {
    let through = 0, marks = 0, small = Infinity, big = 0, pieces = 0;
    for (const all of this.cars.values()) for (const h of all) { if (h.t > t || h.kind === WENT.wave) continue; if (h.kind === WENT.rip) { pieces += h.size; continue; } if (h.kind === WENT.mark) { marks++; continue; } through++; small = Math.min(small, h.size); big = Math.max(big, h.size); }
    return { through, marks, pieces, small: small * 1000, big: big * 1000 };
  }
  /** Where the last shell did the most: the middle of its holes in the car it hit most, and where it burst. */
  worst(t: number) {
    let last = -1; for (const all of this.cars.values()) for (const h of all) if (h.t <= t && h.kind < WENT.wave) last = Math.max(last, h.t);
    let best: Hole[] = [], key = ''; for (const [k, all] of this.cars) { const mine = all.filter(h => h.t <= t && h.t > last - 0.3 && h.kind < WENT.wave); if (mine.length > best.length) { best = mine; key = k; } }
    return best.length ? { key, holes: best } : undefined;
  }
}

type P = [number, number, number];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], times = (a: P, k: number): P => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: P): P => times(a, 1 / (Math.sqrt(dot(a, a)) || 1)), at3 = (p: ArrayLike<number>, i: number): P => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];

const LEFT_OUT = new Set(['anchor', 'seam', 'needle']);
/** The triangles of one kind of car, sorted into boxes. Made once for all cars of the kind. */
export class Finder {
  private cells = new Map<number, number[]>(); private rest: P[]; private index: Map<string, number>;
  private car: CarFile; private body: BodyMesh[];
  constructor(car: CarFile, body: BodyMesh[]) {
    this.car = car; this.body = body;
    this.index = new Map(car.nodes.map((n, i) => [n.id, i])); this.rest = car.nodes.map(n => n.pos as P);
    body.forEach((m, k) => { if (!LEFT_OUT.has(m.kind)) for (let t = 0; t < m.idx.length; t += 3) {
      const p = [0, 1, 2].map(q => at3(m.pos, m.idx[t + q])), lo = [0, 1, 2].map(a => Math.floor(Math.min(p[0][a], p[1][a], p[2][a]) / CELL)), hi = [0, 1, 2].map(a => Math.floor(Math.max(p[0][a], p[1][a], p[2][a]) / CELL));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const c = this.cell(x, y, z), l = this.cells.get(c); if (l) l.push(k * 1048576 + t); else this.cells.set(c, [k * 1048576 + t]); }
    } });
  }
  private cell(x: number, y: number, z: number) { return ((x + 128) * 256 + y + 128) * 256 + z + 128; }
  find(h: Hole): Spot[] {
    const s = this.car.surface[h.tri]; if (!s) return [];
    const [a, b, c] = s.map(id => this.rest[this.index.get(id)!]), e = sub(b, a), f = sub(c, a), n = unit(cross(e, f)), put = (u: number, v: number, w: number): P => [0, 1, 2].map(k => e[k] * u + f[k] * v + n[k] * w) as P;
    const o = put(h.u, h.v, 0), from: P = [a[0] + o[0], a[1] + o[1], a[2] + o[2]], way = unit(put(...h.way)), seen = new Set<number>(), met: { s: number; id: number; u: number; v: number; n: P; e: P; f: P }[] = [];
    for (let d = -DEEP; d <= DEEP; d += CELL / 3) for (const id of this.cells.get(this.cell(...[0, 1, 2].map(k => Math.floor((from[k] + way[k] * d) / CELL)) as P)) ?? []) {
      if (seen.has(id)) continue; seen.add(id);
      const m = this.body[Math.floor(id / 1048576)], t = id % 1048576, p = at3(m.pos, m.idx[t]), E = sub(at3(m.pos, m.idx[t + 1]), p), F = sub(at3(m.pos, m.idx[t + 2]), p), q = cross(way, F), det = dot(E, q); if (Math.abs(det) < 1e-10) continue;
      const g = sub(from, p), u = dot(g, q) / det, w = cross(g, E), v = dot(way, w) / det, far = dot(F, w) / det; if (u < 0 || v < 0 || u + v > 1 || Math.abs(far) > DEEP) continue;
      met.push({ s: far, id, u, v, n: unit(cross(E, F)), e: E, f: F });
    }
    met.sort((p, q) => p.s - q.s); const out: Spot[] = []; let was = -9;
    for (const m of met) {
      if (m.s - was < 0.002 || out.length > 4) continue; was = m.s;
      // As long as it is wide where something went straight in, longer where it came in flat.
      const flat = dot(way, m.n), side: P = [0, 1, 2].map(k => way[k] - m.n[k] * flat) as P, U = dot(side, side) > 1e-4 ? unit(side) : unit(m.e), V = cross(m.n, U), long = Math.min(2.6, 1 / Math.max(Math.abs(flat), 0.3));
      const ee = dot(m.e, m.e), ff = dot(m.f, m.f), ef = dot(m.e, m.f), det = ee * ff - ef * ef || 1, on = (q: P): [number, number] => { const x = dot(q, m.e), y = dot(q, m.f); return [(x * ff - y * ef) / det, (y * ee - x * ef) / det]; };
      const mesh = Math.floor(m.id / 1048576); out.push({ mesh, tri: m.id % 1048576, u: m.u, v: m.v, ax: [...on(times(U, long)), ...on(V)], glass: this.body[mesh].kind === 'glass' });
      if (h.kind === WENT.mark) break; // it got no deeper than the first metal
    }
    return out;
  }
}
const finders = new WeakMap<BodyMesh[], Finder>();

/** What a car that is drawn has to show for this. */
export interface Holed { model: { car: CarFile }; shape: BodyMesh[]; skin: Skin; body: THREE.Group; holes?: HoleMesh; moved?: boolean }

const SHAPE = new THREE.PlaneGeometry(2, 2);
/** The holes of one car: one draw call. */
class HoleMesh {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; private room = 0; shown = -1; of?: Hole[]; private lists: Record<'mid' | 'along' | 'wide' | 'look', THREE.InstancedBufferAttribute>;
  constructor(parent: THREE.Group, material: THREE.Material, order: number) { this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = order; this.lists = this.grow(256); parent.add(this.mesh); }
  private grow(n: number) {
    this.room = n; const g = new THREE.InstancedBufferGeometry(), list = (k: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage), l = { mid: list(3), along: list(3), wide: list(3), look: list(4) };
    g.index = SHAPE.index; g.setAttribute('position', SHAPE.attributes.position); for (const [k, a] of Object.entries(l)) g.setAttribute(k, a);
    this.mesh.geometry.dispose(); this.mesh.geometry = g; return this.lists = l;
  }
  fill(holes: Hole[], t: number, meshes: SkinMesh[]) {
    const need = holes.reduce((n, h) => n + (h.spots?.length ?? 0), 0); if (need > this.room) this.grow(Math.ceil(need * 1.5));
    const { mid, along, wide, look } = this.lists, A = mid.array, B = along.array, C = wide.array, D = look.array; let n = 0;
    for (const [i, h] of holes.entries()) if (h.t <= t && h.spots) for (const s of h.spots) {
      const m = meshes[s.mesh], M = m.matrix, p = m.pos, a = m.idx[s.tri] * 3, b = m.idx[s.tri + 1] * 3, c = m.idx[s.tri + 2] * 3; if (a === b) continue; // the metal around it is gone
      const o = n * 3, r = h.size / 2, [x1, y1, x2, y2] = s.ax;
      for (let k = 0; k < 3; k++) {
        let q = M[12 + k], u = 0, v = 0;
        for (let j = 0; j < 3; j++) { const g = M[j * 4 + k], e = p[b + j] - p[a + j], f = p[c + j] - p[a + j]; q += g * (p[a + j] + e * s.u + f * s.v); u += g * (e * x1 + f * y1); v += g * (e * x2 + f * y2); }
        A[o + k] = q; B[o + k] = u * r; C[o + k] = v * r;
      }
      D[n * 4] = r; D[n * 4 + 1] = s.glass ? 4 : h.kind; D[n * 4 + 2] = (i * 0.618) % 1; D[n * 4 + 3] = 0; n++;
    }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; for (const a of [mid, along, wide, look]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); if (n) a.needsUpdate = true; }
  }
}

export class HoleView {
  private look: THREE.ShaderMaterial; private order: number;
  constructor(order: number, sun: THREE.Vector3) {
    this.order = order;
    // A hole never gets smaller than a dot or two of the picture, or the smallest would only show from 30 cm. Farther away that would be a lie, so it fades.
    this.look = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, uniforms: { tall: { value: 800 }, marked: { value: 0 }, sun: { value: sun.clone().normalize() } },
      vertexShader: `attribute vec3 mid; attribute vec3 along; attribute vec3 wide; attribute vec4 look; uniform float tall, marked; uniform vec3 sun; varying vec2 q; varying vec4 vLook; varying float vLit, vDot;
        void main() {
          vec4 p = modelViewMatrix * vec4(mid, 1.); float dot1 = 2. * max(-p.z, .05) / (projectionMatrix[1][1] * tall), wants = marked > .5 ? 4.5 : mix(1.15, .3, smoothstep(9., 45., -p.z));
          float grow = max(1., wants * dot1 / look.x), reach = look.y > 3.5 ? 9. : 2.4;
          q = position.xy * reach; vLook = look; vDot = dot1 / (look.x * grow);
          vec3 n = normalize(cross(along, wide)), seen = (modelViewMatrix * vec4(n, 0.)).xyz; if (dot(seen, p.xyz) > 0.) n = -n;
          vLit = .38 + .62 * max(0., dot(normalize(mat3(modelMatrix) * n), sun));
          gl_Position = projectionMatrix * (modelViewMatrix * vec4(mid + (along * q.x + wide * q.y) * grow + n * .0012, 1.));
        }`,
      fragmentShader: `uniform float marked; varying vec2 q; varying vec4 vLook; varying float vLit, vDot;
        float edge(float at, float v) { return 1. - smoothstep(at - vDot * .7, at + vDot * .7, v); }
        void main() {
          float kind = vLook.y, r = length(q), a = atan(q.y, q.x), s = vLook.z * 40.; vec4 c = vec4(0.);
          float ragged = 1. + .13 * sin(a * 3. + s) + .09 * sin(a * 7. + s * 2.3) + .05 * sin(a * 13. + s * 5.);
          if (kind > 3.5) { // glass: a white, crushed rim and cracks away from it
            float star = 0.; for (int i = 0; i < 7; i++) { float b = (float(i) + .7 * sin(s + float(i) * 2.1)) * .8976 + .05 * sin(r * 2. + s), d = abs(sin(a - b)) * r, on = step(0., cos(a - b)); star = max(star, on * (1. - smoothstep(.04, .04 + vDot * 1.2 + .03, d)) * (1. - smoothstep(2.5 + 5. * fract(s * .37 + float(i) * .31), 3.5 + 5.5 * fract(s * .37 + float(i) * .31), r))); }
            float crushed = edge(2.3 * ragged, r); c = vec4(vec3(.8 * vLit + .1), max(star * .75, crushed * .7)); float hole = edge(.9 * ragged, r); c = mix(c, vec4(.015, .015, .018, .95), hole);
          } else if (kind > 1.5) { // only a pit: bare metal with a shadow on one side
            float pit = edge(1.05 * ragged, r); c = vec4(vec3(.42 + .22 * sin(a + s)) * vLit * (.55 + .45 * smoothstep(0., 1., r)), pit * .92);
          } else {
            float out1 = kind > .5 ? 1. + .75 * abs(sin(a * 2.5 + s)) : 0., rim = edge((kind > .5 ? 1.12 + .5 * out1 * .8 : 1.42) * (.5 + .5 * ragged), r), soot = (1. - smoothstep(1.2, 2.4, r)) * .4 * step(.012, vLook.x);
            c = vec4(vec3(.02), soot); c = mix(c, vec4(vec3(.72, .72, .7) * vLit * (.75 + .25 * sin(a * 9. + s)), 1.), rim); c = mix(c, vec4(.008, .008, .009, 1.), edge(ragged, r));
          }
          if (marked > .5) { float ring = edge(2.05, r) * (1. - edge(1.6, r)); c = mix(c, kind > 1.5 && kind < 3.5 ? vec4(1., .78, .1, 1.) : vec4(1., .2, .05, 1.), ring); if (kind > 3.5 && r > 2.4) discard; }
          if (c.a < .02) discard; gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
    });
  }
  /** Sorts the bodies of these cars ahead of time, or the first hit would hold up a picture. */
  prepare(cars: Holed[]) { for (const c of cars) if (!finders.has(c.shape)) finders.set(c.shape, new Finder(c.model.car, c.shape)); }
  set marked(on: boolean) { this.look.uniforms.marked.value = +on; }
  get marked() { return this.look.uniforms.marked.value > 0.5; }

  /** Finds places for what is new, as far as there is time for it in this picture, and then puts all holes where the metal is now. */
  update(cars: { view: Holed; key: string; on: boolean }[], log: HoleLog, t: number, tall: number) {
    this.look.uniforms.tall.value = tall; const start = performance.now();
    for (const { view, key, on } of cars) {
      const all = on ? log.cars.get(key) : undefined;
      if (!all?.length) { if (view.holes) { view.holes.mesh.visible = false; view.holes.of = undefined; } continue; }
      let found = false;
      for (const h of all) if (!h.spots) {
        if (performance.now() - start > BUDGET) break;
        let f = finders.get(view.shape); if (!f) finders.set(view.shape, f = new Finder(view.model.car, view.shape));
        h.spots = h.kind >= WENT.wave ? [] : f.find(h); found = true;
        if (h.kind === WENT.wave) this.press(view, h); else for (const s of h.spots) if (s.glass) this.pierceGlass(view.skin, s.mesh, h);
      }
      const n = all.reduce((k, h) => k + +(h.t <= t && !!h.spots), 0), own = view.holes ??= new HoleMesh(view.body, this.look, this.order);
      if (view.moved || found || own.shown !== n || own.of !== all) { own.fill(all, t, view.skin.meshes); own.shown = n; own.of = all; }
      view.moved = false;
    }
  }
  private pierceGlass(skin: Skin, mesh: number, h: Hole) { if (h.kind === WENT.mark) return; if (skin.meshes[mesh].pane !== 'windscreen') skin.breakPane(mesh, 2, h.t); else if (h.size > PUNCHED) skin.breakPane(mesh, 1, h.t); }
  /** The pressure on each window, by its distance and by whether it faces the burst. */
  private press({ skin }: Holed, h: Hole) {
    skin.meshes.forEach((m, i) => {
      if (m.kind !== 'glass') return;
      const n = m.pos.length / 3, mid: P = [0, 0, 0], M = m.matrix; for (let k = 0; k < n * 3; k++) mid[k % 3] += m.pos[k] / n;
      const at = [0, 1, 2].map(k => M[k] * mid[0] + M[4 + k] * mid[1] + M[8 + k] * mid[2] + M[12 + k]) as P, turn = (v: P) => [0, 1, 2].map(k => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2]) as P;
      const normal = turn(unit(at3(m.normal, m.allIdx[0]))), to = sub(h.from, at), r = Math.sqrt(dot(to, to)), facing = dot(unit(to), normal);
      const felt = pressureAt(r) * (1 + Math.max(-0.4, facing)) * (0.15 + 0.85 * h.size), tough = m.pane === 'windscreen' ? TOUGH : 1, when = h.born + arrivesAt(r);
      if (felt > BREAKS * tough) skin.breakPane(i, 2, when); else if (tough > 1 && felt > CRACKS * tough) skin.breakPane(i, 1, when);
    });
  }
}
