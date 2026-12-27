// Draws the two trains of the city, from numbers alone like everything there. Where they are comes from rail.ts.
import * as THREE from 'three';
import { RAIL_Y, PORTAL } from './cityplan.ts';
import { Shape } from './cityshapes.ts';
import { middles, TRAINS, type RailState, type Wagon } from './rail.ts';

/** Two axles in a frame. */
function bogie(s: Shape, x: number, wide = 1.05) {
  for (const a of [-1.05, 1.05]) { for (const y of [-0.75, 0.75]) s.tube(x + a, y - 0.06, 0.46, 0.46, 0.46, 0.12, '#3b3835', { axis: 'y', n: 14 }); s.tube(x + a, -0.8, 0.46, 0.08, 0.08, 1.6, '#2b2927', { axis: 'y', n: 6 }); for (const y of [-wide, wide]) s.box(x + a, y, 0.48, 0.17, 0.09, 0.15, '#2b2927'); }
  for (const y of [-wide + 0.04, wide - 0.04]) { s.box(x, y, 0.62, 1.5, 0.07, 0.11, '#33302d'); s.box(x, y, 0.42, 0.3, 0.09, 0.16, '#24221f'); } s.box(x, 0, 0.62, 0.3, 0.9, 0.12, '#24221f');
}
/** One car, around its middle, on rails at height 0. */
function wagon(w: Wagon): THREE.BufferGeometry {
  const s = new Shape(), L = w.long / 2 - 0.45, H = w.high, W = 1.45, under = '#2c2a28';
  for (const k of [-1, 1]) { s.box(k * (L + 0.24), 0, 0.98, 0.24, 0.1, 0.12, '#24221f'); for (const y of [-0.85, 0.85]) s.tube(k * (L + 0.02) - (k < 0 ? 0.3 : 0), y, 1.05, 0.16, 0.16, 0.3, '#24221f', { axis: 'x', n: 8 }); }
  if (w.look === 'coach' || w.look === 'end') {
    for (const x of [-L + 3.6, L - 3.6]) bogie(s, x); s.box(0, 0, 0.72, L - 6, 1.2, 0.24, under);
    s.box(0, 0, 1.75, L, W, 0.8, w.color); s.box(0, 0, 2.95, L, W - 0.015, 0.45, '#1a2126'); s.box(0, 0, 3.45, L, W, 0.12, w.color, { topY: 0.98 }); s.box(0, 0, 3.73, L - 0.05, W - 0.02, 0.17, '#8b9195', { topY: 0.68 }); s.box(0, 0, 1.32, L + 0.005, W + 0.008, 0.16, '#a8322d');
    const n = 9; for (let k = 0; k <= n; k++) for (const y of [-1, 1]) s.box(-L + 2.3 + k * (2 * L - 4.6) / n, y * W, 2.95, 0.17, 0.006, 0.46, w.color); for (const x of [-L + 0.75, L - 0.75]) for (const y of [-1, 1]) { s.box(x, y * W, 2.95, 0.75, 0.007, 0.46, w.color); s.box(x, y * W, 2.32, 0.62, 0.016, 1.1, '#a8322d'); s.box(x, y * W, 2.85, 0.4, 0.022, 0.42, '#1a2126'); }
    for (let k = -2; k <= 2; k++) s.box(k * 4.2, 0, 3.94, 1.0, 0.6, 0.07, '#7a8084'); for (const k of [-1, 1]) s.box(k * (L + 0.12), 0, 2.35, 0.12, 0.62, 1.15, '#24221f'); if (w.look === 'end') { s.lens(-L - 0.03, 1.05, 1.6, 0.1, '#5a100c', 0); for (const y of [-1.05, 1.05]) s.box(-L - 0.01, y, 1.62, 0.02, 0.12, 0.09, '#d0201a'); }
  } else if (w.look === 'loco') {
    for (const x of [-L + 3.2, L - 3.2]) bogie(s, x); s.box(0, 0, 0.75, L - 5, 1.15, 0.28, under); const N = 1.9;
    s.box(-0.95, 0, 1.55, L - 0.95, W + 0.02, 0.6, w.color); s.box(-0.95, 0, 2.85, L - 0.95, W + 0.02, 0.7, '#c9ccd0'); s.box(-0.95, 0, 3.68, L - 1, W, 0.14, '#6c7276', { topY: 0.75 });
    s.box(L - N / 2, 0, 1.45, N / 2, W + 0.01, 0.5, w.color, { top: 0.9, topY: 0.98 }); s.box(L - N / 2 - 0.05, 0, 2.55, N / 2 - 0.05, W - 0.02, 0.6, '#1a2126', { top: 0.35, topY: 0.9 }); s.box(L - N / 2 - 0.45, 0, 3.4, N / 2 - 0.45, W - 0.12, 0.27, '#c9ccd0', { top: 0.85, topY: 0.8 }); s.box(L - 0.1, 0, 0.72, 0.2, W - 0.15, 0.24, '#2c2a28', { top: 0.7 });
    for (const y of [-1, 1]) { s.box(L - 0.02, y * 0.95, 1.42, 0.05, 0.2, 0.1, '#17191a'); s.lens(L + 0.04, y * 0.95, 1.42, 0.085, '#fff6dc', 6); s.box(-3, y * (W + 0.025), 2.5, 3.8, 0.012, 0.38, '#54595d'); for (let k = 0; k < 12; k++) s.box(-6.4 + k * 0.62, y * (W + 0.04), 2.5, 0.04, 0.01, 0.36, '#3a3f42'); s.box(L - 3.1, y * (W + 0.025), 2.3, 0.4, 0.012, 1.1, w.color); s.box(L - 3.1, y * (W + 0.035), 2.95, 0.28, 0.01, 0.35, '#1a2126'); s.box(1.5, y * (W + 0.03), 1.55, L - 3, 0.012, 0.07, '#e5e2d8'); }
    for (const x of [-6, -3.2, 0]) s.tube(x, 0, 3.78, 0.75, 0.75, 0.22, '#54595d', { n: 14 }); s.box(3, 0, 3.92, 1.1, 0.7, 0.12, '#54595d');
  } else if (w.look === 'diesel') {
    for (const x of [-L + 3, L - 3]) bogie(s, x); s.box(0, 0, 1.14, L, W, 0.13, '#23262a'); s.box(0, 0, 0.68, 3.1, 1.2, 0.36, under);
    s.box(-2.3, 0, 2.35, L - 3.6, 0.95, 1.1, w.color); s.box(-2.3, 0, 3.52, L - 3.65, 0.9, 0.09, '#54595d', { topY: 0.8 }); s.box(L - 4, 0, 2.5, 1.35, W - 0.02, 1.25, w.color); s.box(L - 4, 0, 3.82, 1.4, W + 0.02, 0.1, '#54595d', { topY: 0.8 }); s.box(L - 4, 0, 3.08, 1.365, W - 0.005, 0.36, '#1a2126'); for (const x of [-1.3, 1.3]) for (const y of [-1, 1]) s.box(L - 4 + x, y * (W - 0.05), 3.08, 0.09, 0.08, 0.37, w.color);
    s.box(L - 1.75, 0, 2.05, 0.95, 0.95, 0.8, w.color, { topY: 0.94 }); s.box(L - 0.79, 0, 1.75, 0.012, 0.93, 0.13, '#e5e2d8'); for (const y of [-0.45, 0.45]) { s.lens(L - 0.77, y, 2.45, 0.1, '#fff6dc', 6); } for (let k = 0; k < 14; k++) for (const y of [-1, 1]) s.box(-L + 2 + k * 0.72, y * 0.955, 2.5, 0.27, 0.008, 0.62, k % 3 ? '#27507a' : '#1f3f60');
    for (const y of [-1, 1]) { for (let k = 0; k < 11; k++) s.box(-L + 0.3 + k * 1.45, y * 1.38, 1.8, 0.018, 0.018, 0.53, '#e3c21a'); s.box(-2.3, y * 1.38, 2.3, L - 3.4, 0.018, 0.018, '#e3c21a'); s.box(-2.3, y * (W + 0.004), 1.14, L - 2.2, 0.006, 0.05, '#e3c21a'); } for (const x of [-6.4, -4.4]) s.tube(x, 0, 3.6, 0.62, 0.62, 0.2, '#3f4447', { n: 12 }); s.tube(-1.6, 0, 3.6, 0.2, 0.17, 0.4, '#1b1e1f');
  } else {
    for (const x of [-L + 2.3, L - 2.3]) bogie(s, x); s.box(0, 0, 0.98, L, 0.32, 0.17, under); for (const x of [-L, L]) s.box(x, 0, 1.02, 0.12, 1.35, 0.17, under);
    if (w.look === 'boxes') {
      s.box(0, 0, 1.12, L, 1.22, 0.07, '#4a3b30'); const two = [w.color, w.color === '#b4533a' ? '#d8d4c8' : '#8a3b2e'];
      for (const k of [0, 1]) { const x = (k ? 1 : -1) * (6.06 / 2 + 1.7), c = two[k]; for (const [m, long] of [[x, 6.06 / 2 + 1.4]] as const) { s.box(m, 0, 2.5, long, 1.22, 1.3, c); const n = 24; for (let q = 0; q < n; q++) for (const y of [-1, 1]) s.box(m - long + 0.2 + q * (2 * long - 0.4) / (n - 1), y * 1.226, 2.5, 0.055, 0.02, 1.2, '#' + new THREE.Color(c).multiplyScalar(0.62).getHexString()); for (const e of [-1, 1]) for (const y of [-1, 1]) s.box(m + e * long, y * 1.2, 2.5, 0.06, 0.05, 1.32, '#57514a'); for (const y of [-0.62, 0.62]) for (const q of [-0.22, 0.22]) s.box(m + long + 0.03, y + q, 2.5, 0.02, 0.015, 1.2, '#cfcdc6'); } }
    } else if (w.look === 'tank') {
      const T = L - 0.5; s.tube(-T + 0.35, 0, 2.38, 1.3, 1.3, 2 * T - 0.7, w.color, { axis: 'x', n: 22, caps: false }); s.tube(T - 0.35, 0, 2.38, 1.3, 0.75, 0.35, w.color, { axis: 'x', n: 22 }); s.tube(-T, 0, 2.38, 0.75, 1.3, 0.35, w.color, { axis: 'x', n: 22 }); s.tube(0, 0, 3.6, 0.36, 0.36, 0.3, w.color, { n: 12 }); s.box(0, 0, 3.72, 1.6, 0.5, 0.02, '#6c7276'); for (const x of [-T + 2, 0, T - 2]) s.tube(x - 0.05, 0, 2.38, 1.325, 1.325, 0.1, '#54595d', { axis: 'x', n: 22 });
      for (const y of [-1, 1]) { s.box(1.7, y * 1.32, 2.5, 0.03, 0.02, 1.25, '#6c7276'); s.box(2.1, y * 1.32, 2.5, 0.03, 0.02, 1.25, '#6c7276'); for (let k = 0; k < 7; k++) s.box(1.9, y * 1.32, 1.4 + k * 0.36, 0.2, 0.015, 0.015, '#6c7276'); s.box(-3, y * 1.302, 2.5, 0.5, 0.01, 0.28, '#e0761f'); } for (const x of [-T + 1.7, T - 1.7]) s.box(x, 0, 1.25, 0.5, 0.9, 0.3, under);
    } else if (w.look === 'hopper') {
      s.box(0, 0, 2.55, L - 0.7, W, 0.85, w.color); s.box(0, 0, 1.45, L - 2.4, 0.75, 0.3, w.color, { top: 1.28, topY: 1.9 }); s.box(0, 0, 3.4, L - 0.9, W - 0.2, 0.05, '#2b2520'); for (let k = 0; k < 6; k++) s.clump(-L + 2.2 + k * (2 * L - 4.4) / 5, 0, 3.35, 1.25, 0.38, '#3a322b', 0, k + 1); for (let k = 0; k < 9; k++) for (const y of [-1, 1]) s.box(-L + 0.9 + k * (2 * L - 1.8) / 8, y * (W + 0.03), 2.5, 0.06, 0.05, 0.86, w.color); for (const y of [-1, 1]) s.box(0, y * (W + 0.02), 3.4, L - 0.65, 0.07, 0.07, w.color);
    } else {
      s.box(0, 0, 2.3, L - 0.1, W, 1.2, w.color); s.box(0, 0, 3.6, L - 0.05, W + 0.03, 0.12, '#6c7276', { topY: 0.72 }); for (let k = 0; k < 13; k++) for (const y of [-1, 1]) s.box(-L + 0.3 + k * (2 * L - 0.6) / 12, y * (W + 0.02), 2.3, 0.045, 0.03, 1.18, '#' + new THREE.Color(w.color).multiplyScalar(0.68).getHexString()); for (const y of [-1, 1]) { s.box(0, y * (W + 0.05), 2.25, 1.6, 0.03, 1.08, w.color); s.box(0, y * (W + 0.085), 2.2, 0.03, 0.01, 1.05, '#24221f'); s.box(0, y * (W + 0.05), 3.38, 3.4, 0.035, 0.035, '#24221f'); }
    }
  }
  return s.geometry();
}

export class TrainView {
  readonly group = new THREE.Group(); private cars: THREE.Mesh[][]; private back: number[][]; private high: (x: number) => number;
  /** `high`: of the rails. `paint`: see cityview.ts. */
  constructor(paint: THREE.Material, high: (x: number) => number, order: number) {
    this.high = high; this.back = TRAINS.map(middles); const made = new Map<string, THREE.BufferGeometry>();
    this.cars = TRAINS.map(t => t.wagons.map(w => { const key = w.look + w.color; let g = made.get(key); if (!g) made.set(key, g = wagon(w)); const m = new THREE.Mesh(g, paint); m.castShadow = m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; this.group.add(m); return m; }));
  }
  /** Between two states, `u` of the way. */
  update(now: RailState | undefined, was: RailState | undefined, u: number) {
    if (!now) { this.group.visible = false; return; } this.group.visible = true;
    TRAINS.forEach((t, k) => {
      const b = now.trains[k].x, a = was?.trains[k].x ?? b, x = Math.abs(b - a) > 20 ? b : a + (b - a) * u;
      this.cars[k].forEach((m, i) => { const at = x - t.dir * this.back[k][i], on = Math.abs(at) < PORTAL + 14; m.visible = on; if (!on) return; const e = 6, z = this.high(at), slope = (this.high(at + e) - this.high(at - e)) / (2 * e) * t.dir; m.matrix.makeRotationZ(t.dir > 0 ? 0 : Math.PI).multiply(new THREE.Matrix4().makeRotationY(-Math.atan(slope))).setPosition(at, t.y, z); m.matrixWorldNeedsUpdate = true; });
    });
  }
}
/** The rails themselves, and the mouths of the tunnels. */
export function track(high: (x: number) => number): THREE.BufferGeometry {
  const s = new Shape(), STEP = 8; for (let x = -PORTAL - 8; x < PORTAL + 8; x += STEP) for (const y of [-2.9675, -1.5325, 1.5325, 2.9675]) { const a = high(x), b = high(x + STEP), m = (a + b) / 2, pitch = -Math.atan((b - a) / STEP); s.box(x + STEP / 2, RAIL_Y + y, m - 0.02, STEP / 2 + 0.002, 0.034, 0.02, '#a29d95', { pitch }); s.box(x + STEP / 2, RAIL_Y + y, m - 0.085, STEP / 2 + 0.002, 0.03, 0.055, '#54402f', { pitch }); }
  return s.geometry();
}
export function portals(high: (x: number) => number): THREE.BufferGeometry {
  const s = new Shape(), stone = '#a39c8d'; for (const e of [-1, 1]) {
    const x = e * (PORTAL + 3), z = high(e * PORTAL), face = e * (PORTAL - 0.05);
    for (const y of [-13.9, 13.9]) s.box(x, RAIL_Y + y, z + 4, 3, 8.5, 7, stone); s.box(x, RAIL_Y, z + 9.1, 3, 5.4, 1.9, stone); s.box(x - e * 0.3, RAIL_Y, z + 11.25, 3.1, 22.6, 0.28, '#b8b1a2'); s.box(e * (PORTAL + 5.6), RAIL_Y, z + 3.4, 0.2, 5.4, 4.4, '#050505');
    for (const y of [-5.45, 5.45]) s.box(face, RAIL_Y + y, z + 3.4, 0.14, 0.45, 4.2, '#b8b1a2'); const n = 9; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI; s.box(face, RAIL_Y + 5.45 * Math.cos(a), z + 7.0 + 1.2 * Math.sin(a), 0.16, 0.7, 0.42, k % 2 ? '#b8b1a2' : '#958e80'); }
    for (let k = 0; k < 5; k++) for (const y of [-13.9, 13.9]) s.box(e * (PORTAL - 0.01), RAIL_Y + y, z + 1.2 + k * 2.1, 0.012, 8.5, 0.03, '#6f695d'); for (const y of [-21, -14, -7.2, 7.2, 14, 21]) s.box(face, RAIL_Y + y, z + 5.2, 0.22, 0.5, 5.9, '#aaa394');
  } return s.geometry();
}
