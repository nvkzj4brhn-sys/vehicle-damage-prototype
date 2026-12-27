// The bus and the fire truck share one picture, painted by tools/service-textures.py. Here is what lies where on it, for both of them.
import type { BodyMesh } from '../skin.ts';
import type { P, XY } from './mesh.ts';

/** A flat view of a vehicle on the picture: `a` and `b` are the axes that run to the right and down, `from` the place in its upper left corner, `sx` and `sy` which way they count, `px` pixels per metre. */
export interface View { at: XY; px: number; a: number; b: number; from: XY; sx: number; sy: number }
const SIZE = 2048, TILE = 0.32;
const view = (at: XY, px: number, a: number, b: number, from: XY, sx: number, sy = -1): View => ({ at, px, a, b, from, sx, sy });
export const SERVICE: Record<string, Record<string, View>> = {
  bus: {
    left: view([8, 8], 150, 0, 2, [5.2, 3.24], -1), right: view([8, 464], 150, 0, 2, [-5.6, 3.24], 1),
    front: view([1640, 8], 140, 1, 2, [-1.28, 3.24], 1), rear: view([1640, 440], 140, 1, 2, [1.28, 3.24], -1), top: view([8, 1820], 88, 0, 1, [-5.6, -1.28], 1, 1),
    lamp: view([1210, 1380], 400, 1, 2, [0.6, 1.09], 1), tail: view([1480, 1380], 400, 1, 2, [0.84, 1.46], 1), plate: view([1700, 1380], 480, 1, 2, [0.27, 0.69], -1),
  },
  fire: {
    left: view([8, 920], 150, 0, 2, [3.5, 3.16], -1), right: view([8, 1370], 150, 0, 2, [-4.4, 3.16], 1),
    front: view([1210, 920], 140, 1, 2, [-1.28, 3.16], 1), rear: view([1580, 920], 140, 1, 2, [1.28, 3.16], -1), top: view([970, 1820], 88, 0, 1, [-4.4, -1.28], 1, 1),
    plain: view([1720, 1640], 100, 1, 2, [-1.28, 3.16], 1), lamp: view([1210, 1610], 400, 1, 2, [0.6, 0.9], 1), tail: view([1480, 1610], 400, 1, 2, [0.84, 1.3], 1), plate: view([1700, 1380], 480, 1, 2, [0.27, 0.82], -1),
  },
};
const PAINTED = ['paint', 'trim', 'lamp', 'tail', 'plate'];

/** Flattens a body onto the picture. `pick` says which view a triangle belongs to, by its middle and the way it faces; `light` how bright a place is, 0 to 1. */
export function onSheet(meshes: Map<string, { kind: string; part: string; pane: string; pos: number[]; idx: number[] }>, views: Record<string, View>, pick: (kind: string, mid: P, n: P) => string, light: (p: P) => number): BodyMesh[] {
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return [...meshes.values()].filter(m => m.idx.length).map(m => {
    if (m.kind === 'glass') return { kind: m.kind, part: m.part, pane: m.pane, pos: m.pos, idx: m.idx };
    const painted = PAINTED.includes(m.kind), pos: number[] = [], uv: number[] = [], shade: number[] = [], seen = new Map<string, number>(), idx: number[] = [];
    for (let t = 0; t < m.idx.length; t += 3) {
      const q = m.idx.slice(t, t + 3), c = q.map(i => m.pos.slice(i * 3, i * 3 + 3) as P), [u, w] = [1, 2].map(k => c[k].map((v, a) => v - c[0][a]));
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, d = n.map(v => v / l) as P, mid = [0, 1, 2].map(k => (c[0][k] + c[1][k] + c[2][k]) / 3) as P;
      const which = painted ? pick(m.kind, mid, d) : String(d.map(Math.abs).indexOf(Math.max(...d.map(Math.abs))));
      q.forEach((i, k) => {
        const key = `${i} ${which}`, p = c[k];
        if (!seen.has(key)) {
          seen.set(key, pos.length / 3); pos.push(...p); shade.push(r4(light(p)));
          if (painted) { const { at, px, a, b, from, sx, sy } = views[which], own = m.kind === 'lamp' || m.kind === 'tail' ? Math.abs(p[a]) : p[a]; uv.push(r4((at[0] + (own - from[0]) * sx * px) / SIZE), r4(1 - (at[1] + (p[b] - from[1]) * sy * px) / SIZE)); }
          else uv.push(r4(p[which === '0' ? 1 : 0] / TILE), r4(p[which === '2' ? 1 : 2] / TILE));
        }
        idx.push(seen.get(key)!);
      });
    }
    return { kind: m.kind, part: m.part, pane: m.pane, pos, idx, uv, ...(painted ? {} : { shade }) } as BodyMesh;
  });
}
