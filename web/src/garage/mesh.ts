// Collects the visible body of a vehicle as one small mesh per part and material. Used by body.ts and truck.ts.
export type P = [number, number, number];
export type XY = [number, number];
export interface Tag { kind: string; part?: string; pane?: string }
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
/** `base` samples plus exact `keys`, dropping samples that crowd a key. */
export const withKeys = (base: number[], keys: number[], near: number) =>
  [...base.filter((v, i) => i === 0 || i === base.length - 1 || keys.every(k => Math.abs(k - v) > near)), ...keys].sort((a, b) => a - b);

/** `middle`: height that surfaces face away from. */
export function collect(middle: number) {
  // ---- mesh collection: vertices are shared inside one kind + part + pane
  const meshes = new Map<string, Required<Tag> & { pos: number[]; idx: number[]; at: Map<string, number> }>();
  function vertex(t: Tag, p: P) {
    const id = [t.kind, t.part ?? 'body', t.pane ?? ''].join('|');
    if (!meshes.has(id)) meshes.set(id, { kind: t.kind, part: t.part ?? 'body', pane: t.pane ?? '', pos: [], idx: [], at: new Map() });
    const m = meshes.get(id)!, q = p.map(v => Math.round(v * 1e4) / 1e4 + 0), k = `${q[0]},${q[1]},${q[2]}`;
    if (!m.at.has(k)) { m.at.set(k, m.pos.length / 3); m.pos.push(...q); }
    return { m, i: m.at.get(k)! };
  }
  function tri(t: Tag, a: P, b: P, c: P) {
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) < 1e-6) return; // sliver
    const v = [a, b, c].map(p => vertex(t, p)), [i, j, k] = v.map(o => o.i);
    if (i !== j && j !== k && i !== k) v[0].m.idx.push(i, j, k);
  }
  /** Quads between rows of points; `tag` picks the material of each quad (or null for a hole). Mirrored to the other side. */
  function grid(rows: P[][], tag: (i: number, j: number, mid: P, side: 1 | -1) => Tag | null, mirror = true, inward = false) {
    // Face every surface away from the middle of the car: surfaces that meet must agree, or shading cancels at the joint.
    let out = 0;
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) {
      const [p, q, r, s] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]], u = r.map((v, k) => v - p[k]), w = s.map((v, k) => v - q[k]);
      out += (u[1] * w[2] - u[2] * w[1]) * p[0] + (u[2] * w[0] - u[0] * w[2]) * p[1] + (u[0] * w[1] - u[1] * w[0]) * (p[2] - middle);
    }
    if (inward) out = -out; // such as the back of a truck's cab, which lies ahead of the middle
    for (const side of mirror ? [1, -1] as const : [1] as const) for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) {
      const q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]].map(p => [p[0], p[1] * side, p[2]] as P);
      const mid = [0, 1, 2].map(k => q.reduce((s, p) => s + p[k], 0) / 4) as P, t = tag(i, j, mid, side);
      if (side < 0 !== out < 0) q.reverse();
      if (t) { tri(t, q[0], q[1], q[2]); tri(t, q[0], q[2], q[3]); }
    }
  }
  function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, lean = 0, kind = 'interior', part?: string) {
    const c = (x: number, y: number, z: number): P => [x + (z - z0) * lean, y, z];
    const f = (a: P, b: P, d: P, e: P) => grid([[a, b], [e, d]], () => ({ kind, part }));
    f(c(x0, y0, z0), c(x0, y1, z0), c(x0, y1, z1), c(x0, y0, z1)); f(c(x1, y0, z0), c(x1, y1, z0), c(x1, y1, z1), c(x1, y0, z1));
    f(c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1)); f(c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1));
    f(c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1));
  }
  return { grid, box, tri, meshes };
}
