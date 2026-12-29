// Sights, workplaces and businesses of the city: each takes one block, or a part of one, in place of ordinary houses.
// Here is what stands where; the shapes that are no boxes are drawn in citysightview.ts.
import { CURB } from './cityplan.ts';
import { GROUND, LOOK, type Contents, type Rect } from './citylots.ts';
import { BIRCH, OAK, PINE, type Land } from './land.ts';
import type { Sort } from './venues.ts';

/** `x`, `y`: where one turns in from the street. `yard`: a free place on its ground where a car can stand. */
export interface Sight { name: string; sort: Sort; x: number; y: number; yard: [number, number] }
/** Something with a shape of its own. `a`, `b`, `c`: its sizes, m. */
export interface Shape { kind: 'needle' | 'bowl' | 'dome' | 'columns' | 'wheel' | 'cooling' | 'stack' | 'gantry' | 'towercrane' | 'frame' | 'tent' | 'helipad' | 'heap' | 'flags' | 'pyramid'; x: number; y: number; yaw: number; a: number; b: number; c: number; color?: string }
/** What of it is solid, above the ground there. `hy` 0: round. */
export interface Hull { x: number; y: number; hx: number; hy: number; yaw: number; low: number; h: number }

const Q = Math.PI / 2, box = (x0: number, x1: number, y0: number, y1: number): Rect => ({ x0, x1, y0, y1 });
/** One block: `r` between its pavements. `f`: 1 if its front looks north, -1 south; `back(v)`: a line `v` metres from the front edge. */
type Make = (c: Contents, r: Rect) => void;
const name = (c: Contents, n: string, sort: Sort, x: number, y: number, yard: [number, number]) => c.sights.push({ name: n, sort, x, y, yard });
const sign = (c: Contents, text: string, x: number, y: number, f: number, up: number, wide: number, high = 1.5) => c.thing('board', x, y + f * 0.08, f * Q, CURB + up, wide, high, text);
const solid = (c: Contents, x: number, y: number, hx: number, hy: number, h: number, yaw = 0, low = 0) => { c.hulls.push({ x, y, hx, hy, yaw, low, h }); if (low < 3) c.block({ x, y, hx, hy: hy || hx, yaw }); };
const shape = (c: Contents, kind: Shape['kind'], x: number, y: number, a = 0, b = 0, s = 0, yaw = 0, color?: string) => c.shapes.push({ kind, x, y, yaw, a, b, c: s, color });
/** A heap of something, solid in three steps. */
const heap = (c: Contents, x: number, y: number, r: number, h: number, color: string) => { shape(c, 'heap', x, y, r, h, 0, 0, color); for (const [a, b] of [[0.93, 0.14], [0.75, 0.32], [0.5, 0.56]]) solid(c, x, y, r * a, 0, h * b); };
/** Trees in a row. */
const row = (c: Contents, x0: number, y0: number, x1: number, y1: number, gap: number, kind = OAK, tall = 8) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / gap)); for (let i = 0; i <= n; i++) c.tree(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, kind, tall + (i * 0.618 % 1)); };
const tank = (c: Contents, x: number, y: number, r: number, h: number, color: string) => { c.rounds.push({ x, y, z: c.level(x, y) + CURB, r, low: 0, h, color, solid: true }); c.block({ x, y, hx: r, hy: r, yaw: 0 }); };
const pole = (c: Contents, x: number, y: number, r: number, h: number, color: string) => { c.rounds.push({ x, y, z: c.level(x, y) + CURB, r, low: 0, h, color, solid: true }); c.block({ x, y, hx: r + 0.3, hy: r + 0.3, yaw: 0 }); };

const MAKES: Record<string, Make> = {
  // --- Sights -----------------------------------------------------------------------------------------------------------
  tower(c, r) { // the highest thing in the city, on an open square
    const x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2; c.box(box(x - 17, x + 17, y - 11, y + 11), 0, 5.4, LOOK.glass, '#8fa9b5', false); shape(c, 'needle', x, y, 172); solid(c, x, y, 5.6, 0, 172);
    sign(c, 'SKYLINE TOWER', x, y + 11, 1, 3.6, 12); name(c, 'Skyline Tower', 'see', x, r.y1, [x + 30, y + 22]);
    for (const s of [-1, 1]) { row(c, x + s * 27, r.y0 + 5, x + s * 27, r.y1 - 5, 9, BIRCH, 7); for (let k = -1; k < 2; k++) c.thing('bench', x + s * 22, y + k * 12, s > 0 ? Math.PI : 0); c.thing('parklamp', x + s * 23, y + 19); c.thing('parklamp', x + s * 23, y - 19); }
    const q = box(r.x0 + 1, r.x0 + 19, r.y0 + 2, r.y1 - 2), lanes = c.lot(q, 'y', false, 0.6, false); for (const l of lanes) c.drive(l, q.y1, 0, 1, 3);
  },
  hall(c, r) { // the city hall, its front to the south
    const x = (r.x0 + r.x1) / 2, y = r.y1 - 17; c.box(box(x - 33, x + 33, y - 12, y + 12), 0, 15, LOOK.stone, '#d6cdb6'); c.box(box(x - 12, x + 12, y - 15, y + 13), 0, 18.5, LOOK.stone, '#dcd4bf'); shape(c, 'columns', x, y - 18.2, 22, 3.2, 13.5); for (let k = -3; k <= 3; k++) solid(c, x + k * 3.4, y - 18.2, 0.75, 0, 13);
    shape(c, 'dome', x, y, 8.5, 18.5, 9); sign(c, 'CITY HALL', x, y - 19.5, -1, 14.45, 9, 1.2); shape(c, 'flags', x, r.y0 + 6, 3, 9, 11); for (let k = -1; k <= 1; k++) solid(c, x + k * 9, r.y0 + 6, 0.12, 0, 11);
    for (const s of [-1, 1]) { row(c, x + s * 20, r.y0 + 5, x + s * 44, r.y0 + 5, 8, OAK, 8); row(c, x + s * 20, r.y0 + 15, x + s * 44, r.y0 + 15, 8, BIRCH, 7); c.thing('parklamp', x + s * 13, r.y0 + 10); c.thing('bench', x + s * 14, r.y0 + 15, Q); }
    name(c, 'City Hall', 'see', x, r.y0, [x, r.y0 + 13]);
  },
  museum(c, r) {
    const x = (r.x0 + r.x1) / 2, y = r.y0 + 19; c.box(box(r.x0 + 6, r.x1 - 6, r.y0 + 4, y + 13), 0, 13, LOOK.stone, '#c9b894'); shape(c, 'columns', x, y + 16.3, 26, 3.3, 12, Math.PI); for (let k = -4; k <= 4; k++) solid(c, x + k * 3.05, y + 16.3, 0.75, 0, 12);
    sign(c, 'CITY MUSEUM', x, y + 17.6, 1, 12.95, 10, 1.2); shape(c, 'pyramid', x + 26, r.y1 - 12, 7, 6.5); solid(c, x + 26, r.y1 - 12, 6.8, 6.8, 1.4); solid(c, x + 26, r.y1 - 12, 4, 4, 3.6); row(c, r.x0 + 6, r.y1 - 6, x - 12, r.y1 - 6, 9); for (const s of [-1, 1]) c.thing('bench', x + s * 9, r.y1 - 7, Q);
    name(c, 'City Museum', 'see', x, r.y1, [x - 2, r.y1 - 9]);
  },
  theatre(c, r) {
    const x = (r.x0 + r.x1) / 2, f = -1; c.box(box(x - 24, x + 24, r.y0 + 12, r.y1 - 3), 0, 14, LOOK.brick, '#8c3b33'); c.box(box(x - 14, x + 14, r.y0 + 22, r.y1 - 5), 14, 23, LOOK.plain, '#7a332c', false, false); c.box(box(x - 15, x + 15, r.y0 + 7, r.y0 + 12), 4.6, 6.2, LOOK.unit, '#d9b04a', false, false);
    sign(c, 'GRAND THEATRE', x, r.y0 + 7, f, 5.4, 16, 1.5); for (const s of [-1, 1]) { pole(c, x + s * 14, r.y0 + 7.6, 0.16, 4.7, '#caa04a'); row(c, x + s * 30, r.y0 + 6, x + s * 46, r.y0 + 6, 8, BIRCH, 6.5); c.thing('planter', x + s * 20, r.y0 + 7); }
    const q = box(x + 29, r.x1 - 1, r.y0 + 14, r.y1 - 3), lanes = c.lot(q, 'y', false, 0.5, false); for (const l of lanes) c.drive(l, q.y1, 0, 1, 3); name(c, 'Grand Theatre', 'see', x, r.y0, [x, r.y0 + 3.4]);
  },
  stadium(c, r) { // with a way in for cars at both ends of the shorter axis
    const x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2, A = 57, B = 42, a = 38, b = 24; shape(c, 'bowl', x, y, A, B, 16);
    const N = 32; for (let k = 0; k < N; k++) { const w = (k + 0.5) / N * 2 * Math.PI, px = Math.cos(w), py = Math.sin(w); if (Math.abs(px) < 0.12) continue; const ax = x + (A + a) / 2 * px, ay = y + (B + b) / 2 * py, tx = -(A + a) / 2 * py, ty = (B + b) / 2 * px, l = Math.hypot(tx, ty); solid(c, ax, ay, l * Math.PI / N + 0.2, 8.4, 9, Math.atan2(ty, tx)); }
    const oval = (p: number, q: number) => Array.from({ length: 40 }, (_, k) => [x + p * Math.cos(k / 40 * 6.2832), y + q * Math.sin(k / 40 * 6.2832)]); c.patch(GROUND.sand, oval(a - 1, b - 1)); c.patch(GROUND.court, oval(a - 6, b - 6), { ox: x - 32, oy: y - 18, a: 64, b: 36, lift: 0.012 }); c.block({ x, y, hx: a, hy: b, yaw: 0 });
    for (const s of [-1, 1]) { c.rect(GROUND.lot, box(x - 5, x + 5, Math.min(y + s * (b - 3), s > 0 ? r.y1 : r.y0), Math.max(y + s * (b - 3), s > 0 ? r.y1 : r.y0)), { lift: 0.008 }); c.drive(x, s > 0 ? r.y1 : r.y0, 0, s, 4, GROUND.lot, 0); for (const t of [-1, 1]) pole(c, x + t * 55, y + s * 38, 0.35, 30, '#c9cbc8'); }
    sign(c, 'CITY ARENA', x, y - B - 0.6, -1, 10.5, 16, 2); name(c, 'City Arena', 'see', x, r.y0, [x, y]);
  },
  fair(c, r) { // a fairground beside the lake
    const x = r.x0 + 60, y = (r.y0 + r.y1) / 2; c.rect(GROUND.paving, box(r.x0 + 2, r.x1 - 86, r.y0 + 2, r.y1 - 2)); shape(c, 'wheel', x, y + 22, 29); solid(c, x, y + 22, 8, 2.6, 30); shape(c, 'tent', x - 34, y - 34, 11, 9, 0, 0, '#c0392b'); solid(c, x - 34, y - 34, 11, 0, 5);
    shape(c, 'tent', x + 40, y - 36, 15, 12, 0, 0, '#2d6fa3'); solid(c, x + 40, y - 36, 15, 0, 6); c.box(box(x + 26, x + 62, y + 22, y + 44), 0, 5, LOOK.unit, '#7a4aa0'); sign(c, 'BUMPER CARS', x + 44, y + 22, -1, 3.8, 14, 1.4);
    ['#d9a02a', '#c0392b', '#2f7a4a', '#2d6fa3', '#d9742a', '#8a3f7a'].forEach((k, i) => { c.box(box(x - 16 + i * 9, x - 10 + i * 9, y - 11, y - 7), 0, 3.1, LOOK.unit, k); }); for (let i = 0; i < 9; i++) c.thing('parklamp', x - 50 + i * 14, y - 3); for (let i = 0; i < 8; i++) c.thing('bench', x - 46 + i * 15, y - 15, Q);
    row(c, r.x0 + 4, r.y0 + 4, r.x1 - 90, r.y0 + 4, 11); row(c, r.x0 + 4, r.y0 + 12, r.x0 + 4, r.y1 - 4, 11, BIRCH); const q = box(r.x1 - 82, r.x1 - 3, r.y0 + 4, r.y1 - 4); c.lot(q, 'y', true, 0.45); c.drive(q.x1, y, 1, 0, 3.8, GROUND.lot, 40); c.drive((q.x0 + q.x1) / 2, q.y1, 0, 1, 3.8, GROUND.lot, 30);
    sign(c, 'LAKESIDE FUN FAIR', r.x1 - 90, r.y1 - 6, 1, 5, 15, 1.8); for (const s of [-1, 1]) pole(c, r.x1 - 90 + s * 7, r.y1 - 6.3, 0.16, 6, '#c9cbc8'); name(c, 'Lakeside Fun Fair', 'see', r.x1, y, [r.x1 - 94, y + 6]);
  },
  // --- Who serves the city -------------------------------------------------------------------------------------------------
  hospital(c, r) {
    const x = (r.x0 + r.x1) / 2, w = r.x0 + 32; c.box(box(r.x0 + 4, w + 24, r.y1 - 24, r.y1 - 3), 0, 27, LOOK.plaster, '#e4e4de'); c.box(box(r.x0 + 4, r.x0 + 25, r.y0 + 6, r.y1 - 24), 0, 17.4, LOOK.plaster, '#dcdedb'); c.box(box(w + 24, r.x1 - 20, r.y1 - 20, r.y1 - 3), 0, 10.8, LOOK.office, '#d3d9dc');
    shape(c, 'helipad', r.x0 + 34, r.y1 - 13.5, 8, 27.6); c.box(box(w + 2, w + 18, r.y1 - 31, r.y1 - 24), 4.1, 4.9, LOOK.unit, '#b5342b', false, false); for (const k of [3, 17]) pole(c, w + k, r.y1 - 30.4, 0.16, 4.1, '#d9dad6'); sign(c, 'EMERGENCY', w + 10, r.y1 - 31, -1, 4.5, 9, 0.75); sign(c, 'CENTRAL HOSPITAL', w + 5, r.y1 - 24, -1, 24.6, 22, 2.2);
    const q = box(w + 24, r.x1 - 3, r.y0 + 5, r.y1 - 26); c.rect(GROUND.lot, box(r.x0 + 28, w + 24, r.y0, r.y1 - 24)); c.lot(q, 'x', false, 0.7, false); c.drive(w + 8, r.y0, 0, -1, 4); c.drive(q.x1, (q.y0 + q.y1) / 2, 1, 0, 3.4, GROUND.lot, 14); row(c, r.x0 + 6, r.y0 + 2.4, w - 6, r.y0 + 2.4, 8, BIRCH, 6); void x; name(c, 'Central Hospital', 'work', w + 8, r.y0, [w + 8, r.y0 + 14]);
  },
  police(c, r) {
    const x = r.x0 + 30; c.box(box(r.x0 + 4, r.x0 + 58, r.y1 - 25, r.y1 - 4), 0, 17.4, LOOK.office, '#8fa0ab'); c.box(box(x - 7, x + 7, r.y1 - 4.4, r.y1 - 2.6), 0, 5, LOOK.glass, '#5f7f92'); sign(c, 'POLICE HEADQUARTERS', x, r.y1 - 3.95, 1, 14.6, 24, 2); pole(c, x + 18, r.y1 - 12, 0.2, 34, '#c9cbc8');
    const q = box(r.x0 + 4, r.x1 - 3, r.y0 + 3, r.y1 - 28); c.lot(q, 'x', true, 0.6, false); c.drive(q.x1, (q.y0 + q.y1) / 2, 1, 0, 3.4, GROUND.lot, 14); c.drive(x, q.y0, 0, -1, 3.4, GROUND.lot, 14); c.rect(GROUND.lot, box(r.x0 + 62, r.x1 - 3, r.y1 - 28, r.y1 - 2)); c.drive(r.x0 + 84, r.y1, 0, 1, 4); name(c, 'Police Headquarters', 'work', r.x0 + 84, r.y1, [r.x0 + 84, r.y1 - 12]);
  },
  firemen(c, r) {
    const x = (r.x0 + r.x1) / 2; c.box(box(r.x0 + 4, r.x1 - 30, r.y0 + 24, r.y1 - 4), 0, 9, LOOK.brick, '#9a3f34'); for (let k = 0; k < 5; k++) c.box(box(r.x0 + 8 + k * 11, r.x0 + 15.4 + k * 11, r.y0 + 23.6, r.y0 + 24), 0, 5, LOOK.unit, '#c9302a', false, false); c.box(box(r.x1 - 26, r.x1 - 18, r.y1 - 16, r.y1 - 8), 0, 22, LOOK.brick, '#9a3f34');
    sign(c, 'FIRE STATION', r.x0 + 34, r.y0 + 24, -1, 7, 20, 1.7); c.rect(GROUND.concrete, box(r.x0 + 2, r.x1 - 2, r.y0, r.y0 + 23.6)); c.drive(r.x0 + 22, r.y0, 0, -1, 5); c.drive(r.x0 + 50, r.y0, 0, -1, 5); void x; const q = box(r.x1 - 18, r.x1 - 2, r.y0 + 26, r.y1 - 18); if (q.y1 - q.y0 > 14) c.rect(GROUND.lot, q); name(c, 'Fire Station', 'work', r.x0 + 22, r.y0, [r.x0 + 36, r.y0 + 10]);
  },
  school(c, r) {
    c.box(box(r.x0 + 4, r.x0 + 70, r.y1 - 20, r.y1 - 4), 0, 11.7, LOOK.brick, '#b0634a'); c.box(box(r.x0 + 4, r.x0 + 20, r.y0 + 8, r.y1 - 20), 0, 11.7, LOOK.brick, '#b0634a'); c.box(box(r.x0 + 76, r.x1 - 6, r.y1 - 26, r.y1 - 4), 0, 9, LOOK.plaster, '#d8cdb2'); sign(c, 'CITY HIGH SCHOOL', r.x0 + 44, r.y1 - 4, 1, 9.6, 18, 1.5);
    c.rect(GROUND.court, box(r.x0 + 30, r.x0 + 58, r.y0 + 24, r.y0 + 39), { ux: 1, uy: 0, a: 28, b: 15 }); c.block({ x: r.x0 + 44, y: r.y0 + 31.5, hx: 15, hy: 8.5, yaw: 0 }); c.thing('hoop', r.x0 + 29.4, r.y0 + 31.5, 0); c.thing('hoop', r.x0 + 58.6, r.y0 + 31.5, Math.PI); const q = box(r.x0 + 72, r.x1 - 3, r.y0 + 3, r.y0 + 20); c.lot(q, 'x', false, 0.6, false); c.drive(q.x0 + 20, r.y0, 0, -1, 3.4);
    c.drive(q.x1, (q.y0 + q.y1) / 2, 1, 0, 3, GROUND.lot, 10); row(c, r.x0 + 24, r.y0 + 6, r.x0 + 66, r.y0 + 6, 9); row(c, r.x0 + 66, r.y0 + 26, r.x0 + 66, r.y1 - 26, 9, BIRCH); name(c, 'City High School', 'see', q.x1, (q.y0 + q.y1) / 2, [q.x1 - 8, (q.y0 + q.y1) / 2]);
  },
  market(c, r) {
    const y = (r.y0 + r.y1) / 2; for (const k of [0, 1]) { const y0 = r.y0 + 20 + k * 19; c.box(box(r.x0 + 6, r.x1 - 38, y0, y0 + 17), 0, 5.6, LOOK.store, '#c7b58c'); c.roofs.push({ x: (r.x0 + r.x1 - 32) / 2, y: y0 + 8.5, z: c.level((r.x0 + r.x1) / 2, y) + CURB + 5.6, hx: (r.x1 - r.x0 - 44) / 2 + 0.7, hy: 9.4, h: 4.2, yaw: 0, color: '#4f6b5a' }); }
    sign(c, 'OLD MARKET HALL', (r.x0 + r.x1 - 32) / 2, r.y0 + 20, -1, 4.5, 18, 1.4); for (let k = 0; k < 6; k++) c.box(box(r.x0 + 8 + k * 11, r.x0 + 13 + k * 11, r.y0 + 7, r.y0 + 10.4), 2.2, 2.6, LOOK.unit, ['#c0392b', '#e0c04a', '#2f7a4a'][k % 3], false, false); for (let k = 0; k < 6; k++) c.thing('newsbox', r.x0 + 10.5 + k * 11, r.y0 + 8.6, Q, CURB);
    const q = box(r.x1 - 34, r.x1 - 2, r.y0 + 2, r.y1 - 2), lanes = c.lot(q, 'y', false, 0.7, false); for (const l of lanes) { c.drive(l, q.y0, 0, -1, 3); c.drive(l, q.y1, 0, 1, 3); } name(c, 'Old Market Hall', 'food', lanes[0], q.y0, [lanes[0], y]);
  },
  hotel(c, r) {
    const x = (r.x0 + r.x1) / 2; c.box(box(x - 21, x + 21, r.y1 - 26, r.y1 - 5), 0, 9, LOOK.stone, '#cbbf9f', false); c.box(box(x - 17, x + 17, r.y1 - 24, r.y1 - 8), 9, 61, LOOK.plaster, '#d9cfb4', false, false); c.box(box(x - 7, x + 7, r.y1 - 31, r.y1 - 26), 4.3, 5, LOOK.unit, '#7a2f2a', false, false); for (const k of [-6, 6]) pole(c, x + k, r.y1 - 30.4, 0.15, 4.3, '#caa04a');
    sign(c, 'GRAND HOTEL', x, r.y1 - 24, -1, 56, 24, 3.2); sign(c, 'GRAND HOTEL', x, r.y1 - 31, -1, 4.66, 9, 0.7); c.rect(GROUND.lot, box(r.x0 + 6, r.x1 - 6, r.y0, r.y1 - 33)); for (const k of [-26, 26]) c.drive(x + k, r.y0, 0, -1, 3.4); row(c, x - 20, r.y0 + 3, x + 20, r.y0 + 3, 8, BIRCH, 6); c.garage(box(r.x0 + 1, r.x0 + 28, r.y1 - 32, r.y1 - 1), 5, 1); name(c, 'Grand Hotel', 'stay', x - 26, r.y0, [x - 26, r.y0 + 12]);
  },
  // --- Cars ------------------------------------------------------------------------------------------------------------------
  dealers(c, r) { // new cars in the western half, used ones in the eastern
    const x = (r.x0 + r.x1) / 2, y0 = r.y0; c.rect(GROUND.lot, box(r.x0 + 3, r.x1 - 3, r.y0 + 3, r.y1 - 3));
    c.box(box(r.x0 + 14, x - 14, r.y1 - 40, r.y1 - 14), 0, 6.4, LOOK.glass, '#7f98a6', false); c.box(box(r.x0 + 12, x - 12, r.y1 - 42, r.y1 - 12), 6.4, 7.6, LOOK.unit, '#e6e6e2', false, false); sign(c, 'PRESTIGE MOTORS', (r.x0 + x) / 2, r.y1 - 42, -1, 6.9, 22, 1.7);
    c.box(box(x + 30, x + 52, r.y1 - 34, r.y1 - 22), 0, 4, LOOK.store, '#d8c9a4'); sign(c, 'EASTSIDE USED CARS', x + 41, r.y1 - 34, -1, 3.2, 15, 1.2); shape(c, 'flags', r.x0 + 45, y0 + 5, 5, 8, 7); for (let k = -2; k <= 2; k++) solid(c, r.x0 + 45 + k * 8, y0 + 5, 0.12, 0, 7);
    const show = (q: Rect, full: number) => c.lot(q, 'x', false, full, false); show(box(r.x0 + 12, x - 8, y0 + 12, y0 + 45), 0.8); show(box(x + 8, r.x1 - 10, y0 + 12, y0 + 45), 0.85); show(box(x + 8, r.x1 - 10, y0 + 54, y0 + 71), 0.8);
    c.drive((r.x0 + x) / 2, y0, 0, -1, 4, GROUND.lot, 30); c.drive((x + r.x1) / 2, y0, 0, -1, 4, GROUND.lot, 30); c.drive(r.x0, y0 + 60, -1, 0, 3.8, GROUND.lot, 30); c.drive(r.x1, y0 + 80, 1, 0, 3.8, GROUND.lot, 30); for (let k = 0; k < 6; k++) c.thing('lotlamp', r.x0 + 20 + k * 27, y0 + 49, 0, CURB); row(c, x, y0 + 62, x, r.y1 - 6, 9, BIRCH, 6.5);
    name(c, 'Prestige Motors', 'work', (r.x0 + x) / 2, y0, [r.x0 + 45, y0 + 58]); name(c, 'Eastside Used Cars', 'work', (x + r.x1) / 2, y0, [x + 40, y0 + 82]);
  },
  workshop(c, r) { // repairs and tuning, tires, a car wash
    const x = (r.x0 + r.x1) / 2, y0 = r.y0; c.rect(GROUND.lot, box(r.x0 + 3, r.x1 - 3, r.y0 + 3, r.y1 - 3)); c.box(box(r.x0 + 12, r.x0 + 72, r.y1 - 42, r.y1 - 14), 0, 7.2, LOOK.hall, '#4a5a66'); for (let k = 0; k < 5; k++) c.box(box(r.x0 + 16 + k * 11, r.x0 + 21.5 + k * 11, r.y1 - 42.3, r.y1 - 42), 0, 4.2, LOOK.unit, '#d9742a', false, false); sign(c, 'SPEEDLINE GARAGE', r.x0 + 42, r.y1 - 42.2, -1, 5.7, 24, 1.8);
    for (let k = 0; k < 7; k++) tank(c, r.x0 + 76 + (k % 4) * 1.6, r.y1 - 40 + Math.floor(k / 4) * 1.7, 0.42, 1.1 + 0.27 * (k % 3), '#202224'); c.box(box(x + 10, x + 38, r.y1 - 36, r.y1 - 16), 0, 5, LOOK.store, '#c9ccc8'); sign(c, 'TIRE CENTER', x + 24, r.y1 - 36, -1, 4, 13, 1.3); c.box(box(r.x1 - 34, r.x1 - 26, r.y1 - 44, r.y1 - 18), 0, 4.6, LOOK.unit, '#2d6fa3'); c.box(box(r.x1 - 20, r.x1 - 19.4, r.y1 - 44, r.y1 - 18), 0, 4.6, LOOK.unit, '#2d6fa3'); c.box(box(r.x1 - 34, r.x1 - 19.4, r.y1 - 44, r.y1 - 18), 4.6, 5.4, LOOK.unit, '#2d6fa3', false, false); sign(c, 'CAR WASH', r.x1 - 26.7, r.y1 - 44, -1, 5, 9, 0.8);
    c.lot(box(r.x0 + 12, r.x0 + 80, y0 + 10, y0 + 43), 'x', false, 0.45, false); c.fuel(box(x + 14, r.x1 - 10, y0 + 3, y0 + 46), -1); c.drive(r.x0 + 46, y0, 0, -1, 4, GROUND.lot, 30); c.drive(r.x0, y0 + 70, -1, 0, 3.8, GROUND.lot, 30); c.drive(r.x1, y0 + 70, 1, 0, 3.8, GROUND.lot, 30); for (let k = 0; k < 6; k++) c.thing('lotlamp', r.x0 + 20 + k * 27, y0 + 52, 0, CURB);
    name(c, 'Speedline Garage', 'work', r.x0 + 46, y0, [r.x0 + 42, r.y1 - 58]);
  },
  // --- Industry ---------------------------------------------------------------------------------------------------------------
  power(c, r) {
    const y = (r.y0 + r.y1) / 2; c.rect(GROUND.gravel, box(r.x0 + 3, r.x1 - 3, r.y0 + 3, r.y1 - 3)); for (const k of [0, 1]) { shape(c, 'cooling', r.x0 + 42 + k * 66, y + 26, 27, 64); solid(c, r.x0 + 42 + k * 66, y + 26, 26.6, 0, 60); }
    c.box(box(r.x0 + 158, r.x0 + 222, y + 6, y + 48), 0, 40, LOOK.hall, '#8b979c'); c.box(box(r.x0 + 158, r.x0 + 234, y - 18, y + 6), 0, 22, LOOK.hall, '#a7b0b2'); shape(c, 'stack', r.x0 + 246, y + 26, 3.6, 104); solid(c, r.x0 + 246, y + 26, 3.6, 0, 104); sign(c, 'FOUNDRY POWER STATION', r.x0 + 196, y - 18, -1, 17, 34, 3);
    for (let k = 0; k < 4; k++) for (let m = 0; m < 2; m++) c.box(box(r.x0 + 270 + k * 18, r.x0 + 277 + k * 18, y + 8 + m * 22, y + 13 + m * 22), 0, 4.4, LOOK.unit, '#7d868a'); for (let k = 0; k < 3; k++) heap(c, r.x0 + 286 + k * 24, y - 34, 11, 6, '#26272a');
    c.rect(GROUND.lot, box(r.x0 + 158, r.x0 + 262, r.y0 + 2, y - 19)); c.drive(r.x0 + 200, r.y0, 0, -1, 4.6); c.drive(r.x0 + 240, r.y0, 0, -1, 4.6); c.lot(box(r.x0 + 20, r.x0 + 140, r.y0 + 6, r.y0 + 23), 'x', false, 0.6, false); c.drive(r.x0 + 60, r.y0, 0, -1, 3.6); c.rect(GROUND.lot, box(r.x0 + 55, r.x0 + 65, r.y0, r.y0 + 7)); name(c, 'Foundry Power Station', 'work', r.x0 + 200, r.y0, [r.x0 + 210, y - 30]);
  },
  factory(c, r) {
    const y = (r.y0 + r.y1) / 2, f = r.y1; for (const [a, b] of [[8, 128], [138, 228]]) { c.box(box(r.x0 + a, r.x0 + b, r.y0 + 8, r.y0 + 76), 0, 12, LOOK.hall, a < 100 ? '#c9ccc8' : '#b9c1c4'); for (let k = 0; a + 6 + k * 14 < b - 8; k++) c.box(box(r.x0 + a + 4 + k * 14, r.x0 + a + 11 + k * 14, r.y0 + 12, r.y0 + 72), 12, 14.6, LOOK.unit, '#8d989c', false, false); }
    c.box(box(r.x0 + 40, r.x0 + 96, f - 22, f - 6), 0, 14.6, LOOK.office, '#7f8f9a'); sign(c, 'ATLAS MOTORS', r.x0 + 68, f - 6, 1, 12, 26, 2.4); sign(c, 'ATLAS MOTORS', r.x0 + 183, r.y0 + 76, 1, 9, 30, 3); c.rect(GROUND.lot, box(r.x0 + 4, r.x0 + 236, r.y0 + 76, f - 24)); c.rect(GROUND.lot, box(r.x0 + 104, r.x0 + 236, f - 24, f - 2));
    for (const k of [124, 176]) c.drive(r.x0 + k, f, 0, 1, 5); const q = box(r.x0 + 242, r.x1 - 5, r.y0 + 6, f - 6); c.lot(q, 'y', true, 0.93, false); c.drive(q.x1, y, 1, 0, 4, GROUND.lot, 40); c.drive((q.x0 + q.x1) / 2, f, 0, 1, 4, GROUND.lot, 40); for (let k = 0; k < 4; k++) c.box(box(r.x0 + 150 + k * 16, r.x0 + 162 + k * 16, f - 20, f - 17.5), 0, 3.4, LOOK.container, ['#d5d5cf', '#2f5f86', '#a5432e', '#d5d5cf'][k]);
    shape(c, 'stack', r.x0 + 134, r.y0 + 30, 1.6, 34); solid(c, r.x0 + 134, r.y0 + 30, 1.6, 0, 34); name(c, 'Atlas Motors Factory', 'work', r.x0 + 124, f, [r.x0 + 124, f - 34]);
  },
  port(c, r) { // containers under cranes, and next to them a hall with docks for trucks
    const y = (r.y0 + r.y1) / 2; c.rect(GROUND.lot, box(r.x0 + 4, r.x0 + 236, r.y0 + 4, r.y1 - 4)); const HUES = ['#a5432e', '#2f5f86', '#4a7a4c', '#c98a2c', '#8b8f90', '#5b2f3a', '#d5d5cf']; let k = 7; const dice = () => (k = (k * 137 + 53) % 997) / 997;
    for (const [a, b] of [[r.y0 + 14, y - 16], [y + 16, r.y1 - 14]]) for (let py = a; py + 2.5 < b; py += 3) for (let px = r.x0 + 26; px < r.x0 + 212; px += 13.4) { if (Math.abs(px - r.x0 - 118) < 10 || dice() < 0.12) continue; const n = 1 + Math.floor(dice() * 4), low = px, h = Math.min(4, n); c.box(box(low, low + 12.2, py, py + 2.44), 0, h * 2.6 - 0.02, LOOK.container, HUES[Math.floor(dice() * 7)]); }
    for (const [px, a, b] of [[r.x0 + 70, r.y0 + 8, y - 11], [r.x0 + 176, y + 11, r.y1 - 8]]) { shape(c, 'gantry', px, (a + b) / 2, (b - a) / 2, 17, 7); for (const s of [-1, 1]) for (const t of [-1, 1]) solid(c, px + t * 7, (a + b) / 2 + s * (b - a) / 2, 0.8, 0.8, 17); }
    c.drive(r.x0, y, -1, 0, 5, GROUND.lot, 8); c.drive(r.x0 + 118, r.y1, 0, 1, 5, GROUND.lot, 8); c.drive(r.x0 + 118, r.y0, 0, -1, 5, GROUND.lot, 8); sign(c, 'EASTPORT CONTAINER TERMINAL', r.x0 + 144, r.y1 - 3, 1, 5.4, 22, 1.9); for (const s of [-1, 1]) pole(c, r.x0 + 144 + s * 10, r.y1 - 3.3, 0.2, 6.4, '#c9cbc8'); name(c, 'Eastport Container Terminal', 'work', r.x0 + 118, r.y1, [r.x0 + 118, y]);
    const q = box(r.x0 + 244, r.x1 - 5, r.y0 + 4, r.y1 - 4); c.rect(GROUND.lot, q); c.box(box(q.x0 + 8, q.x1 - 8, q.y0 + 6, q.y0 + 70), 0, 12, LOOK.hall, '#d8d2bd'); for (let m = 0; m < 14; m++) c.box(box(q.x0 + 14 + m * 13, q.x0 + 17.6 + m * 13, q.y0 + 70, q.y0 + 70.6), 1, 4.6, LOOK.unit, '#3a4146', false, false); sign(c, 'PARCEL EXPRESS', (q.x0 + q.x1) / 2, q.y0 + 70, 1, 9.4, 34, 3);
    for (let m = 0; m < 5; m++) c.box(box(q.x0 + 14.6 + m * 39, q.x0 + 17.1 + m * 39, q.y0 + 71, q.y0 + 84.6), 1.1, 4, LOOK.container, m % 2 ? '#d5d5cf' : '#d9b02a', false, true); c.drive(q.x0 + 50, q.y1, 0, 1, 5); c.drive(q.x0 + 106, q.y1, 0, 1, 5); c.fuel(box(q.x1 - 62, q.x1 - 6, q.y1 - 46, q.y1 - 2), 1); name(c, 'Parcel Express Center', 'work', q.x0 + 50, q.y1, [q.x0 + 50, q.y1 - 24]);
  },
  brewery(c, r) { // and beside it what becomes of old cars
    const y = (r.y0 + r.y1) / 2; c.rect(GROUND.concrete, box(r.x0 + 3, r.x0 + 200, r.y0 + 3, r.y1 - 3)); c.box(box(r.x0 + 10, r.x0 + 92, r.y0 + 10, r.y0 + 48), 0, 17.4, LOOK.brick, '#9a5238'); c.box(box(r.x0 + 10, r.x0 + 38, r.y0 + 48, r.y0 + 78), 0, 24, LOOK.brick, '#9a5238'); for (let k = 0; k < 10; k++) tank(c, r.x0 + 104 + (k % 5) * 11, r.y0 + 18 + Math.floor(k / 5) * 13, 4.4, 15, k % 3 ? '#cfd3d2' : '#b9773c'); shape(c, 'stack', r.x0 + 46, r.y0 + 56, 1.9, 38); solid(c, r.x0 + 46, r.y0 + 56, 1.9, 0, 38);
    sign(c, 'GOLDEN HOP BREWERY', r.x0 + 66, r.y0 + 48, 1, 14.4, 30, 2.6); c.rect(GROUND.lot, box(r.x0 + 42, r.x0 + 196, r.y0 + 60, r.y1 - 2)); c.drive(r.x0 + 76, r.y1, 0, 1, 5); c.drive(r.x0 + 150, r.y1, 0, 1, 5); c.lot(box(r.x0 + 164, r.x0 + 196, r.y0 + 12, r.y0 + 66), 'y', false, 0.6, false); name(c, 'Golden Hop Brewery', 'work', r.x0 + 76, r.y1, [r.x0 + 96, r.y1 - 26]);
    const q = box(r.x0 + 208, r.x1 - 5, r.y0 + 4, r.y1 - 4); c.rect(GROUND.gravel, q); c.box(box(q.x0 + 8, q.x0 + 66, q.y0 + 8, q.y0 + 42), 0, 10, LOOK.hall, '#6f7f6a'); sign(c, 'CITY RECYCLING', q.x0 + 37, q.y0 + 42, 1, 7.6, 24, 2.2); const RUST = ['#7c4a33', '#5b6b73', '#8a8d86', '#9a3f34', '#40556a']; let n = 3;
    for (let a = 0; a < 6; a++) for (let b = 0; b < 3; b++) { n = (n * 7 + 5) % 31; const px = q.x0 + 92 + a * 23, py = q.y0 + 12 + b * 15; for (let h = 0; h < 1 + n % 4; h++) c.box(box(px, px + 4.3, py, py + 1.9), h * 0.95, h * 0.95 + 0.9, LOOK.unit, RUST[(n + h * 3) % 5], false, !h); solid(c, px + 2.15, py + 0.95, 2.1, 0.9, (1 + n % 4) * 0.95); }
    for (let k = 0; k < 4; k++) heap(c, q.x0 + 100 + k * 34, q.y0 + 70, 12, 6.5, ['#7a5a45', '#6d7378', '#8a7f6a', '#5f6a58'][k]); shape(c, 'towercrane', q.x0 + 78, q.y0 + 56, 26, 24, 0, 0.5); solid(c, q.x0 + 78, q.y0 + 56, 0.9, 0.9, 24); c.rect(GROUND.lot, box(q.x0 + 4, q.x0 + 74, q.y0 + 43, q.y1)); c.drive(q.x0 + 36, r.y1, 0, 1, 5); c.drive(q.x1, q.y1 - 30, 1, 0, 5, GROUND.lot, 14); name(c, 'City Recycling Yard', 'work', q.x0 + 36, r.y1, [q.x0 + 40, q.y1 - 36]);
  },
  building(c, r) { // a house that is being built, and the depot of the buses
    const q = box(r.x0 + 4, r.x0 + 150, r.y0 + 4, r.y1 - 4), x = q.x0 + 56, y = (q.y0 + q.y1) / 2 + 12; c.rect(GROUND.gravel, q); shape(c, 'frame', x, y, 25, 18, 9); solid(c, x, y, 25, 18, 32); shape(c, 'towercrane', x + 34, y - 4, 44, 52, 0, 2.5); solid(c, x + 34, y - 4, 1.1, 1.1, 52);
    for (let k = 0; k < 4; k++) c.box(box(q.x0 + 8 + k * 15, q.x0 + 14.1 + k * 15, q.y0 + 8, q.y0 + 10.5), 0, k % 2 ? 5.2 : 2.6, LOOK.container, ['#e0c04a', '#d5d5cf', '#2f5f86', '#d5d5cf'][k]); heap(c, q.x0 + 110, q.y0 + 26, 13, 6, '#a08a5c'); heap(c, q.x0 + 128, q.y0 + 47, 8, 4, '#8d8a83');
    for (let px = q.x0 + 2; px < q.x1 - 2; px += 2.6) if (Math.abs(px - q.x0 - 100) > 8) c.thing('fence', px, r.y1 - 3, 0); c.rect(GROUND.lot, box(q.x0 + 92, q.x0 + 108, q.y0 + 48, r.y1)); c.drive(q.x0 + 100, r.y1, 0, 1, 5); sign(c, 'NORTHGATE BUILDERS', q.x0 + 74, r.y1 - 4.2, 1, 3.6, 14, 1.5); for (const s of [-1, 1]) pole(c, q.x0 + 74 + s * 6, r.y1 - 4.5, 0.14, 4.4, '#b9bcb8'); name(c, 'Northgate Building Site', 'work', q.x0 + 100, r.y1, [q.x0 + 100, r.y1 - 26]);
    const b = box(r.x0 + 158, r.x1 - 5, r.y0 + 4, r.y1 - 4); c.rect(GROUND.lot, b); c.box(box(b.x0 + 8, b.x0 + 118, b.y0 + 8, b.y0 + 56), 0, 8.6, LOOK.hall, '#5f7f6a'); for (let k = 0; k < 9; k++) c.box(box(b.x0 + 12 + k * 12, b.x0 + 17.4 + k * 12, b.y0 + 56, b.y0 + 56.4), 0, 4.6, LOOK.unit, '#e3e4e0', false, false); sign(c, 'CITY BUS DEPOT', b.x0 + 63, b.y0 + 56.3, 1, 6.9, 26, 2); c.lot(box(b.x0 + 130, b.x1 - 4, b.y0 + 8, b.y0 + 90), 'y', true, 0.55, false); c.drive(b.x0 + 40, r.y1, 0, 1, 5.4); c.drive(b.x0 + 96, r.y1, 0, 1, 5.4); c.drive(b.x1, b.y0 + 108, 1, 0, 4, GROUND.lot, 14); name(c, 'City Bus Depot', 'work', b.x0 + 40, r.y1, [b.x0 + 64, b.y0 + 80]);
    row(c, r.x0 + 154, r.y0 + 8, r.x0 + 154, r.y1 - 8, 9, PINE, 8);
  },
};
/** Which block becomes what, by its southwestern corner: the dice for the blocks after it, its ground, and what is built there. */
export const SIGHTS: Record<string, [number, keyof typeof GROUND, keyof typeof MAKES]> = {
  '-261,-81': [1808234101, 'paving', 'tower'], '-261,15': [731637595, 'paving', 'hall'], '139,-81': [3408245693, 'paving', 'museum'], '139,15': [3508637399, 'paving', 'theatre'], '529,289': [4291194158, 'paving', 'stadium'], '-649,-949': [956268113, 'concrete', 'fair'],
  '259,99': [3051616445, 'lawn', 'hospital'], '401,-81': [175389933, 'paving', 'police'], '-379,-81': [750009452, 'paving', 'firemen'], '-649,191': [3914931691, 'lawn', 'school'], '-511,-361': [895002233, 'paving', 'market'], '-379,15': [824513781, 'paving', 'hotel'],
  '871,-169': [747430238, 'lawn', 'dealers'], '871,15': [868886582, 'lawn', 'workshop'],
  '-379,-949': [2728562241, 'concrete', 'power'], '15,-949': [1852163803, 'concrete', 'factory'], '401,-949': [2176833052, 'concrete', 'port'], '401,-789': [141435798, 'concrete', 'brewery'], '15,-789': [498910724, 'concrete', 'building'],
};
/** Builds it, if there is something for this block. */
export function sightAt(c: Contents, r: Rect, put: (kind: number) => void): number | undefined { const s = SIGHTS[`${Math.round(r.x0)},${Math.round(r.y0)}`]; if (!s) return undefined; put(GROUND[s[1]]); MAKES[s[2]](c, r); return s[0]; }
/** All of a map with where they lie in the world, also when the city is only a part of it. */
export const sightsOf = (land: Land): { x: number; y: number; name: string; sort: Sort }[] => [{ dx: 0, dy: 0, land }, ...(land.areas ?? [])].flatMap(a => (a.land.city?.sights ?? []).map(s => ({ x: s.x + a.dx, y: s.y + a.dy, name: s.name, sort: s.sort })));
