// What the driver sees: seats, benches, dashboard, dials, sun visors, door panels and the lining, for the cars that one drives or crashes.
// Traffic keeps the plain blocks of body.ts and truck.ts instead: nobody sits in there. Everything here hangs on the same structure
// as the body, so it bends along in a crash. All of it is one material with one picture (sheet.ts), so it costs one draw call per part.
import { isTrailer } from './trailer.ts';
import { BUS } from './bus.ts';
import { FIRE } from './firetruck.ts';
import type { BodyMesh } from '../skin.ts';
import { formOf, FORMS } from './forms.ts';
import { lerp, range, type P } from './mesh.ts';
import { SHEET, SHEET_SIZE } from './sheet.ts';

/** `shade`: soft shadow per point, 0-1. */
export type CabinMesh = BodyMesh & { uv: number[]; shade: number[] };
/** Three points each: the middle, one 0.2 m ahead, one 0.2 m up. They follow the structure and say where a rigid thing is. */
export const ANCHORS = ['eye', 'wheel', 'dials'] as const;
export interface Cabin {
  meshes: CabinMesh[];
  /** For a mesh of the plain body, its triangles without the plain furniture. */
  bare(m: BodyMesh): number[];
  wheel: { radius: number; tilt: number };
  look: { down: number; view: number };                       // how far the driver looks down, rad, and how much they see from top to bottom, degrees
  dials: { wide: number; high: number; speed: number; rpm: number }; // what the ends of the scales stand for
}

interface Room {
  id: string; part: string; truck: boolean; floor: number;   // truck: any of the heavy ones
  half(x: number): number; belt(x: number): number;           // half the width between the doors, and the lower edge of the windows
  dash: { x: number; top: number; low: number; reach?(y: number): number; right?: number }; // its edge toward the driver; reach: how far ahead its top goes, if the body has none; right: where it ends, if not at the other door
  seat: { y: number; wide: number; back: number; front: number; top: number; tall: number; lean: number; low: number };
  bench?: { back: number; front: number; top: number; tall: number; lean: number; half: number; places: number };
  wheel: { x: number; z: number; radius: number; tilt: number };
  eye: P; down: number; view: number;
  visor: { at: P; slope: number; long: number; wide: number };
  doors: { id: string; back: number; front: number; low: number; high: number; y(x: number): number }[];
  lining: string; mirror?: P;
  alone?: number;                                             // only the driver sits in front; what lies behind this place stays as it is
  lined?(x: number, z: number): boolean; mid?: P;             // which of the walls are lined, seen from this middle
  tunnel?: [number, number, number];                          // above the engine: x and z of its rear edge, and its length
  riders?: { y: number; wide: number; seat: { back: number; front: number; top: number; tall: number; lean: number } }; holds?(p: number[]): boolean; // for dummies: two more places, and the points of the structure around them
}

/** Nobody can look into a tank, or sits in a trailer. `look`: through the gunner's sight. */
const NONE: Cabin = { meshes: [], bare: m => m.idx, wheel: { radius: 0, tilt: 0 }, look: { down: 0, view: 24 }, dials: { wide: 1, high: 1, speed: 1, rpm: 1 } };
const cabins = new Map<string, Cabin>();
export function cabinOf(id: string, body: BodyMesh[]): Cabin {
  let c = cabins.get(id); if (!c) cabins.set(id, c = id === 'tank' || isTrailer(id) ? NONE : build(HEAVY[id]?.() ?? carRoom(id), body));
  return c;
}

/** The measures of a car's inside, for those who sit in it. `toes`: where the floor rises ahead of the front seats; `back`: the end of the cabin. */
export function roomOf(id: string) {
  const big = HEAVY[id]?.(); if (big) return { ...big, ...{ truck: { roof: 3.5, toes: 3.02, back: 1.0 }, bus: { roof: 2.94, toes: 4.84, back: -5.4 }, firetruck: { roof: 2.76, toes: 3.18, back: 0.78 } }[id as 'bus'] }; 
  const r = carRoom(id), F = formOf(id); return { ...r, roof: F.roof.z - 0.03, toes: F.firewall + 0.1, back: F.bed ? F.behind : Math.min(F.behind, F.base.back + 0.3) - 0.25 };
}
function carRoom(id: string): Room {
  const F = formOf(id), { inner: along, belt, wider, roof, base } = F, floor = F.sill + 0.02, inside = (z: number) => floor + (z - 0.2) * (roof.z - floor) / 1.18;
  const dash = F.firewall - 0.25, line = belt(dash) + 0.03, own = F.special, y = own ? own.seat.y : 0.35 + wider * 0.4, eyeZ = lerp(belt(0), roof.z, own?.open ? 0.64 : 0.56), eyeX = Math.min(along(-0.16), roof.front - 0.21), header: P = [roof.front + 0.035, y, roof.z - 0.052];
  return {
    id, part: 'body', truck: false, floor, half: own ? () => own.tub - 0.012 : x => F.halfWidthAt(x) - 0.088, belt, dash: { x: dash, top: line, low: Math.max(floor + 0.12, line - 0.4), ...(own && !own.open ? { reach: () => base.front - 0.08 } : {}) },
    seat: { y, wide: own?.seat.wide ?? 0.5, back: eyeX - 0.1, front: eyeX + 0.44, top: inside(0.45), tall: inside(1.03) - inside(0.45), lean: 0.24, low: floor + 0.04 },
    bench: F.doors.length > 1 && !own && id !== 'rally' ? { back: along(-0.99), front: along(-0.55), top: inside(0.45), tall: inside(1.0) - inside(0.45), lean: 0.2, half: 0.6 + wider * 0.6, places: 3 } : undefined,
    wheel: { x: dash - 0.16, z: line - (own?.open ? -0.03 : 0.07), radius: 0.182, tilt: 0.42 }, eye: [eyeX, y, eyeZ], down: own?.open ? 0.2 : 0.1, view: 60,
    visor: { at: [header[0] - 0.03, Math.min(y, roof.halfWidth - 0.26), header[2] - 0.03], // clear of the glass and the pillars
       slope: Math.atan2(roof.z - belt(base.front), base.front - roof.front), long: 0.105, wide: 0.34 },
    doors: F.doors.map(d => ({ id: d.id, back: d.back + 0.012, front: d.front - 0.012, low: lerp(F.sill, belt(0), 0.13), high: 0.022, y: own ? () => own.tub - 0.01 : x => F.halfWidthAt(x) - 0.09 })),
    lining: own ? '#2b2c2f' : id === 'rally' ? '#d9dad8' : id === 'sports' || id === 'muscle' ? '#4a4a4d' : '#b7b2a8', mirror: own ? undefined : [roof.front + 0.1, 0, roof.z - 0.135],
  };
}

function truckRoom(): Room {
  const NOSE = 3.25, HALF = 1.24, lean = 0.12;
  return {
    id: 'truck', part: 'cab', truck: true, floor: 1.13, half: () => HALF - 0.085, belt: () => 1.96,
    dash: { x: 2.72, top: 1.93, low: 1.42, reach: y => { const c = Math.abs(y) - (HALF - 0.5); return (c <= 0 ? NOSE : NOSE - 0.42 + 0.42 * Math.sqrt(Math.max(0, 1 - (c / 0.5) ** 2))) - 0.05; } },
    seat: { y: 0.62, wide: 0.56, back: 1.86, front: 2.36, top: 1.64, tall: 0.72, lean, low: 1.2 },
    wheel: { x: 2.5, z: 1.895, radius: 0.225, tilt: 0.75 }, eye: [2.08, 0.62, 2.44], down: 0.24, view: 64,
    visor: { at: [2.93, 0.62, 2.87], slope: 1.25, long: 0.17, wide: 0.62 },
    doors: [{ id: 'doorF', back: 1.75, front: 2.8, low: 1.2, high: 0.022, y: () => HALF - 0.085 }], lining: '#a9a79f',
    lined: (x, z) => z > 1.115 && x > 0.995, mid: [2, 0, 2.2], tunnel: [1.9, 1.14, 0.84],
  };
}
/** The rounded inside of the front: as far ahead as at `x`, less toward the corners, which begin at `from` and are `wide` and `deep`. */
const corner = (x: number, from: number, wide: number, deep: number) => (y: number) => { const c = Math.abs(y) - from; return c <= 0 ? x : x - deep + deep * Math.sqrt(Math.max(0, 1 - (c / wide) ** 2)); };
/** The driver's place in the bus, on a platform behind the windscreen, open to the door. */
function busRoom(): Room {
  return {
    id: 'bus', part: 'body', truck: true, floor: 0.7, half: () => BUS.half - 0.085, belt: () => 1.2, dash: { x: 4.56, top: 1.49, low: 1.0, reach: corner(BUS.nose - 0.08, 0.7, 0.55, 0.4), right: -0.12 },
    seat: { y: 0.62, wide: 0.52, back: 3.7, front: 4.18, top: 1.2, tall: 0.7, lean: 0.12, low: 0.77 }, wheel: { x: 4.34, z: 1.455, radius: 0.225, tilt: 0.8 }, eye: [3.92, 0.62, 2.0], down: 0.2, view: 66,
    visor: { at: [4.84, 0.62, 2.42], slope: 1.35, long: 0.17, wide: 0.62 }, doors: [], lining: '#c3c5c2', alone: 3.42, lined: (x, z) => z > 0.42 && z < 2.99 && x > -5.52, mid: [0, 0, 1.6],
    riders: { y: 0.92, wide: 0.5, seat: { back: 2.36, front: 2.82, top: 1.16, tall: 0.56, lean: 0.14 } }, holds: p => p[0] > 1.9 && p[2] > 0.35,
  };
}
/** The crew cab: two seats and behind them a bench for three. */
function fireRoom(): Room {
  const y = () => FIRE.half - 0.085;
  return {
    id: 'firetruck', part: 'cab', truck: true, floor: 1.09, half: y, belt: () => 1.84, dash: { x: 2.89, top: 1.76, low: 1.3, reach: corner(FIRE.nose - 0.06, FIRE.half - 0.42, 0.42, 0.36) },
    seat: { y: 0.62, wide: 0.54, back: 2.03, front: 2.51, top: 1.5, tall: 0.68, lean: 0.12, low: 1.15 }, bench: { back: 0.9, front: 1.36, top: 1.46, tall: 0.62, lean: 0.1, half: 1.08, places: 3 },
    wheel: { x: 2.67, z: 1.745, radius: 0.225, tilt: 0.75 }, eye: [2.25, 0.62, 2.28], down: 0.22, view: 66, visor: { at: [3.02, 0.62, 2.54], slope: 1.25, long: 0.15, wide: 0.6 },
    doors: [{ id: 'doorF', back: 1.81, front: 2.92, low: 1.18, high: 0.022, y }, { id: 'doorR', back: 0.87, front: 1.67, low: 1.18, high: 0.022, y }], lining: '#b4b2ab', lined: (x, z) => z > 1.1 && x > FIRE.cab - 0.005, mid: [2, 0, 1.9], tunnel: [2.08, 1.1, 0.78],
  };
}
const HEAVY: Record<string, (() => Room) | undefined> = { truck: truckRoom, bus: busRoom, firetruck: fireRoom };

function build(R: Room, body: BodyMesh[]): Cabin {
  const meshes = new Map<string, CabinMesh>(), top = R.eye[2];
  const mesh = (kind: string, part: string) => { const k = kind + part; if (!meshes.has(k)) meshes.set(k, { kind, part, pane: '', pos: [], idx: [], uv: [], shade: [] }); return meshes.get(k)!; };
  const round = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
  /** Darker toward the floor, where little light gets. */
  const depth = (z: number) => 0.42 + 0.5 * Math.min(1, Math.max(0, (z - R.floor) / (top - R.floor)));
  /** Quads between rows of points, with a picture stretched over them: `uv` from 0 to 1 across the region, v from its top. */
  function sheet(rows: P[][], region: string, uv: (i: number, j: number) => [number, number], part = R.part, light = 1) {
    const m = mesh('cabin', part), from = m.pos.length / 3, [X, Y, W, H] = SHEET[region], n = rows[0].length;
    rows.forEach((r, i) => r.forEach((p, j) => {
      const [u, v] = uv(i, j); m.pos.push(...p.map(round)); m.shade.push(depth(p[2]) * light);
      m.uv.push((X + 3 + Math.min(1, Math.max(0, u)) * (W - 6)) / SHEET_SIZE[0], 1 - (Y + 3 + Math.min(1, Math.max(0, v)) * (H - 6)) / SHEET_SIZE[1]);
      if (i && j) { const a = from + (i - 1) * n + j - 1; m.idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1); }
    }));
  }
  const flat = (rows: number, cols: number) => (i: number, j: number): [number, number] => [j / (cols - 1), i / (rows - 1)];
  /** A cushion: `o` is the middle of its lower edge, `up` runs along it, `out` is the way it faces. The front shows `region`, the rest is plain. */
  function pad(o: P, up: P, out: P, wide: number, long: number, thick: number, region: string, plain: string, more: { part?: string; from?: number; to?: number; places?: number; bolster?: number; n?: number; m?: number; light?: number; hard?: number; corner?: number } = {}) {
    const { places = 1, bolster = 0, hard = 5, from = 0, to = 1, corner = hard < 7 ? 0.1 : 0 } = more, N = (more.n ?? 8) * places, M = more.m ?? 8;
    const S: P = [up[1] * out[2] - up[2] * out[1], up[2] * out[0] - up[0] * out[2], up[0] * out[1] - up[1] * out[0]]; // to the right, for whoever looks at it
    const steps = (k: number) => range(-1, 1, k).map(t => Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.35)), ss = steps(N), ts = steps(M);
    const at = (s: number, t: number, front: boolean): P => {
      const rim = (1 - Math.abs(s) ** hard) ** (1 / hard) * (1 - Math.abs(t) ** hard) ** (1 / hard), place = ((s + 1) / 2 * places) % 1 * 2 - 1;
      const h = (front ? 0.62 + bolster * Math.min(1, Math.max(0, (Math.abs(place) - 0.42) / 0.3)) * (1 - Math.abs(t) ** 4) : hard >= 9 ? -0.01 : -0.38) * thick * rim;
      const a = s * (1 - corner * (wide > long ? long / wide : 1) * Math.abs(t) ** 5), b = t * (1 - corner * (wide > long ? 1 : wide / long) * Math.abs(s) ** 5); // rounded corners
      return [0, 1, 2].map(k => o[k] + S[k] * a * wide / 2 + up[k] * (b + 1) / 2 * long + out[k] * h) as P;
    };
    const share = (s: number) => { const q = (s + 1) / 2 * places, k = Math.min(places - 1, Math.floor(q + 1e-9)); return q - k; };
    const grid = (front: boolean, s: number[]) => ts.map(t => s.map(v => at(v, t, front)));
    for (let k = 0; k < places; k++) { // each place on a bench has the whole picture of a seat
      const part = places === 1 ? ss : range(-1 + 2 * k / places, -1 + 2 * (k + 1) / places, more.n ?? 8);
      sheet(grid(true, part), region, (i, j) => [places === 1 ? share(part[j]) : (j / (part.length - 1)), lerp(to, from, (ts[i] + 1) / 2)], more.part, more.light);
      sheet(grid(false, part), plain, (i, j) => [j / (part.length - 1), i / M], more.part, (more.light ?? 1) * 0.9);
    }
  }
  /** A bar from one point to another. */
  function rod(a: P, b: P, r: number, region: string, n = 8) {
    const d = b.map((v, k) => v - a[k]), l = Math.hypot(...d), w = d.map(v => v / l), h = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]; const q = Math.hypot(...u); u = u.map(v => v / q);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const ring = (t: number, s: number) => range(0, 2 * Math.PI, n).map(g => [0, 1, 2].map(k => a[k] + d[k] * t + (u[k] * Math.cos(g) + v[k] * Math.sin(g)) * r * s) as P);
    sheet([ring(0, 0.6), ring(0.03, 1), ring(0.97, 1), ring(1, 0.6), ring(1, 0)], region, flat(5, n + 1));
  }

  // ---- seats
  const LIMO = R.id === 'limo', cloth = 'seat ' + R.id, plain = 'plain ' + R.id, s = R.seat, tilt = (a: number): [P, P] => [[-Math.sin(a), 0, Math.cos(a)], [Math.cos(a), 0, Math.sin(a)]];
  const [backUp, backOut] = tilt(s.lean), [cushUp, cushOut]: [P, P] = [[0.995, 0, 0.1], [-0.1, 0, 0.995]], SPLIT = 288 / 512;
  for (const side of R.alone ? [1] : [1, -1]) {
    const y = s.y * side;
    pad([s.back, y, s.top - 0.07], cushUp, cushOut, s.wide, s.front - s.back, 0.13, cloth, plain, { from: SPLIT, to: 1, bolster: 0.45 });
    pad([s.back + 0.03, y, s.top - 0.03], backUp, backOut, s.wide, s.tall, 0.13, cloth, plain, { from: 0, to: SPLIT, bolster: 0.55 });
    const head = [s.back + 0.03 - Math.sin(s.lean) * (s.tall + 0.05), y, s.top - 0.03 + Math.cos(s.lean) * (s.tall + 0.05)] as P;
    for (const k of [-0.05, 0.05]) rod([head[0] + 0.02, y + k, head[2] - 0.09], [head[0], y + k, head[2] + 0.04], 0.007, 'metal', 5);
    pad(head, backUp, backOut, 0.26, R.truck ? 0.2 : Math.min(0.17, top + 0.09 - head[2]), 0.1, plain, plain, { hard: 3, n: 8, m: 8, corner: 0.24 });
    pad([s.back + 0.04, y, s.low], [1, 0, 0], [0, 0, 1], s.wide * 0.8, s.front - s.back - 0.08, (s.top - s.low) * 1.35 - 0.06, 'plastic', 'plastic', { n: 4, m: 4, hard: 9, light: 0.8 }); // what it stands on
  }
  if (R.id === 'rally') { // the cage: hoops behind the seats and along the windscreen, bars along the doors and roof, a cross in the back
    const F = formOf(R.id), r = F.roof, hoop = Math.min(s.back - 0.34, -0.45), hi = r.z - 0.075, wide = r.halfWidth - 0.075, side = (x: number) => R.half(x) - 0.05, bar = (a: P, b: P) => rod(a, b, 0.019, 'metal', 7);
    const up: P = [hoop, wide, hi], low: P = [hoop, side(hoop), R.floor], ahead: P = [r.front - 0.02, wide, hi], foot: P = [F.base.front - 0.2, side(F.base.front - 0.2) - 0.03, R.belt(F.base.front - 0.2) - 0.02], tail: P = [F.along(-1.2) + 0.04, side(-1) - 0.16, R.belt(-1.1) - 0.05], other = ([x, y, z]: P): P => [x, -y, z];
    for (const at of [(p: P) => p, other]) {
      bar(at(low), at([hoop, side(hoop), R.belt(hoop)])); bar(at([hoop, side(hoop), R.belt(hoop)]), at(up)); bar(at(up), at(ahead)); bar(at(ahead), at(foot)); bar(at(foot), at([foot[0], foot[1], R.floor])); bar(at(up), at(tail));
      bar(at([hoop, side(hoop), R.floor + 0.3]), at([foot[0], foot[1], R.floor + 0.16])); bar(at(low), other(at(up)));
    }
    bar(up, other(up)); bar(ahead, other(ahead)); bar([hoop, side(hoop), R.belt(hoop) - 0.1], [hoop, -side(hoop), R.belt(hoop) - 0.1]);
  }
  if (R.bench) {
    const b = R.bench, [up, out] = tilt(b.lean);
    pad([b.back, 0, b.top - 0.07], cushUp, cushOut, b.half * 2, b.front - b.back, 0.14, cloth, plain, { from: SPLIT, to: 1, places: b.places, bolster: 0.1, hard: 8 });
    pad([b.back + 0.03, 0, b.top - 0.03], up, out, b.half * 2, b.tall, 0.13, cloth, plain, { from: 0, to: SPLIT, places: b.places, bolster: 0.1, hard: 8 });
    const z = b.top - 0.03 + Math.cos(b.lean) * (b.tall + 0.005), x = b.back + 0.03 - Math.sin(b.lean) * b.tall;
    for (const y of [-1, 0, 1]) pad([x, y * b.half * 0.66, z], up, out, 0.24, 0.1, 0.08, plain, plain, { hard: 3, n: 6, m: 6, corner: 0.24 });
    pad([b.back + 0.02, 0, R.floor + 0.01], [1, 0, 0], [0, 0, 1], b.half * 1.9, b.front - b.back - 0.06, (b.top - 0.1 - R.floor) * 1.5, 'plastic', 'plastic', { n: 4, m: 3, hard: 12, light: 0.7 });
  }
  if (R.id === 'truck') for (const [x1, z0, thick] of [[1.62, 1.42, 0.24], [1.54, 2.7, 0.12]]) // two bunks
    pad([1.06, 0, z0], [1, 0, 0], [0, 0, 1], 2.24, x1 - 1.06, thick, 'bunk', plain, { places: 3, hard: 8, n: 5, m: 5 });

  // ---- dashboard: one profile drawn from door to door
  const { x: dx, top: dz, low } = R.dash, w = R.half(dx) - 0.004, ys = R.dash.right === undefined ? range(-1, 1, 24).map(v => v * w) : range(R.dash.right, w, 24), tall = dz - low;
  const crown = (y: number) => (R.truck ? 0 : 0.015 * (1 - (y / w) ** 2) - 0.012), face: [number, number, number][] = [[0.004, 0.004, 0], [-0.03, 0.0, 0.03], [-0.052, -0.016, 0.07], [-0.058, -0.04, 0.12], [-0.05, -tall * 0.38, 0.42], [-0.03, -tall * 0.46, 0.5], [-0.012, -tall * 0.8, 0.85], [0.05, -tall, 1]];
  sheet(face.map(([x, z]) => ys.map(y => [dx + x, y, dz + z + crown(y)] as P)), 'dash', (i, j) => [1 - j / 24, face[i][2]], R.part, 1.05);
  if (R.dash.reach) { const reach = R.dash.reach, deck = range(0, 1, 5); sheet(deck.map(t => ys.map(y => [lerp(dx + 0.004, reach(y), t), y, dz + 0.004 - 0.02 * t] as P)), 'soft', flat(6, 25)); }
  sheet([[dx + 0.05, low], [dx + 0.16, low + 0.02]].map(([x, z]) => ys.map(y => [x, y, z] as P)), 'plastic', flat(2, 25), R.part, 0.6);
  // Dials under a hood of their own.
  const gz = dz + 0.022, gx = dx - 0.052, gw = 0.17, gh = 0.064, arch = range(0, Math.PI, 14), seatY = s.y;
  const hood = (x: number, h: number, r: number) => arch.map(a => [x, seatY + (gw + 0.022) * r * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.55, gz - gh + (gh * 2 + 0.02) * h * Math.sin(a) ** 0.55] as P);
  sheet([hood(gx + 0.17, 0.42, 0.9), hood(gx + 0.1, 0.8, 1), hood(gx + 0.03, 0.97, 1), hood(gx - 0.05, 1, 1), hood(gx - 0.055, 0.96, 0.97), hood(gx - 0.002, 0.95, 0.96)], 'soft', flat(6, 15), R.part, 1.05);
  const cut = [[0, 0.84], [0.1, 0.94], [0.25, 1], [1, 1]]; // its upper corners would stick out of the hood
  sheet(cut.map(([t, wide]) => [1, -1].map(k => [gx + gh * (1 - 2 * t) * 0.2, seatY + gw * k * wide, gz + gh * (1 - 2 * t)] as P)), 'dials' + (R.truck ? ' truck' : LIMO ? ' limo' : ''), (i, j) => [0.5 + (j - 0.5) * cut[i][1], cut[i][0]], R.part, 1.5);

  if (LIMO) { // a wide screen that stands before the dashboard and leans toward the driver a little
    const at = (y: number, z: number, x = 0): P => [dx - 0.085 + x - y * 0.12 + (z - dz) * 0.2, y, z], [y0, y1, z0, z1] = [0.175, -0.3, dz - 0.165, dz + 0.04];
    sheet([z1, z0].map(z => [y0, y1].map(y => at(y, z))), 'screen', (i, j) => [j, i], R.part, 1.7);
    const back = (e: number, x: number) => [[y0 + e, z1 + e], [y1 - e, z1 + e], [y1 - e, z0 - e], [y0 + e, z0 - e], [y0 + e, z1 + e]].map(([y, z]) => at(y, z, x));
    sheet([back(0, 0), back(0.006, 0.001), back(0.006, 0.014)], 'metal', flat(3, 5), R.part, 1); sheet([[z1 + 0.006, z0 - 0.006].map(z => at(y1 - 0.006, z, 0.014)), [z1 + 0.006, z0 - 0.006].map(z => at(y0 + 0.006, z, 0.014))], 'plastic', flat(2, 2), R.part, 1);
  }

  // ---- steering column with its two levers, pedals, what lies between the seats, mats
  const W = R.wheel, axis: P = [-Math.cos(W.tilt), 0, Math.sin(W.tilt)], col = (d: number, y = 0, z = 0): P => [W.x + axis[0] * d, seatY + y, W.z + axis[2] * d + z];
  rod(col(-0.24), col(-0.045), 0.036, 'plastic', 10);
  for (const k of [1, -1]) { rod(col(-0.075, 0.03 * k), col(-0.06, 0.155 * k, 0.03), 0.007, 'plastic', 6); rod(col(-0.06, 0.13 * k, 0.025), col(-0.058, 0.172 * k, 0.034), 0.011, 'soft', 6); }
  for (const [y, wide] of [[-0.12, 0.05], [0.0, 0.08]]) pad([dx + 0.12, seatY + y, R.floor + 0.08], [0.35, 0, 0.94], [-0.94, 0, 0.35], wide, 0.11, 0.02, 'pedal', 'metal', { n: 3, m: 3, light: 1.2 });
  if (R.tunnel) pad([R.tunnel[0], 0, R.tunnel[1]], [1, 0, 0], [0, 0, 1], 0.5, R.tunnel[2], 0.42, 'console', 'plastic', { hard: 9, n: 6, m: 6 }); // the engine lies below
  else if (!R.truck) {
    const x0 = s.back + 0.1, x1 = dx + 0.03, z = R.floor + 0.5 * (s.top - R.floor) + 0.02;
    pad([x0, 0, R.floor], [1, 0, 0], [0, 0, 1], Math.min(0.2, (s.y - s.wide / 2) * 2 + 0.02), x1 - x0, (z + 0.05 - R.floor) / 0.62, 'console', 'plastic', { hard: 9, n: 6, m: 6 });
    rod([dx - 0.13, 0, z + 0.03], [dx - 0.155, 0, z + 0.15], 0.011, 'metal', 6); pad([dx - 0.157, 0, z + 0.13], [0, 0, 1], [-1, 0, 0], 0.045, 0.065, 0.05, 'soft', 'soft', { hard: 2.5, n: 5, m: 5 });
  }
  for (const side of R.alone ? [1] : [1, -1]) sheet([dx + 0.05, s.front - 0.05].map(x => [1, -1].map(k => [x, s.y * side + 0.21 * k, R.floor + 0.012] as P)), 'mat', (i, j) => [j, i], R.part, 1.3);

  // ---- sun visors, folded down a little, and the mirror's back
  const OWN = R.truck ? undefined : formOf(R.id).special, v = R.visor, down: P = [Math.cos(v.slope), 0, -Math.sin(v.slope)], facing: P = [-Math.sin(v.slope), 0, -Math.cos(v.slope)];
  if (!OWN) for (const side of R.alone ? [1] : [1, -1]) {
    pad([v.at[0] + down[0] * v.long, v.at[1] * side, v.at[2] + down[2] * v.long], [-down[0], 0, -down[2]], facing, v.wide, v.long, 0.02, 'visor', 'visor', { hard: 7, n: 8, m: 5, light: 1.05 });
    rod([v.at[0], v.at[1] * side - v.wide / 2 - 0.015, v.at[2] - 0.002], [v.at[0], v.at[1] * side + v.wide / 2 + 0.015, v.at[2] - 0.002], 0.006, 'plastic', 5);
  }
  if (R.mirror) { const [x, y, z] = R.mirror; pad([x, y, z - 0.03], [-0.12, 0, 0.99], [-0.99, 0, -0.12], 0.23, 0.062, 0.03, 'metal', 'plastic', { hard: 4, light: 1.1 }); rod([x + 0.015, y, z], [x + 0.05, y, z + 0.06], 0.008, 'plastic', 5); }

  // ---- door panels, with an armrest that stands out
  for (const d of R.doors) for (const [lr, k] of [['L', 1], ['R', -1]] as const) {
    const xs = range(d.back, d.front, 8), fs = [0, 0.18, 0.2, 0.36, 0.42, 0.48, 0.52, 0.8, 1], out = (f: number, x: number) => { const t = (x - d.back) / (d.front - d.back); return f > 0.4 && f < 0.5 && t > 0.05 && t < 0.8 ? (R.truck ? 0.05 : 0.04) : f <= 0 && R.truck ? -0.08 : f >= 1 || f <= 0 ? -0.012 : 0; };
    sheet(fs.map(f => xs.map(x => [x, (d.y(x) - out(f, x)) * k, lerp(R.belt(x) + d.high, d.low, f)] as P)), 'door', (i, j) => [j / 8, fs[i]], d.id + lr, 1.1);
  }

  if (!R.truck && !OWN) { // the sides that no door covers, over the wheel housings, the post between the doors, and the sills
    const F = formOf(R.id), rear = F.doors[F.doors.length - 1].back, end = F.behind, arch = F.axles[1] + F.wheel.arch + 0.02, high = F.wheel.radius + F.wheel.arch + 0.04, inner = 0.45 + F.wider;
    const xs = [end, ...(arch > end && arch < rear - 0.03 ? [lerp(end, arch, 0.5), arch - 0.005, arch, lerp(arch, rear, 0.5)] : [lerp(end, rear, 0.5)]), rear + 0.02];
    for (const k of [1, -1]) {
      const wall = (x: number) => (x < arch ? inner : R.half(x)), rows: [number, (x: number) => P][] = [[0, x => [x, (R.half(x) + 0.03) * k, R.belt(x) + 0.018]], [0.05, x => [x, R.half(x) * k, R.belt(x) - 0.02]], [0.5, x => [x, R.half(x) * k, high]], [0.55, x => [x, wall(x) * k, high - 0.01]], [1, x => [x, wall(x) * k, R.floor]]];
      sheet(rows.map(([, at]) => xs.map(at)), 'soft', (i, j) => [j / (xs.length - 1), rows[i][0]], R.part, 1.05);
      for (const d of F.doors.slice(0, -1)) sheet([0.06, 0, -0.06].map(o => [R.belt(d.back) + 0.015, R.floor].map(z => [d.back + o, (R.half(d.back + o) + 0.006) * k, z] as P)), 'plastic', flat(3, 2));
      const sill = range(F.base.front, Math.max(rear, arch), 8), low = R.doors[0].low;
      sheet([[0.07, low + 0.03], [-0.012, low + 0.025], [-0.02, R.floor + 0.03], [-0.16, R.floor + 0.008]].map(([o, z]) => sill.map(x => [x, (R.half(x) + o) * k, z] as P)), 'plastic', flat(4, 9), R.part, 1.1);
    }
  }

  // ---- lining: the inside of the roof and the posts is the outside once more, moved in a little
  const c = [1, 3, 5].map(k => parseInt(R.lining.slice(k, k + 2), 16) / 255), tone = (0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2]);
  for (const m of body) {
    if (OWN?.open || m.leaf || !['paint', 'trim', 'seam'].includes(m.kind) || /Bumper|hood/.test(m.part)) continue;
    const F = FORMS[R.id], above = (v: number) => { const [x, y, z] = m.pos.slice(v * 3, v * 3 + 3); return R.lined ? R.lined(x, z) : z > R.belt(x) + 0.004 && x < F.base.front + 0.02 && x > F.base.back - 0.01 && Math.abs(y) < F.base.halfWidth + 0.02 && !(m.part === 'trunk' && z > F.roof.z - 0.075); };
    const pick = new Map<number, number>(), g = new Float64Array(m.pos.length), use: number[] = [];
    for (let t = 0; t < m.idx.length; t += 3) {
      const q = m.idx.slice(t, t + 3), [a, b, e] = q.map(i => m.pos.slice(i * 3, i * 3 + 3)), u = b.map((x, i) => x - a[i]), n = e.map((x, i) => x - a[i]), r = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]];
      for (const i of q) for (let k = 0; k < 3; k++) g[i * 3 + k] += r[k];
      if (q.every(above)) use.push(...q);
    }
    if (!use.length) continue;
    // The same place has several points where pictures meet: move them all the same way, or gaps open.
    const same = new Map<string, number[]>(); for (const i of new Set(use)) { const k = m.pos.slice(i * 3, i * 3 + 3).join(); const o = same.get(k) ?? same.set(k, [0, 0, 0]).get(k)!; for (let a = 0; a < 3; a++) o[a] += g[i * 3 + a]; }
    const to = mesh('lining', m.part), mid = R.mid ?? [(F.roof.front + F.roof.back) / 2, 0, R.belt(0)];
    to.idx.push(...use.map(i => {
      if (!pick.has(i)) {
        const p = m.pos.slice(i * 3, i * 3 + 3), o = same.get(p.join())!, l = Math.hypot(...o) || 1, sign = o.reduce((s, q, k) => s + q * (p[k] - mid[k]), 0) < 0 ? -1 : 1, q = p.map((x, k) => round(x - sign * o[k] / l * 0.014));
        pick.set(i, to.pos.length / 3); to.pos.push(...q); to.uv.push(q[0] / 0.32, (q[1] + q[2]) / 0.32); to.shade.push(tone * (0.72 + 0.28 * depth(q[2])));
      }
      return pick.get(i)!;
    }));
    // Close it off toward the body along its edges, or the paint would show beside the windows.
    const edges = new Map<string, [number, number]>(), spot = (i: number) => m.pos.slice(i * 3, i * 3 + 3).join();
    for (let t = 0; t < use.length; t++) { const a = use[t], b = use[t % 3 === 2 ? t - 2 : t + 1], back = spot(b) + ' ' + spot(a); if (!edges.delete(back)) edges.set(spot(a) + ' ' + spot(b), [a, b]); }
    for (const [a, b] of edges.values()) {
      const at = to.pos.length / 3;
      for (const i of [a, b]) for (const deep of [1, 0]) { const k = pick.get(i)! * 3; for (let q = 0; q < 3; q++) to.pos.push(round(deep ? to.pos[k + q] : lerp(m.pos[i * 3 + q], to.pos[k + q], R.alone ? 0.4 : -0.12))); to.uv.push(0, 0); to.shade.push(0.1); }
      to.idx.push(at, at + 1, at + 3, at, at + 3, at + 2);
    }
  }
  if (!R.truck && !OWN) { // the deck under the windscreen, which the body has in cloth
    for (const from of body) if (from.kind === 'interior') {
      const to = mesh('cabin', from.part), [X, Y] = SHEET.soft, pick = new Map<number, number>(), front = from.part === 'body' ? dx - 0.001 : -9;
      const point = (i: number) => {
        const [x, y, z] = from.pos.slice(i * 3, i * 3 + 3); pick.set(i, to.pos.length / 3); to.pos.push(x, y, z); to.shade.push(0.85);
        to.uv.push((X + 6 + Math.abs(y) * 110) / SHEET_SIZE[0], 1 - (Y + 6 + ((x + 9) * 100) % 110) / SHEET_SIZE[1]);
      };
      for (let t = 0; t < from.idx.length; t += 3) { const q = from.idx.slice(t, t + 3); if (q.every(i => onDeck(from, i) && from.pos[i * 3] > front)) to.idx.push(...q.map(i => { if (!pick.has(i)) point(i); return pick.get(i)!; })); }
    }
    const F = formOf(R.id), a = F.behind + 0.01, b = F.base.back + 0.29; // the shelf behind the seats
    if (a > b) sheet([a, b].map(x => range(-1, 1, 4).map(t => [x, t * (R.half(x) + 0.02), R.belt(x) + 0.008] as P)), 'soft', flat(2, 5));
  }
  function onDeck(m: BodyMesh, i: number) { const z = m.pos[i * 3 + 2] - R.belt(m.pos[i * 3]); return z > 0.0095 && z < 0.047; }

  const anchor = (at: P, ahead: P, up: P) => [at, at.map((v, k) => v + ahead[k] * 0.2), at.map((v, k) => v + up[k] * 0.2)].flat().map(round);
  const pos = [anchor(R.eye, [1, 0, 0], [0, 0, 1]), anchor([W.x, seatY, W.z], [-axis[0], 0, -axis[2]], [Math.sin(W.tilt), 0, Math.cos(W.tilt)]), anchor([gx - 0.003, seatY, gz], [0.98, 0, -0.196], [0.196, 0, 0.98])].flat();
  meshes.set('anchor', { kind: 'anchor', part: R.part, pane: '', pos, idx: [0, 1, 2, 3, 4, 5, 6, 7, 8], uv: new Array(18).fill(0), shade: new Array(9).fill(1) });
  return {
    meshes: [...meshes.values()], wheel: { radius: W.radius, tilt: W.tilt }, look: { down: R.down, view: R.view }, dials: { wide: gw * 2, high: gh * 2, speed: R.truck ? 140 : 260, rpm: R.truck ? 3000 : LIMO ? 16000 : 8000 },
    bare(m) {
      if (m.kind !== 'interior') return m.idx;
      if (R.alone) return m.idx.filter((_, k) => [0, 1, 2].every(o => m.pos[m.idx[k - k % 3 + o] * 3] < R.alone!));
      if (R.truck || m.part !== 'body') return []; // the door panels take their place
      const back = FORMS[R.id], shelf = formOf(R.id).behind + 0.02;
      return m.idx.filter((_, k) => { const q = [0, 1, 2].map(o => m.idx[k - k % 3 + o]); return q.every(i => onDeck(m, i) && m.pos[i * 3] < dx + 0.001) || q.every(i => m.pos[i * 3] < Math.max(shelf, back.base.back)); });
    },
  };
}

/** The steering wheel around its own middle: it faces +z, its top is +y. */
export function wheelShape(radius: number): { pos: number[]; uv: number[]; idx: number[] } {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const sheet = (rows: P[][], region: string, at: (i: number, j: number) => [number, number]) => {
    const from = pos.length / 3, [X, Y, W, H] = SHEET[region], n = rows[0].length;
    rows.forEach((r, i) => r.forEach((p, j) => { const [u, v] = at(i, j); pos.push(...p); uv.push((X + 3 + u * (W - 6)) / SHEET_SIZE[0], 1 - (Y + 3 + v * (H - 6)) / SHEET_SIZE[1]); if (i && j) { const a = from + (i - 1) * n + j - 1; idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1); } }));
  };
  const r = 0.0155, round = range(0, 2 * Math.PI, 40), tube = range(0, 2 * Math.PI, 10);
  sheet(round.map(a => tube.map(b => { const d = radius - r + r * Math.cos(b + Math.PI); return [d * Math.sin(a), d * Math.cos(a), r * 1.1 * Math.sin(b + Math.PI)] as P; })), 'rim', (i, j) => [i / 40, (0.85 + j / 10) % 1.0001]);
  const hub = 0.078, dish = -0.025; // the middle lies deeper than the rim
  const edge = (a: number, k: number): P => { const c = Math.cos(a), s = Math.sin(a), e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.7; return [hub * 1.12 * k * e(c), hub * 0.92 * k * e(s) - 0.004, dish + 0.028 * (1 - k ** 5)]; };
  sheet([0, 0.35, 0.65, 0.88, 1].map(k => range(0, 2 * Math.PI, 28).map(a => edge(a, k))), 'hub', (i, j) => { const p = edge(j / 28 * 2 * Math.PI, [0, 0.35, 0.65, 0.88, 1][i]); return [0.5 + p[0] / hub / 1.12 / 2.05, 0.5 - (p[1] + 0.004) / hub / 0.92 / 2.05]; });
  sheet([1, 0.9].map(k => range(0, 2 * Math.PI, 28).map(a => { const p = edge(a, k); return [p[0], p[1], dish - (k < 1 ? 0.03 : 0)] as P; })), 'plastic', (i, j) => [j / 28, i]);
  for (const a of [0, Math.PI, -Math.PI / 2]) { // three spokes
    const wide = a < 0 ? 0.021 : 0.017, c = Math.cos(a), s = Math.sin(a), at = (d: number, w: number, z: number): P => [c * d - s * w, s * d + c * w, z];
    const ds = [hub * 0.8, hub * 1.25, radius - 0.03, radius - 0.012];
    sheet(ds.map((d, i) => [[-1, -0.006], [-0.8, 0.006], [0.8, 0.006], [1, -0.006], [-1, -0.006]].map(([w, z]) => at(d, w * wide * [1.7, 1.2, 0.9, 1.1][i], lerp(dish + 0.006, 0, i / 3) + z))), i0(a), (i, j) => [i / 3, j / 4]);
  }
  return { pos, uv, idx };
}
const i0 = (a: number) => (a < 0 ? 'metal' : 'plastic');
