// The picture of the water cannon: its barrel, the water in the air, spray and steam where it comes down, and the blue lamps. Like fireview.ts everything depends only on the moment
// and on the state from water.ts, never on the picture before: slow motion and the replay show the same, also backwards. In the physics' z-up space.
import * as THREE from 'three';
import { CANNON } from './garage/firetruck.ts';
import type { WaterState } from './water.ts';

const MOST = 520, SPRITES = 130, PIECES = 44, G = 9.81; // dots at once; drops around one jet, and pieces of the band that it is drawn as
const dice = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const paint = () => new THREE.MeshStandardMaterial({ color: '#b9bec2', metalness: 0.75, roughness: 0.35 });

export class WaterView {
  readonly group = new THREE.Group(); private barrels: THREE.Group[] = []; private bands: THREE.Mesh[] = []; private dots: THREE.Points; private n = 0; private place = new Float32Array(MOST * 3); private look = new Float32Array(MOST * 4); // size in m, how strong, 0 water, 1 steam, 2 a blue lamp
  /** How loud the water is, 0 to 1. */
  loud = 0;
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.place, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tall: { value: 800 } },
      vertexShader: 'attribute vec4 look; uniform float tall; varying vec4 l; void main() { l = look; vec4 p = modelViewMatrix * vec4(position, 1.); if (look.z > 1.5) p.xyz *= 1. - min(.3, .25 / length(p.xyz)); gl_Position = projectionMatrix * p; gl_PointSize = clamp(look.x * tall * .5 * projectionMatrix[1][1] / max(-p.z, .3), 1.5, 700.); }',
      fragmentShader: `varying vec4 l;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
        void main() {
          float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
          if (l.z > 1.5) { float a = l.y * pow(1. - r, 2.4); gl_FragColor = vec4(vec3(.1, .28, 1.) * a + vec3(a * a * a * .5), 0.); return; }
          float m = n(gl_PointCoord * 4. + l.w * 37.) * .6 + n(gl_PointCoord * 9. + l.w * 91.) * .4, a = l.y * (1. - smoothstep(.15, 1., r + (m - .5) * (l.z > .5 ? .7 : 1.1))); if (a < .004) discard;
          gl_FragColor = vec4(l.z > .5 ? vec3(.62 + .2 * m) : vec3(.5, .57, .62) + .4 * m, 1.);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }`,
    }));
    this.dots.frustumCulled = false; this.dots.renderOrder = 9; this.dots.visible = false; this.group.add(this.dots);
  }
  private dot(x: number, y: number, z: number, size: number, strong: number, what: number, own: number) { if (this.n >= MOST || strong < 0.01) return; const o = this.n++; this.place[o * 3] = x; this.place[o * 3 + 1] = y; this.place[o * 3 + 2] = z; this.look.set([size, strong, what, own], o * 4); }
  /** The solid stream: a band that always faces the eye. Its pattern travels with the water. */
  private band(k: number) {
    let b = this.bands[k]; if (b) return b; const g = new THREE.BufferGeometry(), n = (PIECES + 1) * 2, idx: number[] = []; for (let i = 0; i < PIECES; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('at', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx); // at: across (-1 to 1), when this water left, its age
    b = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec3 at; varying vec3 l; void main() { l = at; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 l;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
        void main() {
          float torn = smoothstep(.2, 1.8, l.z), m = n(vec2(l.x * 2.2 + 7., l.y * 22.)) * .55 + n(vec2(l.x * 5. - 3., l.y * 61.)) * .45;
          float a = (1. - smoothstep(.35, 1., abs(l.x) + (m - .5) * mix(.35, 1.5, torn))) * mix(.92, .5, torn) * (.75 + .5 * m); if (a < .004) discard;
          gl_FragColor = vec4(mix(vec3(.47, .56, .62), vec3(.93, .96, .98), .25 + .75 * m), 1.);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }`,
    })); b.frustumCulled = false; b.renderOrder = 9; this.group.add(b); return this.bands[k] = b;
  }
  /** A barrel on two arms, pointing along x. */
  private barrel(k: number) {
    let b = this.barrels[k]; if (b) return b; b = new THREE.Group(); b.matrixAutoUpdate = false; const m = paint(), dark = new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.6 }), L = CANNON.long;
    const tube = (r0: number, r1: number, long: number, at: number, mat: THREE.Material) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, long, 14).rotateZ(-Math.PI / 2).translate(at + long / 2, 0, 0), mat); g.castShadow = true; b.add(g); };
    tube(0.085, 0.075, 0.24, -0.16, m); tube(0.06, 0.05, L * 0.62, 0.06, m); tube(0.062, 0.045, L * 0.26, L * 0.66, dark); for (const y of [-0.105, 0.105]) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.2).translate(0, y, -0.06), dark); a.castShadow = true; b.add(a); }
    this.group.add(b); return this.barrels[k] = b;
  }

  /** `trucks`: for each player's fire truck its state, how long ago that was measured in the cannon's own time, where the foot of the cannon is, which way the truck points up, and its blue lamps (left or right, x, y, z). `floor`: height of the ground. */
  update(trucks: { state: WaterState; now: number; foot: THREE.Vector3; up: THREE.Vector3; lamps: number[][] }[], floor: (x: number, y: number, z: number) => number, eye: number[], tall: number, few: boolean) {
    this.n = 0; this.loud = 0; this.barrels.forEach((b, i) => { b.visible = i < trucks.length; }); for (const b of this.bands) b.visible = false;
    trucks.forEach(({ state: s, now: t, foot, up, lamps }, k) => {
      const c = Math.cos(s.up), dir = new THREE.Vector3(Math.cos(s.way) * c, Math.sin(s.way) * c, Math.sin(s.up)), side = up.clone().cross(dir).normalize(), over = dir.clone().cross(side), b = this.barrel(k); b.matrix.makeBasis(dir, side, over).setPosition(foot); b.matrixWorldNeedsUpdate = true;
      const tip = foot.clone().addScaledVector(dir, CANNON.long * 0.92), far = Math.hypot(tip.x - eye[0], tip.y - eye[1], tip.z - eye[2]);
      if (s.lights) for (const [w, x, y, z] of lamps) { const beat = (t * 1.9 + (w ? 0.5 : 0)) % 1, on = beat < 0.09 || (beat > 0.16 && beat < 0.25); if (on) { this.dot(x, y, z, 0.55, 1, 2, 0); this.dot(x, y, z, 2.6, 0.32, 2, 0); } }
      // Every drop left at a time of its own: those that left while the cannon was open are still on their way.
      const opened = s.on, closed = s.off > s.on ? s.off : Infinity; if (opened < 0 || t < opened) return; const many = few ? SPRITES * 0.55 : SPRITES, life = Math.max(0.12, s.flies), gap = life / many, first = Math.floor(t / gap), young = Math.max(0, t - closed), old = Math.min(life, t - opened); let flying = 0;
      if (old > young) {
        const b = this.band(k), p = b.geometry.attributes.position as THREE.BufferAttribute, w = b.geometry.attributes.at as THREE.BufferAttribute, to = new THREE.Vector3(), way = new THREE.Vector3(), across = new THREE.Vector3(); b.visible = true;
        for (let i = 0; i <= PIECES; i++) {
          const age = young + (old - young) * i / PIECES, wide = 0.03 + 0.1 * age + 0.13 * age * age; to.copy(tip).addScaledVector(dir, s.v * age); to.z -= G / 2 * age * age; way.copy(dir).multiplyScalar(s.v); way.z -= G * age;
          across.set(eye[0] - to.x, eye[1] - to.y, eye[2] - to.z).cross(way).normalize().multiplyScalar(Math.max(wide, to.distanceTo(new THREE.Vector3(...eye as [number, number, number])) * 0.0012));
          for (const q of [0, 1]) { const o = i * 2 + q, f = q ? 1 : -1; p.setXYZ(o, to.x + across.x * f, to.y + across.y * f, to.z + across.z * f); w.setXYZ(o, f, (t - age) % 256, age); }
        }
        p.needsUpdate = w.needsUpdate = true;
      }
      for (let i = 0; i < many; i++) {
        const born = (first - i) * gap, age = t - born, own = first - i; if (born < opened || born > closed || age > life) continue; flying++; const u = age / 1.6, wide = 0.03 + 0.42 * u * u + 0.1 * u, r = (q: number) => dice(own, q) - 0.5;
        this.dot(tip.x + dir.x * s.v * age + r(1) * wide * 2, tip.y + dir.y * s.v * age + r(2) * wide * 2, tip.z + dir.z * s.v * age - G / 2 * age * age * (1 + 0.12 * r(3)) + r(4) * wide * 2, 0.05 + 0.55 * Math.min(1.5, age) * (0.4 + r(5) + 0.5), 0.3, 0, r(6) + 0.5);
      }
      const strong = Math.max(0, Math.min(1, (Math.min(t, closed + s.flies) - opened - s.flies) * 4)), left = closed + s.flies - t; if (flying && t < closed) this.loud = Math.max(this.loud, 1 / (1 + (far / 16) ** 2));
      if (strong > 0 && left > -2.5) {
        const [x, y, z] = s.lands, g = Math.min(z, floor(x, y, z + 0.5) + (z > floor(x, y, z + 0.5) + 0.6 ? z : 0)), n = few ? 26 : 60, on = left > 0;
        if (on) { this.loud = Math.max(this.loud, 0.8 / (1 + (Math.hypot(x - eye[0], y - eye[1], z - eye[2]) / 14) ** 2)); for (let i = 0; i < n; i++) { const beat = 0.5 + 0.5 * dice(i, 1), q = t / beat + dice(i, 2), round = Math.floor(q), w = (q - round) * beat, r = (j: number) => dice(i + round * 7.3, j), a = r(3) * 6.283, v = 0.8 + 3.4 * r(4); this.dot(x + Math.cos(a) * v * w, y + Math.sin(a) * v * w, Math.max(z, g) + 0.1 + (1.2 + 2.6 * r(5)) * w - G / 2 * w * w, 0.25 + 0.9 * w, 0.4 * (1 - w / beat), 0, r(6)); } }
        if (s.hot) for (let i = 0; i < (few ? 8 : 15); i++) { const all = 2.4, q = t / all + i / 15, round = Math.floor(q), w = (q - round) * all, r = (j: number) => dice(i + round * 5.1, j); this.dot(x + (r(1) - 0.5) * 2 + 0.5 * w, y + (r(2) - 0.5) * 2 + 0.3 * w, z + 0.4 + 2.4 * w, 1 + 1.6 * w, 0.34 * Math.min(1, w * 3) * (1 - w / all), 1, r(3)); }
      }
    });
    const g = this.dots.geometry; this.dots.visible = this.n > 0; g.setDrawRange(0, this.n); for (const k of ['position', 'look']) { const a = g.attributes[k] as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); if (this.n) a.needsUpdate = true; }
    (this.dots.material as THREE.ShaderMaterial).uniforms.tall.value = tall;
  }
}
