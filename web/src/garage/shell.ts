// Tells every outer node how far the visible skin lies outside it, so that contact starts where you see it.
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';

const MOST_COVER = 0.25; // as kMostCover in world.cpp
const MOST = 0.13;
export function fitShell(car: CarFile, body: BodyMesh[], special = false, boxy = false): CarFile {
  const outer = new Set(car.surface.flat()), END = Math.max(...body.map(m => { let x = 0; for (let i = 0; i < m.pos.length; i += 3) x = Math.max(x, m.pos[i]); return x; })) - 0.3; // where the nose and tail begin
  const points = body.filter(m => ['paint', 'glass', 'trim', 'seam', 'plastic'].includes(m.kind) || m.part === 'engine');
  /** How far out to the side the skin reaches at this place along the car. */
  const beside = (x: number, side: number) => { let y = 0; for (const m of points) for (let v = 0; v < m.pos.length; v += 3) if (Math.abs(m.pos[v] - x) < 0.1 && m.pos[v + 2] < 0.95) y = Math.max(y, m.pos[v + 1] * side); return y; };
  // A bus or a fire truck is a box: big flat walls with few corners, so the nearest corner of the skin says little. Straight ahead through each wall counts there.
  const walls = boxy ? [0, 1, 2].map(k => { const l = car.nodes.filter(n => outer.has(n.id) && (n.part === 'body' || n.part === 'cab')).map(n => n.pos[k]); return [Math.min(...l), Math.max(...l)]; }) : [], panels = boxy ? points.filter(m => m.kind !== 'plastic') : [];
  const through = (n: CarFile['nodes'][number]) => {
    let least = MOST; for (const k of [0, 1, 2]) for (const side of [-1, 1]) {
      const edge = side < 0 ? walls[k][0] : walls[k][1], [p, q] = [0, 1, 2].filter(i => i !== k); if (Math.abs(n.pos[k] - edge) > (k === 0 ? 0.4 : 0.12)) continue;
      let far = -9; for (const m of panels) if (m.part === n.part || (n.part === 'cab' && m.part.startsWith('door'))) for (let v = 0; v < m.pos.length; v += 3) if (Math.abs(m.pos[v + p] - n.pos[p]) < 0.45 && Math.abs(m.pos[v + q] - n.pos[q]) < 0.3) far = Math.max(far, (m.pos[v + k] - n.pos[k]) * side);
      if (far > -9) least = Math.min(least, far);
    }
    return Math.max(0.02, least);
  };
  const nodes = car.nodes.map(n => {
    let shell = 0.02, cover: number | undefined;
    if (n.zone === 'suspension') { const w = car.wheels.find(w => 'wheel' + w.name === n.part)!; shell = n.id === (n.pos[1] > 0 ? w.left : w.right) ? Math.round((w.radius - 0.03) * 1000) / 1000 : 0; } // the tire, around the outer end of the axle
    else if (outer.has(n.id)) {
      let d = MOST, ahead = 0;
      for (const m of points) if (m.part === n.part) for (let v = 0; v < m.pos.length; v += 3) {
        if (Math.abs(m.pos[v] - n.pos[0]) < d) d = Math.min(d, Math.hypot(m.pos[v] - n.pos[0], m.pos[v + 1] - n.pos[1], m.pos[v + 2] - n.pos[2]));
      }
      if (special && Math.abs(n.pos[1]) > 0.55) d = Math.min(d, beside(n.pos[0], Math.sign(n.pos[1])) - Math.abs(n.pos[1])); // a waisted body, or long flat sides without a corner nearby: some points would reach out of its skin
      if (boxy) d = Math.min(d, through(n));
      shell = Math.max(shell, Math.round(d * 1000) / 1000);
      // The nose and tail stand far out in front of the structure. Another car must meet them there, not deep inside.
      // So this is measured straight ahead: the nearest skin may be the edge of the hood above.
      if (n.part === 'body' && Math.abs(n.pos[0]) > END && !boxy) {
        for (const m of points) if (m.part === n.part) for (let v = 0; v < m.pos.length; v += 3)
          if (Math.abs(m.pos[v + 1] - n.pos[1]) < 0.08 && Math.abs(m.pos[v + 2] - n.pos[2]) < 0.08) ahead = Math.max(ahead, (m.pos[v] - n.pos[0]) * Math.sign(n.pos[0]));
        ahead = Math.min(MOST_COVER, Math.round(ahead * 1000) / 1000);
        if (ahead > shell) cover = ahead;
      }
    }
    // Low nodes keep a small ground clearance, or the car would scrape over every bump.
    return { ...n, radius: n.pos[2] > 0.4 && n.zone !== 'suspension' ? shell : n.radius, shell, cover };
  });
  return { ...car, nodes };
}
