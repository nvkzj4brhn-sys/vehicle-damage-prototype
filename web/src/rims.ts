// The truck's steel wheels: a dish with holes, a hub and a ring of nuts. The rear ones carry two tires, so their dish lies deep inside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Turned around local y; the outside faces +y. */
export function truckRim(_radius: number, width: number): { kind: string; geometry: THREE.BufferGeometry }[] {
  const twin = width > 0.45, half = width / 2, R = 0.29, plain = (g: THREE.BufferGeometry, dark = 1) => { g.setAttribute('color', new THREE.Float32BufferAttribute(Array(g.attributes.position.count * 3).fill(dark), 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
  const lathe = (p: [number, number][], steps = 40) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), steps);
  const face = twin ? half - 0.17 : half - 0.05, out = twin ? half - 0.02 : half + 0.035; // where the nuts sit, and how far the hub stands out
  const dish = twin ? [[R, half - 0.01], [R - 0.02, half], [R - 0.035, half - 0.02], [R - 0.045, face + 0.02], [R - 0.07, face], [0.12, face], [0.1, face]] : [[R, half - 0.01], [R - 0.015, half + 0.005], [R - 0.03, half - 0.015], [R - 0.05, half - 0.06], [R - 0.09, face], [0.17, face + 0.02], [0.1, face + 0.02]];
  const steel = [plain(lathe(dish as [number, number][])), plain(lathe([[0, out], [0.075, out], [0.095, out - 0.015], [0.1, face - 0.02]], 24), 0.8), plain(lathe([[R, -half + 0.01], [R - 0.02, -half], [R - 0.05, -half + 0.05], [R - 0.06, face - 0.03]]), 0.35)];
  const dark: THREE.BufferGeometry[] = [plain(lathe([[0.001, face - 0.06], [R - 0.02, face - 0.06]], 24), 0.6)], flat = twin ? face : face + 0.021;
  for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; steel.push(plain(new THREE.CylinderGeometry(0.014, 0.016, 0.045, 6).translate(0.135 * Math.sin(a), flat + 0.02, 0.135 * Math.cos(a)), 0.9)); }
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4, r = twin ? 0.19 : 0.195; dark.push(plain(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 12).translate(r * Math.sin(a), flat - (twin ? 0 : 0.012), r * Math.cos(a)), 0.25)); }
  return [{ kind: 'steel', geometry: mergeGeometries(steel) }, { kind: 'dark', geometry: mergeGeometries(dark) }];
}
