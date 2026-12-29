// Where buildings, trees and bridges keep the sun away from the ground of the city. Real shadows reach only as far as the ones around the car; beyond that this picture of the whole city from above takes over, drawn once.
import * as THREE from 'three';
import { DECK, type City } from './city.ts';

/** The square it covers, m. */
export const SHADE = { x: 0, y: 60, size: 2620, n: 2048 };
/** `sun`: the way to the sun, in physics axes. */
export function shadeOf(city: City, sun: number[]): THREE.DataTexture {
  const { x: mx, y: my, size, n } = SHADE, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!, k = n / size, px = -sun[0] / sun[2], py = -sun[1] / sun[2];
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.fillStyle = '#fff'; g.setTransform(k, 0, 0, -k, n / 2 - mx * k, n / 2 + my * k); // y up, as in the city
  const hull = (pts: number[][]) => { // around all of them
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: number[][]) => { const o: number[][] = []; for (const q of l) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (q[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (q[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
    g.beginPath(); for (const q of [...half(p), ...half(p.slice().reverse())]) g.lineTo(q[0], q[1]); g.fill();
  };
  const block = (x: number, y: number, hx: number, hy: number, yaw: number, low: number, high: number) => { const a = Math.cos(yaw), b = Math.sin(yaw), at = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [x + a * hx * i - b * hy * j, y + b * hx * i + a * hy * j]); hull([...at.map(q => [q[0] + px * low, q[1] + py * low]), ...at.map(q => [q[0] + px * high, q[1] + py * high])]); };
  for (const h of city.hulls) if (h.hx > 0.5) block(h.x, h.y, h.hx, h.hy || h.hx * 0.8, h.yaw, h.low, h.h);
  for (const p of city.parts) block(p.x, p.y, p.hx, p.hy, p.yaw, p.low, p.h);
  for (const r of city.roofs) { const a = Math.cos(r.yaw), b = Math.sin(r.yaw), low = 3 + r.h * 0.2; hull([[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [r.x + a * r.hx * i - b * r.hy * j + px * low, r.y + b * r.hx * i + a * r.hy * j + py * low]).concat([1, -1].map(i => [r.x + a * r.hx * i + px * (r.h + 3), r.y + b * r.hx * i + py * (r.h + 3)]))); }
  for (const r of city.rounds) if (r.r > 1) { hull(Array.from({ length: 16 }, (_, i) => { const w = i / 8 * Math.PI, h = i % 2 ? r.h : 0; return [r.x + r.r * Math.cos(w) + px * h, r.y + r.r * Math.sin(w) + py * h]; })); }
  for (let i = 0; i < city.decks.length; i += DECK) { if (city.decks[i + 8] < 1) continue; // a parking garage
    const [ax, ay, , bx, by, , lo, hi] = city.decks.subarray(i, i + 8), ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1, nx = -ey / l, ny = ex / l, h = city.elev[i / DECK]; if (h < 1.5) continue; hull([[ax + nx * lo, ay + ny * lo], [ax + nx * hi, ay + ny * hi], [bx + nx * hi, by + ny * hi], [bx + nx * lo, by + ny * lo]].map(q => [q[0] + px * h, q[1] + py * h])); }
  g.fillStyle = 'rgba(255,255,255,.62)'; for (const t of city.shady) { const h = t[2] * 0.6; g.beginPath(); g.ellipse(t[0] + px * h, t[1] + py * h, t[2] * 0.27, t[2] * 0.22, 0.6, 0, 7); g.fill(); }
  const from = g.getImageData(0, 0, n, n).data, out = new Uint8Array(n * n);
  // Softened a little: the average of a square of three.
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const o = (j * n + i) * 4; out[j * n + i] = (from[o] * 4 + (from[o - 4] + from[o + 4] + from[o - n * 4] + from[o + n * 4]) * 2 + from[o - n * 4 - 4] + from[o - n * 4 + 4] + from[o + n * 4 - 4] + from[o + n * 4 + 4]) >> 4; }
  const t = new THREE.DataTexture(out, n, n, THREE.RedFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
