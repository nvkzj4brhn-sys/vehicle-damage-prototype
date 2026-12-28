// Draws the crash test dummies with their belts and airbags. A dummy is made of 15 stiff pieces, so each kind of piece is drawn in one go for all of them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAG, BELTS, EACH, LIMITS, PIECES, valueOf, SIDE, SIDES } from './dummies.ts';

const VINYL = '#d9a441', JACKET = '#c9b48c', DARK = '#23262a', METAL = '#9aa1a6', SHOE = '#1c1c1e', WHITE = '#f4f2ec';
type Part = THREE.BufferGeometry;
const paint = (g: Part, color: string) => {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g;
};
/** An egg, squared off a little by `box`. */
const blob = (x: number, y: number, z: number, a: number, b: number, c: number, color: string, box = 0) => {
  const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)].map(t => Math.sign(t) * Math.abs(t) ** (1 - box * 0.55)); p.setXYZ(i, v[0] * a + x, v[1] * b + y, v[2] * c + z); }
  g.computeVertexNormals(); return paint(g, color);
};
/** A limb along z, from z0 with radius r0 to z1 with r1, round at both ends. */
const limb = (z0: number, r0: number, z1: number, r1: number, color: string, x = 0, y = 0) => {
  const pts: THREE.Vector2[] = [], lo = z0 < z1 ? [z0, r0, z1, r1] : [z1, r1, z0, r0];
  for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, lo[1] * Math.sin(a)), lo[0] - lo[1] * Math.cos(a))); }
  for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, lo[3] * Math.cos(a)), lo[2] + lo[3] * Math.sin(a))); }
  return paint(new THREE.LatheGeometry(pts, 16).rotateX(Math.PI / 2).translate(x, y, 0), color);
};
/** The round target in four fields that cameras follow, facing along y. */
const target = (x: number, y: number, z: number, r: number, side: number) => [0, 1, 2, 3].map(k => paint(new THREE.CircleGeometry(r, 8, k * Math.PI / 2, Math.PI / 2).rotateX(side > 0 ? -Math.PI / 2 : Math.PI / 2).translate(x, y, z), k % 2 ? '#111111' : '#f7c600'));
const joint = (x: number, y: number, z: number, r: number, half: number) => paint(new THREE.CylinderGeometry(r, r, half * 2, 16).translate(x, y, z), METAL);

/** In the axes of each piece, around its centre of mass: x ahead, y left, z up. */
const SHAPES: Record<string, () => Part[]> = {
  pelvis: () => [blob(-0.01, 0, 0, 0.125, 0.18, 0.115, VINYL, 0.5), blob(-0.02, 0, 0.12, 0.09, 0.13, 0.07, DARK, 0.4)],
  chest: () => [blob(-0.01, 0, 0, 0.1, 0.165, 0.185, JACKET, 0.6), blob(0, 0, 0.1, 0.075, 0.2, 0.065, JACKET, 0.3), joint(0.015, 0.185, 0.107, 0.04, 0.02), joint(0.015, -0.185, 0.107, 0.04, 0.02)],
  sternum: () => [blob(-0.03, 0, 0, 0.055, 0.145, 0.14, JACKET, 0.6)],
  neck: () => [0, 1, 2, 3].flatMap(k => [paint(new THREE.CylinderGeometry(0.04, 0.04, 0.018, 18).rotateX(Math.PI / 2).translate(0, 0, -0.045 + k * 0.03), DARK), paint(new THREE.CylinderGeometry(0.043, 0.043, 0.008, 18).rotateX(Math.PI / 2).translate(0, 0, -0.03 + k * 0.03), METAL)]),
  head: () => [blob(-0.002, 0, 0.032, 0.1, 0.078, 0.084, VINYL, 0.1), blob(0.03, 0, -0.045, 0.062, 0.056, 0.066, VINYL, 0.3), blob(0.093, 0, -0.018, 0.018, 0.013, 0.024, VINYL), blob(0.079, 0.033, 0.012, 0.012, 0.018, 0.009, DARK), blob(0.079, -0.033, 0.012, 0.012, 0.018, 0.009, DARK), ...target(-0.01, 0.08, 0.035, 0.032, 1), ...target(-0.01, -0.08, 0.035, 0.032, -1)],
  arm: () => [limb(0.11, 0.05, -0.115, 0.042, VINYL), joint(0, 0, -0.135, 0.034, 0.045)],
  hand: () => [limb(0.14, 0.042, -0.06, 0.03, VINYL), blob(0.005, 0, -0.13, 0.034, 0.022, 0.065, VINYL, 0.3), blob(0.035, 0, -0.1, 0.014, 0.014, 0.035, VINYL)],
  thigh: () => [limb(0.17, 0.083, -0.16, 0.062, VINYL), blob(0, 0, -0.215, 0.06, 0.055, 0.06, VINYL), joint(0, 0, -0.215, 0.036, 0.062), ...target(0, 0.0635, -0.215, 0.03, 1), ...target(0, -0.0635, -0.215, 0.03, -1)],
  shin: () => [limb(0.17, 0.053, 0.06, 0.056, VINYL), limb(0.06, 0.056, -0.18, 0.038, VINYL)],
  foot: () => [blob(0.0, 0, -0.008, 0.14, 0.046, 0.036, SHOE, 0.7), blob(-0.075, 0, 0.02, 0.055, 0.04, 0.05, SHOE, 0.4)],
};
const kindOf = (p: string) => p.replace(/[LR]$/, '');
/** Which limits say how a piece fared. */
const TELLS: Record<string, string> = { head: 'Head', neck: 'Neck', chest: 'Chest', sternum: 'Chest', thighL: 'Thighs', thighR: 'Thighs' };
const MOST = 32, BELT_POINTS = 9, WIDE = 0.024;

/** A side airbag, lying flat: a square cushion with seams across, 1 to every side. */
function cushion() {
  const g = new THREE.SphereGeometry(1, 56, 20), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y), s = r > 1e-6 ? r / (x ** 4 + y ** 4) ** 0.25 : 1, seam = Math.abs(Math.sin(x * s * Math.PI * 1.5));
    p.setXYZ(i, x * s, y * s, z * (0.8 + 0.2 * seam ** 0.6));
  }
  g.computeVertexNormals(); return g;
}
export class DummyView {
  readonly group = new THREE.Group();
  /** Colors the parts by how near they came to what the law allows. */
  marked = false;
  /** The first one is not to be seen from its own eyes. */
  headless = false;
  private kinds: { mesh: THREE.InstancedMesh; at: number[] }[];
  cramped: boolean[] = [];
  private belts: THREE.Mesh; private bags: THREE.InstancedMesh; private sides: THREE.InstancedMesh;
  private strip: Float32Array;

  constructor(order: number) {
    const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), names = [...new Set(PIECES.map(kindOf))];
    this.kinds = names.map(k => {
      const at = PIECES.flatMap((p, i) => (kindOf(p) === k ? [i] : [])), mesh = new THREE.InstancedMesh(mergeGeometries(SHAPES[k]()), skin, MOST * at.length);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1)); mesh.castShadow = mesh.receiveShadow = true; return { mesh, at };
    });
    this.strip = new Float32Array(MOST * 7 * 6 * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.strip, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.strip.length), 3));
    this.belts = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.8, side: THREE.DoubleSide }));
    this.bags = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.95 }), MOST);
    this.sides = new THREE.InstancedMesh(cushion(), this.bags.material, MOST * 3); this.sides.castShadow = true;
    for (const m of [...this.kinds.map(k => k.mesh), this.belts, this.bags, this.sides]) { m.frustumCulled = false; m.renderOrder = order; this.group.add(m); }
    this.group.visible = false;
  }
  /** What the physics says about all dummies, see dummies.ts. */
  set(d: Float32Array | undefined) {
    const n = Math.min(MOST, (d?.length ?? 0) / EACH); this.group.visible = n > 0; if (!d || !n) return;
    const m = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), size = new THREE.Vector3(), color = new THREE.Color();
    for (const { mesh, at: list } of this.kinds) {
      let k = 0;
      for (let i = 0; i < n; i++) for (const p of list) {
        const o = i * EACH + p * 7, hidden = this.headless && !i && (PIECES[p] === 'head' || PIECES[p] === 'neck');
        mesh.setMatrixAt(k, m.compose(at.fromArray(d, o), q.fromArray(d, o + 3), hidden ? size.setScalar(1e-5) : one)); mesh.setColorAt(k++, this.tint(color, d, i * EACH, PIECES[p]));
      }
      mesh.count = k; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true;
    }
    let bags = 0, v = 0;
    const put = (a: THREE.Vector3, w: THREE.Vector3, s: number) => { this.strip[v++] = a.x + w.x * s; this.strip[v++] = a.y + w.y * s; this.strip[v++] = a.z + w.z * s; };
    for (let i = 0; i < n; i++) {
      const o = i * EACH, chest = new THREE.Vector3().fromArray(d, o + 7).lerp(new THREE.Vector3().fromArray(d, o), 0.4), points = Array.from({ length: BELT_POINTS }, (_, k) => new THREE.Vector3().fromArray(d, o + BELTS + k * 3));
      for (const [from, to] of [[0, 5], [5, 9]]) {
        if (points[from].lengthSq() + points[from + 1].lengthSq() < 1e-9) continue;
        const across = points.slice(from, to).map((p, k, all) => new THREE.Vector3().copy(all[Math.min(k + 1, all.length - 1)]).sub(all[Math.max(k - 1, 0)]).cross(p.clone().sub(chest)).normalize());
        for (let k = from; k + 1 < to; k++) { const a = points[k], b = points[k + 1], p = across[k - from], r = across[k + 1 - from]; put(a, p, WIDE); put(b, r, WIDE); put(a, p, -WIDE); put(b, r, WIDE); put(b, r, -WIDE); put(a, p, -WIDE); }
      }
      let radius = d[o + BAG + 6]; const thick = d[o + BAG + 7]; if (radius < 0.02) continue;
      const out = new THREE.Vector3().fromArray(d, o + BAG + 3); at.fromArray(d, o + BAG).addScaledVector(out, thick / 2);
      const up = new THREE.Vector3(0, 0, 1).applyQuaternion(q.fromArray(d, o + 3));
      if (up.dot(out) < 0.2) { // the passenger's is drawn leaning like the windscreen above it, and a little smaller, so it stays behind the glass
        radius *= 0.91; at.addScaledVector(up, -0.03).addScaledVector(out, 0.02); out.addScaledVector(up, -0.5).normalize();
      }
      if (this.cramped[i]) { radius *= 0.74; at.addScaledVector(up, -0.09).addScaledVector(out, 0.05); }
      this.bags.setMatrixAt(bags++, m.compose(at, q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out), size.set(radius, radius, Math.max(0.01, thick / 2))));
    }
    let sides = 0; const ahead = new THREE.Vector3(), up = new THREE.Vector3(), inward = new THREE.Vector3();
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const o = i * EACH + SIDES + k * SIDE, thick = d[o + 11]; if (thick < 0.004) continue;
      inward.fromArray(d, o + 3); ahead.fromArray(d, o + 6); up.crossVectors(inward, ahead); at.fromArray(d, o).addScaledVector(inward, thick / 2);
      m.makeBasis(ahead.multiplyScalar(d[o + 9]), up.multiplyScalar(d[o + 10]), inward.multiplyScalar(thick / 2)).setPosition(at); this.sides.setMatrixAt(sides++, m);
    }
    this.sides.count = sides; this.sides.visible = sides > 0; this.sides.instanceMatrix.needsUpdate = true;
    this.bags.count = bags; this.bags.visible = bags > 0; this.bags.instanceMatrix.needsUpdate = true;
    const g = this.belts.geometry; g.setDrawRange(0, v / 3); this.belts.visible = v > 0; g.attributes.position.needsUpdate = true; if (v) g.computeVertexNormals();
  }
  private tint(c: THREE.Color, d: Float32Array, o: number, piece: string) {
    c.setRGB(1, 1, 1); const part = this.marked && TELLS[piece]; if (!part) return c;
    let worst = 0; for (const l of LIMITS) if (l.part === part) worst = Math.max(worst, valueOf(d, o, l) / Math.min(l.us ?? Infinity, l.un ?? Infinity));
    return worst > 1 ? c.setRGB(1.1, 0.12, 0.1) : worst > 0.8 ? c.setRGB(1.2, 0.5, 0.08) : c.setRGB(0.45, 1, 0.5);
  }
}
