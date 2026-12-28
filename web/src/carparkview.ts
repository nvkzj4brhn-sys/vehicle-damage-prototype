// Draws the parking garages: floors, ramps, walls, columns, lamps, lines and signs. Two pieces of geometry for each: what the sky and the sun reach, and the inside, whose light is worked out once and painted on.
import * as THREE from 'three';
import { heightOf, RAIL, rampAt, ramps, rampSteps, SLAB, slabs, SPOT, spot, STOREY, WALL, CLEAR, type CarPark } from './carpark.ts';

const REACH = 700, LINES = 170, BANDS = ['#2f7f86', '#c8892a', '#4c8a45', '#a8473a', '#5a6aa8', '#8a5c94', '#7d7f3a'], CONCRETE = '#b9b6ac', FLOOR = '#8f8d86', CEILING = '#a9a79f';
type V = [number, number, number];
/** Rectangles in the making. */
class Quads {
  at: number[] = []; tint: number[] = []; face: number[] = []; uv: number[] = []; index: number[] = [];
  /** Corners counterclockwise as seen from outside. */
  put(q: V[], colors: number[][], cell?: number[]) {
    const k = this.at.length / 3, a = q[0], b = q[1], c = q[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    q.forEach((p, i) => { this.at.push(...p); this.tint.push(...colors[i % colors.length]); this.face.push(n[0] / l, n[1] / l, n[2] / l); if (cell) this.uv.push(cell[0] + (i === 1 || i === 2 ? cell[2] : 0), cell[1] + (i > 1 ? cell[3] : 0)); }); this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  make() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.face, 3)); if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.index); g.computeBoundingSphere(); return g; }
}
const rgb = (c: string) => { const q = new THREE.Color(c); return [q.r, q.g, q.b]; }, dim = (c: number[], f: number) => c.map(v => v * f);

export class CarParkView {
  readonly group = new THREE.Group(); private near: { x: number; y: number; far: THREE.Mesh[]; close: THREE.Mesh[] }[] = [];
  constructor(parks: CarPark[], ground: (x: number, y: number) => number, order: number) {
    const sun = new THREE.MeshLambertMaterial({ vertexColors: true }), shade = new THREE.MeshBasicMaterial({ vertexColors: true }), { map, cells } = pictures(parks), signs = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    for (const p of parks) {
      const { out, dark, marks } = build(p, ground, cells), mesh = (q: Quads, m: THREE.Material, casts: boolean) => { const o = new THREE.Mesh(q.make(), m); o.castShadow = casts; o.receiveShadow = m === sun; o.renderOrder = order; this.group.add(o); return o; };
      const lines = mesh(marks, signs, false); lines.renderOrder = order + 0.5; this.near.push({ x: p.mid, y: (p.y0 + p.y1) / 2, far: [mesh(out, sun, true), mesh(dark, shade, true)], close: [lines] });
    }
  }
  /** What is far away is left out. */
  look(x: number, y: number) { for (const n of this.near) { const d = Math.hypot(n.x - x, n.y - y); for (const m of n.far) m.visible = d < REACH; for (const m of n.close) m.visible = d < LINES; } }
}

function build(p: CarPark, ground: (x: number, y: number) => number, cells: Map<string, number[]>) {
  const out = new Quads(), dark = new Quads(), marks = new Quads(), deep = p.y1 - p.y0, wide = p.x1 - p.x0, o = p.x1 - p.mid, inner = o - WALL - p.strip, [front, back] = p.ramp, roof = heightOf(p, p.levels), white = [1, 1, 1], conc = rgb(CONCRETE), floor = rgb(FLOOR), ceil = rgb(CEILING);
  const lamps = [0.2, 0.5, 0.8].flatMap(t => p.lanes.map(x => ({ x, v: front + (back - front) * t }))).concat([front - 3.2, back + 3.2].flatMap(v => [-0.62, 0, 0.62].map(t => ({ x: p.mid + t * o, v }))));
  /** How light it is inside: from the open sides, and from the lamps. */
  const light = (x: number, y: number) => { const v = p.side > 0 ? p.y1 - y : y - p.y0, e = Math.min(x - p.x0, p.x1 - x, y - p.y0, p.y1 - y); let l = 0.36 + 0.5 * Math.exp(-Math.max(0, e) / 3.6); for (const k of lamps) l += 0.2 / (1 + ((k.x - x) ** 2 + (k.v - v) ** 2) / 5); return Math.min(1.05, l); };
  const lit = (c: number[], q: V[]) => q.map(a => dim(c, light(a[0], a[1])));
  /** A level piece, `up` or seen from below, in squares so the light can change over it. */
  const plain = (q: Quads, u0: number, u1: number, v0: number, v1: number, z: number, up: boolean, c: number[], shaded: boolean) => {
    const [a, b] = spot(p, u0, v0), [d, e] = spot(p, u1, v1), x0 = Math.min(a, d), x1 = Math.max(a, d), y0 = Math.min(b, e), y1 = Math.max(b, e), n = shaded ? Math.ceil((x1 - x0) / 2.4) : 1, m = shaded ? Math.ceil((y1 - y0) / 2.4) : 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const X0 = x0 + (x1 - x0) * i / n, X1 = x0 + (x1 - x0) * (i + 1) / n, Y0 = y0 + (y1 - y0) * j / m, Y1 = y0 + (y1 - y0) * (j + 1) / m, r: V[] = up ? [[X0, Y0, z], [X1, Y0, z], [X1, Y1, z], [X0, Y1, z]] : [[X0, Y1, z], [X1, Y1, z], [X1, Y0, z], [X0, Y0, z]]; q.put(r, shaded ? lit(c, r) : [c]); }
  };
  /** An upright piece from a to b, seen from its right side. */
  const upright = (q: Quads, a: number[], b: number[], z0: number, z1: number, c: number[], shaded: boolean) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = shaded ? Math.max(1, Math.ceil(l / 3.5)) : 1; for (let i = 0; i < n; i++) { const s = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [A, B] = [s(i / n), s((i + 1) / n)], r: V[] = [[A[0], A[1], z0], [B[0], B[1], z0], [B[0], B[1], z1], [A[0], A[1], z1]]; q.put(r, shaded ? lit(c, r) : [c]); } };
  const box = (q: Quads, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number[], shaded: boolean, top = true) => { upright(q, [x0, y0], [x1, y0], z0, z1, c, shaded); upright(q, [x1, y0], [x1, y1], z0, z1, c, shaded); upright(q, [x1, y1], [x0, y1], z0, z1, c, shaded); upright(q, [x0, y1], [x0, y0], z0, z1, c, shaded); if (top) q.put([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [shaded ? dim(c, light(x0, y0)) : c]); };
  const area = (u0: number, u1: number, v0: number, v1: number) => { const [a, b] = spot(p, u0, v0), [c, d] = spot(p, u1, v1); return [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)] as const; };
  const skin = (k: number) => rgb(BANDS[(k + p.name.charCodeAt(p.name.length - 1)) % BANDS.length]);

  // Floors, from above and below. The roof lies in the sun.
  for (let k = 1; k <= p.levels; k++) for (const [u0, u1, v0, v1] of slabs(p)) { const z = heightOf(p, k), top = k === p.levels; plain(top ? out : dark, u0, u1, v0, v1, z, true, top ? rgb('#a3a199') : floor, !top); plain(dark, u0, u1, v0, v1, z - SLAB, false, ceil, true); }
  // Ramps, and the walls beside them.
  const steps = rampSteps(p); for (const r of ramps(p)) {
    for (let k = 0; k < p.levels; k++) for (let i = 0; i + 1 < steps.length; i++) {
      const open = k === p.levels - 1, a = rampAt(p, r.way, k, steps[i]), b = rampAt(p, r.way, k, steps[i + 1]), [x0, x1] = area(r.u0, r.u1, 0, 1), y = [r.at(steps[i]), r.at(steps[i + 1])].map(v => spot(p, 0, v)[1]), turn = y[0] < y[1], up: V[] = turn ? [[x0, y[0], a], [x1, y[0], a], [x1, y[1], b], [x0, y[1], b]] : [[x0, y[1], b], [x1, y[1], b], [x1, y[0], a], [x0, y[0], a]];
      const stripe = rgb(i % 2 ? '#827f77' : '#8a877f'); (open ? out : dark).put(up, open ? [stripe] : lit(stripe, up)); if (k) { const low = up.map(q => [q[0], q[1], q[2] - SLAB] as V).reverse(); dark.put(low, lit(ceil, low)); }
    }
    const s = r.way ? -1 : 1, i = s * inner, w = s * (inner + 0.24), [x0, x1, y0, y1] = area(Math.min(i, w), Math.max(i, w), front + 0.3, back - 0.3), foot = r.way ? front : back, head = r.way ? back : front, h = r.way ? 1 : -1;
    for (let k = 0; k <= p.levels; k++) { const top = k === p.levels, z = k ? heightOf(p, k) : p.z - 0.8, c = skin(k), q = top ? out : dark; if (top) { box(q, x0, x1, y0, y1, z - 0.02, z + RAIL, conc, false); continue; } const m = heightOf(p, k) + 0.95, n = m + 0.45; box(q, x0, x1, y0, y1, z, m, conc, true, false); box(q, x0, x1, y0, y1, m, n, c, true, false); box(q, x0, x1, y0, y1, n, heightOf(p, k + 1), conc, true, false); }
    const e = area(r.u0, r.u1, Math.min(head - h * 0.5, head - h * 0.3), Math.max(head - h * 0.5, head - h * 0.3)); box(dark, ...e, p.z - 0.8, p.z + STOREY - SLAB - 0.03, conc, true); const f = area(r.u0, r.u1, Math.min(foot - h * 0.2, foot), Math.max(foot - h * 0.2, foot)); box(out, ...f, roof - SLAB, roof + RAIL, conc, false);
  }
  for (const [x, y] of p.columns) for (let k = 0; k < p.levels; k++) { const z = k ? heightOf(p, k) : ground(x, y) - 0.1; box(dark, x - 0.2, x + 0.2, y - 0.2, y + 0.2, z, heightOf(p, k) + 0.75, rgb('#d8b21c'), true, false); box(dark, x - 0.2, x + 0.2, y - 0.2, y + 0.2, heightOf(p, k) + 0.75, heightOf(p, k + 1) - SLAB, conc, true, false); }
  const t = p.tower; for (let k = 0; k < p.levels; k++) box(dark, t.x0, t.x1, t.y0, t.y1, k ? heightOf(p, k) : p.z - 0.8, heightOf(p, k + 1), dim(skin(k), 0.9), true, false); box(out, t.x0, t.x1, t.y0, t.y1, roof - 0.02, roof + 3.1, conc, false);
  // Outside: a band of concrete to each floor, posts, and the gates.
  const gates = p.gates.map(g => [g.x - g.half, g.x + g.half]), sides: { a: number[]; b: number[]; door: number[][] }[] = [{ a: [p.x0, p.y0], b: [p.x1, p.y0], door: p.side < 0 ? gates : [] }, { a: [p.x1, p.y0], b: [p.x1, p.y1], door: [] }, { a: [p.x1, p.y1], b: [p.x0, p.y1], door: p.side > 0 ? gates : [] }, { a: [p.x0, p.y1], b: [p.x0, p.y0], door: [] }];
  for (const { a, b, door } of sides) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], n = [-d[1], d[0]], at = (t: number, i: number) => [a[0] + d[0] * t + n[0] * i, a[1] + d[1] * t + n[1] * i], open = door.map(g => g.map(x => Math.abs(x - a[0])).sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
    const band = (t0: number, t1: number, z0: number, z1: number, c: number[], roofed: boolean) => { upright(out, at(t0, 0), at(t1, 0), z0, z1, c, false); upright(roofed ? dark : out, at(t1, WALL), at(t0, WALL), z0, z1, c, roofed); const [A, B, C, D] = [at(t0, 0), at(t1, 0), at(t1, WALL), at(t0, WALL)]; out.put([[A[0], A[1], z1], [B[0], B[1], z1], [C[0], C[1], z1], [D[0], D[1], z1]], [c]); dark.put([[D[0], D[1], z0], [C[0], C[1], z0], [B[0], B[1], z0], [A[0], A[1], z0]], [dim(c, 0.6)]); };
    let from = 0; for (const [t0, t1] of [...open, [long, long]]) { if (t0 - from > 0.05) band(from, t0, p.z - 1.2, p.z + 1, conc, true); from = t1; } // the ground floor, but for the gates
    for (let k = 1; k <= p.levels; k++) { const z = heightOf(p, k), over = k === 1; band(0, long, z - SLAB - (over ? 0.1 : 0), z + RAIL - 0.35, conc, k < p.levels); upright(out, at(0, -0.03), at(long, -0.03), z + RAIL - 0.35, z + RAIL, skin(0), false); upright(k < p.levels ? dark : out, at(long, WALL), at(0, WALL), z + RAIL - 0.35, z + RAIL, conc, k < p.levels); const [A, B, C, D] = [at(0, -0.03), at(long, -0.03), at(long, WALL), at(0, WALL)]; out.put([[A[0], A[1], z + RAIL], [B[0], B[1], z + RAIL], [C[0], C[1], z + RAIL], [D[0], D[1], z + RAIL]], [conc]); }
    const posts = Math.round(long / 5.2); for (let i = 0; i <= posts; i++) { const m = Math.min(long - 0.2, Math.max(0.2, long * i / posts)); if (open.some(([t0, t1]) => m > t0 - 0.2 && m < t1 + 0.2)) continue; const [A, B] = [at(m - 0.2, -0.02), at(m + 0.2, WALL - 0.02)]; for (let k = 0; k < p.levels; k++) box(out, Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1]), heightOf(p, k) + 0.9, heightOf(p, k + 1) - SLAB + 0.02, conc, false, false); }
    for (const g of open) for (const m of [g[0] - 0.14, g[1] + 0.14]) { const [A, B] = [at(m - 0.14, -0.06), at(m + 0.14, WALL + 0.02)]; box(out, Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1]), p.z - 1.2, p.z + STOREY - SLAB, rgb('#d8b21c'), false, false); }
  }

  // Lamps, lines, arrows and signs. A flat picture: its middle, half sizes and which way its upper edge points.
  const flat = (name: string, x: number, y: number, z: number, hw: number, hh: number, dx: number, dy: number, c = white) => { const r: V[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + dy * i * hw + dx * j * hh, y - dx * i * hw + dy * j * hh, z]); marks.put(r, [c], cells.get(name)!); };
  const sign = (name: string, x: number, y: number, z: number, hw: number, hh: number, nx: number, ny: number, c = white) => marks.put([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x - ny * i * hw, y + nx * i * hw, z + j * hh] as V), [c], cells.get(name)!); // (nx, ny): the way it looks
  const south = p.side, chalk = (k: number, x: number, y: number) => dim([0.92, 0.91, 0.86], k === p.levels ? 1 : light(x, y)); // the lane leads away from the gates
  for (let k = 0; k <= p.levels; k++) {
    const z = heightOf(p, k) + 0.012, top = k === p.levels, on = (x: number, y: number) => (k ? z : ground(x, y) + 0.025);
    if (!top) for (const l of lamps) { const [, y] = spot(p, 0, l.v), h = heightOf(p, k + 1) - SLAB - 0.02; marks.put([[l.x - 0.12, y + 0.75, h], [l.x + 0.12, y + 0.75, h], [l.x + 0.12, y - 0.75, h], [l.x - 0.12, y - 0.75, h]], [[1, 0.98, 0.9]], cells.get('white')!); }
    if (k) for (const b of p.bays) for (let i = 0; i <= b.n; i++) { const x = b.face[0] ? (b.x0 + b.x1) / 2 : b.x0 + i * SPOT, y = b.face[0] ? b.y0 + i * SPOT : (b.y0 + b.y1) / 2; flat('white', x, y, z, 0.055, 2.45, Math.abs(b.face[0]), Math.abs(b.face[1]), chalk(k, x, y)); }
    for (const x of p.lanes) for (const f of [0.22, 0.72]) { const [, y] = spot(p, 0, front + (back - front) * f); flat('ahead', x, y, on(x, y), 0.55, 1.5, 0, -south, chalk(k, x, y)); }
    for (const r of ramps(p)) { const x = p.mid + (r.u0 + r.u1) / 2 * p.up, lead = r.way ? 1 : -1, foot = spot(p, 0, r.at(-2.2 + (r.way ? 0 : 0)))[1], head = spot(p, 0, r.at(back - front + 2.2))[1], [y, dy] = r.way ? [head, -1] : [foot, 1]; if (r.way ? k > 0 : !top) flat('ahead', x, y, on(x, y), 0.5, 1.2, 0, (r.way ? lead * -south * dy * -1 : south * dy), chalk(k, x, y)); }
    // On the walls: which floor this is, and where the ramps lead.
    for (const r of ramps(p)) { const s = r.way ? -1 : 1, x = p.mid + s * (inner - 0.012) * p.up, n = -s * p.up; if (!top) for (const f of [0.12, 0.88]) { const y = spot(p, 0, front + (back - front) * f)[1]; sign('level' + k, x, y, heightOf(p, k) + 1.72, 0.42, 0.42, n, 0, dim(white, 0.92)); } }
    const wall = (v: number, u: number, name: string, n: number) => { const [x, y] = spot(p, u, v); if (!top) sign(name, x, y, heightOf(p, k) + 1.75, 0.95, 0.3, 0, n, white); };
    wall(deep - WALL - 0.02, inner * 0.55, 'up', south); if (k) wall(deep - WALL - 0.02, -inner * 0.55, 'exit', south);
  }
  const face = p.side > 0 ? p.y1 + 0.075 : p.y0 - 0.075; for (const g of p.gates) { sign(g.out ? 'out' : 'in', g.x, face, p.z + CLEAR + 0.72, Math.min(1.9, g.half), 0.34, 0, p.side); sign('max', g.x, face, p.z + CLEAR + 0.2, 1.1, 0.16, 0, p.side); }
  sign(p.name, p.mid - 1.5, face, roof - STOREY * 0.62, 5.2, 0.8, 0, p.side); for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) sign('P', (t.x0 + t.x1) / 2 + nx * ((t.x1 - t.x0) / 2 + 0.03), (t.y0 + t.y1) / 2 + ny * ((t.y1 - t.y0) / 2 + 0.03), roof + 1.65, 1.25, 1.25, nx, ny);
  void wide; return { out, dark, marks };
}

/** All signs on one sheet. */
function pictures(parks: CarPark[]) {
  const c = document.createElement('canvas'), W = c.width = 1024, H = c.height = 1024, g = c.getContext('2d')!, cells = new Map<string, number[]>(), cell = (name: string, x: number, y: number, w: number, h: number, draw: () => void) => { cells.set(name, [(x + 1) / W, 1 - (y + h - 1) / H, (w - 2) / W, (h - 2) / H]); g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(); g.restore(); };
  const text = (t: string, x: number, y: number, size: number, color: string, most?: number) => { g.fillStyle = color; g.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, most); }, fill = (color: string, w: number, h: number) => { g.fillStyle = color; g.fillRect(0, 0, w, h); };
  cell('white', 0, 0, 32, 32, () => fill('#fff', 32, 32)); cell('ahead', 40, 0, 88, 240, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(44, 6); g.lineTo(80, 104); g.lineTo(54, 104); g.lineTo(54, 234); g.lineTo(34, 234); g.lineTo(34, 104); g.lineTo(8, 104); g.fill(); });
  cell('P', 136, 0, 240, 240, () => { fill('#f1efe9', 240, 240); g.fillStyle = '#1c4f9c'; g.fillRect(8, 8, 224, 224); text('P', 120, 128, 210, '#f1efe9'); });
  for (let k = 0; k < 8; k++) cell('level' + k, 384 + (k % 5) * 126, Math.floor(k / 5) * 126, 122, 122, () => { g.fillStyle = '#17191a'; g.beginPath(); g.arc(61, 61, 60, 0, 7); g.fill(); text(String(k), 61, 67, 92, '#f1efe9'); });
  const board = (name: string, x: number, y: number, w: number, h: number, back: string, front: string, words: string, arrow = 0) => cell(name, x, y, w, h, () => { fill(back, w, h); text(words, w / 2 + (arrow ? 26 : 0), h / 2 + 4, h * 0.7, front, w - 30 - Math.abs(arrow) * 60); if (arrow) { const m = 40; g.fillStyle = front; g.beginPath(); g.moveTo(m, arrow > 0 ? 16 : h - 16); g.lineTo(m + 26, h / 2); g.lineTo(m - 26, h / 2); g.fill(); g.fillRect(m - 9, arrow > 0 ? h / 2 - 1 : 16, 18, h / 2 - 15); } });
  board('in', 0, 260, 500, 90, '#1c4f9c', '#f1efe9', 'PARKING'); board('out', 512, 260, 500, 90, '#17191a', '#f1efe9', 'EXIT ONLY'); board('max', 0, 360, 500, 72, '#e3c21a', '#17191a', `MAX ${CLEAR.toFixed(1)} m`); board('up', 0, 444, 380, 120, '#1c4f9c', '#f1efe9', 'MORE', 1); board('exit', 400, 444, 380, 120, '#2c6b3a', '#f1efe9', 'EXIT', -1);
  parks.forEach((p, k) => board(p.name, (k % 1) * 1024, 576 + k * 78, 500, 77, '#f1efe9', '#1c4f9c', p.name.toUpperCase()));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return { map, cells };
}
