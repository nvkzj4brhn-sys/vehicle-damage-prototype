// Wheels to choose. A design is made for the sedan's wheel, 0.31 m to the outside of its tire and 0.2 m wide, turning around y with +y
// outside; the scene stretches it to every other size.
export interface Shape { pos: number[]; idx: number[] }
type Line = [number, number][];   // distance from the axle, place along it
/** Along a spoke, from the hub to the rim: distance, how far it has turned, half its width, height of its face. */
type Spoke = [r: number, turn: number, half: number, y: number][];

const TURN = Math.PI * 2;
function maker() {
  const pos: number[] = [], idx: number[] = [];
  /** Turned on a lathe. */
  const lathe = (line: Line, n = 40) => {
    const at = pos.length / 3, m = line.length;
    for (let i = 0; i <= n; i++) for (const [r, y] of line) pos.push(r * Math.cos(i / n * TURN), y, r * Math.sin(i / n * TURN));
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const a = at + i * m + j, b = a + m; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  /** The same bar `n` times around; `aside`: how far beside the middle it runs. */
  const spokes = (n: number, path: Spoke, deep = 0.022, aside = 0, from = 0) => {
    for (let s = 0; s < n; s++) {
      const at = pos.length / 3;
      for (const [r, turn, w, y] of path) {
        const a = (s + from) / n * TURN + turn, c = Math.cos(a), q = Math.sin(a);
        for (const [o, d] of [[-w, -deep], [-w * 0.8, 0], [w * 0.8, 0], [w, -deep]]) pos.push(r * c - (o + aside) * q, y + d, r * q + (o + aside) * c);
      }
      for (let i = 0; i + 1 < path.length; i++) for (let j = 0; j < 3; j++) { const a = at + i * 4 + j, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
  };
  return { pos, idx, lathe, spokes };
}
/** Evenly from hub to rim. */
const path = (at: (t: number) => Spoke[number], steps = 5): Spoke => Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
const straight = (half: (t: number) => number, turn: (t: number) => number = () => 0, y: (t: number) => number = t => 0.066 + 0.02 * t, to = 0.205, steps = 5) => path(t => [0.03 + (to - 0.03) * t, turn(t), half(t), y(t)], steps);

/** What is turned on the lathe besides the hub, and the spokes. `deep`: the face sits this far inside and leaves a broad edge. */
const DESIGNS: Record<string, (g: ReturnType<typeof maker>) => void> = {
  five: g => g.spokes(5, straight(t => 0.021 * (1.25 - 0.25 * t))),
  ten: g => g.spokes(10, straight(() => 0.0085)),
  turbine: g => g.spokes(16, straight(() => 0.01, t => 0.5 * t * t)),
  steel: g => g.lathe([[0.04, 0.05], [0.1, 0.062], [0.135, 0.07], [0.165, 0.05], [0.202, 0.045]]),
  three: g => g.spokes(3, straight(t => 0.05 - 0.05 * t + 0.05 * t * t, undefined, t => 0.068 + 0.018 * t), 0.03),
  six: g => g.spokes(6, straight(t => 0.017 + 0.02 * t ** 3), 0.028),
  twin: g => { for (const side of [-1, 1]) g.spokes(5, straight(() => 0.0085), 0.024, side * 0.019); },
  split: g => { for (const side of [-1, 1]) g.spokes(5, straight(t => 0.012 - 0.003 * t, t => side * 0.3 * Math.max(0, t - 0.25) ** 1.2), 0.024); },
  multi: g => g.spokes(24, straight(() => 0.0045), 0.018),
  blade: g => g.spokes(9, straight(t => 0.01 + 0.014 * t, t => 0.55 * t ** 1.5, t => 0.07 + 0.014 * t), 0.02),
  mesh: g => { for (const side of [-1, 1]) g.spokes(12, straight(() => 0.0048, t => side * 0.36 * (t - 0.12), t => 0.064 + 0.022 * t + side * 0.0015), 0.014); },
  dish: g => g.spokes(5, straight(t => 0.026 - 0.004 * t, undefined, t => 0.03 + 0.004 * t, 0.166), 0.024),
  deepmesh: g => { for (const side of [-1, 1]) g.spokes(14, straight(() => 0.0042, t => side * 0.34 * (t - 0.12), t => 0.028 + 0.008 * t + side * 0.0015, 0.166), 0.012); g.lathe(ringOf(0.158, 0.033, 0.004)); },
  aero: g => { g.lathe([[0.03, 0.078], [0.08, 0.083], [0.15, 0.085], [0.16, 0.082], [0.16, 0.06]]); g.spokes(18, [[0.155, 0, 0.011, 0.084], [0.18, 0.03, 0.011, 0.087], [0.204, 0.06, 0.011, 0.089]], 0.016); },
  moon: g => g.lathe([[0.002, 0.104], [0.05, 0.102], [0.1, 0.099], [0.15, 0.094], [0.19, 0.089], [0.204, 0.086]]),
  rally: g => { g.lathe([[0.03, 0.06], [0.1, 0.064], [0.118, 0.066], [0.118, 0.04]]); g.spokes(8, [[0.11, 0, 0.034, 0.065], [0.15, 0, 0.024, 0.074], [0.18, 0, 0.026, 0.082], [0.206, 0, 0.044, 0.088]], 0.03); },
  wire: g => { for (const [side, y] of [[-1, 0.082], [1, 0.082], [-1, 0.05], [1, 0.05]] as const) g.spokes(20, [[0.036, side * 0.5, 0.0018, y], [0.12, side * 0.13, 0.0018, y - (y - 0.055) * 0.5], [0.203, side * 0.02, 0.0018, 0.055]], 0.0035, 0, side > 0 ? 0.5 : 0); g.lathe([[0.002, 0.1], [0.022, 0.098], [0.036, 0.088], [0.04, 0.04]], 20); },
  bead: g => { g.spokes(8, straight(t => 0.02 + 0.006 * t, undefined, t => 0.05 + 0.03 * t, 0.186), 0.034); g.spokes(24, [[0.19, 0, 0.0055, 0.109], [0.202, 0, 0.0055, 0.109]], 0.012); },
};
const ringOf = (r: number, y: number, half: number): Line => [[r - half, y - half], [r - half, y + half], [r + half, y + half], [r + half, y - half]];
/** The broad edge of the deep ones, and the clamping ring of the off-road wheel; the others have a plain one. */
const EDGES: Record<string, Line> = {
  dish: [[0.219, 0.096], [0.212, 0.101], [0.202, 0.098], [0.19, 0.075], [0.172, 0.05], [0.163, 0.03], [0.163, 0.0]],
  bead: [[0.219, 0.094], [0.217, 0.103], [0.186, 0.103], [0.182, 0.094], [0.182, 0.05]],
};
EDGES.deepmesh = EDGES.dish;
const PLAIN: Line = [[0.219, 0.096], [0.21, 0.099], [0.202, 0.09], [0.2, 0.05]];

export const WHEELS = [
  ['none', 'Standard'], ['five', 'Five spokes'], ['ten', 'Ten spokes'], ['turbine', 'Turbine'], ['steel', 'Plain steel'], ['three', 'Three spokes'], ['six', 'Six spokes'], ['twin', 'Twin spokes'], ['split', 'Split spokes'], ['multi', 'Fine spokes'],
  ['blade', 'Blades'], ['mesh', 'Mesh'], ['dish', 'Deep dish'], ['deepmesh', 'Deep mesh'], ['aero', 'Aero disc'], ['moon', 'Full disc'], ['rally', 'Rally'], ['wire', 'Wire'], ['bead', 'Off-road'],
] as const;
/** How large the rim is beside the standard one. The tire stays as large as it is, so that a larger rim leaves it a thinner side. */
export const RIM_SIZE: Record<string, number> = { small: 0.87, none: 1, large: 1.11, huge: 1.19 };

/** A design in two parts, as its edge can have a color of its own. `none`: only the edge, to lay over the standard wheel. */
export function rimOf(which: string): { face: Shape; edge: Shape } {
  const face = maker(), edge = maker();
  if (which === 'none') edge.lathe([[0.2205, 0.094], [0.2195, 0.1], [0.211, 0.1025], [0.202, 0.1]]);
  else {
    edge.lathe(EDGES[which] ?? PLAIN);
    face.lathe([[0.2, 0.05], [0.196, -0.05], [0.212, -0.09], [0.219, -0.094]]);                                          // the barrel behind the spokes
    const hub = which === 'dish' || which === 'deepmesh' ? -0.036 : 0; if (which !== 'moon' && which !== 'wire') face.lathe([[0.002, 0.078 + hub], [0.03, 0.076 + hub], [0.038, 0.066 + hub], [0.045, 0.04 + hub]], 20);
    DESIGNS[which](face);
  }
  return { face: { pos: face.pos, idx: face.idx }, edge: { pos: edge.pos, idx: edge.idx } };
}
