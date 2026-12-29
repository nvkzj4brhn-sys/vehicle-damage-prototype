// Draws the city: the ground in squares, all buildings, everything along the streets, traffic lights, trains, and the cars that are parked. Works in the physics' z-up space.
// Thousands of things of one shape go to the graphics card in one piece. Which of them can be seen is only looked at again after the camera has gone or turned some way.
import * as THREE from 'three';
import { CarParkView } from './carparkview.ts';
import { bridgeView } from './citybridge.ts';
import { sightView, type SightView } from './citysightview.ts';
import { levelAt, ROUND } from './city.ts';
import { BOX, NEARBY, PLAIN, plate, REACH, shapeOf, Signs, TUBE } from './cityshapes.ts';
import { groundPaint, roofPaint, roofShadow, wallPaint, wallShadow } from './citypaint.ts';
import { propsOf, type PropPiece } from './cityprops.ts';
import { RAIL_Y } from './cityplan.ts';
import { shadeOf } from './cityshade.ts';
import { groundAt, type Land } from './land.ts';
import { sendFirst } from './crowd.ts';
import type { RailState } from './rail.ts';
import { portals, track, TrainView } from './trainview.ts';

const CELL = 50, WIDE = 500, CLOSE = 95;    // m: squares for things and for buildings, and within which things throw shadows
const AGAIN = 9, TURNED = 0.16, SPARE = 0.3; // m and rad the camera moves before that is looked at again; rad more than the picture shows
/** Where the camera is and which way it looks, in physics axes. `half`: half of what it sees from side to side, rad. */
export interface Eye { x: number; y: number; z: number; dx: number; dy: number; dz: number; half: number }

/** Lists of things by squares, and which squares can be seen from somewhere. */
export class Squares<T> {
  readonly all = new Map<number, { x: number; y: number; what: T }>(); private size: number; private make: () => T; private last = { x: 1e9, y: 0, dx: 0, dy: 0 };
  constructor(size: number, make: () => T) { this.size = size; this.make = make; }
  at(x: number, y: number): T { const i = Math.floor(x / this.size), j = Math.floor(y / this.size), key = i * 4096 + j; let c = this.all.get(key); if (!c) this.all.set(key, c = { x: (i + 0.5) * this.size, y: (j + 0.5) * this.size, what: this.make() }); return c.what; }
  /** Whether enough has changed to look again. */
  due(e: Eye, force = false) {
    const l = this.last, flat = Math.hypot(e.dx, e.dy) || 1e-6, dx = e.dx / flat, dy = e.dy / flat; if (!force && Math.hypot(e.x - l.x, e.y - l.y) < AGAIN && dx * l.dx + dy * l.dy > Math.cos(TURNED)) return false;
    this.last = { x: e.x, y: e.y, dx, dy }; return true;
  }
  /** Calls `use` with every square in view up to `far`, and how far it is. */
  see(e: Eye, far: number, use: (what: T, d: number) => void) {
    const flat = Math.hypot(e.dx, e.dy), dx = e.dx / (flat || 1), dy = e.dy / (flat || 1), all = flat < 0.55, r = this.size * 0.71;
    for (const c of this.all.values()) { const x = c.x - e.x, y = c.y - e.y, d = Math.hypot(x, y); if (d > far + r) continue; if (!all && d > r + 60 && Math.acos(Math.max(-1, Math.min(1, (x * dx + y * dy) / d))) > e.half + SPARE + Math.asin(Math.min(1, r / d))) continue; use(c.what, Math.max(0, d - r)); }
  }
}

/** Things of one shape: `m` their places, `t` four numbers each for colour and so on. */
interface Bundle { look: number; m: Float32Array; t: Float32Array; n: number }
interface Look { key: string; near: THREE.InstancedMesh; far?: THREE.InstancedMesh; tintNear: THREE.InstancedBufferAttribute; tintFar?: THREE.InstancedBufferAttribute; reach: number; nears: number; fars: number }
/** What a piece is drawn as: which looks, each with its own offset and size. */
interface Drawn { look: number; own: THREE.Matrix4; tint: number[]; cell?: Bundle; index: number }

export class CityView {
  readonly group = new THREE.Group();
  private land: Land; private looks: Look[] = []; private cells = new Squares<Bundle[]>(CELL, () => []); private pieces: Drawn[][] = []; private hidden = new Set<number>(); private booms: { piece: number; crossing: number; pivot: number[]; yaw: number; long: number }[] = [];
  private clock = { time: { value: 0 }, now: { value: 0 }, gates: { value: new Float32Array(16) } }; private train: TrainView; private wires: { at: THREE.BufferAttribute; of: Map<number, number[]> };
  private parks: CarParkView; readonly shade: THREE.DataTexture; private sun = new THREE.Vector3(-5, 11, 7); private fresh = true; private was?: Float32Array;

  constructor(land: Land, order: { ground: number; things: number; glass: number }) {
    this.land = land; const city = land.city!, { group } = this, sun = [this.sun.x, -this.sun.z, this.sun.y], shade = this.shade = shadeOf(city, sun), paint = groundPaint(shade);
    // The ground.
    for (const c of city.chunks) {
      const g = new THREE.BufferGeometry(), look = new THREE.InterleavedBuffer(c.look, 4); g.setAttribute('position', new THREE.BufferAttribute(c.place, 3)); g.setAttribute('info', new THREE.BufferAttribute(c.info, 4)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(look, 3, 0, true)); g.setAttribute('kind', new THREE.InterleavedBufferAttribute(look, 1, 3)); g.setIndex(new THREE.BufferAttribute(c.index, 1));
      const [x0, y0, z0, x1, y1, z1] = c.box; g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2); const m = new THREE.Mesh(g, paint); m.receiveShadow = true; m.castShadow = c.high; m.renderOrder = order.ground; group.add(m);
    }
    const bridge = bridgeView(land, (x, y) => groundAt(land.height, x, y)[0], order.things); if (bridge) group.add(bridge); this.sights = sightView(city, order.things); group.add(this.sights.group);
    this.build(order.things); this.parks = new CarParkView(city.carparks, (x, y) => levelAt(land, x, y), order.things); group.add(this.parks.group); const things = thingPaint(this.clock), flat = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, things); m.receiveShadow = true; m.renderOrder = order.things; g.computeBoundingSphere(); group.add(m); return m; };
    const high = (x: number) => groundAt(land.height, x, RAIL_Y)[0] + 0.01; flat(track(high)); flat(portals(high)); this.train = new TrainView(things, high, order.things); group.add(this.train.group);

    // Everything along the streets. First how many of each there are, then where.
    const names = city.names, boards = [...new Set(city.things.filter(t => t.kind === 'board').map(t => t.text!))], signs = new Signs(names, boards), glass = new THREE.MeshLambertMaterial({ color: '#cfe3e4', transparent: true, opacity: 0.32, depthWrite: false }), pictures = signPaint(signs.map);
    const makers = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; n: number }>(), index = new Map<string, number>(), M = new THREE.Matrix4(), all: { m: THREE.Matrix4; d: Drawn }[] = [], turn = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
    const use = (key: string, make: () => THREE.BufferGeometry, m: THREE.Material = things) => { let k = index.get(key); if (k === undefined) { index.set(key, k = index.size); makers.set(key, { g: make(), m, n: 0 }); } makers.get(key)!.n++; return k; };
    const own = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z), rgb = (c: string, w = 0) => { const q = new THREE.Color(c); return [q.r, q.g, q.b, w]; };
    const picture = (name: string, o: THREE.Matrix4, both = false): Drawn => { const c = signs.cell(name); return { look: use('plate', plate, pictures), own: o, tint: [c[0], c[1], both ? c[2] + 2 : c[2], c[3]], index: 0 }; };
    const pick = (l: string[], k: number) => l[(k * 7919 + 3) % 101 % l.length];
    const drawn = (look: string, h: number[], k: number, tint?: number[]): Drawn => {
      const plain = PLAIN[look]; if (plain) return plain[0] === 'tube' ? { look: use('tube', TUBE), own: own(0, 0, 0, h[0], h[0], h[2]), tint: rgb(plain[1]), index: 0 } : { look: use('box', BOX), own: own(0, 0, 0, h[0], h[1], h[2]), tint: rgb(plain[1]), index: 0 };
      if (look === 'lamparm') return { look: use(look, () => shapeOf(look, [1.5, 0.07, 0.05])), own: own(0, 0, 0, h[0] / 1.5), tint: rgb('#ffffff'), index: 0 };
      if (look === 'shelterglass') return { look: use('glass', () => shapeOf('glass', h), glass), own: own(0, 0, 0), tint: rgb('#ffffff'), index: 0 };
      const key = look === 'boom' || look === 'porch' ? look + h[0] : look; return { look: use(key, () => shapeOf(look, h)), own: own(0, 0, 0), tint: tint ?? rgb(TINTS[look] ? pick(TINTS[look], k) : '#ffffff'), index: 0 };
    };
    const lights = city.lights, wired: { x: number; y: number; z: number; yaw: number; piece: number }[] = []; let count = 0;
    propsOf(land).forEach((f, k) => {
      let plates = 0; if (f.boom) { const p = f.pieces[f.boom.piece]; this.booms.push({ piece: count + f.boom.piece, crossing: f.boom.crossing, pivot: f.boom.pivot, yaw: f.boom.yaw, long: Math.hypot(p.at[0] - f.boom.pivot[0], p.at[1] - f.boom.pivot[1]) }); }
      const light = city.signals[f.thing.b], beat = light && (f.thing.kind === 'signal' || f.thing.kind === 'signalarm') ? lights[light[0]].shift + (light[1] ? ROUND / 2 : 0) : 0;
      for (const p of f.pieces) {
        const h = p.half, list: Drawn[] = p.look.startsWith('sign-') ? [picture(p.look, own(0, 0, 0, h[0], h[1], h[2]))] : p.look === 'nameplate' ? [picture('name-' + (plates++ ? f.thing.b : f.thing.a), own(0, 0, 0, 0.012, h[0], h[2]).premultiply(turn), true)] : p.look === 'crossbuck' ? [picture('crossbuck', own(0, 0, 0, 0.012, h[1], h[2]))]
          : p.look === 'pricesign' ? [drawn(p.look, h, k), picture('prices', own(0, 0, 0.72, 0.146, 0.88, 1.7), true)] : [drawn(p.look, h, k, p.look === 'signalhead' ? [1, 1, 1, beat] : p.look === 'crosslights' ? [1, 1, 1, f.thing.a] : undefined)];
        const at = placed(p, M); for (const d of list) all.push({ m: new THREE.Matrix4().multiplyMatrices(at, d.own), d }); this.pieces.push(list); if (p.look === 'crossarm') wired.push({ x: p.at[0], y: p.at[1], z: p.at[2], yaw: p.yaw, piece: count }); count++;
      }
    });
    // What nothing can hit.
    city.things.forEach((t, k) => {
      const z = groundAt(land.height, t.x, t.y)[0] + t.up, stand = (d: Drawn, up = 0) => all.push({ m: new THREE.Matrix4().makeRotationZ(t.yaw).setPosition(t.x, t.y, z + up).multiply(d.own), d });
      if (t.kind === 'bush') { const d = drawn('bush', [], k); d.own = own(0, 0, 0, t.a, t.a, t.a * (0.8 + 0.4 * ((k * 0.618) % 1))); stand(d); }
      else if (t.kind === 'porch') stand(drawn('porch', [t.a], k)); else if (t.kind === 'garagedoor' || t.kind === 'fountain') stand(drawn(t.kind, [], k));
      else if (t.kind === 'canopypost') { const h = (t.a || 4.95) / 2; stand(drawn('canopypost', [0.13, 0.13, h], k), h); } else if (t.kind === 'clock') stand(picture('clock', own(0, 0, 0, 0.06, 1.5, 1.5))); else if (t.kind === 'board') stand(picture('board-' + t.text, own(0, 0, 0, 0.1, t.a / 2, t.b / 2)));
      else if (t.kind === 'beam') all.push({ m: new THREE.Matrix4().makeRotationZ(t.yaw).setPosition(t.x, t.y, t.b - 0.38).multiply(own(0, 0, 0, t.a, 0.85, 0.42)), d: drawn('beam', [1, 1, 1], k) });
    });
    for (const [key, { g, m, n }] of makers) {
      const kind = key.replace(/[\d.]+$/, ''), reach = REACH[kind] ?? NEARBY, two = reach > NEARBY + 30, mesh = (shadow: boolean) => { const o = new THREE.InstancedMesh(shadow ? g : g.clone(), m, n + (shadow ? 8 : 0)), t = new THREE.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count * 4), 4); o.geometry.setAttribute('tint', t); for (const a of [o.instanceMatrix, t]) a.setUsage(THREE.DynamicDrawUsage); o.count = 0; o.frustumCulled = false; o.castShadow = shadow && m !== glass; o.receiveShadow = shadow; o.renderOrder = m === glass ? order.glass : order.things; group.add(o); return [o, t] as const; };
      const [near, tintNear] = mesh(true), far = two ? mesh(false) : undefined; this.looks.push({ key, near, tintNear, far: far?.[0], tintFar: far?.[1], reach, nears: 0, fars: 0 });
    }
    // Into squares, all of one look behind each other.
    const lists = new Map<Bundle[], Map<number, { m: THREE.Matrix4; d: Drawn }[]>>();
    for (const a of all) { const c = this.cells.at(a.m.elements[12], a.m.elements[13]); let l = lists.get(c); if (!l) lists.set(c, l = new Map()); const q = l.get(a.d.look); if (q) q.push(a); else l.set(a.d.look, [a]); }
    for (const [c, l] of lists) for (const [look, q] of l) { const b: Bundle = { look, m: new Float32Array(q.length * 16), t: new Float32Array(q.length * 4), n: q.length }; q.forEach((a, i) => { a.m.toArray(b.m, i * 16); b.t.set(a.d.tint, i * 4); a.d.cell = b; a.d.index = i; }); c.push(b); }
    this.wires = this.wire(wired);
  }

  /** Buildings, roofs, tanks and pillars. */
  private build(order: number) {
    const city = this.land.city!, walls = wallPaint(), roofs = roofPaint(), dark = wallShadow(), slanted = roofShadow(), c = new THREE.Color();
    const block = new THREE.BoxGeometry(2, 2, 1).translate(0, 0, 0.5), gable = new THREE.BufferGeometry();
    gable.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 1, 0, -1, 1, 0, -1, 0, 1, 1, 0, 1, 1, -1, 0, 1, 1, 0, 1, 0, 1, -1, 1, 0, -1, -1, 0, -1, 0, 1], 3)); gable.setAttribute('normal', new THREE.Float32BufferAttribute([...Array(4).fill([0, -1, 0]), ...Array(4).fill([0, 1, 0]), ...Array(3).fill([1, 0, 0]), ...Array(3).fill([-1, 0, 0])].flat(), 3)); gable.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 11, 12, 13]);
    const many = <T extends { x: number; y: number; z: number; h: number; hx: number; hy: number }>(list: T[], shape: THREE.BufferGeometry, m: THREE.Material, shadow: THREE.Material, fill: (o: T) => number[][]) => {
      const squares = new Map<string, T[]>(); for (const o of list) { const k = Math.floor(o.x / WIDE) + ',' + Math.floor(o.y / WIDE), l = squares.get(k); if (l) l.push(o); else squares.set(k, [o]); }
      for (const l of squares.values()) {
        const g = new THREE.InstancedBufferGeometry(), rows = l.map(fill); g.setIndex(shape.index); g.setAttribute('position', shape.attributes.position); g.setAttribute('normal', shape.attributes.normal); ['at', 'size', 'coat', 'more'].slice(0, rows[0].length).forEach((n, k) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap(r => r[k])), 4))); g.instanceCount = l.length;
        const b = new THREE.Box3(); for (const o of l) { const r = Math.hypot(o.hx, o.hy); b.expandByPoint(new THREE.Vector3(o.x - r, o.y - r, o.z - 2)); b.expandByPoint(new THREE.Vector3(o.x + r, o.y + r, o.z + o.h)); } g.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); g.boundingBox = b;
        const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.customDepthMaterial = shadow; o.renderOrder = order; this.group.add(o);
      }
    };
    many(city.parts.filter(p => !p.hollow), block, walls, dark, p => { c.set(p.color); return [[p.x, p.y, p.z, p.yaw], [p.hx, p.hy, p.low, p.h], [c.r, c.g, c.b, p.look], [p.seed, +p.shop, 0, 0]]; });
    many(city.roofs, gable, roofs, slanted, r => { c.set(r.color); return [[r.x, r.y, r.z, r.yaw], [r.hx, r.hy, r.h, 0], [c.r, c.g, c.b, 0]]; });
    const round = [...city.rounds.map(r => ({ x: r.x, y: r.y, r: r.r, from: r.z + (r.low || -1), to: r.z + r.h, color: r.color })), ...city.columns.map(k => ({ x: k.x, y: k.y, r: k.r, from: groundAt(this.land.height, k.x, k.y)[0] - 1, to: k.top, color: '#a8a497' }))], tubes = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 24).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial(), round.length);
    round.forEach((r, i) => { tubes.setMatrixAt(i, new THREE.Matrix4().makeScale(r.r, r.r, r.to - r.from).setPosition(r.x, r.y, (r.from + r.to) / 2)); tubes.setColorAt(i, c.set(r.color)); }); tubes.frustumCulled = false; tubes.castShadow = tubes.receiveShadow = true; tubes.renderOrder = order; this.group.add(tubes);
  }

  /** Lines between the wooden poles of the suburbs, three to each stretch. They go when a pole falls. */
  private wire(poles: { x: number; y: number; z: number; yaw: number; piece: number }[]) {
    const p: number[] = [], of = new Map<number, number[]>(), note = (piece: number, k: number) => { const l = of.get(piece); if (l) l.push(k); else of.set(piece, [k]); }, STEPS = 5;
    for (let i = 0; i + 1 < poles.length; i++) {
      const a = poles[i], b = poles[i + 1], d = Math.hypot(b.x - a.x, b.y - a.y); if (d > 47 || Math.cos(a.yaw - b.yaw) < 0.75) continue;
      for (const o of [-1, -0.45, 1]) { const end = (q: typeof a) => [q.x + Math.cos(q.yaw) * o, q.y + Math.sin(q.yaw) * o, q.z + 0.16], s = end(a), t = end(b); for (let k = 0; k < STEPS; k++) { note(a.piece, p.length); note(b.piece, p.length); for (const u of [k / STEPS, (k + 1) / STEPS]) p.push(s[0] + (t[0] - s[0]) * u, s[1] + (t[1] - s[1]) * u, s[2] + (t[2] - s[2]) * u - 2.6 * u * (1 - u)); } }
    }
    const g = new THREE.BufferGeometry(), at = new THREE.Float32BufferAttribute(p, 3); g.setAttribute('position', at); at.setUsage(THREE.DynamicDrawUsage); (at as THREE.BufferAttribute & { whole?: Float32Array }).whole = (at.array as Float32Array).slice();
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying float vFar; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vFar = length(p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float vFar; void main() { gl_FragColor = vec4(0.03, 0.032, 0.035, 0.8 * smoothstep(230.0, 25.0, vFar)); }' })); m.frustumCulled = false; m.renderOrder = 5.2; this.group.add(m);
    return { at, of };
  }

  /** `rail`, `time`: as in a Snapshot, between `old` and that. `stirred`: what has been hit, the same way. */
  update(e: Eye, now: number, state: { rail?: RailState; time?: number }, old: { rail?: RailState } | undefined, u: number, stirred: Float32Array | undefined, was: Float32Array | undefined, us: number) {
    const { rail, time = 0 } = state; this.clock.time.value = time % ROUND; this.clock.now.value = now % 60; rail?.gates.forEach((g, k) => { this.clock.gates.value[k] = +g.on; });
    this.train.update(rail, old?.rail, u); this.sights.step(now);
    if (stirred !== this.was) { this.was = stirred; this.stir(stirred); }
    const again = this.cells.due(e, this.fresh); if (again) { this.gather(e); this.parks.look(e.x, e.y); } this.fresh = false; this.loose(rail, old?.rail, u, stirred, was, us, again);
  }
  /** What has been hit leaves its place in the lists. */
  private stir(stirred: Float32Array | undefined) {
    const now = new Set<number>(this.booms.map(b => b.piece)); if (stirred) for (let o = 0; o < stirred.length; o += 8) if (this.pieces[stirred[o]]) now.add(stirred[o]);
    let changed = false; const put = (piece: number, on: boolean) => { changed = true; for (const d of this.pieces[piece]) { const o = d.index * 16, m = d.cell!.m; for (let k = 0; k < 12; k++) m[o + k] = on ? this.home(d, o)[k] : 0; } this.cut(piece, on); };
    for (const p of now) if (!this.hidden.has(p)) { for (const d of this.pieces[p]) this.home(d, d.index * 16); put(p, false); } for (const p of this.hidden) if (!now.has(p)) put(p, true);
    this.hidden = now; if (changed) this.fresh = true;
  }
  private sights: SightView;
  private homes = new Map<Drawn, Float32Array>();
  private home(d: Drawn, o: number) { let h = this.homes.get(d); if (!h) this.homes.set(d, h = d.cell!.m.slice(o, o + 16)); return h; }
  private cut(piece: number, on: boolean) { const l = this.wires.of.get(piece); if (!l) return; const { at } = this.wires, a = at.array as Float32Array, whole = (at as THREE.BufferAttribute & { whole?: Float32Array }).whole!; for (const k of l) for (let q = 0; q < 6; q++) a[k + q] = on ? whole[k + q] : 0; at.needsUpdate = true; }

  private gather(e: Eye) {
    for (const l of this.looks) l.nears = l.fars = 0;
    this.cells.see(e, 720, (list, d) => { for (const b of list) { const l = this.looks[b.look]; if (d > l.reach) continue; if (d < CLOSE || !l.far) { (l.near.instanceMatrix.array as Float32Array).set(b.m, l.nears * 16); (l.tintNear.array as Float32Array).set(b.t, l.nears * 4); l.nears += b.n; } else { (l.far.instanceMatrix.array as Float32Array).set(b.m, l.fars * 16); (l.tintFar!.array as Float32Array).set(b.t, l.fars * 4); l.fars += b.n; } } });
    for (const l of this.looks) { l.near.count = l.nears; l.near.visible = l.nears > 0; if (l.nears) { sendFirst(l.near.instanceMatrix, l.nears); sendFirst(l.tintNear, l.nears); } if (l.far) { l.far.count = l.fars; l.far.visible = l.fars > 0; if (l.fars) { sendFirst(l.far.instanceMatrix, l.fars); sendFirst(l.tintFar!, l.fars); } } }
  }
  /** Booms and what is lying about, behind those that stand. */
  private loose(rail: RailState | undefined, old: RailState | undefined, u: number, stirred: Float32Array | undefined, was: Float32Array | undefined, us: number, again: boolean) {
    const more = new Map<number, number>(), M = new THREE.Matrix4(), T = new THREE.Matrix4(), at = new THREE.Vector3(), to = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), broken = new Set<number>(), moving = !!stirred && !!was && us < 1 && stirred !== was && stirred.length === was.length;
    const put = (piece: number) => { for (const d of this.pieces[piece]) { const l = this.looks[d.look], n = l.nears + (more.get(d.look) ?? 0); if (n >= l.near.instanceMatrix.count) continue; T.multiplyMatrices(M, d.own).toArray(l.near.instanceMatrix.array, n * 16); (l.tintNear.array as Float32Array).set(d.tint, n * 4); more.set(d.look, n + 1 - l.nears); } };
    if (stirred) for (let o = 0; o < stirred.length; o += 8) { const p = stirred[o]; if (!this.pieces[p]) continue; broken.add(p); at.fromArray(stirred, o + 1); q.fromArray(stirred, o + 4); if (moving && was![o] === p) { at.lerp(to.fromArray(was!, o + 1), 1 - us); q.slerp(r.fromArray(was!, o + 4), 1 - us); } M.compose(at, q, one); put(p); }
    for (const b of this.booms) { if (broken.has(b.piece)) continue; const g = rail?.gates[b.crossing].angle ?? 1.48, h = old?.gates[b.crossing].angle ?? g, a = h + (g - h) * u, c = Math.cos(a), s = Math.sin(a), x = Math.cos(b.yaw), y = Math.sin(b.yaw); M.set(c * x, -y, -s * x, b.pivot[0] + c * x * b.long, c * y, x, -s * y, b.pivot[1] + c * y * b.long, s, 0, c, b.pivot[2] + s * b.long, 0, 0, 0, 1); put(b.piece); }
    this.looks.forEach((l, k) => { const n = more.get(k) ?? 0; if (!n && l.near.count === l.nears) return; l.near.count = l.nears + n; l.near.visible = l.near.count > 0; if (again) { sendFirst(l.near.instanceMatrix, l.near.count); sendFirst(l.tintNear, l.near.count); } else for (const a of [l.near.instanceMatrix, l.tintNear]) { a.clearUpdateRanges(); a.addUpdateRange(l.nears * a.itemSize, n * a.itemSize); a.needsUpdate = true; } });
  }
  /** Height of what one can stand on there. */
  level(x: number, y: number, z?: number) { return levelAt(this.land, x, y, z); }
}
const TINTS: Record<string, string[]> = { newsbox: ['#b3261f', '#1c4f9c', '#d9a31a', '#1f6a3f'], mailhead: ['#23282a', '#dfe0dc', '#7a8084', '#5b2a22', '#2f4a3b'], fence: ['#a58a66', '#8f7a5c', '#c9c2b2', '#b59a72'], dumpster: ['#2f5a3b', '#2f4f6a', '#4a5054'], porch: ['#7a1f1a', '#1f3a52', '#2f4a36', '#5b3a24', '#d9d6cc', '#23282a', '#8a5a2a'], bush: ['#4d6b2c', '#5d7a35', '#3f5c2a', '#6f8240', '#4a6638'] };
/** Of a piece that stands where it was put. */
function placed(p: PropPiece, m: THREE.Matrix4) { return m.makeRotationZ(p.yaw).setPosition(p.at[0], p.at[1], p.at[2]); }

/** For all things along the streets: colours from their points, partly from each single one, and lights that know by themselves when to shine. */
function thingPaint(clock: { time: { value: number }; now: { value: number }; gates: { value: Float32Array } }) {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { time: clock.time, now: clock.now, gates: clock.gates });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 look, lens, tint; uniform float time, now, gates[16]; varying vec3 vLook, vGlow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vLook = mix(look.rgb, look.rgb * tint.rgb, look.a); vGlow = vec3(0.0);
      if (lens.w > 0.5) {
        float t = mod(time + tint.w, ${ROUND.toFixed(1)}), lit = lens.w < 1.5 ? step(20.0, t) : lens.w < 2.5 ? step(17.0, t) * step(t, 20.0) + step(${(ROUND - 1.2).toFixed(1)}, t) : lens.w < 3.5 ? step(t, 17.0) : lens.w < 5.5 ? gates[int(tint.w + 0.5)] * step(0.5, fract(now * 0.9 + (lens.w - 4.0) * 0.5)) : 0.8;
        vGlow = lit * (lens.w < 1.5 ? vec3(1.5, 0.10, 0.06) : lens.w < 2.5 ? vec3(1.5, 0.72, 0.05) : lens.w < 3.5 ? vec3(0.08, 1.15, 0.42) : lens.w < 5.5 ? vec3(1.7, 0.10, 0.06) : vec3(1.2, 1.15, 0.95));
        #ifdef USE_INSTANCING
          transformed += lit * lens.xyz * clamp(distance((modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz, cameraPosition) / 55.0 - 1.0, 0.0, 2.2); // a light is seen from farther away than the lamp it is in
        #endif
      }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLook, vGlow;').replace('#include <map_fragment>', 'diffuseColor.rgb *= vLook;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;');
  };
  m.customProgramCacheKey = () => 'city things'; return m;
}
/** Plates with pictures. `tint`: where the picture lies in the large one, its width 2 more if it is on both sides. */
function signPaint(map: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.1 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint; attribute float side; varying float vBack;').replace('#include <uv_vertex>', '#include <uv_vertex>\nfloat both = step(1.5, tint.z); vMapUv = vEmissiveMapUv = tint.xy + uv * vec2(tint.z - 2.0 * both, tint.w); vBack = side * (1.0 - both);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBack;').replace('#include <map_fragment>', '#include <map_fragment>\nif (vBack > 0.5) diffuseColor.rgb = vec3(0.30, 0.31, 0.32);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vBack > 0.5) totalEmissiveRadiance = vec3(0.0);');
  };
  m.customProgramCacheKey = () => 'city signs'; return m;
}
