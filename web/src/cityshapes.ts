// The shapes of everything along the streets of the city, made of simple bodies with a colour at every point, and the pictures on signs. Which pieces there are is in cityprops.ts.
import * as THREE from 'three';

/** Simple bodies put together. `share`: how much of the colour comes from the single piece instead. `lens`: 1 red, 2 yellow, 3 green light of a traffic light, 4 and 5 the two of a level crossing, 6 a white light. */
export class Shape {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private l: number[] = []; private i: number[] = [];
  private point(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, share: number, lens: number[] = [0, 0, 0, 0]) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b, share); this.l.push(...lens); return this.p.length / 3 - 1; }
  /** A box around (x, y, z), half as large as given; its top `top` times as large as its foot. */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, color: string, { share = 0, top = 1, topY = top, yaw = 0, pitch = 0 }: { share?: number; top?: number; topY?: number; yaw?: number; pitch?: number } = {}) {
    const c = new THREE.Color(color), a = Math.cos(yaw), b = Math.sin(yaw), e = Math.cos(pitch), f = Math.sin(pitch), turn = (u: number, v: number, w: number) => { const p = u * e + w * f, q = w * e - u * f; return [a * p - b * v, b * p + a * v, q]; };
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const N = turn(nx, ny, nz), k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const q = nx ? [nx, u * nx, v] : ny ? [-u * ny, ny, v] : [u * nz, v, nz], t = q[2] > 0 ? [top, topY] : [1, 1], P = turn(q[0] * hx * t[0], q[1] * hy * t[1], q[2] * hz); return this.point(x + P[0], y + P[1], z + P[2], N[0], N[1], N[2], c, share); });
      this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    }
    return this;
  }
  /** Round, from (x, y, z) on, `long` along one of the axes. */
  tube(x: number, y: number, z: number, r0: number, r1: number, long: number, color: string, { n = 8, axis = 'z', share = 0, caps = true }: { n?: number; axis?: 'x' | 'y' | 'z'; share?: number; caps?: boolean } = {}) {
    const c = new THREE.Color(color), put = (u: number, v: number, w: number): [number, number, number] => (axis === 'z' ? [u, v, w] : axis === 'x' ? [w, u, v] : [v, w, u]), at = (u: number, v: number, w: number, a: number, b: number, d: number) => { const P = put(u, v, w), N = put(a, b, d); return this.point(x + P[0], y + P[1], z + P[2], N[0], N[1], N[2], c, share); };
    const slope = (r0 - r1) / long, ring: number[][] = [];
    for (let k = 0; k <= n; k++) { const w = k / n * Math.PI * 2, a = Math.cos(w), b = Math.sin(w); ring.push([at(a * r0, b * r0, 0, a, b, slope), at(a * r1, b * r1, long, a, b, slope)]); }
    for (let k = 0; k < n; k++) this.i.push(ring[k][0], ring[k + 1][0], ring[k + 1][1], ring[k][0], ring[k + 1][1], ring[k][1]);
    if (caps) for (const [r, w, s] of [[r0, 0, -1], [r1, long, 1]]) if (r > 1e-3) { const m = at(0, 0, w, 0, 0, s), e = Array.from({ length: n }, (_, k) => at(r * Math.cos(k / n * Math.PI * 2), r * Math.sin(k / n * Math.PI * 2), w, 0, 0, s)); e.forEach((v, k) => { const t = e[(k + 1) % n]; this.i.push(...(s > 0 ? [m, v, t] : [m, t, v])); }); }
    return this;
  }
  /** A round light that looks along x. */
  lens(x: number, y: number, z: number, r: number, color: string, kind: number, n = 10) {
    const c = new THREE.Color(color), m = this.point(x, y, z, 1, 0, 0, c, 0, [0, 0, 0, kind]), e = Array.from({ length: n }, (_, k) => { const a = Math.cos(k / n * Math.PI * 2) * r, b = Math.sin(k / n * Math.PI * 2) * r; return this.point(x, y + a, z + b, 1, 0, 0, c, 0, [0, a, b, kind]); }); e.forEach((v, k) => this.i.push(m, v, e[(k + 1) % n])); return this;
  }
  /** A bush: a rough ball, darker below. */
  clump(x: number, y: number, z: number, r: number, high: number, color: string, share = 0, seed = 1) {
    const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, c = new THREE.Color(color), at = new Map<string, number>();
    for (let k = 0; k < P.count; k++) { const u = P.getX(k), v = P.getY(k), w = P.getZ(k), key = [u, v, w].map(q => q.toFixed(3)).join(); let i = at.get(key); if (i === undefined) { const s = 0.86 + 0.24 * Math.abs(Math.sin(u * 7.1 + seed) * Math.cos(v * 6.3 + seed * 2) + 0.5 * Math.sin(w * 9 + seed)), shade = 0.5 + 0.5 * (w * 0.5 + 0.5) + 0.25 * (s - 0.95); at.set(key, i = this.point(x + u * r * s, y + v * r * s, z + Math.max(-0.9, w * s) * high, u, v, w * 0.6 + 0.5, c.clone().multiplyScalar(shade), share)); } this.i.push(i); }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('lens', new THREE.Float32BufferAttribute(this.l, 4)); g.setIndex(this.i); return g;
  }
}

/** Shapes of one unit, stretched to size: for posts, poles, beams and arms. */
export const TUBE = () => new Shape().tube(0, 0, -1, 1, 1, 2, '#ffffff', { share: 1 }).geometry(), BOX = () => new Shape().box(0, 0, 0, 1, 1, 1, '#ffffff', { share: 1 }).geometry();
/** Which looks are such a tube or box, and in which colour. */
export const PLAIN: Record<string, ['tube' | 'box', string]> = {
  lamp: ['tube', '#565d61'], homelamp: ['tube', '#3f484c'], parklamp: ['tube', '#262d2f'], lotlamp: ['tube', '#8b9296'], utility: ['tube', '#6b5641'], mast: ['tube', '#7b8387'], post: ['tube', '#9aa1a4'], woodpost: ['tube', '#8d7658'], shelterpost: ['tube', '#394044'], canopypost: ['tube', '#b9bdbf'],
  signalbeam: ['box', '#7b8387'], crossarm: ['box', '#5f4c39'], shelterroof: ['box', '#465055'], beam: ['box', '#a8a497'],
};
/** How far off a look is still drawn, m. Large and light things farther. */
export const REACH: Record<string, number> = { tube: 700, box: 700, lamparm: 700, lotheads: 700, signalhead: 700, plate: 420, bush: 330, porch: 420, garagedoor: 420, fence: 380, dumpster: 300, pump: 300, pricesign: 700, glass: 220, crosslights: 700, gatebox: 420, boom: 700, fountain: 420, hoop: 300, swing: 260, slide: 260, bench: 170, parkhead: 420 };
export const NEARBY = 150;

/** The shape of a look, made around the middle of its piece. `h`: half its size. */
export function shapeOf(look: string, h: number[]): THREE.BufferGeometry {
  const s = new Shape(), [hx, hy, hz] = h;
  switch (look) {
    case 'lamparm': { const end = hx; s.box(-0.1, 0, 0, hx - 0.25, 0.032, 0.03, '#565d61'); s.box(end - 0.42, 0, 0, 0.42, 0.15, 0.055, '#4a5155', { top: 0.86 }); s.box(end - 0.4, 0, -0.062, 0.3, 0.11, 0.012, '#e9e6d8'); break; }
    case 'lotheads': for (const k of [-1, 1]) { s.box(k * 0.48, 0, 0, 0.27, 0.16, 0.06, '#3b4144', { top: 0.88 }); s.box(k * 0.48, 0, -0.066, 0.22, 0.12, 0.01, '#e9e6d8'); } s.box(0, 0, 0, 0.24, 0.035, 0.03, '#8b9296'); break;
    case 'parkhead': s.tube(0, 0, -0.18, 0.1, 0.17, 0.24, '#eeeadc', { n: 10 }); s.tube(0, 0, 0.06, 0.22, 0.03, 0.12, '#262d2f', { n: 10 }); break;
    case 'signalhead': s.box(0, 0, 0, 0.09, 0.16, 0.45, '#1b1e1f'); s.box(-0.02, 0, 0, 0.012, 0.25, 0.54, '#17191a'); for (const [k, z] of [[1, 0.29], [2, 0], [3, -0.29]]) { s.lens(0.095, 0, z, 0.108, ['', '#2c0807', '#2b1e05', '#05200f'][k], k); s.box(0.17, 0, z + 0.122, 0.085, 0.115, 0.008, '#1b1e1f', { pitch: 0.12 }); for (const q of [-1, 1]) s.box(0.15, q * 0.118, z + 0.055, 0.06, 0.006, 0.065, '#1b1e1f'); } break;
    case 'crosslights': s.box(0, 0, 0, 0.03, 0.42, 0.035, '#2a2d2f'); for (const k of [0, 1]) { const y = k ? 0.27 : -0.27; s.tube(0.03, y, 0, 0.145, 0.145, 0.02, '#17191a', { n: 12, axis: 'x' }); s.lens(0.054, y, 0, 0.105, '#2c0807', 4 + k); s.box(0.12, y, 0.12, 0.08, 0.1, 0.007, '#17191a', { pitch: 0.12 }); } s.tube(-0.06, 0, 0.1, 0.07, 0.07, 0.09, '#8f9599', { n: 10 }); break;
    case 'gatebox': s.box(0, 0, -0.05, 0.18, 0.2, 0.55, '#8f979b'); s.box(0, 0, 0.52, 0.2, 0.22, 0.03, '#747c80'); s.box(0.185, 0, -0.05, 0.006, 0.15, 0.4, '#a3aaad'); s.box(0, -0.24, 0.42, 0.13, 0.05, 0.13, '#50575a'); s.box(0, 0.42, 0.42, 0.1, 0.13, 0.16, '#3c4245'); break;
    case 'boom': { const n = Math.round(hx * 2 / 0.6), w = hx / n; for (let k = 0; k < n; k++) s.box(-hx + (2 * k + 1) * w, 0, 0, w, 0.022, 0.048, k % 2 ? '#d9d7d0' : '#b3201c'); for (let k = 1; k < n; k += 3) s.box(-hx + (2 * k + 1) * w, 0, 0.066, 0.045, 0.03, 0.03, '#a51613'); break; }
    case 'meterhead': s.box(0, 0, -0.03, 0.06, 0.09, 0.12, '#5b666c'); s.tube(-0.06, 0, 0.06, 0.09, 0.09, 0.12, '#5b666c', { n: 12, axis: 'x' }); s.box(0.063, 0, 0.055, 0.004, 0.055, 0.04, '#c9d3cf'); s.box(0.063, 0, -0.06, 0.004, 0.012, 0.03, '#23282a'); break;
    case 'hydrant': s.tube(0, 0, -hz, 0.13, 0.13, 0.05, '#8d2019', { n: 12 }); s.tube(0, 0, -hz + 0.05, 0.088, 0.085, 0.42, '#b3281f', { n: 12 }); s.tube(0, 0, 0.1, 0.12, 0.12, 0.04, '#8d2019', { n: 12 }); s.tube(0, 0, 0.14, 0.095, 0.03, 0.15, '#b3281f', { n: 12 }); s.tube(0, 0, 0.29, 0.024, 0.024, 0.05, '#d8d2c4', { n: 6 }); s.tube(0, -0.17, 0, 0.045, 0.045, 0.34, '#d8d2c4', { axis: 'y' }); s.tube(0.05, 0, -0.03, 0.062, 0.062, 0.11, '#d8d2c4', { axis: 'x', n: 10 }); break;
    case 'bin': s.tube(0, 0, -hz, 0.22, 0.25, 0.78, '#2f4a3b', { n: 12 }); for (let k = 0; k < 12; k++) s.box(0.243 * Math.cos(k * 0.5236), 0.243 * Math.sin(k * 0.5236), -0.09, 0.008, 0.022, 0.34, '#23392d', { yaw: k * 0.5236 }); s.tube(0, 0, 0.3, 0.27, 0.27, 0.035, '#1f2a25', { n: 12 }); s.tube(0, 0, 0.335, 0.26, 0.1, 0.13, '#33503f', { n: 12 }); break;
    case 'cabinet': s.box(0, 0, 0, 0.2, 0.42, 0.58, '#8a948c'); s.box(0, 0, 0.6, 0.22, 0.44, 0.025, '#737d76'); s.box(0, 0, -0.6, 0.21, 0.43, 0.03, '#8b8880'); for (const y of [-0.2, 0.2]) { s.box(0.202, y, 0.02, 0.006, 0.185, 0.5, '#96a098'); s.box(0.212, y, -0.35, 0.004, 0.13, 0.06, '#5e6761'); } break;
    case 'newsbox': s.box(0, 0, -0.2, 0.03, 0.03, 0.35, '#30363a'); s.box(0, 0, -0.53, 0.16, 0.16, 0.02, '#30363a'); s.box(0, 0, 0.2, 0.2, 0.23, 0.35, '#ffffff', { share: 1 }); s.box(0.203, 0, 0.29, 0.004, 0.18, 0.2, '#dfe2df'); s.box(0.206, 0, 0.27, 0.004, 0.15, 0.13, '#5b6a72'); s.box(0.21, 0, 0.05, 0.012, 0.09, 0.015, '#cfd2d0'); break;
    case 'mailhead': s.box(0, 0, -0.03, 0.24, 0.085, 0.08, '#ffffff', { share: 1 }); s.tube(-0.24, 0, 0.045, 0.085, 0.085, 0.48, '#ffffff', { axis: 'x', n: 12, share: 1 }); s.box(0.243, 0, 0, 0.004, 0.06, 0.07, '#d9dbd8'); s.box(-0.02, 0.095, 0.1, 0.012, 0.006, 0.09, '#b3201c'); s.box(0.03, 0.095, 0.165, 0.06, 0.006, 0.028, '#b3201c'); break;
    case 'bench': for (const y of [-0.7, 0.7]) { s.box(0.02, y, -0.2, 0.02, 0.025, 0.22, '#23282a'); s.box(-0.2, y, -0.18, 0.02, 0.025, 0.24, '#23282a'); s.box(-0.1, y, 0.02, 0.2, 0.022, 0.018, '#23282a'); s.box(-0.24, y, 0.22, 0.018, 0.022, 0.22, '#23282a', { pitch: -0.18 }); s.box(-0.02, y, 0.17, 0.2, 0.022, 0.015, '#23282a'); } for (let k = 0; k < 4; k++) s.box(0.1 - k * 0.105, 0, 0.05, 0.044, 0.85, 0.018, '#8a6238'); for (let k = 0; k < 3; k++) s.box(-0.235 - k * 0.018, 0, 0.17 + k * 0.105, 0.015, 0.85, 0.042, '#8a6238'); break;
    case 'planter': s.box(0, 0, -0.03, 0.5, 0.5, 0.33, '#a7a195', { top: 1.08 }); s.box(0, 0, 0.29, 0.5, 0.5, 0.02, '#3a2c1f'); s.clump(-0.12, 0.1, 0.4, 0.42, 0.34, '#4a6a2a', 0, 2); s.clump(0.2, -0.16, 0.36, 0.28, 0.26, '#6a7f35', 0, 5); for (let k = 0; k < 7; k++) s.box(0.34 * Math.cos(k * 0.9), 0.34 * Math.sin(k * 0.9), 0.5 + 0.06 * (k % 3), 0.035, 0.035, 0.03, k % 2 ? '#c74a5a' : '#e0b24a', { yaw: k }); break;
    case 'dumpster': s.box(0, 0, -0.06, 0.88, 0.58, 0.5, '#ffffff', { share: 1, top: 1.06, topY: 1.1 }); for (const x of [-0.45, 0.45]) { s.box(x, -0.02, 0.5, 0.45, 0.62, 0.03, '#1f2422', { pitch: 0 }); } for (let k = -2; k <= 2; k++) for (const y of [-1, 1]) s.box(k * 0.38, y * 0.61, -0.06, 0.03, 0.03, 0.46, '#dddddd', { share: 1 }); for (const x of [-1, 1]) { s.box(x * 0.93, 0, 0.1, 0.04, 0.5, 0.06, '#cccccc', { share: 1 }); for (const y of [-0.42, 0.42]) s.tube(x * 0.66 - 0.04, y, -0.6, 0.08, 0.08, 0.08, '#17191a', { axis: 'x', n: 10 }); } break;
    case 'pump': s.box(0, 0, -0.1, 0.26, 0.4, 0.85, '#dfe0dc'); s.box(0, 0, 0.84, 0.29, 0.43, 0.11, '#b32a22'); s.box(0, 0, -0.9, 0.28, 0.42, 0.05, '#7f8487'); for (const k of [-1, 1]) { s.box(k * 0.265, 0, 0.42, 0.006, 0.3, 0.17, '#1b2326'); s.box(k * 0.27, 0, 0.45, 0.004, 0.2, 0.06, '#7fa596'); s.box(k * 0.265, 0, 0.13, 0.006, 0.34, 0.05, '#b32a22'); for (const y of [-0.2, 0, 0.2]) { s.box(k * 0.29, y, -0.08, 0.03, 0.04, 0.1, ['#1f7a3a', '#1b1e1f', '#b3851f'][Math.round(y / 0.2) + 1]); s.box(k * 0.3, y, -0.36, 0.012, 0.012, 0.2, '#17191a'); } } break;
    case 'fence': { const n = 14, w = hx / n; for (let k = 0; k < n; k++) s.box(-hx + (2 * k + 1) * w, 0.012, (k % 3) * 0.006, w * 0.9, 0.011, hz, '#ffffff', { share: 1 }); for (const z of [-0.5, 0.45]) s.box(0, -0.014, z, hx, 0.016, 0.045, '#d5d5d5', { share: 1 }); s.box(-hx, -0.01, 0.01, 0.045, 0.045, hz + 0.03, '#dddddd', { share: 1 }); break; }
    case 'glass': s.box(0, 0, 0, hx, hy, hz, '#a9c4c6'); break;
    case 'pricesign': for (const y of [-0.8, 0.8]) s.box(0, y, 0, 0.07, 0.07, hz, '#c9cccb'); s.box(0, 0, 0.75, 0.14, 0.95, 1.85, '#a8261f'); break;
    case 'hoop': s.box(-0.3, 0, 0, 0.02, 0.9, 0.55, '#dfe0dc'); s.box(-0.275, 0, -0.2, 0.004, 0.3, 0.02, '#b32a22'); s.box(-0.275, 0, 0.18, 0.004, 0.3, 0.02, '#b32a22'); for (const y of [-0.3, 0.3]) s.box(-0.275, y, -0.01, 0.004, 0.02, 0.2, '#b32a22'); for (let k = 0; k < 12; k++) { const a = k * 0.5236; s.box(0.04 + 0.23 * Math.cos(a), 0.23 * Math.sin(a), -0.35, 0.062, 0.01, 0.01, '#c4541c', { yaw: a + Math.PI / 2 }); } s.box(-0.22, 0, -0.35, 0.06, 0.05, 0.02, '#c4541c'); break;
    case 'swing': for (const x of [-1.8, 1.8]) for (const y of [-1, 1]) s.box(x, y * 0.42, 0, 0.035, 0.035, 1.2, '#3a6d9a', { yaw: 0 }); for (const x of [-1.8, 1.8]) s.box(x, 0, 1.1, 0.035, 0.45, 0.035, '#3a6d9a'); s.tube(-1.85, 0, 1.12, 0.045, 0.045, 3.7, '#c9a227', { axis: 'x' }); for (const x of [-0.85, 0.85]) { for (const q of [-0.24, 0.24]) s.box(x + q, 0, 0.28, 0.008, 0.008, 0.84, '#8f9599'); s.box(x, 0, -0.57, 0.27, 0.11, 0.02, '#1b1e1f'); } break;
    case 'slide': s.box(-1.05, 0, -0.35, 0.03, 0.35, 0.8, '#3a6d9a'); for (let k = 0; k < 5; k++) s.box(-1.35 + k * 0.05, 0, -0.95 + k * 0.32, 0.05, 0.3, 0.02, '#8f9599'); s.box(-0.95, 0, 0.45, 0.35, 0.36, 0.03, '#c9a227'); s.box(0.4, 0, -0.3, 1.2, 0.27, 0.02, '#c23a2c', { pitch: 0.62 }); for (const y of [-0.3, 0.3]) s.box(0.4, y, -0.22, 1.2, 0.02, 0.1, '#c23a2c', { pitch: 0.62 }); for (const y of [-0.34, 0.34]) s.box(-0.95, y, 0.8, 0.33, 0.02, 0.32, '#3a6d9a'); break;
    // From here on: only to be looked at. They stand on the ground at (0, 0, 0).
    case 'bush': s.clump(0, 0, 0.55, 1, 0.85, '#ffffff', 1, 3); break;
    case 'porch': { const kind = hx; s.box(0.7, 0, 0.09, 0.7, 0.85, 0.09, '#a9a59a'); s.box(1.55, 0, 0.03, 0.2, 0.75, 0.05, '#a9a59a'); s.box(0.0, 0, 1.24, 0.03, 0.56, 1.1, '#d9d6cc'); s.box(0.02, 0, 1.2, 0.03, 0.46, 1.02, '#ffffff', { share: 1 }); for (const z of [0.7, 1.35]) for (const y of [-0.2, 0.2]) s.box(0.052, y, z, 0.004, 0.13, 0.24, '#cccccc', { share: 1 }); s.box(0.052, 0, 1.98, 0.006, 0.36, 0.13, '#39474d'); s.box(0.07, 0.38, 1.12, 0.02, 0.02, 0.02, '#c9b27a'); s.box(0.06, 0.85, 1.85, 0.05, 0.05, 0.09, '#23282a');
      if (kind > 0) s.box(0.62, 0, 2.62, 0.72, 0.98, 0.06, '#5a4a40', { pitch: 0.12 }); if (kind > 1) for (const y of [-0.8, 0.8]) s.box(1.2, y, 1.34, 0.055, 0.055, 1.2, '#d9d6cc'); if (kind === 1) for (const y of [-0.8, 0.8]) s.box(0.4, y, 2.35, 0.32, 0.03, 0.03, '#5a4a40', { pitch: -0.7 }); break; }
    case 'garagedoor': s.box(0.005, 0, 1.12, 0.012, 1.36, 1.12, '#c9c6bb'); for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) s.box(0.02, -0.93 + j * 0.62, 0.3 + k * 0.53, 0.008, 0.28, 0.22, '#e2e0d8'); s.box(0.03, 0, 0.12, 0.015, 0.09, 0.02, '#4a4f51'); break;
    case 'fountain': s.tube(0, 0, -0.1, 3.9, 3.9, 0.55, '#b5b0a4', { n: 32 }); s.tube(0, 0, 0.42, 3.55, 3.55, 0.035, '#4f7f8c', { n: 32 }); s.tube(0, 0, 0.4, 0.5, 0.34, 1.2, '#b5b0a4', { n: 12 }); s.tube(0, 0, 1.6, 0.5, 1.5, 0.25, '#b5b0a4', { n: 24 }); s.tube(0, 0, 1.84, 1.38, 1.38, 0.03, '#6fa0ab', { n: 24 }); s.tube(0, 0, 1.8, 0.2, 0.05, 0.9, '#c3dbe0', { n: 8 }); for (let k = 0; k < 10; k++) { const a = k * 0.628; s.tube(1.5 * Math.cos(a), 1.5 * Math.sin(a), 0.45, 0.05, 0.02, 1.38, '#d5e6ea', { n: 5 }); } break;
    default: s.box(0, 0, 0, hx, hy, hz, '#9aa1a4');
  }
  return s.geometry();
}

// --- Pictures on signs ---------------------------------------------------------------------------------------------------
const SIGN = 256, WIDE = 2048;
/** All pictures in one: `cell` gives where one of them lies, as left, bottom, width and height from 0 to 1. */
export class Signs {
  readonly map: THREE.CanvasTexture; private cells = new Map<string, number[]>(); private high: number;
  constructor(names: string[], boards: string[]) {
    const c = document.createElement('canvas'), rows = Math.ceil(names.length / 8), high = this.high = 512 + Math.ceil(boards.length / 2) * 140 + rows * 47; c.width = WIDE; c.height = high; const g = c.getContext('2d')!; let k = 0;
    const cell = (name: string, x: number, y: number, w: number, h: number, draw: () => void) => { this.cells.set(name, [x / WIDE, 1 - (y + h) / high, w / WIDE, h / high]); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(); g.restore(); };
    const sign = (name: string, draw: () => void) => { cell(name, (k % 8) * SIGN, Math.floor(k / 8) * SIGN, SIGN, SIGN, draw); k++; };
    const poly = (color: string, r: number, n: number, turn: number) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(128 + r * Math.cos(turn + i / n * 6.28319), 128 + r * Math.sin(turn + i / n * 6.28319)); g.fill(); }, disc = (color: string, r: number) => { g.fillStyle = color; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); };
    const text = (t: string, x: number, y: number, size: number, color: string, wide = 1e4, weight = 700) => { g.fillStyle = color; g.font = `${weight} ${size}px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, wide); };
    const tri = (d: number, color: string, down = false) => { g.fillStyle = color; g.beginPath(); const y = (v: number) => (down ? 256 - v : v); g.moveTo(128, y(14 + 2 * d)); g.lineTo(254 - 1.73 * d, y(236 - d)); g.lineTo(2 + 1.73 * d, y(236 - d)); g.closePath(); g.fill(); };
    sign('sign-stop', () => { poly('#f1efe9', 127, 8, Math.PI / 8); poly('#b81a1c', 119, 8, Math.PI / 8); text('STOP', 128, 132, 84, '#f1efe9'); });
    sign('sign-yield', () => { tri(0, '#b81a1c', true); tri(23, '#f1efe9', true); });
    sign('sign-priority', () => { poly('#1b1d1e', 127, 4, 0); poly('#f1efe9', 124, 4, 0); poly('#e3b21a', 88, 4, 0); });
    sign('sign-cross', () => { g.fillStyle = '#1c4f9c'; g.fillRect(4, 4, 248, 248); g.fillStyle = '#f1efe9'; g.beginPath(); g.moveTo(128, 30); g.lineTo(226, 214); g.lineTo(30, 214); g.fill(); g.fillStyle = '#17191a'; for (let i = 0; i < 4; i++) g.fillRect(62 + i * 35, 186, 20, 18); g.beginPath(); g.arc(126, 84, 12, 0, 7); g.fill(); g.lineWidth = 13; g.lineCap = 'round'; g.strokeStyle = '#17191a'; g.beginPath(); g.moveTo(126, 104); g.lineTo(124, 138); g.lineTo(144, 176); g.moveTo(124, 138); g.lineTo(104, 176); g.moveTo(126, 108); g.lineTo(148, 130); g.moveTo(126, 108); g.lineTo(104, 132); g.stroke(); });
    sign('sign-bus', () => { disc('#1f7a3a', 127); disc('#e3c21a', 104); text('H', 128, 134, 150, '#1f7a3a'); });
    sign('sign-noentry', () => { disc('#f1efe9', 127); disc('#b81a1c', 120); g.fillStyle = '#f1efe9'; g.fillRect(36, 104, 184, 48); });
    sign('sign-limit30', () => { disc('#b81a1c', 127); disc('#f1efe9', 98); text('30', 128, 136, 130, '#17191a'); });
    sign('sign-rail', () => { tri(0, '#b81a1c'); tri(23, '#f1efe9'); g.strokeStyle = '#17191a'; g.lineWidth = 11; g.beginPath(); g.moveTo(66, 152); g.lineTo(190, 152); g.moveTo(66, 186); g.lineTo(190, 186); for (const x of [84, 112, 144, 172]) { g.moveTo(x, 132); g.lineTo(x, 206); } g.stroke(); });
    sign('sign-highway', () => { g.fillStyle = '#f1efe9'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#1c4f9c'; g.fillRect(5, 7, 246, 242); g.strokeStyle = '#f1efe9'; g.lineWidth = 12; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 14, 34); g.lineTo(128 + s * 52, 150); g.stroke(); } g.lineWidth = 9; g.beginPath(); g.moveTo(60, 88); g.lineTo(196, 88); g.stroke(); text('RING', 128, 200, 62, '#f1efe9'); });
    sign('crossbuck', () => { g.lineCap = 'butt'; for (const [w, c2] of [[62, '#b81a1c'], [46, '#f1efe9']] as [number, string][]) { g.strokeStyle = c2; g.lineWidth = w; g.beginPath(); g.moveTo(8, 34); g.lineTo(248, 222); g.moveTo(248, 34); g.lineTo(8, 222); g.stroke(); } });
    sign('clock', () => { disc('#2a2622', 127); disc('#efe9d8', 116); g.strokeStyle = '#1b1a18'; for (let i = 0; i < 12; i++) { const a = i * 0.5236; g.lineWidth = i % 3 ? 7 : 13; g.beginPath(); g.moveTo(128 + 88 * Math.cos(a), 128 + 88 * Math.sin(a)); g.lineTo(128 + 106 * Math.cos(a), 128 + 106 * Math.sin(a)); g.stroke(); } g.lineCap = 'round'; g.lineWidth = 13; g.beginPath(); g.moveTo(128, 128); g.lineTo(82, 100); g.stroke(); g.lineWidth = 8; g.beginPath(); g.moveTo(128, 128); g.lineTo(176, 54); g.stroke(); disc('#1b1a18', 10); });
    sign('prices', () => { g.fillStyle = '#17191a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#b3261f'; g.fillRect(0, 0, 256, 60); text('CITY FUEL', 128, 34, 46, '#f1efe9', 236); ([['Diesel', '1.62'], ['Super', '1.74'], ['Premium', '1.88']] as const).forEach(([n, p], i) => { g.textAlign = 'left'; text(n, 62, 96 + i * 64, 34, '#d9d7cf', 110); text(p, 190, 96 + i * 64, 54, '#f0c23a', 120); }); });
    boards.forEach((t, i) => cell('board-' + t, (i % 2) * 1024, 512 + Math.floor(i / 2) * 140, 1024, 137, () => { const [a, b] = ({ 'MEGA MART': ['#c0291f', '#f4f0e6'], 'BURGER BARN': ['#f0b323', '#7a1712'], 'FURNITURE LAND': ['#1c4f9c', '#f0d23a'], 'HOME & DIY': ['#d96a16', '#f4f0e6'], 'SPORTS WORLD': ['#17191a', '#e8e6df'], 'CENTRAL STATION': ['#20303c', '#e8dcb8'] } as Record<string, string[]>)[t] ?? ['#28303a', '#f4f0e6']; g.fillStyle = a; g.fillRect(0, 0, 1024, 137); text(t, 512, 75, 106, b, 960, 800); }));
    const top = 512 + Math.ceil(boards.length / 2) * 140; names.forEach((t, i) => cell('name-' + i, (i % 8) * 256, top + Math.floor(i / 8) * 47, 256, 46, () => { g.fillStyle = '#f1efe9'; g.fillRect(0, 0, 256, 46); g.fillStyle = '#1b5a3a'; g.fillRect(2, 2, 252, 42); text(t, 128, 25, 31, '#f1efe9', 238); }));
    this.map = new THREE.CanvasTexture(c); this.map.colorSpace = THREE.SRGBColorSpace; this.map.anisotropy = 8;
  }
  cell(name: string) { return this.cells.get(name) ?? this.cells.get('sign-priority')!; }
}
/** A plate two units each way with a picture on both sides. `side`: 1 at the back. */
export function plate(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), at = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...at.flatMap(([y, z]) => [1, y, z]), ...at.flatMap(([y, z]) => [-1, -y, z])], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([...at.flatMap(() => [1, 0, 0]), ...at.flatMap(() => [-1, 0, 0])], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...at, ...at].flatMap(([u, v]) => [(u + 1) / 2, (v + 1) / 2]), 2)); g.setAttribute('side', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); return g;
}
