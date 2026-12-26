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
// The truck: the cab over the front wheels, then the frame with the tanks beside it and the plate for the trailer.
const TRUCK: Record<string, string> = {
  frontBumper: 'M13 8Q50 -2 87 8L87 18Q50 9 13 18Z', cabin: 'M34 88H66V136H34ZM14 92H31V134H14ZM69 92H86V134H69Z', rear: 'M34 138H66V200H34Z', cab: 'M15 21Q50 12 85 21V86H15Z',
  doorFL: 'M7 30H14V62H7Z', doorFR: 'M86 30H93V62H86Z', wheelFL: 'M5 64H14V88H5Z', wheelFR: 'M86 64H95V88H86Z', wheelRL: 'M12 146H31V178H12Z', wheelRR: 'M69 146H88V178H69Z',
};
// The tank: its tracks, the hull between them, and the turret with the gun on top.
const TANK: Record<string, string> = {
  trackL: 'M9 30Q9 24 15 24H25V194H15Q9 194 9 188Z', trackR: 'M91 30Q91 24 85 24H75V194H85Q91 194 91 188Z', front: 'M28 30L36 22H64L72 30V76H28Z', cabin: 'M28 76H72V136H28Z', rear: 'M28 136H72V194H28Z',
  turret: 'M41 72H59L72 88L74 130L66 148H34L26 130L28 88Z', gun: 'M47 4H53V72H57V84H43V72H47Z',
};
/** A trailer, as long as its axles need: the box in three parts, what pulls it, and the wheels. */
const trailer = (car: CarFile): Record<string, string> => {
  const rows = car.wheels.length / 2, semi = car.trailer!.semi, side = semi ? 24 : 27, top = semi ? 14 : 58, low = 198, third = (low - top) / 3, box = (k: number) => `M${side} ${top + k * third}H${100 - side}V${top + (k + 1) * third}H${side}Z`;
  const at = (r: number) => top + (low - top) * (semi ? 0.66 + r * 0.095 : 0.54) , tall = semi ? 14 : 28;
  return { ...(semi ? {} : { bar: 'M34 58L47 14H53L66 58H58L50 28L42 58Z' }), front: box(0), cabin: box(1), rear: box(2), ...Object.fromEntries(Array.from({ length: rows * 2 }, (_, k) => { const r = k >> 1, x = k % 2 ? 100 - side + 1 : side - 11; return [`wheel${r + 1}${k % 2 ? 'R' : 'L'}`, `M${x} ${at(r)}h10v${tall}h-10Z`]; })) };
};
const TWO_DOORS = { doorFL: 'M13 76H21V134H13Z', doorFR: 'M79 76H87V134H79Z' };
const WINDOWS = 'M30 74H70L64 88H36ZM36 136H64L70 145H30Z';
const FULL: Record<string, number> = { front: 0.12, cabin: 0.03, rear: 0.12 }; // average bending drawn in the strongest colour
const COLORS = ['#ffffff', '#ffe27a', '#f59a23', '#d8261c'];

export class DamageMap {
  private groups: { path: SVGPathElement; beams: number[]; full: number; part: number; now?: string }[];

  constructor(svg: SVGSVGElement, car: CarFile) {
    svg.replaceChildren(); svg.setAttribute('viewBox', '4 2 92 204');
    const make = (d: string) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.append(p); return p; };
    const node = new Map(car.nodes.map(n => [n.id, n]));
    const has = (id: string) => car.parts.some(p => p.id === id), truck = has('cab'), tank = !!car.tank, towed = !!car.trailer;
    const shapes = towed ? trailer(car) : tank ? TANK : truck ? TRUCK : has('doorRL') ? SHAPES : { ...Object.fromEntries(Object.entries(SHAPES).filter(([id]) => !id.startsWith('doorR'))), ...TWO_DOORS };
    this.groups = Object.entries(shapes).map(([id, d]) => {
      const zone = id in FULL, beams = car.beams.flatMap((b, i) => {
        const p = node.get(b.a)!, q = node.get(b.b)!;
        return p.part === q.part && (zone ? p.part === 'body' && p.zone === id && q.zone === id : p.part === id) ? [i] : [];
      });
      return { path: make(d), beams, full: zone || id === 'cab' ? FULL[id] ?? 0.08 : 0.1, part: car.parts.findIndex(p => p.id === id) };
    });
    if (!tank && !towed) make(truck ? 'M22 24Q50 18 78 24L76 34Q50 29 24 34Z' : WINDOWS).setAttribute('class', 'glass');
  }

  update(strain: Float32Array, parts: number[]) {
    for (const g of this.groups) {
      let sum = 0;
      for (const b of g.beams) sum += strain[b] < 0 ? 0.4 : Math.min(strain[b], 0.4);
      const state = g.part < 0 ? 0 : parts[g.part];
      const fill = state === 2 ? 'none' : shade(sum / Math.max(1, g.beams.length) / g.full), now = state + fill;
      if (now === g.now) continue;
      g.now = now; g.path.setAttribute('class', ['', 'loose', 'off'][state]); g.path.style.fill = fill;
    }
  }
}

function shade(v: number) {
  const at = Math.min(Math.max(v, 0), 1) * (COLORS.length - 1), i = Math.min(Math.floor(at), COLORS.length - 2);
  return `color-mix(in srgb, ${COLORS[i + 1]} ${((at - i) * 100).toFixed(0)}%, ${COLORS[i]})`;
}
