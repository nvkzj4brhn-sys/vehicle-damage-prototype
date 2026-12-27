// The fuel tank one sees under a car that lies on its roof: a pressed steel box in front of the rear axle, held by two straps. A mesh of its own, after all others,
// because the soft shadows of the body (ao in looks.ts) were painted point by point for the meshes as they are.
import type { BodyMesh } from '../skin.ts';
import { FORMS, formOf } from './forms.ts';

type P = [number, number, number];
/** None for the truck, whose tanks hang beside its frame, the electric limousine with its battery tray, and the race car, which carries its fuel inside the tub. */
export function slungTank(id: string): BodyMesh[] {
  if (!(id in FORMS) || id === 'limo' || id === 'proto') return [];
  const F = formOf(id), a = Math.max(Math.min(...F.axles) + 0.1, F.engine.x[1] < 0 ? F.engine.x[1] + 0.03 : -9), b = a + 0.54, y = 0.46, top = F.sill + 0.005, low = F.sill - Math.min(0.075, F.sill * 0.32), c = 0.05;
  const pos: number[] = [], idx: number[] = [], shade: number[] = [];
  const face = (q: P[], light: number) => { const o = pos.length / 3; for (const p of q) { pos.push(...p); shade.push(light); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const strip = (x0: number, x1: number, wide: number, z: number, light: number) => { for (const s of [0, 1]) face([[x0, s ? 0 : -wide, z], [x1, s ? 0 : -wide, z], [x1, s ? wide : 0, z], [x0, s ? wide : 0, z]], light); };
  strip(a + c, b - c, y - c, low, 0.85); for (const x of [a + 0.13, b - 0.17]) strip(x, x + 0.045, y - c, low - 0.004, 0.45); // the bottom, in halves so that it folds in the middle, and the straps
  face([[a, -y, top], [a + c, -y + c, low], [a + c, y - c, low], [a, y, top]], 0.6); face([[b, -y, top], [b, y, top], [b - c, y - c, low], [b - c, -y + c, low]], 0.7);
  for (const s of [1, -1]) face([[a, y * s, top], [b, y * s, top], [b - c, (y - c) * s, low], [a + c, (y - c) * s, low]], 0.65);
  return [{ kind: 'metal', part: 'body', pane: 'tank', pos, idx, shade } as BodyMesh];
}
