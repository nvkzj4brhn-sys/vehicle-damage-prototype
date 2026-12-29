// The off-road map: a red desert canyon with a wall of hill climbs, five rock trails, lanes with logs, ditches and mud, dunes and a creek.
// The wide ground is the usual grid of land.ts, one height every 2 m. Where there are rocks, ledges and logs, finer grids lie in it. z is up, metres.
import { boulder, off } from './crawl.ts';
import { backOn, layLong, LONG_ROAD, LONG_WAY, longSigns, SITES, softThere, TONES } from './longroad.ts';
export { backOn, TONES };
import { CELL, dice, groundAt, HALF, noise, SIDE, WATER, type RoadPlan } from './land.ts';
import { DIRT, TRACK } from './roads.ts';

/** A finer piece of ground instead of the wide one: `stone` says what lies there, see TONES. */
export interface Patch { along: number; across: number; cell: number; left: number; low: number; height: Float32Array; firm: Uint8Array; stone: Uint8Array; /** Which obstacle of the long road it is, if it is one. */ site?: number }
/** `level`: 1 easy … 5 for experts. `way`: the line to drive, from the start to the finish. `climb`: metres from its foot to the top; `steep`: degrees. */
export interface Trial { id: string; name: string; kind: 'climb' | 'crawl' | 'lane' | 'road'; level: number; way: number[][]; wide: number; about: string; climb?: number; steep?: string }

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
const flat = (x: number, a: number, b: number, r: number) => Math.min(ease((x - a + r) / r), ease((b + r - x) / r));
const hump = (x: number, at: number, long: number) => (Math.abs(x - at) < long / 2 ? 0.5 + 0.5 * Math.cos((x - at) / long * 2 * Math.PI) : 0);
/** How deep inside a rectangle, negative outside. */
const within = (x: number, y: number, [x0, x1, y0, y1]: number[]) => Math.min(x - x0, x1 - x, y - y0, y1 - y);

/** How high the camp and the rock trails lie. */
export const FLOOR = 50;
export const HUES = ['', '#2f7d4f', '#1f63a8', '#c26a10', '#b3261e', '#1b1c1e'], LEVELS = ['', 'Easy', 'Medium', 'Hard', 'Very hard', 'Experts'];

// ---- The hill climbs: side by side in one wall, their crest at y = 320 ----
const CREST = 320, TOP = 42, IN = 9, OUT = 6;
const CLIMBS = [[-200, 17], [-110, 23], [-20, 28], [70, 32], [160, 36]].map(([x, deg]) => { const t = Math.tan(deg * Math.PI / 180); return { x, deg, t, long: TOP / t + (IN + OUT) / 2 }; });
/** The last one gets steeper all the way: how far one gets is what counts. */
export const WALL = { x: 245, foot: 212, long: 108, from: 0.24, to: 1.5 };
const wallAt = (d: number) => { d = clamp(d, 0, WALL.long); return WALL.from * d + (WALL.to - WALL.from) / (2 * WALL.long) * d * d; };
function climb(d: number, t: number, long: number) { if (d <= 0) return 0; if (d >= long) return TOP; const e = long - d; return d < IN ? t * d * d / (2 * IN) : e < OUT ? TOP - t * e * e / (2 * OUT) : t * (d - IN / 2); }
function hills(x: number, y: number): number {
  let h = 0; const n = CLIMBS.length;
  const lane = (c: typeof CLIMBS[number]) => climb(y - (CREST - c.long), c.t, c.long);
  if (x <= CLIMBS[0].x) h = lane(CLIMBS[0]); else if (x >= CLIMBS[n - 1].x) h = lane(CLIMBS[n - 1]);
  else for (let k = 0; k + 1 < n; k++) if (x >= CLIMBS[k].x && x < CLIMBS[k + 1].x) { const u = ease((x - CLIMBS[k].x - 14) / (CLIMBS[k + 1].x - CLIMBS[k].x - 28)); h = lane(CLIMBS[k]) * (1 - u) + lane(CLIMBS[k + 1]) * u; }
  const u = ease((x - WALL.x + 52) / 34); // the butte of the last one, with a way down behind it
  if (u > 0) { const top = wallAt(1e9), wall = y < WALL.foot + WALL.long + 26 ? wallAt(y - WALL.foot) : TOP + (top - TOP) * ease(1 - (y - WALL.foot - WALL.long - 26) / 118); h += (wall - h) * u; }
  return h * (1 - ease((y - 455) / 150));
}
const HILLS = [-262, 300, 165, 610];

// ---- The dunes and the creek ----
export const DUNES = [-560, -205, -250, 125];
function dunes(x: number, y: number) {
  const s = (x * 0.93 + y * 0.36 + 26 * noise(x / 95 + 3, y / 95)) / 58, f = s - Math.floor(s), tall = 3.2 + 5.5 * clamp(0.5 + noise(x / 130 + 9, y / 130 + 40)); // gentle on the side of the wind, steep behind the ridge
  return tall * (f < 0.68 ? ease(f / 0.68) : ease((1 - f) / 0.32)) + 0.3 * noise(x / 12, y / 12);
}
/** Where the ground is pale sand, 0 to 1: the dunes, and the worn tracks up the climbs. */
export const sandy = (x: number, y: number) => { let most = ease(within(x, y, DUNES) / 34); if (y > 130 && y < 345) for (const t of TRIALS) if (t.climb && Math.abs(x - t.way[0][0]) < 14) most = Math.max(most, 0.85 * ease((t.wide / 2 + 3 - Math.abs(x - t.way[0][0])) / 4) * ease((y - t.way[0][1] + 14) / 8)); return most; };
export const CREEK = [[-1500, -560], [-900, -470], [-640, -420], [-420, -335], [-200, -292], [0, -302], [180, -330], [420, -305], [760, -390], [1100, -340], [1500, -420]];
const BED = 6.5, FORD = 0.33; // half its width, and how deep it is

/** The desert before any road was built: gentle in the middle, table mountains further out, cliffs all around. */
export function canyon(x: number, y: number): number {
  const r = Math.hypot(x, y), far = ease((r - 440) / 190), edge = Math.max(Math.abs(x), Math.abs(y)) * 0.4 + r * 0.6;
  let h = FLOOR + 1.5 + far * 3 + (2 + 5 * far) * noise(x / 210 + 5, y / 210 + 2) + (1 + 2 * far) * noise(x / 70, y / 70 + 8);
  const m = noise(x / 330 + 17, y / 330 + 5) + 0.3 * noise(x / 100 + 2, y / 100);
  h += far * (34 * ease((m - 0.1) / 0.05) + 30 * ease((m - 0.27) / 0.05) + 22 * ease((m - 0.4) / 0.05));
  const d = Math.hypot(x - 770, y - 420); h += 48 * ease((118 - d - 14 * noise(x / 40, y / 40)) / 26) * (1 - ease((m - 0.1) / 0.05)); // the lookout
  return h + 95 * ease((edge - 1180) / 60) + 90 * ease((edge - 1330) / 70) + 60 * ease((edge - 1500) / 90) * (1 + noise(x / 200, y / 200));
}

// ---- Roads: gravel between the places, a narrow track around it all ----
export const OFFROADS: RoadPlan[] = [
  { name: 'Canyon Loop', kind: DIRT, closed: true, wide: 1.5, points: [[20, 45], [80, 62], [116, 105], [100, 150], [40, 160], [-60, 156], [-150, 152], [-190, 142], [-188, 80], [-165, 0], [-140, -90], [-128, -170], [-70, -212], [20, -212], [88, -190], [112, -120], [113, -30], [80, 20], [40, 28]] },
  { name: 'East Road', kind: DIRT, points: [[116, 105], [190, 112], [290, 108], [326, 60], [330, -60], [328, -170], [286, -222], [180, -226], [88, -190]] },
  { name: 'Crest Road', kind: DIRT, grade: 0.17, even: 30, points: [[-190, 142], [-262, 158], [-312, 230], [-318, 320], [-270, 372], [-190, 372], [-60, 366], [80, 366], [168, 364]] },
  { name: 'Rim Trail', kind: TRACK, closed: true, wide: 2, grade: 0.24, points: [[60, -462], [300, -480], [520, -410], [610, -210], [625, 0], [570, 210], [450, 420], [310, 640], [60, 690], [-200, 670], [-430, 520], [-620, 320], [-660, 60], [-640, -190], [-500, -400], [-250, -430], [-80, -400]] },
  { name: 'Creek Trail', kind: TRACK, grade: 0.24, points: [[-70, -212], [-84, -260], [-88, -330], [-80, -400]] },
  { name: 'Lookout Trail', kind: TRACK, grade: 0.23, even: 40, points: [[570, 210], [660, 236], [780, 262], [890, 320], [925, 420], [890, 520], [790, 565], [690, 535], [650, 450], [680, 380], [740, 390], [775, 420]] },
  LONG_ROAD,
];

// ---- The fine places ----
const LEFT = 140, RIGHT = 302;
interface Rocks { id: string; name: string; level: number; y: number; half: number; most: number; many: number; about: string; way: number[][]; base: (x: number, y: number) => number; slab?: number; giants: number }
const PEBBLE = [[150, 66], [172, 66], [190, 69.5], [210, 63], [230, 68.5], [250, 63.5], [270, 67.5], [292, 66]], ALLEY = [[150, 26], [170, 26], [188, 30], [206, 23], [226, 29.5], [246, 22.5], [266, 28], [292, 26]];
const HAMMER = [[150, -72], [170, -72], [186, -65.5], [204, -78], [222, -66], [240, -77.5], [258, -69], [272, -72], [292, -72]];
const FALLS = [[196, 0.45], [214, 0.55], [232, 0.65], [249, 0.75]];
/** Ledges, each higher than the last one, then a smooth slab down again. */
const LEDGES = Array.from({ length: 14 }, (_, i) => ({ x: 168 + i * 4.6 + 0.8 * dice(i, 5), high: 0.24 + 0.36 * i / 13 })), STAIR = LEDGES.reduce((s, l) => s + l.high, 0);
const stairs = (x: number, y: number) => { let h = 0; for (const [i, l] of LEDGES.entries()) h += l.high * ease((x - l.x - 1.1 * noise(y / 3.1, i * 4.7)) / 0.42); const side = Math.abs(y + 20) - 6.5; return h * (x > 243 ? ease((287 - x) / 44) : 1) * ease(1 - side / 7.5); };
function hammer(x: number, y: number) {
  const d = off(HAMMER, x, y), long = flat(x, 180, 266, 9); let floor = 0; for (const [at, high] of FALLS) floor += high * ease((x - at - 0.8 * noise(y / 2.2, at)) / 0.5); floor *= ease((288 - x) / 24);
  return Math.max(floor * ease((13 - d) / 5), long * 7.5 * ease((d - 3.4 - 0.9 * noise(x / 5, y / 5)) / 3.6) * ease((17.5 - d) / 8)); // walls on both sides
}
const DOMES = [[172, -150, 17, 4.6], [198, -146, 15, 5.2], [221, -153, 15, 6.2], [246, -147, 16, 7.6], [270, -152, 14, 5.4], [186, -170, 14, 5], [212, -174, 16, 7.5], [238, -172, 14, 6], [262, -174, 13, 5], [180, -128, 12, 3.6], [209, -128, 13, 5], [234, -127, 12, 4.4], [258, -127, 13, 5.6]];
const domes = (x: number, y: number) => { let h = 0; for (const [cx, cy, r, tall] of DOMES) { const d = Math.hypot(x - cx, (y - cy) * 1.05) / r; if (d < 1.25) h = Math.max(h, 0) + tall * Math.cos(Math.min(1, d / 1.25) * Math.PI / 2) ** 2 * (1 - 0.35 * clamp(h / 6)); } return h; };
const ROCKS: Rocks[] = [
  { id: 'pebble', name: 'PEBBLE CREEK', level: 1, y: 66, half: 14, most: 0.15, many: 2.6, giants: 40, way: PEBBLE, about: 'A dry creek bed: stones up to 15 cm. A good place to begin', base: () => 0 },
  { id: 'alley', name: 'BOULDER ALLEY', level: 2, y: 26, half: 15, most: 0.3, many: 2, giants: 50, way: ALLEY, about: 'Boulders up to 30 cm between big blocks. Choose where each wheel goes', base: () => 0 },
  { id: 'stairs', name: 'THE STAIRCASE', level: 3, y: -20, half: 16, most: 0.12, many: 0.5, giants: 0, way: [[150, -20], [292, -20]], about: '14 ledges, from 24 to 60 cm high, then a smooth slab down', base: stairs },
  { id: 'hammer', name: 'HAMMER CANYON', level: 5, y: -72, half: 24, most: 0.42, many: 1.7, giants: 0, way: HAMMER, about: 'A narrow gorge with large boulders and four waterfalls up to 75 cm', base: hammer },
  { id: 'slick', name: 'SLICKROCK', level: 2, y: -150, half: 42, most: 0, many: 0, giants: 0, way: [[150, -150], [172, -150], [198, -147], [221, -152], [246, -148], [270, -152], [292, -151]], about: 'Smooth, steep domes of bare rock. It grips well, but look before you go over the top', base: domes },
];

const LANE_X = [-88, 58], LANE_Y = -66;
interface Strip { id: string; name: string; level: number; half: number; about: string; height: (x: number, s: number) => number; firm?: number; tone?: number; /** Of the mud: how deep a wheel can press it, m. */ deep?: (x: number, s: number) => number }
const LOGS = Array.from({ length: 13 }, (_, i) => ({ x: -66 + i * 8.6 + 2 * dice(i, 31), r: 0.1 + 0.0125 * i, lean: 0.5 * (dice(i, 32) - 0.5) }));
const STRIPS: Strip[] = [
  { id: 'logs', name: 'LOGS', level: 2, half: 3.6, about: '13 tree trunks across the way, from 13 to 34 cm', height: (x, s) => { let h = 0; for (const l of LOGS) { const d = (x - l.x - s * l.lean) * Math.cos(l.lean); if (Math.abs(d) < l.r) h = Math.max(h, Math.sqrt(l.r * l.r - d * d) + 0.35 * l.r); else if (Math.abs(d) < l.r + 0.12) h = Math.max(h, 0.35 * l.r * (1 - (Math.abs(d) - l.r) / 0.12)); } return h; } },
  { id: 'twist', name: 'TWISTER', level: 2, half: 4, about: 'Humps left and right in turn: the wheels hang in the air', height: (x, s) => { let h = 0; for (let i = 0; i < 16; i++) h = Math.max(h, (0.32 + 0.024 * i) * hump(x, -64 + i * 6.8, 6.4) * ease(0.5 + s * (i % 2 ? 1 : -1) / 1.1)); return h; } },
  { id: 'whoops', name: 'WHOOPS', level: 2, half: 4, about: 'Wave after wave. Find the speed at which the wheels float over them', height: x => 0.62 * flat(x, -62, 36, 6) * (0.5 - 0.5 * Math.cos((x + 68) / 7.4 * 2 * Math.PI)) },
  { id: 'tilt', name: 'SIDE SLOPE', level: 3, half: 5.6, about: 'Slanted ground, from 14 to 27 degrees. Steer up when it begins to slide', height: (x, s) => flat(x, -58, 32, 14) * (Math.tan((14 + 13 * clamp((x + 58) / 90)) * Math.PI / 180) * (s > 3.6 ? 3.6 - (s - 3.6) * 2.4 : s) + 3 * ease((s + 7.5) / 3)) },
  { id: 'ditch', name: 'DITCHES', level: 3, half: 4.2, about: 'Eight ditches, up to 90 cm deep. Long bumpers get stuck in them', height: (x, s) => { let h = 0; for (let i = 0; i < 8; i++) { const w = 5.2 - 0.12 * i, d = Math.abs(x + 58 - i * 13 - s * (i % 2 ? 0.35 : -0.35) * +(i > 3)); h = Math.min(h, -(0.4 + 0.07 * i) * ease((w / 2 - d) / (w / 2 - 0.2))); } return h; } },
  { id: 'mud', name: 'MUD', level: 2, half: 4.6, about: '100 m of wet mud. Keep rolling: who spins the wheels digs in', firm: 24, tone: TONES.mud, height: (x, s) => flat(x, -64, 36, 4) * (-0.17 + 0.09 * noise(x / 2.6, s / 2.2) + 0.04 * noise(x / 0.9, s / 0.9)), deep: (x, s) => 0.27 + 0.12 * noise(x / 6 + 4, s / 4) },
  { id: 'bog', name: 'THE BOG', level: 4, half: 5, about: 'Bottomless in places. Look for the shallow side, or bring a winch', firm: 13, tone: TONES.mud, height: (x, s) => flat(x, -62, 34, 3.2) * (-0.24 + 0.12 * noise(x / 4.2 + 9, s / 3) + 0.05 * noise(x / 1.1, s / 1.1)), deep: (x, s) => 0.4 + 0.3 * noise(x / 4.2 + 9, s / 3) },
];
const middle = (k: number) => LANE_Y - 7 - STRIPS.slice(0, k).reduce((s, q) => s + 2 * q.half + 3.4, 0) - STRIPS[k].half;
const LOW = middle(STRIPS.length - 1) - STRIPS.at(-1)!.half - 5;

export const TRIALS: Trial[] = [
  ...CLIMBS.map((c, k): Trial => ({ id: `hill${k + 1}`, name: `HILL ${k + 1}`, kind: 'climb', level: k + 1, wide: 11, climb: TOP, steep: `${c.deg}°`, way: [[c.x, CREST - c.long - 16], [c.x, CREST + 4]], about: `${c.deg} degrees, ${Math.round(100 * c.t)} %, 42 m high` })),
  { id: 'wall', name: 'THE WALL', kind: 'climb', level: 5, wide: 13, climb: wallAt(1e9), steep: '14° to 56°', way: [[WALL.x, WALL.foot - 16], [WALL.x, WALL.foot + WALL.long + 6]], about: 'Gets steeper all the way, up to 56 degrees. Hardly anything reaches the top: how high do you get?' },
  ...ROCKS.map((r): Trial => ({ id: r.id, name: r.name, kind: 'crawl', level: r.level, wide: 9, way: r.way, about: r.about })),
  ...STRIPS.map((s, k): Trial => ({ id: s.id, name: s.name, kind: 'lane', level: s.level, wide: s.half + 3, way: [[LANE_X[1] - 6, middle(k)], [LANE_X[0] + 6, middle(k)]], about: s.about })),
  { id: 'dunes', name: 'DUNE RUN', kind: 'lane', level: 3, wide: 45, way: [[-212, -30], [-355, 65], [-400, -80], [-330, -170], [-216, -120]], about: 'A round through soft sand, over ridges up to 9 m high' },
  { id: 'ford', name: 'THE FORD', kind: 'lane', level: 2, wide: 14, way: [[12, -248], [12, -352]], about: 'Down the bank, through the creek and up the other side' },
  { id: 'long', name: 'THE LONG HAUL', kind: 'road', level: 3, wide: 9, way: LONG_WAY, about: `${(LONG_WAY.length * 4 / 1000).toFixed(1)} km of dirt road with ${SITES.length} obstacles: mud, sand, logs, rocks and boulders` },
];
/** Where a drive can begin, for the menu. */
export const PLACES = [{ id: 'camp', name: 'Base camp', x: 0, y: 8, heading: 0.9 }, ...TRIALS.map(t => { const [[x, y], [u, v]] = t.way, a = Math.atan2(v - y, u - x); return { id: t.id, name: `${{ climb: 'Hill climb', crawl: 'Rock crawling', lane: 'Lane', road: 'Long road' }[t.kind]}: ${t.name.charAt(0)}${t.name.slice(1).toLowerCase()} (${LEVELS[t.level].toLowerCase()})`, x: x - 7 * Math.cos(a), y: y - 7 * Math.sin(a), heading: a }; })];

/** Shapes the wide ground before the roads are built. Sets `hard` where nothing may change it any more and `clear` where nothing may grow. */
export function carve(height: Float32Array, firm: Uint8Array, hard: Float32Array, clear: Float32Array) {
  firm.fill(66); const rock = [LEFT - 14, RIGHT + 14, -206, 92], play = [LANE_X[0] - 8, LANE_X[1] + 8, LOW - 4, LANE_Y + 4], ford = TRIALS.find(t => t.id === 'ford')!.way;
  for (let j = 0; j < SIDE; j++) { const y = j * CELL - HALF; for (let i = 0; i < SIDE; i++) {
    const x = i * CELL - HALF, o = j * SIDE + i; let h = height[o];
    const c = y > -640 && y < -240 ? off(CREEK, x, y) + 3 * noise(x / 30, y / 30) : 99; if (c < BED + 36) { h += (WATER - FORD + 0.05 * noise(x / 6, y / 6) - h) * (1 - ease((c - BED) / 36)); if (c < BED + 3) { firm[o] = 150; clear[o] = 0; hard[o] = 1; } }
    const level = (d: number, bank: number, to: number) => { const s = ease((d + bank) / bank); if (s > 0) h += (to - h) * s; if (d > -2) { hard[o] = 1; clear[o] = 0; } };
    level(34 - Math.hypot(x, y), 34, FLOOR); level(within(x, y, rock), 26, FLOOR); level(within(x, y, play), 18, FLOOR);
    const d = within(x, y, HILLS); if (d > -45) {
      const s = ease((d + 45) / 45), lane = Math.min(...CLIMBS.map(c => Math.abs(x - c.x)), Math.abs(x - WALL.x)), on = y > 190 && y < 346 ? 1 - ease((lane - 9) / 6) : 0, foot = 1 - ease((y - 178) / 16), way = Math.max(on, foot * +(y < 200));
      h += (FLOOR + 1 + hills(x, y) + (1 - way) * 2.6 * noise(x / 17, y / 17) * +(y < 330) - h) * s + way * 0.2 * noise(x / 5.3, y / 5.3);
      if (way > 0.5) { hard[o] = Math.max(hard[o], way); clear[o] = 0; } if (lane < 12 && y < 345 && y > 170) { firm[o] = 122; clear[o] = 0; }
    }
    const sand = within(x, y, DUNES), s = ease(sand / 34); if (s > 0) { h += (FLOOR + 1 + dunes(x, y) - h) * s; hard[o] = Math.max(hard[o], s); if (sand > 12) { firm[o] = 33; clear[o] = 0; } }
    if (Math.abs(x - ford[0][0]) < 9 && y < ford[0][1] + 6 && y > ford[1][1] - 6) clear[o] = 0;
    height[o] = h;
  } }
  for (const q of SITES) for (let y = q.rect[2]; y <= q.rect[3]; y += CELL) for (let x = q.rect[0]; x <= q.rect[1]; x += CELL) clear[Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)] = 0;
}

/** Where the ground gives way, for the physics and the picture of it: places `cell` apart, in blocks of `block` x `block`, `many` x `many` of them. Only those exist where something is soft. */
export const SOFT = { left: -1072, low: -472, cell: 0.5, block: 64, many: 68, size: 2176 };
/** `map`: which of the blocks in `cells` is where, or -1. `cells`: cm that a wheel can press the ground at most, and 100 more for mud. */
export interface SoftGround { map: Int16Array; cells: Uint8Array }
export function softOf(firm: Uint8Array, patches: Patch[]): SoftGround {
  const { left, low, cell, block, many } = SOFT, map = new Int16Array(many * many).fill(-1), blocks: Uint8Array[] = [], put = (i: number, j: number, v: number) => { if (v < 1) return; const b = Math.floor(j / block) * many + Math.floor(i / block); if (map[b] < 0) map[b] = blocks.push(new Uint8Array(block * block)) - 1; blocks[map[b]][(j % block) * block + i % block] = v; }, l = patches[ROCKS.length], right = l.left + (l.along - 1) * l.cell, top = l.low + (l.across - 1) * l.cell, spot = (v: number, from: number) => Math.round((v - from) / cell);
  for (let j = spot(l.low, low) + 1; j < spot(top, low); j++) for (let i = spot(l.left, left) + 1; i < spot(right, left); i++) {
    const x = left + i * cell, y = low + j * cell, k = at(y); if (STRIPS[k]?.deep && l.stone[Math.round((y - l.low) / l.cell) * l.along + Math.round((x - l.left) / l.cell)] === TONES.mud) put(i, j, 100 + 100 * Math.max(0.06, STRIPS[k].deep!(LANE_X[0] + LANE_X[1] - x, middle(k) - y)));
  }
  const wide = (v: number) => Math.round((v + HALF) / CELL), step = 4; // the dunes, where no road goes through
  for (let y = DUNES[2]; y < DUNES[3]; y += step) for (let x = DUNES[0]; x < DUNES[1]; x += step) {
    let road = false; for (let b = -2; b <= step + 2; b += CELL) for (let a = -2; a <= step + 2; a += CELL) if (firm[wide(y + b) * SIDE + wide(x + a)] > 90) road = true; if (road) continue;
    for (let j = spot(y, low); j < spot(y + step, low); j++) for (let i = spot(x, left); i < spot(x + step, left); i++) { const d = 40 * ease((ease(within(left + i * cell, low + j * cell, DUNES) / 34) - 0.3) / 0.5); put(i, j, d < 6 ? 0 : d); }
  }
  for (const q of SITES) if (q.kind === 'mud' || q.kind === 'sand') for (let j = spot(q.rect[2], low) + 1; j < spot(q.rect[3], low); j++) for (let i = spot(q.rect[0], left) + 1; i < spot(q.rect[1], left); i++) { const [deep, mud] = softThere(q, left + i * cell, low + j * cell); if (deep > 0.05) put(i, j, deep * 100 + 100 * +mud); }
  const cells = new Uint8Array(blocks.length * block * block); blocks.forEach((b, k) => cells.set(b, k * block * block)); return { map, cells };
}
/** The finer ground at a place, if there is some. */
export function patchAt(patches: Patch[] | undefined, x: number, y: number): Patch | undefined { if (patches) for (const p of patches) if (x > p.left && y > p.low && x < p.left + (p.along - 1) * p.cell && y < p.low + (p.across - 1) * p.cell) return p; }
/** Which of the lanes this is in, or -1. */
const at = (y: number) => STRIPS.findIndex((s, k) => Math.abs(y - middle(k)) < s.half + 1.7);

/** The fine grids, laid into the finished wide ground. They meet it without a step. */
export function lay(height: Float32Array): Patch[] {
  const make = (x0: number, x1: number, y0: number, y1: number, cell: number, more: (x: number, y: number) => number, look: (x: number, y: number, h: number) => [number, number], stones?: (l: Patch, ground: Float32Array) => void): Patch => {
    const along = Math.round((x1 - x0) / cell) + 1, across = Math.round((y1 - y0) / cell) + 1, l: Patch = { along, across, cell, left: x0, low: y0, height: new Float32Array(along * across), firm: new Uint8Array(along * across), stone: new Uint8Array(along * across) }, g = [0, 0, 0], wide = new Float32Array(along * across), rim = (x: number, y: number) => ease((within(x, y, [x0, x1, y0, y1]) - 0.2) / 1.8);
    for (let j = 0; j < across; j++) for (let i = 0; i < along; i++) { const o = j * along + i, x = x0 + i * cell, y = y0 + j * cell, h = more(x, y) * rim(x, y); wide[o] = groundAt(height, x, y, g)[0]; l.height[o] = wide[o] + h; [l.firm[o], l.stone[o]] = look(x, y, h); }
    if (stones) { stones(l, l.height.slice()); // the sharpest edges go, or a wheel would feel corners finer than the grid can show
      const was = l.height.slice(); for (let j = 1; j < across - 1; j++) for (let i = 1; i < along - 1; i++) { const o = j * along + i; l.height[o] = (4 * was[o] + 2 * (was[o - 1] + was[o + 1] + was[o - along] + was[o + along]) + was[o - along - 1] + was[o - along + 1] + was[o + along - 1] + was[o + along + 1]) / 16; }
      for (let j = 0; j < across; j++) for (let i = 0; i < along; i++) if (!i || !j || i === along - 1 || j === across - 1) l.height[j * along + i] = wide[j * along + i]; }
    return l;
  };
  const gravel = (x: number, y: number) => 0.05 + 0.09 * noise(x / 6, y / 6) + 0.03 * noise(x / 1.1, y / 1.1), out: Patch[] = [];
  for (const [n, r] of ROCKS.entries()) {
    const y0 = r.y - r.half, y1 = r.y + r.half, bare = r.id === 'slick';
    out.push(make(LEFT, RIGHT, y0, y1, bare ? 0.4 : 0.2, (x, y) => { const b = r.base(x, y); return b + (bare ? 0.05 * noise(x / 2.2, y / 2.2) : gravel(x, y)); }, (x, y, h) => (h > 0.35 ? [222, bare ? TONES.red : TONES.slab] : [112, TONES.sand]), bare ? undefined : (l, ground) => {
      const inner = [LEFT + 1.5, RIGHT - 1.5, y0 + 1.5, y1 - 1.5], big: number[][] = [], K = 40000 + n * 9000, put = (x: number, y: number, size: number, tall: number, k: number, limit = 1.8) => { if (within(x, y, inner) > size * 1.2) boulder(l, ground, x, y, size, tall, k, limit, 10); };
      for (let k = 0; k < r.giants * 12 && big.length < r.giants; k++) { const x = 160 + 124 * dice(K + k, 1), y = y0 + (y1 - y0) * dice(K + k, 2), size = 1 + 1.7 * dice(K + k, 3) ** 1.4, d = off(r.way, x, y); if (d < 2.5 + size * 1.45 || big.some(g => Math.hypot(g[0] - x, g[1] - y) < (g[2] + size) * 0.85)) continue; big.push([x, y, size]); put(x, y, size, size * (0.75 + 0.5 * dice(K + k, 4)), K + k, 2.4); }
      if (r.giants) for (let k = 0; k < 900; k++) { const x = 158 + 130 * dice(K + k, 11), y = y0 + (y1 - y0) * dice(K + k, 12), free = clamp((off(r.way, x, y) - 1.9) / 2.5), tall = Math.min((0.1 + 0.7 * dice(K + k, 13) ** 2.2) * (0.35 + 0.65 * free), r.most + 0.8 * free); put(x, y, tall * (1 + 0.6 * dice(K + k, 14)) + 0.22, tall, K + 2000 + k); }
      for (let i = 0, k = K + 4000; i + 1 < r.way.length; i++) { // on the way itself they lie close together
        const [ax, ay] = r.way[i], dx = r.way[i + 1][0] - ax, dy = r.way[i + 1][1] - ay, long = Math.hypot(dx, dy); for (let q = 0; q < long * r.many; q++, k++) { const u = dice(k, 1), side = (dice(k, 2) - 0.5) * 6.4, x = ax + dx * u - dy / long * side, y = ay + dy * u + dx / long * side; if (x < 158 || x > 284) continue; const tall = r.most * (0.4 + 0.6 * dice(k, 7)) * (Math.abs(side) > 1.6 ? 1.3 : 1); put(x, y, tall * (1.1 + 0.7 * dice(k, 8)) + 0.2, tall, k, 1.7); }
      }
      for (let o = 0; o < l.stone.length; o++) if (l.stone[o] >= 10) l.firm[o] = 222;
    }));
  }
  out.push(make(LANE_X[0], LANE_X[1], LOW, LANE_Y, 0.25, (x, y) => { const k = at(y); if (k < 0) return 0; const s = STRIPS[k], side = middle(k) - y; return s.height(LANE_X[0] + LANE_X[1] - x, side) * /* they are driven the other way */ (s.id === 'tilt' ? ease((s.half + 1.7 - Math.abs(side)) / 0.8) : ease((s.half + 0.6 - Math.abs(side)) / (s.tone ? 1.6 : 0.6))); },
    (x, y, h) => { const k = at(y), s = STRIPS[k]; if (s?.firm && h < -0.06) return [s.firm, s.tone!]; return [s?.id === 'logs' && h > 0.04 ? 150 : 116, s?.id === 'logs' && h > 0.04 ? TONES.wood : TONES.sand]; }));
  out.push(...layLong(make)); return out;
}

/** A solid board: where it stands, which way it faces, half its width, how high its upper edge is, and what is on it: a title, a line below, and its color. */
export interface Board { x: number; y: number; z: number; yaw: number; half: number; high: number; thick: number; text: string[] }
/** One beside the start and the finish of every trail, marks for the height beside the climbs, and signposts at the camp. */
export function boardsOf(land: { height: Float32Array }): Board[] {
  const out: Board[] = [], put = (x: number, y: number, yaw: number, half: number, high: number, text: string[]) => { out.push({ x, y, z: groundAt(land.height, x, y)[0], yaw, half, high, thick: 0.09, text }); };
  for (const t of TRIALS) {
    const w = t.way, side = (p: number[], q: number[], aside: number) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] - (q[1] - p[1]) / l * aside, p[1] + (q[0] - p[0]) / l * aside]; }, aside = Math.min(t.wide / 2, 7) + 1.6, [[ax, ay], [bx, by]] = w, end = w[w.length - 1], was = w[w.length - 2];
    const [sx, sy] = side(w[0], w[1], aside), [fx, fy] = side(end, [2 * end[0] - was[0], 2 * end[1] - was[1]], aside); put(sx, sy, Math.atan2(ay - by, ax - bx), 1.5, 2.5, [t.name, t.kind === 'climb' ? `${LEVELS[t.level]}, ${t.steep}, ${Math.round(t.climb!)} m` : LEVELS[t.level], HUES[t.level]]); put(fx, fy, Math.atan2(was[1] - end[1], was[0] - end[0]), 1.1, 1.9, ['FINISH', '', '#1b1c1e']);
    if (t.kind === 'climb') { const foot = groundAt(land.height, ax, ay)[0]; let next = 10; for (let y = ay; y < end[1]; y += 0.5) if (groundAt(land.height, ax, y)[0] - foot >= next) { put(ax + aside + 0.6, y, -Math.PI / 2, 0.7, 1.3, [`${next} m`, '', HUES[t.level]]); next += 10; } }
  }
  for (const s of longSigns()) put(s.x, s.y, s.yaw, 0.9, 1.7, s.text);
  put(9, 34, -2.0, 1.7, 2.7, ['HILL CLIMBS', '↑  north', '#8a4b1f']); put(34, 6, Math.PI + 0.1, 1.7, 2.7, ['ROCK TRAILS', '↑  east', '#8a4b1f']); put(-6, -32, 1.4, 1.7, 2.7, ['LANES, FORD', '↑  south', '#8a4b1f']); put(-33, 4, 0, 1.7, 2.7, ['DUNES', '↑  west', '#8a4b1f']);
  return out;
}
/** Those boards, as something to run into. */
export const boardWalls = (l: { height: Float32Array }) => boardsOf(l).map(b => ({ x: b.x, y: b.y, halfX: b.thick, halfY: b.half, yaw: b.yaw, base: b.z - 0.6, height: b.high + 0.6 }));
