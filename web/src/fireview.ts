// Flames, smoke and scorched ground. Like gunfire.ts everything depends only on the moment and on the list from fire.ts, never on the picture before: slow motion
// and the replay show the same, also backwards. In the physics' z-up space.
import * as THREE from 'three';
import { BODY, POOL } from './fire.ts';
import { scorched } from './gunfire.ts';

const MOST = 1100, MARKS = 160, FAR = 700;   // sprites and burnt places at once; m from which nothing is drawn
const dice = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
/** A burning car: places on its body, the nearest to the tank first, its middle and how it moves. */
export interface Burning { spots: number[][]; middle: number[]; v: number[] }
interface Mark { x: number; y: number; z: number; r: number; from: number; full: number }

export class FireView {
  readonly group = new THREE.Group(); private dots: THREE.Points; private n = 0; private marks: THREE.InstancedMesh; private burnt = new Map<string, Mark>(); private dirty = false; private base = 0; private last = 0;
  private place = new Float32Array(MOST * 3); private look = new Float32Array(MOST * 4); // look: size in m, how strong, a number of its own, and what it is: 0 a flame, 1 smoke, 2 glow
  /** How close and how strong the fires are, for the sound: 0 to 1. */
  loud = 0;
  constructor(order: number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.place, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tall: { value: 800 }, now: { value: 0 } },
      vertexShader: 'attribute vec4 look; uniform float tall; varying vec4 l; void main() { l = look; vec4 p = modelViewMatrix * vec4(position, 1.); if (look.w < .5) p.xyz *= 1. - min(.4, .45 / length(p.xyz)); gl_Position = projectionMatrix * p; l.y *= smoothstep(.3, 1.6, -p.z); gl_PointSize = min(look.x * tall * .5 * projectionMatrix[1][1] / max(-p.z, .3), 1000.); }',
      // A tongue of fire: wide and bright at the bottom, torn by noise that runs upwards. Smoke: the same noise, slow and dark.
      fragmentShader: `uniform float now; varying vec4 l;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
        void main() {
          vec2 q = vec2(gl_PointCoord.x * 2. - 1., 1. - gl_PointCoord.y); float t = mod(now, 512.), s = l.z * 37.;
          if (l.w > 1.5) { float r = length(gl_PointCoord - .5) * 2., a = l.y * pow(max(0., 1. - r), 2.); if (a < .004) discard; gl_FragColor = vec4(vec3(1., .4, .08) * a, 0.); return; }
          if (l.w > .5) {
            float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float m = n(gl_PointCoord * 3. + s) * .62 + n(gl_PointCoord * 7. + s + t * .12) * .38, a = l.y * (1. - smoothstep(.2, 1., r + (m - .5) * .8)); if (a < .004) discard;
            gl_FragColor = vec4(vec3(.012 + .05 * m * m), 1.); 
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb * a, a); return;
          }
          float w = n(vec2(q.x * 1.6 + s, q.y * 1.5 - t * 2.4 + s)), f = n(vec2(q.x * 3.9 - s, q.y * 3.4 - t * 4.6)), g = n(vec2(q.x * 8.5 + s, q.y * 7. - t * 7.5)), m = w * .5 + f * .33 + g * .17; q.x += (w - .5) * .9 * q.y;
          float body = 1.02 - q.y * 1.12 - abs(q.x) * mix(1.05, 1.9, q.y) + (m - .5) * 1.9 * (.35 + q.y); body = smoothstep(.05, .62, body) * smoothstep(0., .3, q.y - .1 * abs(q.x)) * (1. - smoothstep(.72, 1., abs(q.x)));
          float heat = body * (1.12 - q.y * .72) * (.62 + .7 * m), a = body * l.y; if (a < .006) discard;
          vec3 c = mix(vec3(.75, .1, .01), vec3(1., .3, .02), smoothstep(.1, .45, heat)); c = mix(c, vec3(1., .62, .13), smoothstep(.45, .95, heat));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * .7);
        }`,
    }));
    this.dots.frustumCulled = false; this.dots.renderOrder = 8;
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: scorched(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -14 }), MARKS); this.marks.count = 0; this.marks.frustumCulled = false; this.marks.renderOrder = order;
    this.group.add(this.dots, this.marks);
  }
  clear() { this.burnt.clear(); this.marks.count = 0; this.dots.geometry.setDrawRange(0, 0); this.dots.visible = false; this.base = this.last = 0; this.loud = 0; }
  /** The same place once more: what is scorched stays. */
  again() { this.base += this.last + 1; this.last = 0; }

  private dot(x: number, y: number, z: number, size: number, strong: number, own: number, what: number) { if (this.n >= MOST || strong < 0.01) return; const o = this.n++; this.place[o * 3] = x; this.place[o * 3 + 1] = y; this.place[o * 3 + 2] = z; this.look.set([size, strong, own, what], o * 4); }
  /** Flames that stay where they are, each for less than a second. */
  private tongue(x: number, y: number, z: number, size: number, strong: number, t: number, key: number) {
    const beat = 0.55 + 0.45 * dice(key, 1), k = t / beat + dice(key, 2), round = Math.floor(k), u = k - round, r = (i: number) => dice(key + round * 13.7, i), wide = size * (0.7 + 0.6 * r(3)) * (0.75 + 0.4 * u);
    this.dot(x + (r(4) - 0.5) * size * 0.5, y + (r(5) - 0.5) * size * 0.5, z + wide * 0.36 + u * 0.3 * size, wide, strong * Math.min(1, u * 4) * (1 - u) ** 0.8, r(6), 0);
  }
  /** A column of smoke, drawn from the oldest to the newest. */
  private smoke(x: number, y: number, z: number, v: number[], strong: number, t: number, key: number, big: number, gap: number, life: number) {
    const first = Math.floor(t / gap);
    for (let i = Math.floor(life / gap); i >= 0; i--) {
      const born = (first - i) * gap, age = t - born; if (age < 0 || age > life) continue; const r = (k: number) => dice(key + first - i, k), u = age / life, slow = age - (1 - Math.exp(-1.4 * age)) / 1.4, size = big * (0.35 + 1.5 * u) * (0.8 + 0.4 * r(1));
      this.dot(x - v[0] * slow + (r(2) - 0.5) * big * 0.5 + 0.55 * age, y - v[1] * slow + (r(3) - 0.5) * big * 0.5 + 0.3 * age, z + 0.4 + 2.1 * age * (0.8 + 0.4 * r(4)), size, strong * Math.min(1, age * 2.2) * (1 - u) ** 1.2, r(5), 1);
    }
  }

  /** `list` from fire.ts. `of`: where the car of that number is, if it is drawn. `few`: on slow devices. `eye`: from where one looks. */
  update(list: Float32Array | undefined, t: number, of: (car: number) => Burning | undefined, ground: (x: number, y: number, z: number) => number, eye: number[], tall: number, few: boolean) {
    this.n = 0; this.loud = 0; this.last = Math.max(this.last, t); const now = this.base + t, cars = list?.[0] ?? 0;
    if (list) {
      const flames: (() => void)[] = []; // after all the smoke, or it would hide them
      for (let i = 0, o = 1; i < cars; i++, o += BODY) {
        const [car, strong, char, lit, smoulders] = list.subarray(o, o + BODY), b = of(car); if (!b) continue; const [x, y, z] = b.middle, far = Math.hypot(x - eye[0], y - eye[1]); if (far > FAR) continue;
        if (smoulders) this.smoke(x, y, z + 0.2, b.v, 0.22, t, car * 97, 0.7, 0.12, 2.2); else if (strong > 0) this.smoke(x, y, z + 0.7 + strong * 0.6, b.v, 0.2 + 0.6 * strong, t, car * 97, 0.8 + 1.9 * strong, few ? 0.2 : 0.12, 5.6); else if (char > 0.9) this.smoke(x, y, z + 0.5, b.v, 0.16, t, car * 97, 0.8, 0.22, 3.4);
        if (strong <= 0) continue; this.loud = Math.max(this.loud, strong / (1 + (Math.hypot(far, eye[2] - z) / 9) ** 2)); if (Math.hypot(b.v[0], b.v[1]) < 0.8) this.scorch(`c${car}`, x, y, z, 2.6 * Math.min(1, strong + 0.2), now - lit, ground);
        flames.push(() => {
          const share = Math.min(1, 0.16 + strong * 0.25 + char * 1.15), many = Math.ceil(b.spots.length * share); this.dot(x, y, z + 0.5, 5 + 4 * strong, 0.16 * strong * (0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 7.1)), 0, 2);
          for (let k = 0; k < many; k++) { const [px, py, pz] = b.spots[k], mine = Math.min(1, strong * 1.25 * Math.min(1, (b.spots.length * share - k) * 0.6 + 0.25)); for (let q = 0; q < (few ? 2 : 3); q++) this.tongue(px, py, pz - 0.15, (0.6 + 0.8 * strong) * (0.7 + 0.8 * dice(k, q + 9)), 0.85 * mine, t, car * 31 + k * 5.3 + q * 77); }
        });
      }
      for (let o = 1 + cars * BODY; o + POOL <= list.length; o += POOL) {
        const [id, x, y, z, r, strong, age] = list.subarray(o, o + POOL), far = Math.hypot(x - eye[0], y - eye[1]); if (far > FAR) continue; const g = ground(x, y, z), many = Math.min(few ? 8 : 16, Math.ceil(1.4 + r * r * 6));
        this.loud = Math.max(this.loud, Math.min(1, 0.25 + r * 0.4) * strong / (1 + (Math.hypot(far, eye[2] - z) / 7) ** 2)); this.scorch(`p${id}`, x, y, z, r * 1.25 + 0.12, now - age, ground); if (r > 0.45 && !few) this.smoke(x, y, g + 0.5, [0, 0], 0.16 * strong, t, id * 41, 0.4 + r * 0.6, 0.3, 2.6);
        flames.push(() => { for (let k = 0; k < many; k++) { const a = k * 2.4 + id, d = r * Math.sqrt((k + 0.4) / many) * 0.95; this.tongue(x + Math.cos(a) * d, y + Math.sin(a) * d, g - 0.03, (0.34 + Math.min(0.62, r * 0.5)) * (1.25 - 0.5 * d / Math.max(r, 0.01)), 0.95 * strong, t, id * 17.7 + k * 3.1); } });
      }
      for (const f of flames) f();
    }
    const g = this.dots.geometry; this.dots.visible = this.n > 0; g.setDrawRange(0, this.n); for (const k of ['position', 'look']) { const a = g.attributes[k] as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); if (this.n) a.needsUpdate = true; }
    const u = (this.dots.material as THREE.ShaderMaterial).uniforms; u.tall.value = tall; u.now.value = now; this.draw(now);
  }
  private scorch(key: string, x: number, y: number, z: number, r: number, from: number, ground: (x: number, y: number, z: number) => number) {
    const id = `${key}@${from.toFixed(0)}`, m = this.burnt.get(id); if (m) { if (r > m.r) { m.r = r; this.dirty = true; } return; }
    for (const [k, q] of this.burnt) if (k.startsWith(key + '@') && Math.abs(q.from - from) < 1.5) { if (r > q.r + 0.02) { q.r = r; this.dirty = true; } return; }
    if (this.burnt.size >= MARKS) this.burnt.delete(this.burnt.keys().next().value!); this.burnt.set(id, { x, y, z: ground(x, y, z) + 0.02, r, from, full: 6 }); this.dirty = true;
  }
  private shown = -1;
  private draw(now: number) {
    const list = [...this.burnt.values()].filter(m => m.from <= now); if (!this.dirty && list.length === this.shown) return; this.dirty = false; this.shown = list.length; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1), p = new THREE.Vector3(), s = new THREE.Vector3();
    list.forEach((k, i) => { const wide = k.r * 2.7; this.marks.setMatrixAt(i, m.compose(p.set(k.x, k.y, k.z), q.setFromAxisAngle(up, dice(k.x, k.y) * 6), s.set(wide, wide, 1))); }); this.marks.count = list.length; this.marks.visible = list.length > 0; this.marks.instanceMatrix.needsUpdate = true;
  }
}
