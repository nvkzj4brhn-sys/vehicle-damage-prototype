// Plans the roads of the nature park and writes maps/park.json. Run only when the plan changes: node tools/make-park.ts
// The highway is drawn by hand. The others look for their own way, avoiding steep ground, which makes them wind like real ones.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const file = new URL('../maps/park.json', import.meta.url);
if (!existsSync(file)) { mkdirSync(new URL('../maps/', import.meta.url), { recursive: true }); writeFileSync(file, '{"lot":0,"roads":[]}'); }
const { wild, noise, curve, HALF, WATER, HIGHWAY, ASPHALT, DIRT, TRACK } = await import('../web/src/land.ts');
type Plan = import('../web/src/land.ts').RoadPlan;

const STEP = 16, N = (HALF * 2) / STEP + 1, place = (i: number) => i * STEP - HALF, cell = (v: number) => Math.round((v + HALF) / STEP);
const ground = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) ground[j * N + i] = wild(place(i), place(j));
const roads: Plan[] = [], lines: { kind: number; line: number[][] }[] = [];
const add = (r: Plan) => { r.points = r.points.map(p => p.map(v => Math.round(v * 10) / 10)); roads.push(r); lines.push({ kind: r.kind, line: curve(r.points, r.closed) }); };
const MOVES: number[][] = []; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if ((a || b) && gcd(Math.abs(a), Math.abs(b)) === 1) MOVES.push([a, b]);
function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a; }

/** Opens up bends that are too tight for this sort of road. */
function open(path: number[][], kind: number) {
  let p = curve(path, false, 6);
  const tight = [200, 26, 20, 14][kind];
  for (let r = 0; r < 600; r++) {
    let worst = Infinity;
    const next = p.map(q => q.slice());
    for (let i = 2; i < p.length - 2; i++) {
      const a = [p[i][0] - p[i - 2][0], p[i][1] - p[i - 2][1]], b = [p[i + 2][0] - p[i][0], p[i + 2][1] - p[i][1]];
      const radius = 12 / Math.max(1e-6, Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])));
      worst = Math.min(worst, radius);
      if (radius < tight * 1.25) for (const e of [-1, 0, 1]) if (i + e > 0 && i + e < p.length - 1) for (const k of [0, 1]) next[i + e][k] += ((p[i + e - 1][k] + p[i + e + 1][k]) / 2 - p[i + e][k]) * 0.3;
    }
    p = next;
    if (worst >= tight * 1.2) break;
    if (r % 10 === 9) p = curve(p, false, 6);
  }
  return curve(p, false, 14);
}

/** Cheapest way from one place to another. `steep`: the rise per metre this sort of road can take. */
function route(name: string, kind: number, from: number[], to: number[], steep: number, wander: number) {
  const near = new Float32Array(N * N); // extra cost close to other roads
  for (const { kind: other, line } of lines) for (const [x, y] of line.filter((_, i) => i % 4 === 0)) {
    const wide = other === kind ? 6 : other === HIGHWAY ? 5 : 4, ci = cell(x), cj = cell(y);
    for (let j = Math.max(0, cj - wide); j <= Math.min(N - 1, cj + wide); j++) for (let i = Math.max(0, ci - wide); i <= Math.min(N - 1, ci + wide); i++) {
      const d = Math.hypot(place(i) - x, place(j) - y) / STEP;
      if (d < wide) near[j * N + i] = Math.max(near[j * N + i], (other === kind ? 60 : 7) * (1 - d / wide));
    }
  }
  const cost = new Float64Array(N * N).fill(Infinity), back = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N);
  const start = cell(from[1]) * N + cell(from[0]), goal = cell(to[1]) * N + cell(to[0]);
  const heap: [number, number][] = [[0, start]]; cost[start] = 0;
  const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => { const top = heap[0], e = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
  while (heap.length) {
    const [, o] = pop(); if (done[o]) continue; done[o] = 1; if (o === goal) break;
    const i = o % N, j = (o - i) / N;
    for (const [a, b] of MOVES) {
      const x = i + a, y = j + b; if (x < 1 || y < 1 || x > N - 2 || y > N - 2) continue;
      const q = y * N + x, l = Math.hypot(a, b) * STEP, rise = Math.abs(ground[q] - ground[o]) / l / steep;
      const far = Math.hypot(place(x), place(y)) > 1700 ? 30 : 0, wet = ground[q] < WATER + 2.5 ? 40 : 0;
      const c = cost[o] + l * (1 + 1.2 * rise * rise + (rise > 1 ? 25 * (rise - 1) : 0) + near[q] + far + wet + wander * (1 + 1.6 * noise(place(x) / 150 + kind * 9, place(y) / 150)));
      if (c < cost[q]) { cost[q] = c; back[q] = o; push([c, q]); }
    }
  }
  let path: number[][] = [];
  for (let o = goal; o >= 0; o = back[o]) path.unshift([place(o % N), place(Math.floor(o / N))]);
  path[0] = from; path[path.length - 1] = to;
  for (let r = 0; r < 3; r++) { // round off the corners of the grid
    path = curve(path, false, 14);
    path = path.map((p, i) => (i && i < path.length - 1 ? [0, 1].map(k => (path[i - 1][k] + 2 * p[k] + path[i + 1][k]) / 4) : p));
  }
  add({ name, kind, points: open(path, kind) });
}
/** The point of a road already there that lies nearest to a place. */
const on = (name: string, x: number, y: number) => { const l = lines[roads.findIndex(r => r.name === name)].line; return l.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? b : a)); };

add({ name: 'Highway', kind: HIGHWAY, closed: true, points: Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2, r = 1575 + 60 * Math.sin(3 * a + 0.6) + 45 * Math.sin(5 * a + 2) + 16 * Math.sin(9 * a); return [r * Math.cos(a), r * Math.sin(a)]; }) });
/** The same through several places, in one road. */
function through(name: string, kind: number, places: number[][], steep: number, wander: number) {
  let all: number[][] = [];
  for (let i = 1; i < places.length; i++) {
    route(name, kind, places[i - 1], places[i], steep, wander);
    const leg = roads.pop()!.points; lines.pop();
    all = all.concat(i > 1 ? leg.slice(1) : leg);
  }
  add({ name, kind, points: open(all, kind) });
}
const top = [-330, 340];
through('Summit road', ASPHALT, [on('Highway', -1600, -150), [-1180, 60], [-820, -120], [-560, 90], [-300, 80], [-150, 260], [40, 60], [330, 260], [640, 60], [960, 250], on('Highway', 1580, 330)], 0.07, 1);
through('Lakeside drive', ASPHALT, [on('Highway', -1250, -950), [-900, -760], [-520, -960], [-150, -780], [200, -1010], [620, -960], [1020, -800], [1150, -430], on('Highway', 1580, -200)], 0.07, 1);
through('Lake road', DIRT, [on('Summit road', 420, 200), [250, -120], [130, -420], on('Lakeside drive', 200, -1000)], 0.1, 1.2);
through('North valley road', DIRT, [on('Summit road', -620, 60), [-660, 480], [-330, 720], [-60, 880], [90, 1200], on('Highway', 250, 1580)], 0.1, 1.2);
through('South ridge road', DIRT, [on('Summit road', -950, -50), [-760, -400], on('Lakeside drive', -600, -900), [-560, -1250], on('Highway', -380, -1560)], 0.1, 1.2);
through('East hills road', DIRT, [on('Summit road', 960, 250), [900, 560], [1120, 820], on('Highway', 1150, 1080)], 0.1, 1.2);
route('Summit track', TRACK, on('Summit road', -160, 260), top, 0.14, 0.6);
through('Pine track', TRACK, [on('North valley road', -60, 880), [330, 760], [420, 480], on('Summit road', 640, 100)], 0.14, 1.6);
through('Marsh track', TRACK, [on('South ridge road', -740, -420), [-420, -330], [-130, -480], on('Lake road', 130, -420)], 0.14, 1.6);
through('West wood track', TRACK, [on('North valley road', -660, 480), [-960, 420], [-1150, 760], on('Highway', -1330, 850)], 0.14, 1.6);
through('Fox track', TRACK, [on('North valley road', -300, 740), [-560, 1050], [-420, 1300], on('Highway', -620, 1440)], 0.14, 1.6);
through('Deer track', TRACK, [on('East hills road', 960, 620), [640, 880], [620, 1200], on('Highway', 800, 1360)], 0.14, 1.6);
through('East shore track', TRACK, [on('Summit road', 960, 250), [1130, 0], on('Lakeside drive', 1150, -430)], 0.14, 1.4);
through('South wood track', TRACK, [on('Lakeside drive', 300, -1000), [180, -1230], [520, -1300], on('Highway', 760, -1380)], 0.14, 1.6);
writeFileSync(file, JSON.stringify({ lot: 760, roads }) + '\n');
for (const [i, r] of roads.entries()) console.log(r.name.padEnd(18), 'kind', r.kind, `${(lines[i].line.length * 2 / 1000).toFixed(1)} km`);
