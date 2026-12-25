// A tank's running gear as it is drawn: the wheels, and the two tracks around them, link by link.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CarFile } from './sim.ts';
import { ENDS, ROAD } from './garage/tank.ts';
import { T } from './shells.ts';

const PITCH = 0.165, THICK = 0.05, SAG = 0.045, UNROLL = 1.3; // m, and s until a broken track lies on the ground
const painted = (g: THREE.BufferGeometry, c: string) => { const { r, g: gr, b } = new THREE.Color(c); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [r, gr, b]).flat(), 3)); return g; };
const ARMY = '#686c4b', DARK = '#17181a', RUBBER = '#232324', STEEL = '#6d6862';

/** Wheel number k, turning around local y with the outside facing +y. */
export function tankWheel(k: number): THREE.BufferGeometry {
  const lathe = (p: [number, number][], c: string, steps = 28) => painted(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), steps), c), list: THREE.BufferGeometry[] = [];
  const bolts = (n: number, r: number, y: number, size = 0.014) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; list.push(painted(new THREE.CylinderGeometry(size, size, 0.025, 6).translate(r * Math.sin(a), y, r * Math.cos(a)), STEEL)); } };
  const w = k >> 1;
  if (w < ROAD.length) { // two rubber-tired discs with a gap for the teeth of the track
    const disc = (y: number, s: number) => { list.push(lathe([[0.288, y], [0.334, y + s * 0.004], [0.34, y + s * 0.02], [0.34, y + s * 0.14], [0.334, y + s * 0.156], [0.288, y + s * 0.16]], RUBBER)); };
    disc(0.075, 1); disc(-0.075, -1);
    list.push(lathe([[0.001, 0.262], [0.07, 0.258], [0.082, 0.24], [0.086, 0.175], [0.19, 0.165], [0.235, 0.215], [0.272, 0.232], [0.29, 0.232]], ARMY), lathe([[0.29, -0.232], [0.23, -0.2], [0.001, -0.2]], ARMY), lathe([[0.288, 0.076], [0.12, 0.07], [0.12, -0.07], [0.288, -0.076]], DARK));
    bolts(10, 0.135, 0.18); bolts(5, 0.045, 0.268, 0.008);
  } else {
    const { r } = ENDS[w - ROAD.length], teeth = w > ROAD.length;
    for (const s of [1, -1]) list.push(lathe([[r - 0.075, s * 0.1], [r - 0.004, s * 0.1], [r - 0.004, s * 0.24], [r - 0.03, s * 0.25], [r - 0.075, s * 0.24]], teeth ? STEEL : ARMY));
    list.push(lathe([[0.001, 0.26], [0.09, 0.255], [0.1, 0.21], [r - 0.09, 0.19], [r - 0.07, 0.235]], ARMY), lathe([[0.001, -0.2], [r - 0.07, -0.16]], ARMY)); bolts(8, 0.14, 0.215);
    if (teeth) for (let i = 0; i < 11; i++) for (const s of [1, -1]) list.push(painted(new THREE.BoxGeometry(0.05, 0.05, 0.1).translate(0, s * 0.2, r + 0.02).rotateY(i / 11 * 2 * Math.PI), STEEL));
    else for (let i = 0; i < 6; i++) list.push(painted(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 12).translate(0.17 * Math.sin(i * Math.PI / 3 + 0.5), 0.2, 0.17 * Math.cos(i * Math.PI / 3 + 0.5)), DARK));
  }
  return mergeGeometries(list.map(g => { const o = g.index ? g.toNonIndexed() : g; for (const a in o.attributes) if (!['position', 'normal', 'color'].includes(a)) o.deleteAttribute(a); return o; }));
}
let link: THREE.BufferGeometry | undefined;
/** One link: x along the track, y across, z away from the wheels. */
function linkShape() {
  const box = (x: number, y: number, z: number, at: [number, number, number], c: string) => painted(new THREE.BoxGeometry(x, y, z).translate(...at), c);
  return link ??= mergeGeometries([box(0.135, 0.5, 0.026, [0, 0, 0], STEEL), box(0.1, 0.2, 0.026, [0, 0.13, 0.022], RUBBER), box(0.1, 0.2, 0.026, [0, -0.13, 0.022], RUBBER), box(0.16, 0.036, 0.044, [0, 0.27, 0], '#544f49'), box(0.16, 0.036, 0.044, [0, -0.27, 0], '#544f49'), box(0.05, 0.05, 0.08, [0, 0, -0.045], '#544f49')]);
}

interface Way { f: number; u: number; l: number; nf: number; nu: number; s: number } // ahead, up and left in the hull's axes, the way out, and m along the track
interface Laid { from: THREE.Matrix4[]; to: THREE.Matrix4[]; at: number }

export class Tracks {
  readonly mesh: THREE.InstancedMesh;
  private sides: number[][]; private count = 0; private laid: (Laid | undefined)[] = [undefined, undefined];
  private ids: { left: number; right: number; r: number }[]; private frame: number[];

  constructor(car: CarFile, material: THREE.Material) {
    const at = new Map(car.nodes.map((n, i) => [n.id, i * 3])), x = (w: number) => car.nodes[at.get(car.wheels[w].left)! / 3].pos[0];
    this.ids = car.wheels.map(w => ({ left: at.get(w.left)!, right: at.get(w.right)!, r: w.radius - THICK / 2 }));
    this.sides = [0, 1].map(s => car.wheels.map((_, k) => k).filter(k => k % 2 === s).sort((a, b) => x(b) - x(a)));
    this.frame = [car.frame.front, car.frame.back, car.wheels[0].torqueMounts[0], car.wheels[1].torqueMounts[0]].map(n => at.get(n)!);
    const pos = Float32Array.from(car.nodes.flatMap(n => n.pos)); this.count = Math.round(this.around(0, pos, this.axes(pos)).at(-1)!.s / PITCH);
    this.mesh = new THREE.InstancedMesh(linkShape(), material, this.count * 2); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  /** Whole again. */
  reset() { this.laid = [undefined, undefined]; }

  private axes(pos: Float32Array) {
    const p = (i: number) => new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]), [f, b, l, r] = this.frame.map(p);
    const F = f.clone().sub(b).normalize(), L = l.sub(r).normalize(), U = F.clone().cross(L).normalize();
    return { O: f.add(b).multiplyScalar(0.5), F, L: U.clone().cross(F), U };
  }
  /** The way of a track around its wheels: from the lowest place of the front wheel back along the ground, and forward again above. */
  private around(side: number, pos: Float32Array, { O, F, L, U }: ReturnType<Tracks['axes']>): Way[] {
    const c = this.sides[side].map(k => { const w = this.ids[k], v = new THREE.Vector3((pos[w.left] + pos[w.right]) / 2, (pos[w.left + 1] + pos[w.right + 1]) / 2, (pos[w.left + 2] + pos[w.right + 2]) / 2).sub(O); return { f: v.dot(F), u: v.dot(U), l: v.dot(L), r: w.r }; });
    const n = c.length, out: Way[] = [], put = (f: number, u: number, l: number, nf: number, nu: number) => { const q = out.at(-1), d = q ? Math.hypot(f - q.f, u - q.u, l - q.l) : 0; if (!q || d > 1e-4) out.push({ f, u, l, nf, nu, s: (q?.s ?? 0) + d }); };
    const normal = c.map((a, i) => { const b = c[(i + 1) % n], x = b.f - a.f, y = b.u - a.u, d = Math.hypot(x, y) || 1, s = Math.max(-0.99, Math.min(0.99, (a.r - b.r) / d)), k = Math.sqrt(1 - s * s); return Math.atan2(x / d * k + y / d * s, -y / d * k + x / d * s); });
    const arc = (i: number, from: number, to: number) => { let turn = to - from; while (turn > 0.5) turn -= 2 * Math.PI; while (turn < -2 * Math.PI + 0.5) turn += 2 * Math.PI; const a = c[i], steps = turn < 0 ? Math.ceil(-turn / 0.35) : 1; for (let q = 0; q <= steps; q++) { const w = from + turn * q / steps; put(a.f + a.r * Math.cos(w), a.u + a.r * Math.sin(w), a.l, Math.cos(w), Math.sin(w)); } };
    for (let i = 1; i < n; i++) { if (i === 1) { const a = c[0], w = normal[0]; put(a.f + a.r * Math.cos(w), a.u + a.r * Math.sin(w), a.l, Math.cos(w), Math.sin(w)); } arc(i, normal[i - 1], normal[i]); }
    const a = out.at(-1)!, w = normal[n - 1], b = c[0]; for (let q = 1; q < 10; q++) { const v = q / 10; put(a.f + (b.f + b.r * Math.cos(w) - a.f) * v, a.u + (b.u + b.r * Math.sin(w) - a.u) * v - SAG * 4 * v * (1 - v), a.l + (b.l - a.l) * v, Math.cos(w), Math.sin(w)); } // it hangs a little
    arc(0, w, normal[0]);
    return out;
  }

  /** `numbers`: of this tank, see shells.ts; `t`: s of the run; `ground`: height of the ground at x, y. */
  update(pos: Float32Array, numbers: Float32Array | undefined, t: number, ground: (x: number, y: number) => number) {
    const ax = this.axes(pos), m = new THREE.Matrix4(), X = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), n = this.count;
    for (let side = 0; side < 2; side++) {
      const broken = !!numbers?.[T.broken + side], known = this.laid[side];
      if (broken && known) { this.fall(side, known, t); continue; }
      const way = this.around(side, pos, ax), total = way.at(-1)!.s, pitch = total / n, run = ((numbers?.[T.way + side] ?? 0) % pitch + pitch) % pitch, places: THREE.Matrix4[] = [];
      for (let k = 0, i = 0; k < n; k++) {
        const s = k * pitch + run, at = s % total; if (at < way[i].s) i = 0; while (i < way.length - 2 && way[i + 1].s < at) i++;
        const a = way[i], b = way[i + 1], u = (at - a.s) / (b.s - a.s), nf = a.nf + (b.nf - a.nf) * u, nu = a.nu + (b.nu - a.nu) * u;
        P.copy(ax.O).addScaledVector(ax.F, a.f + (b.f - a.f) * u).addScaledVector(ax.U, a.u + (b.u - a.u) * u).addScaledVector(ax.L, a.l + (b.l - a.l) * u);
        Z.copy(ax.F).multiplyScalar(nf).addScaledVector(ax.U, nu).normalize(); X.copy(ax.L).cross(Z);
        m.makeBasis(X, ax.L, Z).setPosition(P); this.mesh.setMatrixAt(side * n + k, m); if (broken) places.push(m.clone());
      }
      if (!broken) continue;
      // It comes apart at the front and unrolls behind the tank.
      const back = ax.F.clone().setZ(0).normalize().negate(), start = P.setFromMatrixPosition(places[0]).clone(), left = new THREE.Vector3(0, 0, 1).cross(back).negate();
      const to = places.map((_, k) => { const p = start.clone().addScaledVector(back, k * pitch).addScaledVector(left, 0.05 * Math.sin(k * 0.35)), h = (d: number) => ground(p.x + back.x * d, p.y + back.y * d); p.z = h(0) + 0.03; const x = back.clone().setZ((h(0.1) - h(-0.1)) / 0.2).normalize(), z = x.clone().cross(left).negate(); if (z.z > 0) z.negate(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(p); });
      this.fall(side, this.laid[side] = { from: places, to, at: t }, t);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  private fall(side: number, { from, to, at }: Laid, t: number) {
    const u = Math.max(0, Math.min(1, (t - at) / UNROLL)), v = u * u * (3 - 2 * u), a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Quaternion(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
    from.forEach((f, k) => { f.decompose(a, p, s); to[k].decompose(b, q, s); m.compose(a.lerp(b, v), p.slerp(q, v), s.set(1, 1, 1)); this.mesh.setMatrixAt(side * this.count + k, m); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
