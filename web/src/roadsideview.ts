// Draws the signs, arrow boards and guardrails beside the park's roads: only those near the camera, and those that were hit where they are now. In the physics' z-up space.
import * as THREE from 'three';
import type { PieceDef } from './breakable.ts';
import type { Land } from './land.ts';
import { roadside, type SignKind } from './roadside.ts';
import { PLAIN, shapeOf } from './cityshapes.ts';
import { plain } from './venueview.ts';

const FAR = 520, AGAIN = 25; // m: what is drawn, and how far the camera goes before that is looked at again
const PX = 256;

/** The front of a sign. Black on white in a red triangle, or a white arrow head on red. */
function face(kind: SignKind): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = PX; const g = c.getContext('2d')!;
  if (kind === 'bus') { // a white bus on blue
    g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, PX, PX); g.fillStyle = '#1d4f9e'; g.fillRect(12, 12, PX - 24, PX - 24); g.fillStyle = '#f4f2ec'; g.beginPath(); g.roundRect(40, 74, 176, 100, 14); g.fill();
    g.fillStyle = '#1d4f9e'; for (let k = 0; k < 4; k++) g.fillRect(52 + k * 40, 88, 32, 34); g.fillStyle = '#f4f2ec'; for (const x of [84, 172]) { g.beginPath(); g.arc(x, 178, 19, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = '#1d4f9e'; g.stroke(); }
  } else if (kind.startsWith('arrow')) {
    g.fillStyle = '#c4161c'; g.fillRect(0, 0, PX, PX); g.fillStyle = '#f4f2ec'; if (kind === 'arrowRight') { g.translate(PX, 0); g.scale(-1, 1); }
    g.beginPath(); for (const [x, y] of [[150, 14], [226, 14], [122, 128], [226, 242], [150, 242], [38, 128]]) g.lineTo(x, y); g.fill();
  } else {
    const tri = (d: number, color: string) => { g.fillStyle = color; g.beginPath(); g.moveTo(128, 18 + 2 * d); g.lineTo(256 - 1.73 * d, 240 - d); g.lineTo(1.73 * d, 240 - d); g.closePath(); g.fill(); };
    g.fillStyle = '#c4161c'; g.fillRect(0, 0, PX, PX); tri(3, '#c4161c'); tri(25, '#f4f2ec');
    if (kind.endsWith('Right') || kind === 'right') { g.translate(PX, 0); g.scale(-1, 1); }
    g.fillStyle = g.strokeStyle = '#131415'; g.lineWidth = 17; g.lineJoin = 'round';
    if (kind === 'crest') { g.beginPath(); g.moveTo(62, 206); g.lineTo(78, 206); g.bezierCurveTo(104, 206, 104, 146, 128, 146); g.bezierCurveTo(152, 146, 152, 206, 178, 206); g.lineTo(194, 206); g.closePath(); g.fill(); }
    else if (kind.startsWith('twist')) { g.beginPath(); g.moveTo(138, 208); g.lineTo(138, 190); g.bezierCurveTo(138, 168, 108, 172, 108, 150); g.bezierCurveTo(108, 134, 128, 138, 128, 120); g.stroke(); g.beginPath(); g.moveTo(128, 88); g.lineTo(150, 124); g.lineTo(106, 124); g.fill(); }
    else { g.beginPath(); g.moveTo(150, 208); g.lineTo(150, 168); g.bezierCurveTo(150, 146, 138, 140, 122, 140); g.stroke(); g.beginPath(); g.moveTo(88, 140); g.lineTo(126, 116); g.lineTo(126, 164); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** A plate two units wide that looks along x, its picture upright; a triangle for a warning. */
function plate(board: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), at = board ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, -0.875], [1, -0.875], [0, 0.86]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([y, z]) => [1, y, z]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(at.flatMap(() => [1, 0, 0]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flatMap(([y, z]) => [(y + 1) / 2, (z + 1) / 2]), 2));
  g.setIndex(board ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]); return g;
}

/** What a liter costs: on both sides of the tall sign in front of a gas station. */
function prices(): THREE.BufferGeometry[] { return [1, -1].map(k => { const g = new THREE.PlaneGeometry(1.76, 3.4).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))).translate(0.146, 0, 0.72); return k > 0 ? g : g.rotateZ(Math.PI); }); }
function pricePaint() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d')!, text = (t: string, x: number, y: number, size: number, color: string, wide: number) => { g.fillStyle = color; g.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`; g.fillText(t, x, y, wide); }; g.fillStyle = '#17191a'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#b3261f'; g.fillRect(0, 0, 256, 120); g.textBaseline = 'middle'; g.textAlign = 'center'; text('FUEL', 128, 66, 92, '#f1efe9', 230);
  for (const [i, [n, p]] of ([['Diesel', '1.69'], ['Super', '1.82'], ['Premium', '1.95']] as const).entries()) { g.textAlign = 'left'; text(n, 14, 186 + i * 128, 44, '#d9d7cf', 110); g.textAlign = 'right'; text(p, 244, 188 + i * 128, 72, '#f0c23a', 122); } const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.2 });
}

interface Look { meshes: THREE.InstancedMesh[]; scale: (d: PieceDef) => [number, number, number] }
export class RoadsideView {
  readonly group = new THREE.Group();
  private price?: THREE.Material; private looks: Look[] = []; private pieces: { def: PieceDef; look: number }[] = []; private things: { x: number; y: number; from: number; to: number }[] = [];
  private from = [Infinity, Infinity]; private drawn?: Float32Array; private pushed = new Map<number, THREE.Matrix4>();

  constructor(land: Land, order: number, shapes: { rail: THREE.BufferGeometry; post: THREE.BufferGeometry }) {
    const { fixtures } = roadside(land), steel = new THREE.MeshStandardMaterial({ color: '#a9b0b4', roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }), back = new THREE.MeshStandardMaterial({ color: '#8b9195', roughness: 0.6, metalness: 0.4, side: THREE.BackSide }), kinds = new Map<string, number>(), paint = new THREE.MeshLambertMaterial({ vertexColors: true }), lookOf = (d: PieceDef) => (d as PieceDef & { look: string }).look;
    const kind = (name: string, count: () => number, make: () => Look['meshes'][number][] | [THREE.BufferGeometry, THREE.Material][], scale: Look['scale']) => {
      let k = kinds.get(name); if (k !== undefined) return k;
      const meshes = (make() as [THREE.BufferGeometry, THREE.Material][]).map(([g, m]) => { const o = new THREE.InstancedMesh(g, m, count()); o.count = 0; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.renderOrder = order; this.group.add(o); return o; });
      kinds.set(name, k = this.looks.push({ meshes, scale }) - 1); return k;
    };
    for (const f of fixtures) {
      const from = this.pieces.length, mid = f.pieces[f.pieces.length >> (f.sign ? 1 : 2)].at;
      f.pieces.forEach((def, i) => {
        const same = (test: (d: PieceDef) => boolean) => () => fixtures.reduce((n, o) => n + o.pieces.filter(test).length, 0);
        const own = f.thing && lookOf(def), simple = own && PLAIN[own], many = () => fixtures.reduce((n, o) => n + (o.thing ? o.pieces.filter(d => lookOf(d) === own).length : 0), 0);
        const look = simple ? kind(own, many, () => [[simple[0] === 'tube' ? new THREE.CylinderGeometry(1, 1, 2, 8).rotateX(Math.PI / 2) : new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial({ color: simple[1] })]], d => [d.half[0], simple[0] === 'tube' ? d.half[0] : d.half[1], d.half[2]])
          : own ? kind(own, many, () => [[plain(shapeOf(own, def.half)), paint], ...(own === 'pricesign' ? prices().map((g, k): [THREE.BufferGeometry, THREE.Material] => [g, k ? this.price! : this.price = pricePaint()]) : [])], () => [1, 1, 1])
          : def.shape === 'rail' ? kind('rail', same(d => d.shape === 'rail'), () => [[shapes.rail, steel]], d => [1, d.half[1], 1])
          : def.shape === 'post' ? kind('post', same(d => d.shape === 'post'), () => [[shapes.post, steel]], d => [1, 1, d.half[2]])
          : i === 0 ? kind('pole', same(d => !!d.round), () => [[new THREE.CylinderGeometry(1, 1, 2, 8).rotateX(Math.PI / 2), steel]], d => [d.half[0], d.half[0], d.half[2]])
          : kind(f.sign!.kind, () => fixtures.filter(o => o.sign?.kind === f.sign!.kind).length, () => {
            const map = face(f.sign!.kind), board = f.sign!.kind.startsWith('arrow') || f.sign!.kind === 'bus', front = new THREE.MeshStandardMaterial({ map, roughness: 0.55, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12, side: board ? THREE.DoubleSide : THREE.FrontSide }); // an arrow board points the same way for those who come from behind it
            return board ? [[plate(true), front]] : [[plate(false), front], [plate(false), back]];
          }, d => [d.half[0], d.half[1], d.half[2]]);
        this.pieces.push({ def, look });
      });
      this.things.push({ x: mid[0], y: mid[1], from, to: this.pieces.length });
    }
  }

  /** `stirred`: what has been hit, as `Sim.stirred` gives it; between `was` and that if `u` is below 1. */
  update(x: number, y: number, stirred: Float32Array | undefined, was: Float32Array | undefined, u: number) {
    const moving = !!stirred && !!was && u < 1 && stirred !== was && stirred.length === was.length;
    if (stirred === this.drawn && !moving && Math.hypot(x - this.from[0], y - this.from[1]) < AGAIN) return;
    this.drawn = moving ? undefined : stirred; this.from = [x, y];
    const at = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), size = new THREE.Vector3(); this.pushed.clear();
    if (stirred) for (let o = 0; o < stirred.length; o += 8) {
      const p = this.pieces[stirred[o]]; if (!p) continue;
      at.fromArray(stirred, o + 1); q.fromArray(stirred, o + 4);
      if (moving && was![o] === stirred[o]) { at.lerp(size.fromArray(was!, o + 1), 1 - u); q.slerp(q2.fromArray(was!, o + 4), 1 - u); }
      this.pushed.set(stirred[o], new THREE.Matrix4().compose(at, q, size.set(...this.looks[p.look].scale(p.def))));
    }
    const count = this.looks.map(() => 0), m = new THREE.Matrix4();
    for (const t of this.things) {
      if (Math.hypot(t.x - x, t.y - y) > FAR) continue;
      for (let i = t.from; i < t.to; i++) {
        const { def, look } = this.pieces[i], l = this.looks[look], moved = this.pushed.get(i);
        if (!moved) { q.setFromEuler(new THREE.Euler(def.tilt ?? 0, 0, def.yaw, 'ZYX')); m.compose(at.fromArray(def.at), q, size.set(...l.scale(def))); }
        for (const o of l.meshes) o.setMatrixAt(count[look], moved ?? m);
        count[look]++;
      }
    }
    this.looks.forEach((l, k) => { for (const o of l.meshes) { o.count = count[k]; o.visible = count[k] > 0; o.instanceMatrix.needsUpdate = true; } });
  }
}
