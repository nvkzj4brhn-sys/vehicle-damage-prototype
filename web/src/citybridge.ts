// The bridge that carries the expressway over the lake: two towers, and the cables from them to the edges of the road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRIDGE, RING_HALF, WALL } from './cityplan.ts';
import type { Land } from './land.ts';

/** `height`: how high the ground lies somewhere, also under the water. */
export function bridgeView(land: Land, height: (x: number, y: number) => number, order: number): THREE.Mesh | undefined {
  const road = land.roads.find(r => r.free && !r.closed); if (!road) return undefined; const p = road.points, parts: THREE.BufferGeometry[] = [], { high, out, towers } = BRIDGE;
  const at = (x: number) => { let k = 0, best = 1e9; for (let i = 0; i < p.length; i += 3) { const d = Math.abs(p[i] - x) + Math.abs(p[i + 1] + 720); if (d < best) { best = d; k = i; } } return [p[k], p[k + 1], p[k + 2]]; };
  const box = (x: number, y: number, z0: number, z1: number, hx: number, hy: number, color: string) => add(new THREE.BoxGeometry(hx * 2, hy * 2, z1 - z0).translate(x, y, (z0 + z1) / 2), color), add = (g: THREE.BufferGeometry, color: string) => { g.deleteAttribute('uv'); const c = new THREE.Color(color), n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3)); parts.push(g); };
  const PALE = '#c9c6bb', STEEL = '#e8e6df', up = new THREE.Vector3(0, 1, 0);
  for (const t of towers) {
    const [x, y, z] = at(t), foot = Math.min(height(x, y - out), height(x, y + out)) - 1;
    for (const side of [-out, out]) { box(x, y + side, foot, z + high, 1.7, 1.3, PALE); box(x, y + side, foot - 1, 41.4, 3.4, 3, '#aaa79c'); box(x, y + side, z + high, z + high + 0.8, 1.95, 1.55, '#8f8c82'); }
    box(x, y, z - 3.4, z - 1.25, 1.5, out, PALE); box(x, y, z + high - 6, z + high - 3.4, 1.3, out - 1.2, PALE); box(x, y, z + high * 0.55, z + high * 0.55 + 2, 1.3, out - 1.2, PALE);
    for (const way of [-1, 1]) for (let k = 0; k < 8; k++) for (const side of [-1, 1]) {
      const [a, b, c] = at(t + way * (13 + k * 11.2)), from = new THREE.Vector3(x + way * 1.5, y + side * out, z + high - 4 - (7 - k) * 2.6), to = new THREE.Vector3(a, b + side * (RING_HALF - 0.16), c + WALL), d = to.clone().sub(from), g = new THREE.CylinderGeometry(0.1, 0.1, d.length(), 6, 1, true);
      add(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2), STEEL);
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true })); mesh.castShadow = mesh.receiveShadow = true; mesh.renderOrder = order; return mesh;
}
