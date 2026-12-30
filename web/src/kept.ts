// The lasting harm on a car: taken out of the physics, packed small, and put onto the same kind of car on another day. Every bent beam and torn mount is in it,
// so the car looks and drives as it was left. Also says in words what is wrong with it, which is what a repair is paid for. See physics/src/kept.cpp.
import type { CarFile } from './sim.ts';

/** What the physics says about the whole car, in the order of kept.cpp. */
export const ONCE = ['water', 'cooked', 'burnt', 'drowned', 'fuel', 'hole', 'engine', 'leak', 'broken', 'touched', 'air0', 'air1', 'air2', 'air3', 'askew0', 'askew1', 'askew2', 'askew3'] as const;
export type Once = Record<(typeof ONCE)[number], number>;
/** `form`: what it fits, see `formOf`. `off`: how far every node is from where it belongs, seen from the car, m. `harm`: the numbers of kept.cpp. */
export interface Kept { form: string; off: Float32Array; harm: Float32Array }

const beamsOf = (car: CarFile) => [...car.beams, ...car.struts, ...car.added?.tubes ?? [], ...car.added?.stops ?? []];
/** Harm fits a car of the same kind, built from as many pieces. */
export const formOf = (car: CarFile) => `${car.name} ${car.nodes.length} ${beamsOf(car).length}`;
/** Whether the numbers belong to this car at all: after a change to the game a car may be built otherwise. */
export const fitsOn = (car: CarFile, k?: Kept) => !!k && k.form === formOf(car) && k.off.length === car.nodes.length * 3 && k.harm.length === beamsOf(car).length * 2 + car.nodes.length + ONCE.length;
export const onceOf = (k: Kept): Once => { const at = k.harm.length - ONCE.length; return Object.fromEntries(ONCE.map((n, i) => [n, k.harm[at + i]])) as Once; };

/** How a car lies in the world: the turn (three rows) and shift that bring its cabin from where it was built, `rest`, to where it is, `now`. */
function lie(rest: ArrayLike<number>, now: ArrayLike<number>, of: number[]): { m: number[]; from: number[]; to: number[] } {
  const from = [0, 0, 0], to = [0, 0, 0]; for (const i of of) for (let k = 0; k < 3; k++) { from[k] += rest[i * 3 + k] / of.length; to[k] += now[i * 3 + k] / of.length; }
  const a = new Array(9).fill(0); for (const i of of) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) a[r * 3 + c] += (now[i * 3 + r] - to[r]) * (rest[i * 3 + c] - from[c]);
  let q = [0, 0, 0, 1]; const turn = () => { const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; };
  // Turned towards the best fit again and again; started from several sides, as from the wrong one it could stay upside down.
  let best = q, most = -Infinity; for (const start of [[0, 0, 0, 1], [0, 0, 1, 0], [0, 0, 0.7071, 0.7071], [0, 0, -0.7071, 0.7071], [1, 0, 0, 0], [0, 1, 0, 0]]) {
    q = start.slice(); for (let n = 0; n < 60; n++) {
      const m = turn(), w = [0, 0, 0]; let d = 1e-9; for (let c = 0; c < 3; c++) { const [mx, my, mz, ax, ay, az] = [m[c], m[3 + c], m[6 + c], a[c], a[3 + c], a[6 + c]]; w[0] += my * az - mz * ay; w[1] += mz * ax - mx * az; w[2] += mx * ay - my * ax; d += mx * ax + my * ay + mz * az; }
      const by = w.map(v => v / Math.abs(d)), l = Math.hypot(...by); if (l < 1e-9) break; const s = Math.sin(l / 2) / l, [bx, bY, bz, bw] = [by[0] * s, by[1] * s, by[2] * s, Math.cos(l / 2)], [x, y, z, wq] = q;
      q = [bw * x + bx * wq + bY * z - bz * y, bw * y - bx * z + bY * wq + bz * x, bw * z + bx * y - bY * x + bz * wq, bw * wq - bx * x - bY * y - bz * z]; const n1 = Math.hypot(...q); q = q.map(v => v / n1);
    }
    const m = turn(); let fit = 0; for (let k = 0; k < 9; k++) fit += m[k] * a[k]; if (fit > most) { most = fit; best = q; }
  }
  q = best; return { m: turn(), from, to };
}
const cabin = (car: CarFile) => { const l = car.nodes.flatMap((n, i) => (n.zone === 'cabin' && n.part === 'body' ? [i] : [])); return l.length > 7 ? l : car.nodes.flatMap((n, i) => (n.part === 'body' ? [i] : [])); };
const built = (car: CarFile) => Float64Array.from(car.nodes.flatMap(n => n.pos));

/** Which nodes no longer hang on the car, by its beams that still hold. */
export function strewn(car: CarFile, harm: Float32Array): boolean[] {
  const id = new Map(car.nodes.map((n, i) => [n.id, i])), of = car.nodes.map((_, i) => i), top = (i: number): number => { while (of[i] !== i) i = of[i] = of[of[i]]; return i; };
  beamsOf(car).forEach((b, k) => { if (harm[k * 2 + 1] >= 0) of[top(id.get(b.a)!)] = top(id.get(b.b)!); });
  const kg = new Float64Array(of.length); car.nodes.forEach((n, i) => { kg[top(i)] += n.mass; }); const main = kg.indexOf(Math.max(...kg)); return of.map((_, i) => top(i) !== main);
}

/** `pos`: xyz of its nodes in the world, `harm`: from the physics. */
export function kept(car: CarFile, pos: ArrayLike<number>, harm: Float32Array): Kept {
  const rest = built(car), { m, from, to } = lie(rest, pos, cabin(car)), off = new Float32Array(rest.length), gone = strewn(car, harm);
  for (let i = 0; i < gone.length; i++) if (!gone[i]) { const d = [0, 1, 2].map(k => pos[i * 3 + k] - to[k]); for (let k = 0; k < 3; k++) off[i * 3 + k] = m[k] * d[0] + m[3 + k] * d[1] + m[6 + k] * d[2] + from[k] - rest[i * 3 + k]; } // what has come off is laid down as it was built
  return { form: formOf(car), off, harm };
}
/** What is laid aside when a damaged car is set down. A part stays in one piece: a door of which one last corner holds would else hang between the car and the place far away where the rest of it lies, and that throws the car into the air. So it goes altogether if most of it has come off, else its crumbs stay with it. */
function aside(car: CarFile, harm: Float32Array): { off: boolean[] } {
  const gone = strewn(car, harm), sum = new Map<string, [number, number]>(); car.nodes.forEach((n, i) => { const q = sum.get(n.part) ?? [0, 0]; q[0] += +gone[i]; q[1]++; sum.set(n.part, q); });
  const off = car.nodes.map(n => { const [g, all] = sum.get(n.part)!; return g > all / 2; }); return { off };
}
/** The same harm for the physics. What has come off is laid down as it was built, so its metal has to be as long as it was then: bent lengths in a straight piece would tear it apart with a bang. */
export function easedOf(car: CarFile, k: Kept): Float32Array {
  const { off } = aside(car, k.harm), beams = beamsOf(car), id = new Map(car.nodes.map((n, i) => [n.id, i])), out = k.harm.slice();
  beams.forEach((b, q) => { const A = off[id.get(b.a)!], B = off[id.get(b.b)!]; if (A !== B) out[q * 2 + 1] = -1; else if (A && out[q * 2 + 1] >= 0) out[q * 2] = out[q * 2 + 1] = 0; }); off.forEach((g, i) => { if (g) out[beams.length * 2 + i] = 0; }); return out;
}
/** Where the nodes of such a car go. `now`: where those of a new one stand there. `yard`: where to leave what has come off it. `ground`: how high the ground is. */
export function settle(car: CarFile, k: Kept, now: ArrayLike<number>, yard: number[], ground: (x: number, y: number, z: number) => number): Float32Array {
  const rest = built(car), { m, from, to } = lie(rest, now, cabin(car)), out = new Float32Array(rest.length), { off: gone } = aside(car, k.harm); let up = 0;
  for (let i = 0; i < gone.length; i++) {
    const d = [0, 1, 2].map(c => rest[i * 3 + c] + (gone[i] ? 0 : k.off[i * 3 + c]) - from[c]); if (gone[i]) { out.set([yard[0] + d[0], yard[1] + d[1], yard[2] + rest[i * 3 + 2] + 0.05], i * 3); continue; }
    for (let r = 0; r < 3; r++) out[i * 3 + r] = to[r] + m[r * 3] * d[0] + m[r * 3 + 1] * d[1] + m[r * 3 + 2] * d[2];
    up = Math.max(up, ground(out[i * 3], out[i * 3 + 1], now[i * 3 + 2]) + car.nodes[i].radius * 0.5 - out[i * 3 + 2]);
  }
  if (up > 0) for (let i = 0; i < gone.length; i++) if (!gone[i]) out[i * 3 + 2] += up; return out;
}

/** The bent shape of a car carried over to a finer or coarser build of the same one: xyz of every node of `to`, in the car's own numbers. What has come off shrinks to a point inside. */
export function shapeOn(from: CarFile, k: Kept, to: CarFile): Float32Array {
  const gone = strewn(from, k.harm), sum = new Map<string, [number, number]>(), parts = new Map<string, number[]>(); from.nodes.forEach((n, i) => { const q = sum.get(n.part) ?? [0, 0]; q[0] += +gone[i]; q[1]++; sum.set(n.part, q); if (!gone[i]) parts.set(n.part, [...parts.get(n.part) ?? [], i]); });
  const out = new Float32Array(to.nodes.length * 3), hide = [0, 0, to.wheels[0].radius + 0.1]; to.nodes.forEach((n, i) => {
    const [g, all] = sum.get(n.part) ?? [0, 0], own = parts.get(n.part); if (all && (g > all / 2 || !own)) return out.set(hide, i * 3); const list = own ?? parts.get('body') ?? [];
    const near = list.map(j => ({ j, d: Math.hypot(...from.nodes[j].pos.map((v, c) => v - n.pos[c])) })).sort((a, b) => a.d - b.d).slice(0, 5); let w = 0; const by = [0, 0, 0]; for (const { j, d } of near) { const q = 1 / (d * d + 1e-4); w += q; for (let c = 0; c < 3; c++) by[c] += q * k.off[j * 3 + c]; }
    out.set(n.pos.map((v, c) => v + (w ? by[c] / w : 0)), i * 3);
  }); return out;
}

// --- As text ------------------------------------------------------------------------------------------------------------
const FINE = { off: 1e-4, rest: 2e-5, rate: 1e-4 }; // m, m, and for everything else
async function through(s: unknown, b: Uint8Array) { return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as ReadableWritablePair<Uint8Array, BufferSource>)).arrayBuffer()); }
const scales = (k: { off: number; harm: number }, nodes: number) => (i: number) => (i < k.off ? FINE.off : i < k.off + k.harm - nodes - ONCE.length && !((i - k.off) & 1) ? FINE.rest : FINE.rate);
/** Whole numbers, small ones first of all: their lowest bytes together, then the next, which packs well. */
export async function pack(k: Kept): Promise<string> {
  const n = k.off.length + k.harm.length, scale = scales({ off: k.off.length, harm: k.harm.length }, k.off.length / 3), b = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const v = Math.max(-2e9, Math.min(2e9, Math.round((i < k.off.length ? k.off[i] : k.harm[i - k.off.length]) / scale(i)))), z = (v << 1 ^ v >> 31) >>> 0; for (let q = 0; q < 4; q++) b[q * n + i] = z >>> q * 8; }
  const out = await through(new CompressionStream('deflate-raw'), b); let s = ''; for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.subarray(i, i + 8192)); return `${k.form}|${k.off.length}|${btoa(s)}`;
}
export async function unpack(text: unknown): Promise<Kept | undefined> {
  try {
    const [form, many, data] = String(text).split('|'), b = await through(new DecompressionStream('deflate-raw'), Uint8Array.from(atob(data), c => c.charCodeAt(0))), n = b.length / 4, off = new Float32Array(Number(many)), harm = new Float32Array(n - off.length), scale = scales({ off: off.length, harm: harm.length }, off.length / 3);
    for (let i = 0; i < n; i++) { const z = (b[i] | b[n + i] << 8 | b[2 * n + i] << 16 | b[3 * n + i] << 24) >>> 0, v = (z >>> 1 ^ -(z & 1)) * scale(i); if (i < off.length) off[i] = v; else harm[i - off.length] = v; }
    return { form, off, harm };
  } catch { return; }
}

// --- In words -----------------------------------------------------------------------------------------------------------
/** Something to repair. `share`: what part of the car's price it costs, roughly; `each`: how many tires are flat. */
export interface Fault { id: string; what: string; share: number; tires?: number }
const WHERE: Record<string, string> = { FL: 'front left', FR: 'front right', RL: 'rear left', RR: 'rear right' }, DEAR: [RegExp, number][] = [[/^hood|^trunk/, 0.03], [/^door/, 0.035], [/Bumper$/, 0.025], [/^cab$/, 0.14]];
const nameOf = (label: string) => label[0].toUpperCase() + label.slice(1);
/** Everything that is wrong with it, the dearest first. Nothing for a car that only has a few scratches in its springs. */
export function faultsOf(car: CarFile, k: Kept): Fault[] {
  const o = onceOf(k), gone = strewn(car, k.harm), out: Fault[] = [], id = new Map(car.nodes.map((n, i) => [n.id, i])), sum = new Map<string, { bent: number; torn: number; n: number }>();
  car.beams.forEach((b, i) => { const p = car.nodes[id.get(b.a)!].part, q = car.nodes[id.get(b.b)!].part; if (p !== q) return; const s = sum.get(p) ?? { bent: 0, torn: 0, n: 0 }, v = k.harm[i * 2 + 1]; s.n++; if (v < 0) s.torn++; else s.bent += Math.min(v, 0.3); sum.set(p, s); });
  const hurt = (p: string) => { const s = sum.get(p); return s ? s.bent / s.n / 0.05 + s.torn / s.n / 0.12 : 0; }, away = (p: string) => { let n = 0, all = 0; car.nodes.forEach((q, i) => { if (q.part === p) { all++; n += +gone[i]; } }); return n > all / 2; };
  const body = hurt('body'); if (body > 0.012) out.push({ id: 'body', what: body > 0.5 ? 'Body and frame badly bent' : body > 0.15 ? 'Body and frame bent' : 'Dents in the body', share: 0.42 * Math.min(1, body) });
  for (const p of car.parts) {
    if (p.id.startsWith('wheel') || p.id === 'engine') continue; const dear = DEAR.find(([r]) => r.test(p.id))?.[1] ?? 0.03, h = hurt(p.id);
    if (away(p.id)) out.push({ id: p.id, what: `${nameOf(p.label)} missing`, share: dear }); else if (h > 0.03) out.push({ id: p.id, what: `${nameOf(p.label)} dented`, share: dear * Math.min(0.9, 0.15 + h) });
  }
  const engine = Math.max(1 - o.engine, o.cooked, o.burnt, o.drowned); if (away('engine') || engine > 0.03) out.push({ id: 'engine', what: engine > 0.95 || away('engine') ? 'Engine ruined' : engine > 0.4 ? 'Engine badly damaged' : 'Engine damaged', share: 0.2 * Math.min(1, 0.1 + engine) });
  if (o.leak > 0) out.push({ id: 'radiator', what: 'Radiator leaks', share: 0.015 + 0.01 * o.leak }); else if (o.water < 0.9) out.push({ id: 'water', what: 'Cooling water low', share: 0.001 });
  if (o.hole > 0) out.push({ id: 'tank', what: 'Fuel tank leaks', share: 0.02 }); if (o.burnt > 0.02) out.push({ id: 'burnt', what: 'Burnt', share: 0.35 * o.burnt });
  car.wheels.forEach((w, i) => { if (i > 3) return; const air = o[`air${i}` as 'air0'], askew = Math.abs(o[`askew${i}` as 'askew0']) * 57.3; if (away(`wheel${w.name}`)) out.push({ id: `wheel${i}`, what: `Wheel missing, ${WHERE[w.name] ?? w.name}`, share: 0.045 }); else if (askew > 3.5) out.push({ id: `wheel${i}`, what: `Suspension bent, ${WHERE[w.name] ?? w.name}`, share: 0.012 + 0.024 * Math.min(1, askew / 20) }); if (air < 0.95) out.push({ id: `tire${i}`, what: `Flat tire, ${WHERE[w.name] ?? w.name}`, share: 0, tires: 1 }); });
  return out.sort((a, b) => b.share - a.share);
}
