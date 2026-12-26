// Body parts and paint the player can choose. They sit on a part of the car and bend and come off with it.
// They only add to the picture and to the air pressing on the car (`airOf`): the structure stays the same.
import type { BodyMesh } from '../skin.ts';
import type { Air } from '../upgrades.ts';
import { FORMS, formOf } from './forms.ts';
import { collect, range, type P } from './mesh.ts';

type Choice = readonly (readonly [string, string, (Air | undefined)?])[];
const air = (front: number, rear: number, drag: number): Air => ({ front, rear, drag });
/** The first one of each is the car as it is. With what they do in the wind, see `Air`. */
export const EXTRAS = {
  wing: { name: 'Rear wing', of: [['none', 'None'], ['lip', 'Lip', air(0, 0.1, 0.01)], ['duck', 'Ducktail', air(0, 0.2, 0.02)], ['gt', 'Big wing', air(-0.03, 0.6, 0.08)]] as Choice },
  front: { name: 'Front', of: [['none', 'Standard'], ['splitter', 'Splitter', air(0.28, 0, 0.02)], ['bull', 'Bull bar', air(0, 0, 0.05)], ['lamps', 'Extra lamps', air(0, 0, 0.02)]] as Choice },
  hood: { name: 'Hood', of: [['none', 'Standard'], ['scoop', 'Air scoop', air(0, 0, 0.01)], ['vents', 'Vents', air(0.03, 0, 0)]] as Choice },
  roof: { name: 'Roof', of: [['none', 'Standard'], ['rack', 'Roof rack', air(0, 0, 0.04)], ['bar', 'Light bar', air(0, 0, 0.03)], ['box', 'Roof box', air(0, 0, 0.07)]] as Choice },
  sides: { name: 'Side skirts', of: [['none', 'None'], ['skirts', 'Skirts', air(0.04, 0.04, 0)]] as Choice },
  arches: { name: 'Wheel arches', of: [['none', 'Standard'], ['wide', 'Wide edges', air(0, 0, 0.02)]] as Choice },
  flaps: { name: 'Mud flaps', of: [['none', 'None'], ['flaps', 'Mud flaps', air(0, 0, 0.01)]] as Choice },
  exhaust: { name: 'Exhaust tips', of: [['none', 'Standard'], ['two', 'Two'], ['four', 'Four']] as Choice },
} as const;
export type Extra = keyof typeof EXTRAS;
export const PAINTWORK = {
  look: { name: 'Color of the added parts', of: [['black', 'Black'], ['body', 'As the car']] as Choice },
  finish: { name: 'Finish', of: [['gloss', 'Gloss'], ['metal', 'Metallic'], ['matte', 'Matte'], ['chrome', 'Chrome']] as Choice },
  stripes: { name: 'Stripes', of: [['none', 'None'], ['twin', 'Two over the top'], ['one', 'One at the side'], ['flank', 'Along the doors'], ['roof', 'Roof in this color']] as Choice },
  tint: { name: 'Windows', of: [['none', 'Standard'], ['clear', 'Clear'], ['dark', 'Dark'], ['black', 'Black']] as Choice },
  rims: { name: 'Wheels', of: [['none', 'Standard'], ['five', 'Five spokes'], ['ten', 'Ten spokes'], ['turbine', 'Turbine'], ['steel', 'Plain steel']] as Choice },
} as const;
export type Paintwork = keyof typeof PAINTWORK;
/** Colors as #rrggbb; one left out is the car's own. */
export const TINTS = { color: { name: 'Car color', own: '#c8160f' }, second: { name: 'Stripe color', own: '#f2f2ee' }, rim: { name: 'Wheel color', own: '#c3c7cb' } } as const;
export type Style = { [K in Extra | Paintwork | keyof typeof TINTS]?: string };

/** What can be put on this vehicle: the rally car already wears most of it. */
export function extrasFor(id: string): Extra[] {
  if (id === 'truck') return ['front', 'roof'];
  if (!FORMS[id]) return [];
  if (id === 'limo') return (Object.keys(EXTRAS) as Extra[]).filter(k => k !== 'exhaust');
  return id === 'rally' ? ['front', 'roof', 'sides'] : (Object.keys(EXTRAS) as Extra[]);
}
/** Only what exists, fits this vehicle and differs from the standard. */
export function styled(id: string, from: unknown): Style {
  const out: Style = {}, f = (from ?? {}) as Record<string, unknown>, fits = extrasFor(id) as string[];
  for (const [k, p] of [...Object.entries(EXTRAS).filter(e => fits.includes(e[0])), ...Object.entries(PAINTWORK)]) if (p.of.findIndex(o => o[0] === f[k]) > 0) out[k as Extra] = f[k] as string;
  for (const [k, c] of Object.entries(TINTS)) if (typeof f[k] === 'string' && /^#[0-9a-f]{6}$/.test(f[k]) && f[k] !== c.own) out[k as Extra] = f[k];
  return out;
}
/** What the chosen parts do in the wind; nothing if they do nothing. */
export function airOf(s: Style): Air | undefined {
  const sum = air(0, 0, 0); let any = false;
  for (const [k, p] of Object.entries(EXTRAS)) { const a = p.of.find(o => o[0] === s[k as Extra])?.[2]; if (a) { any = true; sum.front += a.front; sum.rear += a.rear; sum.drag += a.drag; } }
  return any ? sum : undefined;
}

const made = new Map<string, Worn[]>();
/** `shade`: soft shadow per point, 1 is none. */
export type Worn = BodyMesh & { shade: number[] };
/** The meshes of the chosen parts. `body`: the car they go on. */
export function extrasOf(id: string, s: Style, body: BodyMesh[]): Worn[] {
  return extrasFor(id).filter(k => s[k]).flatMap(k => {
    const look = s.look ?? 'black', key = [id, k, s[k], look].join(); let list = made.get(key);
    if (!list) made.set(key, list = id === 'truck' ? onTruck(k, s[k]!) : onCar(id, k, s[k]!, look === 'body' ? 'paint' : 'plastic', body));
    return list;
  });
}

type Tools = ReturnType<typeof collect>;
const ring = (n = 16) => range(0, 2 * Math.PI, n);
/** Round, along the car, one on each side. */
const pipe = (g: Tools, r: number, x0: number, x1: number, y: number, z: number, kind: string, part: string) => g.grid(ring().map(a => [x0, x1].map((x): P => [x, y + r * Math.cos(a), z + r * Math.sin(a)])), () => ({ kind, part }));
/** Round, from one point to another, mirrored. */
function rod(g: Tools, r: number, a: P, b: P, kind: string, part: string) {
  const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), u = d.map(v => v / l), t = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const c = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], n = Math.hypot(...c), v = c.map(q => q / n), w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  g.grid(ring(10).map(q => [a, b].map(p => p.map((x, i) => x + r * (Math.cos(q) * v[i] + Math.sin(q) * w[i])) as P)), () => ({ kind, part }));
}
/** A round lamp that looks ahead, one on each side. */
function lamp(g: Tools, r: number, x: number, y: number, z: number, part: string) {
  pipe(g, r, x - 0.06, x, y, z, 'plastic', part);
  g.grid(ring().map(a => [r * 0.35, r].map((q): P => [x - 0.062, y + q * Math.cos(a), z + q * Math.sin(a)])), () => ({ kind: 'plastic', part }));
  g.grid(ring().map(a => [0, r * 0.5, r * 0.9].map((q, i): P => [x - 0.004 + [0.01, 0.007, 0][i], y + q * Math.cos(a), z + q * Math.sin(a)])), () => ({ kind: 'light', part }));
}
/** Row of lamps in one housing. */
function lightBar(g: Tools, x: number, half: number, z: number, part: string, size = 1) {
  g.box(x - 0.05 * size, x + 0.012 * size, 0, half, z, z + 0.075 * size, 0, 'plastic', part);
  const n = Math.max(2, Math.round(half / 0.15 / size)), wide = half / n;
  for (let i = 0; i < n; i++) { const a = i * wide + 0.012, b = (i + 1) * wide - 0.012, at = x + 0.014 * size; g.grid([a, b].map(y => [0.012, 0.063].map((h): P => [at, y, z + h * size])), () => ({ kind: 'light', part })); }
}
/** Gives the meshes what the scene needs: a plain spot of the car's picture where they are painted, and shading. */
function finish(g: Tools, body: BodyMesh[], spot: P): Worn[] {
  let uv = [0, 0], least = Infinity;
  for (const m of body) if (m.kind === 'paint' && m.uv) for (let i = 0; i < m.pos.length; i += 3) { const d = Math.hypot(m.pos[i] - spot[0], m.pos[i + 1] - spot[1], m.pos[i + 2] - spot[2]); if (d < least) { least = d; uv = [m.uv[i / 3 * 2], m.uv[i / 3 * 2 + 1]]; } }
  return [...g.meshes.values()].filter(m => m.idx.length).map(({ kind, part, pane, pos, idx }) => {
    const n = pos.length / 3, z = Array.from({ length: n }, (_, i) => pos[i * 3 + 2]), low = Math.min(...z), high = Math.max(...z);
    return { kind, part, pane, pos, idx, ...(kind === 'paint' ? { uv: Array.from({ length: n }, () => uv).flat() } : {}), shade: z.map(v => 0.7 + 0.3 * (v - low) / Math.max(0.01, high - low)) };
  });
}

function onCar(id: string, k: Extra, which: string, kind: string, body: BodyMesh[]): Worn[] {
  const F = formOf(id), { roof: R, belt, halfLength: L, halfWidth: W, sill, look, axles, wheel } = F, g = collect(0.7), gate = F.lid.kind === 'gate', { grid, box } = g;
  const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, part: string, lean = 0, as = kind) => box(x0, x1, y0, y1, z0, z1, lean, as, part);
  /** A strip across the car whose cross-section follows its outline; `at(y)`: where it begins. */
  const across = (half: number, at: (y: number) => [number, number], section: [number, number][], part: string, as = kind) =>
    grid(range(0, half, 10).map(y => { const [x, z] = at(y); return [...section, section[0]].map(([a, b]): P => [x + a, y, z + b]); }), () => ({ kind: as, part }));
  /** How far ahead or behind the car reaches at this distance from its middle. */
  const end = (y: number) => L * Math.max(0, 1 - Math.min(1, y / W) ** 5) ** 0.2;
  if (k === 'wing') {
    const B = R.back, x = gate ? B - 0.06 : -L + 0.17, z = gate ? R.z : belt(x), half = gate ? R.halfWidth - 0.06 : W * 0.76, edge = (y: number): [number, number] => (gate ? [B - 0.02 + 0.03 * (y / half) ** 2, R.z + 0.004 - 0.03 * (y / half) ** 2] : [-Math.min(L - 0.05, end(y) - 0.05), belt(-L + 0.12) + 0.006]);
    if (which === 'lip') across(half, edge, [[0.09, -0.012], [0.09, 0.004], [-0.0, 0.03], [-0.025, 0.034], [-0.025, 0.018], [0.0, -0.012]], 'trunk');
    if (which === 'duck') across(half, edge, [[0.2, -0.014], [0.16, 0.012], [0.05, 0.05], [-0.05, 0.11], [-0.06, 0.1], [-0.01, 0.0], [0, -0.014]], 'trunk');
    if (which === 'gt') {
      const up = gate ? 0.15 : 0.3, wide = W * 0.84, back = gate ? 0 : 0.02;
      across(wide, () => [x - back, z + up], [[0.12, 0], [0.09, 0.014], [0.0, 0.02], [-0.1, 0.034], [-0.13, 0.05], [-0.13, 0.044], [-0.09, 0.02], [0, 0.002]], 'trunk');
      slab(x - back - 0.16, x - back + 0.14, wide, wide + 0.012, z + up - 0.09, z + up + 0.09, 'trunk');
      slab(x - 0.07, x + 0.05, W * 0.44, W * 0.44 + 0.014, z - 0.04, z + up + 0.012, 'trunk', gate ? 0 : -0.1, 'metal');
    }
  }
  if (k === 'hood') {
    const x = F.hood[0] + (F.hood[1] - F.hood[0]) * 0.45, z = belt(x);
    if (which === 'scoop') { // an opening to the front that runs out towards the windscreen
      const from = x + 0.24, to = x - 0.3, half = 0.2;
      grid(range(0, 1, 6).map(t => { const px = from + (to - from) * t, h = 0.085 * (1 - t) ** 0.8, b = belt(px) + 0.004; return [[px, 0, b + h], [px, half * 0.7, b + h], [px, half, b + h * 0.75], [px, half + 0.03, b - 0.02]] as P[]; }), () => ({ kind, part: 'hood' }));
      grid([[0, 0.7], [0.7, 1]].map(([a, b]) => [[from - 0.012, half * a, belt(from) - 0.01], [from - 0.012, half * b, belt(from) + 0.075]] as P[]), () => ({ kind: 'liner', part: 'hood' }));
    } else for (let i = 0; i < 4; i++) { const px = x + 0.17 - i * 0.1, b = belt(px); slab(px - 0.06, px + 0.012, 0.2, 0.46, b - 0.012, b + 0.02, 'hood', -0.9); }
  }
  if (k === 'roof') {
    const mid = (R.front + R.back) / 2, half = R.halfWidth - 0.06, long = (R.front - R.back) / 2;
    if (which === 'rack') {
      const z = R.z + 0.1, a = mid - long * 0.75, b = mid + long * 0.7;
      rod(g, 0.013, [a, half, z], [b, half, z], 'plastic', 'body'); for (const x of range(a, b, 5)) rod(g, 0.011, [x, 0, z], [x, half, z], 'plastic', 'body');
      for (const x of [a + 0.05, b - 0.05]) rod(g, 0.013, [x, half, R.z - 0.01], [x, half, z], 'plastic', 'body');
      rod(g, 0.012, [b, 0, z + 0.05], [b, half, z + 0.05], 'plastic', 'body'); rod(g, 0.012, [b, half, z], [b, half, z + 0.05], 'plastic', 'body');
    }
    if (which === 'bar') lightBar(g, R.front - 0.1, half * 0.92, R.z + 0.035, 'body');
    if (which === 'bar') slab(R.front - 0.14, R.front - 0.11, half * 0.7, half * 0.7 + 0.03, R.z - 0.02, R.z + 0.05, 'body', 0, 'plastic');
    if (which === 'box') {
      const x0 = mid - Math.min(long * 0.9, 0.75), x1 = mid + Math.min(long * 0.9, 0.75), w = 0.34, z = R.z + 0.075;
      grid(range(0, 1, 12).map(t => { const e = Math.min(1, Math.min(t, 1 - t) * 6) ** 0.5, x = x0 + (x1 - x0) * t; return [[0, 0], [w * (0.55 + 0.45 * e), 0], [w * (0.55 + 0.45 * e), 0.1 * e], [w * 0.8 * (0.5 + 0.5 * e), 0.2 * e], [0, 0.23 * e]].map(([y, h]): P => [x, y, z + h]); }), () => ({ kind, part: 'body' }));
      for (const x of [mid - 0.35, mid + 0.35]) { rod(g, 0.014, [x, 0, z - 0.015], [x, half, z - 0.015], 'plastic', 'body'); rod(g, 0.014, [x, half, R.z - 0.02], [x, half, z - 0.015], 'plastic', 'body'); }
    }
  }
  if (k === 'front') {
    if (which === 'splitter') across(W * 0.93, y => [end(y), sill], [[0.028, 0.0], [0.028, 0.014], [-0.16, 0.03], [-0.16, 0.0]], 'frontBumper');
    if (which === 'bull') {
      const x = L + 0.035, low = sill + 0.1, high = belt(L - 0.1) + 0.03, y = W * 0.34;
      rod(g, 0.022, [x, 0, high], [x, y, high], 'metal', 'frontBumper'); rod(g, 0.022, [x, y, high], [x, y, low], 'metal', 'frontBumper'); rod(g, 0.022, [x, 0, (low + high) / 2], [x, y, (low + high) / 2], 'metal', 'frontBumper');
      rod(g, 0.018, [x, y, (low + high) / 2], [x - 0.09, W * 0.72, (low + high) / 2], 'metal', 'frontBumper'); rod(g, 0.022, [x, y, low], [L - 0.12, y, low - 0.02], 'metal', 'frontBumper');
    }
    if (which === 'lamps') { const z = sill + (belt(L - 0.1) - sill) * (look.split - 0.17); for (const y of [0.17, 0.36]) lamp(g, 0.068, end(y) + 0.035, y, z, 'frontBumper'); }
  }
  if (k === 'sides') { // between the wheels, below the doors
    const a = axles[1] + wheel.arch + 0.05, b = axles[0] - wheel.arch - 0.05;
    grid(range(a, b, 14).map(x => { const w = F.halfWidthAt(x) - 0.012, t = Math.min(1, (x - a) / 0.12, (b - x) / 0.12); return [[w - 0.05, 0.1], [w + 0.004, 0.1], [w + 0.02 + 0.012 * t, 0.045], [w + 0.022 + 0.014 * t, -0.02], [w - 0.06, -0.025]].map(([y, z]): P => [x, y, sill + z]); }), () => ({ kind, part: 'body' }));
  }
  if (k === 'arches') for (const axle of axles) grid(range(0.02, Math.PI - 0.02, 24).map(a => [[-0.004, -0.05], [-0.006, 0.03], [0.012, 0.036], [0.05, 0.022], [0.062, -0.03]].map(([r, o]): P => { const q = wheel.arch + r, x = axle + q * Math.cos(a); return [x, F.halfWidthAt(x) + o, wheel.radius + q * Math.sin(a)]; })), () => ({ kind, part: 'body' }));
  if (k === 'flaps') for (const axle of axles) { const x = axle - wheel.arch - 0.012; slab(x, x + 0.01, W - wheel.width - 0.06, F.halfWidthAt(x) - 0.012, Math.max(0.07, sill - 0.08), sill + 0.06, 'body', 0, 'plastic'); }
  if (k === 'exhaust') for (const y of which === 'four' ? [0.36, 0.5] : [0.44]) { pipe(g, 0.036, -L - 0.022, -L + 0.2, y, sill + 0.035, 'metal', 'body'); grid(ring().map(a => [0, 0.034].map((r): P => [-L + 0.04, y + r * Math.cos(a), sill + 0.035 + r * Math.sin(a)])), () => ({ kind: 'liner', part: 'body' })); }
  return finish(g, body, [(R.front + R.back) / 2, R.halfWidth * 0.75, R.z]);
}
function onTruck(k: Extra, which: string): Worn[] {
  const g = collect(2.2), top = 3.47;
  if (k === 'roof') {
    if (which === 'bar') { lightBar(g, 2.5, 0.95, top, 'cab', 1.8); g.box(2.42, 2.46, 0.6, 0.64, top - 0.16, top + 0.02, 0, 'plastic', 'cab'); }
    if (which === 'rack') { rod(g, 0.03, [1.25, 0.9, 3.8], [2.35, 0.9, 3.8], 'metal', 'cab'); for (const x of range(1.25, 2.35, 4)) rod(g, 0.022, [x, 0, 3.8], [x, 0.9, 3.8], 'metal', 'cab'); for (const x of [1.3, 2.3]) rod(g, 0.03, [x, 0.9, 3.55], [x, 0.9, 3.8], 'metal', 'cab'); }
    if (which === 'box') { rod(g, 0.055, [1.5, 0.5, 3.74], [2.4, 0.5, 3.74], 'metal', 'cab'); rod(g, 0.085, [2.3, 0.5, 3.74], [2.45, 0.5, 3.74], 'metal', 'cab'); for (const x of [1.6, 2.2]) rod(g, 0.02, [x, 0.5, 3.5], [x, 0.5, 3.74], 'metal', 'cab'); }
  }
  if (k === 'front') {
    const x = 3.31;
    if (which === 'bull') { for (const z of [1.3, 1.6, 1.88]) rod(g, 0.035, [x, 0, z], [x, 0.85, z], 'metal', 'cab'); for (const y of [0.3, 0.85]) rod(g, 0.035, [x, y, 1.25], [x, y, 1.88], 'metal', 'cab'); rod(g, 0.03, [x, 0.85, 1.4], [3.2, 0.85, 1.4], 'metal', 'cab'); }
    if (which === 'lamps') { for (const y of [0.3, 0.62]) lamp(g, 0.12, x + 0.02, y, 1.62, 'cab'); rod(g, 0.025, [x - 0.03, 0, 1.49], [x - 0.03, 0.85, 1.49], 'metal', 'cab'); }
    if (which === 'splitter') g.box(3.2, 3.3, 0, 1.15, 1.14, 1.2, 0, 'plastic', 'cab');
  }
  return finish(g, [], [0, 0, 0]);
}

/** A rim for the sedan's wheel, 0.31 m to the outside of its tire and 0.2 m wide, turning around y; +y is the outside. */
export function rimOf(which: string): { pos: number[]; idx: number[] } {
  const pos: number[] = [], idx: number[] = [], put = (r: number, y: number, a: number) => pos.push(r * Math.cos(a), y, r * Math.sin(a)) / 3 - 1;
  const lathe = (line: [number, number][], n = 40) => { const at = pos.length / 3, m = line.length; for (let i = 0; i <= n; i++) for (const [r, y] of line) put(r, y, i / n * 2 * Math.PI); for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const a = at + i * m + j, b = a + m; idx.push(a, a + 1, b, a + 1, b + 1, b); } };
  lathe([[0.219, 0.096], [0.21, 0.099], [0.202, 0.09], [0.2, 0.05], [0.196, -0.05], [0.212, -0.09], [0.219, -0.094]]);
  lathe([[0.002, 0.078], [0.03, 0.076], [0.038, 0.066], [0.045, 0.04]], 20);
  if (which === 'steel') { lathe([[0.04, 0.05], [0.1, 0.062], [0.135, 0.07], [0.165, 0.05], [0.202, 0.045]]); return { pos, idx }; }
  const n = which === 'five' ? 5 : which === 'ten' ? 10 : 16, wide = which === 'five' ? 0.021 : which === 'ten' ? 0.0085 : 0.01, twist = which === 'turbine' ? 0.5 : 0;
  for (let s = 0; s < n; s++) { // each spoke is a bar that rises to the rim
    const at = pos.length / 3, steps = 5;
    for (let i = 0; i <= steps; i++) { const t = i / steps, r = 0.03 + 0.175 * t, a = s / n * 2 * Math.PI + twist * t * t, w = wide * (which === 'five' ? 1.25 - 0.25 * t : 1), y = 0.066 + 0.02 * t; for (const [o, d] of [[-w, -0.022], [-w * 0.8, 0], [w * 0.8, 0], [w, -0.022]]) { const x = r * Math.cos(a) - o * Math.sin(a), z = r * Math.sin(a) + o * Math.cos(a); pos.push(x, y + d, z); } }
    for (let i = 0; i < steps; i++) for (let j = 0; j < 3; j++) { const a = at + i * 4 + j, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  return { pos, idx };
}
