// Where the roads of a map meet. In the city the plan says so; elsewhere it is worked out from their points. In the region the roads outside the city get the same sort of junctions as those inside,
// so that the traffic finds its way through all of it by the same rules.
import type { Meeting, Rule } from './city.ts';
import type { Road } from './land.ts';
import { HALF_WIDTH, TRACK } from './roads.ts';

/** Point i of this road meets point j of the other. */
export interface Junction { i: number; other: number; j: number; end: boolean; otherEnd: boolean }
/** The node of a place where the boulevard of the city goes on as a country road. */
export const LINK = -2;

/** Where roads meet, for each road. `into`: those that may also end on a lesser road. */
export function findJunctions({ roads }: { roads: Road[] }, into: number[] = []): Junction[][] {
  const all: Junction[][] = roads.map(() => []), size = (r: number) => roads[r].points.length / 3;
  const closest = (a: number, i: number, b: number) => { let best = 1e18, j = 0; const p = roads[a].points, q = roads[b].points, x = p[i * 3], y = p[i * 3 + 1]; for (let k = 0; k < q.length; k += 3) { const d = (q[k] - x) * (q[k] - x) + (q[k + 1] - y) * (q[k + 1] - y); if (d < best) { best = d; j = k / 3; } } return { best: Math.sqrt(best), j }; };
  const isEnd = (r: number, i: number) => !roads[r].closed && (i < 6 || i > size(r) - 7);
  roads.forEach((r, a) => {
    for (const i of r.closed ? [] : [0, size(a) - 1]) {
      let to = -1, near = 3, j = 0;
      roads.forEach((o, b) => { if (b === a || (o.kind > r.kind && !into.includes(a))) return; const c = closest(a, i, b); if (c.best < near && !isEnd(b, c.j)) { near = c.best; to = b; j = c.j; } });
      if (to < 0) continue;
      all[a].push({ i, other: to, j, end: true, otherEnd: false }); all[to].push({ i: j, other: a, j: i, end: false, otherEnd: true });
    }
    for (let b = a + 1; b < roads.length; b++) { // crossings
      let last = -99;
      for (let i = 6; i < size(a) - 6; i++) { const c = closest(a, i, b); if (c.best > 1.6 || isEnd(b, c.j) || i - last < 12) continue; last = i; all[a].push({ i, other: b, j: c.j, end: false, otherEnd: false }); all[b].push({ i: c.j, other: a, j: i, end: false, otherEnd: false }); }
    }
  });
  return all;
}

/** Adds the junctions of the roads outside the city, `passes` and `others`, to those of the city, and the places where the passes leave it. */
export function joinRoads(roads: Road[], meetings: Meeting[][], passes: number[], others: number[]) {
  const outer = [...passes, ...others];
  const last = (r: number) => roads[r].points.length / 3 - 1, nodes: { x: number; y: number }[] = [], none: Rule = { stop: 0, group: 0, line: 0 }; while (meetings.length < roads.length) meetings.push([]);
  const all = findJunctions({ roads: outer.map(k => roads[k]) }, passes.map((_, k) => k)), at = (r: number, i: number) => [roads[r].points[i * 3], roads[r].points[i * 3 + 1]];
  const along = (r: number, i: number) => { const n = last(r), [px, py] = at(r, Math.max(0, i - 6)), [qx, qy] = at(r, Math.min(n, i + 6)), l = Math.hypot(qx - px, qy - py) || 1; return [(qx - px) / l, (qy - py) / l]; };
  const one = (r: number, i: number) => all[r].reduce((least, q) => (Math.abs(q.i - i) < 3 ? Math.min(least, q.i) : least), i); // two roads that begin opposite each other make one junction, not two
  const same = all.map((list, r) => list.map(q => ({ ...q, i: one(r, q.i), j: one(q.other, q.j) }))); same.forEach((list, k) => { const own = outer[k]; for (const q of list) {
    const other = outer[q.other], [x, y] = at(own, q.i), f = nodes.findIndex(n => Math.hypot(n.x - x, n.y - y) < 9), node = 1e5 + (f < 0 ? nodes.push({ x, y }) - 1 : f), a = roads[own].kind, b = roads[other].kind;
    const [ax, ay] = along(own, q.i), [bx, by] = along(other, q.j), across = Math.max(0.35, Math.abs(ax * by - ay * bx)); // where they meet at a slant one stops farther back, or one's nose stands in the way of the others
    const yields = q.end || (!q.otherEnd && (a > b || (a === b && own > other))), rule: Rule = { stop: +yields, group: 0, line: (HALF_WIDTH[b] + 1.6 + 1.1 * Math.sqrt(1 - across * across)) / across }; meetings[own].push({ i: q.i, other, j: q.j, end: q.end, otherEnd: q.otherEnd, light: -1, rule: [rule, rule], node });
  } });
  for (const first of passes) { const [x, y] = at(first, 0), far = (k: number, i: number) => Math.hypot(at(k, i)[0] - x, at(k, i)[1] - y), out = roads.findIndex((r, k) => k < passes[0] && !r.closed && (far(k, 0) < 10 || far(k, last(k)) < 10)); let i = 0; if (out >= 0) for (let q = 0; q <= last(out); q++) if (far(out, q) < far(out, i)) i = q; // the street goes on under the beginning of the road
  if (out < 0) throw new Error('The pass road does not begin at a street.'); meetings[out].push({ i, other: first, j: 0, end: true, otherEnd: true, light: -1, rule: [none, none], node: LINK }); meetings[first].push({ i: 0, other: out, j: i, end: true, otherEnd: true, light: -1, rule: [none, none], node: LINK }); }
}
/** Whether this junction is of use to somebody who does not want to end in the woods. */
export const useful = (roads: Road[], road: number, m: { other: number }) => roads[m.other].kind !== TRACK || roads[road].kind === TRACK;
/** All places where roads meet, trails included, four numbers each: a road, its point there, another road, and that one's point. For showing the player the way: they may drive anywhere. */
export function jointsOf(land: { roads: Road[]; city?: { meetings: Meeting[][] }; areas?: { road: number }[] }): Int32Array {
  const { roads, city, areas } = land, out: number[] = [], known = city?.meetings ?? [], from = city ? (areas ? areas[0].road - areas.length : roads.length) : 0, rest = roads.slice(from);
  known.forEach((l, r) => { for (const m of l) out.push(r, m.i, m.other, m.j); });
  if (rest.length) findJunctions({ roads: rest }, rest.map((_, k) => k)).forEach((l, k) => { const r = from + k; for (const m of l) if (!known[r]?.some(q => q.other === from + m.other && Math.abs(q.i - m.i) < 6)) out.push(r, m.i, from + m.other, m.j); });
  return Int32Array.from(out);
}
