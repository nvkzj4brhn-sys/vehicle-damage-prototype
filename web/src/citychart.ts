// The small map of the city: blocks, buildings, streets, the highway, the railway and its crossings.
import { PORTAL, RAIL_Y } from './cityplan.ts';
import { AVENUE, BOULEVARD, HALF, HIGHWAY, HOME, RAMP, SIDE, SIZE, STREET, type Land } from './land.ts';

/** The color of the ground on the map of the region: green, and red earth in the south as in the picture. `z`: m south of the city's middle. */
export function tone(wood: number, light: number, wet: boolean, z: number): number[] {
  if (wet) return [120, 170, 196]; let s = Math.max(0, Math.min(1, (z - 1650) / 800)); s = s * s * (3 - 2 * s); const green = [214 - 74 * wood, 219 - 42 * wood, 180 - 64 * wood], red = [222 + 18 * wood, 186 + 36 * wood, 146 + 34 * wood]; return green.map((v, k) => (v + (red[k] - v) * s) * light);
}

export function drawCityChart(land: Land): HTMLCanvasElement {
  const N = 2048, city = land.city!, step = (SIDE - 1) / N, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, img = g.createImageData(N, N), k = N / SIZE, px = (x: number) => (x + HALF) * k, py = (y: number) => (HALF - y) * k;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = Math.min(SIDE - 2, Math.floor((N - 1 - y) * step) + 1) * SIDE + Math.min(SIDE - 2, Math.floor(x * step)), h = land.height[o], light = Math.max(0.7, Math.min(1.25, 1 - (land.height[o + 1] - land.height[o + SIDE]) * 0.3)), wood = land.woods[o] / 255, q = (y * N + x) * 4; img.data[q] = (206 - 74 * wood) * light; img.data[q + 1] = (216 - 42 * wood) * light; img.data[q + 2] = (176 - 64 * wood) * light; img.data[q + 3] = 255; if (land.areas) img.data.set(tone(wood, light, false, (y / N - 0.5) * SIZE), q); if (h < -1e9) break; }
  g.putImageData(img, 0, 0); g.lineJoin = g.lineCap = 'round';
  const area = (p: number[][], color: string) => { g.fillStyle = color; g.beginPath(); for (const [x, y] of p) g.lineTo(px(x), py(y)); g.fill(); };
  for (const b of city.blocks) area(b.poly, b.kind === 5 ? '#cfdcae' : '#dcd9cf');
  for (const h of city.hulls) if (h.hx > 3 && h.low < 1) { const a = Math.cos(h.yaw), b = Math.sin(h.yaw); area(h.hy ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [h.x + a * h.hx * i - b * h.hy * j, h.y + b * h.hx * i + a * h.hy * j]) : Array.from({ length: 16 }, (_, k) => [h.x + h.hx * Math.cos(k * Math.PI / 8), h.y + h.hx * Math.sin(k * Math.PI / 8)]), '#a8a294'); }
  for (const p of city.parts) { if (p.low > 1) continue; const a = Math.cos(p.yaw), b = Math.sin(p.yaw); area([[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [p.x + a * p.hx * i - b * p.hy * j, p.y + b * p.hx * i + a * p.hy * j]), p.h > 30 ? '#9c978c' : '#b7b2a6'); }
  const wide = (kind: number) => (kind === HIGHWAY ? 11 : kind === BOULEVARD ? 9 : kind === AVENUE ? 7 : kind === STREET ? 5.5 : kind === RAMP ? 4.5 : 4), rank = [HOME, STREET, AVENUE, BOULEVARD, RAMP, HIGHWAY], roads = [...land.roads].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind));
  const line = (r: Land['roads'][number], w: number, color: string) => { g.lineWidth = w; g.strokeStyle = color; g.beginPath(); for (let i = 0; i < r.points.length; i += 6) g.lineTo(px(r.points[i]), py(r.points[i + 1])); const e = r.points.length - 3; g.lineTo(px(r.points[e]), py(r.points[e + 1])); if (r.closed) g.closePath(); g.stroke(); };
  for (const casing of [true, false]) for (const r of roads) if (r.kind !== HIGHWAY && r.kind !== RAMP) line(r, wide(r.kind) + (casing ? 2 : 0), casing ? '#8d897e' : '#ffffff');
  g.lineCap = 'butt'; for (const [w, color, dash] of [[5, '#3d3c38', []], [3, '#ffffff', [9, 9]]] as [number, string, number[]][]) { g.lineWidth = w; g.strokeStyle = color; g.setLineDash(dash); g.beginPath(); g.moveTo(px(-PORTAL), py(RAIL_Y)); g.lineTo(px(PORTAL), py(RAIL_Y)); g.stroke(); } g.setLineDash([]); g.lineCap = 'round';
  for (const casing of [true, false]) for (const r of roads) if (r.kind === HIGHWAY || r.kind === RAMP) line(r, wide(r.kind) + (casing ? 2.5 : 0), casing ? '#6b5a14' : '#f7c600');
  for (const p of city.carparks) { const x = px(p.mid), y = py((p.y0 + p.y1) / 2); g.fillStyle = '#1c4f9c'; g.fillRect(x - 9, y - 9, 18, 18); g.fillStyle = '#fff'; g.font = '700 16px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', x, y + 1); }
  for (const x of city.crossings) { g.fillStyle = '#d8261c'; g.beginPath(); g.arc(px(x.x), py(RAIL_Y), 5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.stroke(); }
  return c;
}
