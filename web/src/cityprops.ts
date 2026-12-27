// Everything along the streets of the city that a car can knock over: lamps, signs, traffic lights, fences and so on, as solid pieces for the physics.
// `look` says which shape cityview.ts draws for a piece; it is made around the piece's middle, in its own axes.
import type { BondDef, LinkDef, PieceDef } from './breakable.ts';
import type { Thing } from './citylots.ts';
import { groundAt, type Land } from './land.ts';

export interface PropPiece extends PieceDef { look: string }
/** `boom`: the piece that a level crossing moves up and down about its end at `pivot`. */
export interface Prop { thing: Thing; pieces: PropPiece[]; bonds: BondDef[]; links: LinkDef[]; boom?: { piece: number; pivot: number[]; yaw: number; crossing: number } }

const STEEL = 7850;
/** Mass of a steel tube, kg. */
const tube = (r: number, long: number, wall: number) => STEEL * 2 * Math.PI * r * wall * long;

/** `z`: the ground of the street there. Nothing for what cannot be moved. */
export function propOf(t: Thing, z: number): Prop | undefined {
  const base = z + t.up, c = Math.cos(t.yaw), s = Math.sin(t.yaw), pieces: PropPiece[] = [], bonds: BondDef[] = [];
  const at = (x: number, y: number, h: number) => [t.x + c * x - s * y, t.y + s * x + c * y, base + h];
  /** One piece: its look, its middle, half its size, mass and stuff. */
  const put = (look: string, x: number, y: number, h: number, half: number[], mass: number, stuff: PieceDef['stuff'] = 'steel', round = false, turn = 0) => pieces.push({ look, at: at(x, y, h), half, yaw: t.yaw + turn, ground: base, mass, stuff, round }) - 1;
  /** Bolts at its foot. */
  const foot = (a: number, r: number, strength: number, x = 0, y = 0, h = 0) => bonds.push({ a, b: -1, at: at(x, y, h), u: [r * c, r * s, 0], v: [-r * s, r * c, 0], strength });
  /** Holds b against a: the contact is upright, across the way from one to the other (`turn`). */
  const join = (a: number, b: number, x: number, y: number, h: number, wide: number, high: number, strength: number, turn = 0) => { const p = Math.cos(t.yaw + turn), q = Math.sin(t.yaw + turn); bonds.push({ a, b, at: at(x, y, h), u: [-wide * q, wide * p, 0], v: [0, 0, high], strength }); };
  const done = (): Prop => ({ thing: t, pieces, bonds, links: [] });
  switch (t.kind) {
    case 'lamp': case 'homelamp': case 'parklamp': case 'lotlamp': {
      const high = { lamp: 8.6, homelamp: 5.6, parklamp: 3.9, lotlamp: 9 }[t.kind]!, r = t.kind === 'lamp' || t.kind === 'lotlamp' ? 0.07 : 0.05, p = put(t.kind, 0, 0, high / 2, [r, r, high / 2], tube(r, high, 0.0035), 'lamp', true);
      foot(p, r + 0.05, t.kind === 'lamp' || t.kind === 'lotlamp' ? 6500 : 4500);
      if (t.a) { const q = put('lamparm', t.a / 2, 0, high, [t.a / 2 + 0.2, 0.07, 0.05], 9 + 4 * t.a, 'lamp'); join(p, q, r, 0, high, 0.05, 0.05, 9000); }
      else { const q = put(t.kind === 'lotlamp' ? 'lotheads' : 'parkhead', 0, 0, high + 0.12, t.kind === 'lotlamp' ? [0.75, 0.16, 0.07] : [0.2, 0.2, 0.18], t.kind === 'lotlamp' ? 22 : 7, 'lamp'); bonds.push({ a: p, b: q, at: at(0, 0, high), u: [0.05 * c, 0.05 * s, 0], v: [-0.05 * s, 0.05 * c, 0], strength: 6000 }); }
      return done(); }
    case 'utility': { const p = put('utility', 0, 0, 4.9, [0.074, 0.074, 4.9], 260, 'wood', true), q = put('crossarm', 0, 0.1, 9, [1.1, 0.06, 0.06], 24, 'wood'); foot(p, 0.16, 17000); join(p, q, 0, 0.1, 9, 0.06, 0.05, 9000, Math.PI / 2); return done(); }
    case 'signal': case 'signalarm': {
      const arm = t.kind === 'signalarm', high = arm ? 6.1 : 3.4, r = arm ? 0.074 : 0.055, p = put('mast', 0, 0, high / 2, [r, r, high / 2], tube(r, high, 0.005), 'steel', true); foot(p, r + 0.07, arm ? 20000 : 6500);
      const head = put('signalhead', r + 0.17, 0, arm ? 2.9 : 2.95, [0.13, 0.16, 0.45], 14, 'plastic'); join(p, head, r + 0.03, 0, arm ? 2.9 : 2.95, 0.05, 0.2, 2600);
      if (arm) { const q = put('signalbeam', 0, -t.a / 2, 5.85, [t.a / 2, 0.065, 0.065], tube(0.06, t.a, 0.004), 'steel', false, -Math.PI / 2); join(p, q, 0, -r, 5.85, 0.06, 0.06, 26000, -Math.PI / 2);
        for (const y of t.a > 5.8 ? [t.a - 0.4, t.a - 3.9] : [t.a - 0.4, t.a - 3.6]) { if (y < 1) continue; const h = put('signalhead', 0.2, -y, 5.72, [0.13, 0.16, 0.45], 14, 'plastic'); join(q, h, 0.07, -y, 5.85, 0.05, 0.05, 2600); } }
      return done(); }
    case 'sign': {
      const big = t.text === 'highway', two = t.text === 'cross' || t.text === 'bus' || t.text === 'priority', high = big ? 3.2 : 2.55, p = put('post', 0, 0, high / 2, [0.032, 0.032, high / 2], 2.7 * high, 'steel', true), size = t.text === 'bus' ? 0.24 : t.text === 'highway' ? 0.5 : 0.33, q = put(`sign-${t.text}`, 0.045, 0, high - size, [0.01, size * (big ? 1.4 : 1), size], two ? 2.2 : 3); foot(p, 0.07, 5000); join(p, q, 0.032, 0, high - size, 0.05, size * 0.6, 1300); return done(); }
    case 'names': { const p = put('post', 0, 0, 1.45, [0.03, 0.03, 1.45], 7.5, 'steel', true), a = put('nameplate', 0, 0, 2.98, [0.5, 0.012, 0.09], 1.8), b = put('nameplate', 0, 0, 3.19, [0.5, 0.012, 0.09], 1.8, 'steel', false, Math.PI / 2); foot(p, 0.07, 4500);
      bonds.push({ a: p, b: a, at: at(0, 0, 2.89), u: [0.03 * c, 0.03 * s, 0], v: [-0.03 * s, 0.03 * c, 0], strength: 900 }, { a, b, at: at(0, 0, 3.08), u: [0.03 * c, 0.03 * s, 0], v: [-0.03 * s, 0.03 * c, 0], strength: 900 }); return done(); }
    case 'meter': { const p = put('post', 0, 0, 0.55, [0.03, 0.03, 0.55], 5, 'steel', true), q = put('meterhead', 0, 0, 1.24, [0.07, 0.1, 0.15], 4); foot(p, 0.06, 5500); bonds.push({ a: p, b: q, at: at(0, 0, 1.1), u: [0.03 * c, 0.03 * s, 0], v: [-0.03 * s, 0.03 * c, 0], strength: 1800 }); return done(); }
    case 'hydrant': foot(put('hydrant', 0, 0, 0.36, [0.13, 0.13, 0.36], 58, 'steel', true), 0.12, 15000); return done();
    case 'bin': foot(put('bin', 0, 0, 0.48, [0.26, 0.26, 0.48], 26, 'steel', true), 0.18, 3000); return done();
    case 'cabinet': foot(put('cabinet', 0, 0, 0.62, [0.2, 0.42, 0.62], 85), 0.2, 9000); return done();
    case 'newsbox': foot(put('newsbox', 0, 0, 0.55, [0.22, 0.24, 0.55], 28), 0.18, 1800); return done();
    case 'mailbox': { const p = put('woodpost', 0, 0, 0.52, [0.045, 0.045, 0.52], 3.4, 'wood'), q = put('mailhead', 0.06, 0, 1.15, [0.24, 0.09, 0.11], 1.6); foot(p, 0.05, 2600); bonds.push({ a: p, b: q, at: at(0, 0, 1.04), u: [0.04 * c, 0.04 * s, 0], v: [-0.04 * s, 0.04 * c, 0], strength: 700 }); return done(); }
    case 'bench': { const q = put('bench', 0, 0, 0.42, [0.27, 0.85, 0.42], 46, 'wood'); foot(q, 0.24, 5000); return done(); }
    case 'planter': put('planter', 0, 0, 0.36, [0.55, 0.55, 0.36], 520, 'brick'); return done();
    case 'dumpster': put('dumpster', 0, 0, 0.68, [0.95, 0.65, 0.68], 240); return done();
    case 'pump': foot(put('pump', 0, 0, 0.95, [0.28, 0.42, 0.95], 190), 0.24, 9000); return done();
    case 'fence': { const p = put('fence', 0, 0, 0.86, [1.23, 0.03, 0.82], 30, 'wood'); for (const x of [-1.1, 1.1]) bonds.push({ a: p, b: -1, at: at(x, 0, 0.05), u: [0.06 * c, 0.06 * s, 0], v: [-0.05 * s, 0.05 * c, 0], strength: 1500 }); return done(); }
    case 'shelter': { // on four posts, with glass at the back and on one side
      const roof = put('shelterroof', 0, 0, 2.52, [0.85, 2.1, 0.06], 120); for (const [x, y] of [[-0.7, -1.95], [-0.7, 1.95], [0.7, -1.95], [0.7, 1.95]]) { const p = put('shelterpost', x, y, 1.23, [0.035, 0.035, 1.23], 13); foot(p, 0.06, 7000, x, y); bonds.push({ a: p, b: roof, at: at(x, y, 2.46), u: [0.03 * c, 0.03 * s, 0], v: [-0.03 * s, 0.03 * c, 0], strength: 3500 }); }
      const g = put('shelterglass', -0.7, 0, 1.25, [0.012, 1.86, 0.95], 88, 'plastic'); for (const y of [-1.7, 1.7]) bonds.push({ a: g, b: -1, at: at(-0.7, y, 0.3), u: [0, 0, 0.05], v: [-0.05 * s, 0.05 * c, 0], strength: 1300 }); return done(); }
    case 'pricesign': { const p = put('pricesign', 0, 0, 2.6, [0.16, 0.95, 2.6], 330); foot(p, 0.4, 24000); return done(); }
    case 'crossbuck': { const p = put('post', 0, 0, 1.55, [0.04, 0.04, 1.55], 10, 'steel', true), q = put('crossbuck', 0.06, 0, 2.75, [0.015, 0.55, 0.32], 6), l = put('crosslights', 0.13, 0, 1.95, [0.09, 0.42, 0.14], 11, 'plastic'); foot(p, 0.09, 9000); join(p, q, 0.04, 0, 2.75, 0.06, 0.1, 1800); join(p, l, 0.04, 0, 1.95, 0.06, 0.1, 2200); return done(); }
    case 'gate': { const p = put('gatebox', 0, 0, 0.6, [0.2, 0.26, 0.6], 150), L = t.a / 2, boom = put('boom', 0, -0.35 - L, 1.02, [L, 0.03, 0.05], 5 * t.a, 'wood', false, -Math.PI / 2); foot(p, 0.22, 22000); return { ...done(), boom: { piece: boom, pivot: at(0, -0.35, 1.02), yaw: t.yaw - Math.PI / 2, crossing: t.b } }; }
    case 'hoop': { const p = put('mast', 0, 0, 1.5, [0.06, 0.06, 1.5], 40, 'steel', true), q = put('hoop', 0.35, 0, 3.05, [0.35, 0.9, 0.55], 26, 'plastic'); foot(p, 0.14, 16000); join(p, q, 0.05, 0, 2.9, 0.06, 0.08, 6000); return done(); }
    case 'swing': case 'slide': foot(put(t.kind, 0, 0, 1.15, t.kind === 'swing' ? [1.9, 0.9, 1.15] : [1.7, 0.4, 1.15], 160), 0.4, 9000); return done();
  }
  return undefined;
}
const made = new WeakMap<Land, Prop[]>();
/** All of them, in the order of the pieces in the physics. */
export function propsOf(land: Land): Prop[] { let l = made.get(land); if (!l) made.set(land, l = land.city!.things.flatMap(t => propOf(t, groundAt(land.height, t.x, t.y)[0]) ?? [])); return l; }
