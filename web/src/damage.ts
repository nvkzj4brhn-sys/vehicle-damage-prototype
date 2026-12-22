// The small picture of the car from above: every area takes the colour of its damage.
import type { CarFile } from './sim.ts';

// Nose at the top. Doors, wheels and bumpers sit where they do on the car.
const SHAPES: Record<string, string> = {
  front: 'M22 22Q50 12 78 22V70H22Z', cabin: 'M22 70H78V148H22Z', rear: 'M22 148H78V188Q50 194 22 188Z',
  hood: 'M29 26Q50 19 71 26L69 64H31Z', trunk: 'M31 157H69L70 184Q50 188 30 184Z',
  doorFL: 'M13 72H21V108H13Z', doorFR: 'M79 72H87V108H79Z', doorRL: 'M13 110H21V146H13Z', doorRR: 'M79 110H87V146H79Z',
  frontBumper: 'M16 18Q50 2 84 18L82 24Q50 9 18 24Z', rearBumper: 'M18 190Q50 197 82 190L84 197Q50 205 16 197Z',
  wheelFL: 'M8 34H18V62H8Z', wheelFR: 'M82 34H92V62H82Z', wheelRL: 'M8 152H18V180H8Z', wheelRR: 'M82 152H92V180H82Z',
};
const WINDOWS = 'M30 74H70L64 88H36ZM36 136H64L70 145H30Z';
const FULL: Record<string, number> = { front: 0.12, cabin: 0.03, rear: 0.12 }; // average bending drawn in the strongest colour
const COLORS = ['#ffffff', '#ffe27a', '#f59a23', '#d8261c'];

export class DamageMap {
  private groups: { path: SVGPathElement; beams: number[]; full: number; part: number }[];

  constructor(svg: SVGSVGElement, car: CarFile) {
    svg.replaceChildren(); svg.setAttribute('viewBox', '4 2 92 204');
    const make = (d: string) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.append(p); return p; };
    const node = new Map(car.nodes.map(n => [n.id, n]));
    this.groups = Object.entries(SHAPES).map(([id, d]) => {
      const zone = id in FULL, beams = car.beams.flatMap((b, i) => {
        const p = node.get(b.a)!, q = node.get(b.b)!;
        return p.part === q.part && (zone ? p.part === 'body' && p.zone === id && q.zone === id : p.part === id) ? [i] : [];
      });
      return { path: make(d), beams, full: zone ? FULL[id] : 0.1, part: car.parts.findIndex(p => p.id === id) };
    });
    make(WINDOWS).setAttribute('class', 'glass');
  }

  update(strain: Float32Array, parts: number[]) {
    for (const g of this.groups) {
      let sum = 0;
      for (const b of g.beams) sum += strain[b] < 0 ? 0.4 : Math.min(strain[b], 0.4);
      const state = g.part < 0 ? 0 : parts[g.part];
      g.path.setAttribute('class', ['', 'loose', 'off'][state]);
      g.path.style.fill = state === 2 ? 'none' : shade(sum / g.beams.length / g.full);
    }
  }
}

function shade(v: number) {
  const at = Math.min(Math.max(v, 0), 1) * (COLORS.length - 1), i = Math.min(Math.floor(at), COLORS.length - 2);
  return `color-mix(in srgb, ${COLORS[i + 1]} ${((at - i) * 100).toFixed(0)}%, ${COLORS[i]})`;
}
