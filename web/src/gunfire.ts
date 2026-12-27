// Shells in the air and what they do: flash, smoke, fire, sparks, earth and scorched ground. Everything here depends only on the time and
// on the list of what happened, never on the picture before: so slow motion and the replay show the same, also backwards.
import * as THREE from 'three';
import { DID, type Flying, type Shot } from './shells.ts';
import { frontAt, WENT, type Hole, type HoleLog } from './holes.ts';

const MOST = 1400, BURNS = 45, MARKS = 40; // soft dots at once, s a wreck burns, scorched places
const FIRE = [1, 0.42, 0.07], HOT = [1, 0.8, 0.45], SMOKE = [0.62, 0.61, 0.58], DARK = [0.1, 0.095, 0.09], EARTH = [0.3, 0.23, 0.155], DUST = [0.55, 0.49, 0.39];
/** A number from 0 to 1 that belongs to these two: the same every time. */
const dice = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

export class Gunfire {
  readonly group = new THREE.Group();
  private dots: THREE.Points; private place = new Float32Array(MOST * 3); private look = new Float32Array(MOST * 4); private tone = new Float32Array(MOST * 4); private n = 0;
  private marks: THREE.InstancedMesh; private shown = '';
  private streaks: THREE.InstancedMesh; private shells: THREE.InstancedMesh; private darts: THREE.InstancedMesh;
  readonly aim: THREE.Sprite; private fronts: THREE.Mesh[];

  constructor(order: number) {
    const g = new THREE.BufferGeometry(), list = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', list(this.place, 3)); g.setAttribute('look', list(this.look, 4)); g.setAttribute('tone', list(this.tone, 4)); g.setDrawRange(0, 0);
    // look: size in m, how thick, turned by. tone: colour, and how much it glows: smoke covers what is behind it, fire adds to it.
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tall: { value: 800 }, puff: { value: puff() } },
      vertexShader: 'attribute vec4 look; attribute vec4 tone; uniform float tall; varying vec4 vTone; varying vec3 vLook; void main() { vTone = tone; vLook = look.yzw; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; vLook.x *= smoothstep(.4, 2.5, -p.z); gl_PointSize = min(look.x * tall * .5 * projectionMatrix[1][1] / max(-p.z, .3), 900.); }',
      fragmentShader: 'uniform sampler2D puff; varying vec4 vTone; varying vec3 vLook; void main() { vec2 q = gl_PointCoord - .5; float r = length(q) * 2., c = cos(vLook.y), s = sin(vLook.y); float a = vLook.x * (vLook.z > .5 ? pow(max(0., 1. - r), 1.5) : texture2D(puff, mat2(c, s, -s, c) * q + .5).r); if (a < .004) discard; gl_FragColor = vec4(vTone.rgb, 1.);\n#include <colorspace_fragment>\ngl_FragColor = vec4(gl_FragColor.rgb * a, a * (1. - vTone.a)); }',
    }));
    this.dots.frustumCulled = false; this.dots.renderOrder = 8;
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: scorched(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10 }), MARKS); this.marks.count = 0; this.marks.frustumCulled = false; this.marks.renderOrder = order;
    this.streaks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.075, 1, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: '#ff9a3c', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 8);
    const steel = new THREE.MeshLambertMaterial({ color: '#8a8068' }), lathe = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([r, z]) => new THREE.Vector2(r, z)), 14).rotateX(Math.PI / 2);
    this.shells = new THREE.InstancedMesh(lathe([[0.001, -0.28], [0.05, -0.28], [0.06, -0.2], [0.06, 0.06], [0.045, 0.2], [0.018, 0.31], [0.001, 0.32]]), steel, 8);
    this.darts = new THREE.InstancedMesh(lathe([[0.001, -0.34], [0.05, -0.34], [0.045, -0.26], [0.014, -0.22], [0.014, 0.28], [0.001, 0.36]]), steel, 8);
    for (const m of [this.streaks, this.shells, this.darts]) { m.count = 0; m.frustumCulled = false; } this.streaks.renderOrder = 9;
    this.aim = new THREE.Sprite(new THREE.SpriteMaterial({ map: ring(), sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, fog: false })); this.aim.scale.setScalar(0.034); this.aim.renderOrder = 20; this.aim.visible = false;
    // The front of the pressure: air pressed together bends the light, which shows as a thin shell. Gone in a twentieth of a second, so it is mostly seen in slow motion.
    this.fronts = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { strong: { value: 0 } },
      vertexShader: 'varying float vEdge; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); vEdge = 1. - abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float strong; varying float vEdge; void main() { gl_FragColor = vec4(.97, .98, 1., strong * (.05 + .75 * pow(vEdge, 5.))); }' })));
    for (const m of this.fronts) { m.visible = false; m.frustumCulled = false; m.renderOrder = 7; this.group.add(m); }
    this.group.add(this.dots, this.marks, this.streaks, this.shells, this.darts, this.aim);
  }

  private dot(p: number[], size: number, thick: number, tone: number[], glow = 0, turn = 0, round = 0) {
    if (this.n >= MOST || thick < 0.005) return;
    const o = this.n++; this.place.set(p, o * 3); this.look.set([size, thick, turn, round], o * 4); this.tone.set([tone[0], tone[1], tone[2], glow], o * 4);
  }
  /** Dots that fly off from `at` and are slowed by the air: `n` of them for `life` s. `v`: speed along `way`, and at random to all sides. */
  private cloud(s: Shot, age: number, key: number, n: number, life: number, at: number[], way: number[], v: [number, number], rise: number, size: [number, number], thick: number, tone: number[], more: { slow?: number; glow?: number; fall?: number; round?: number; later?: number } = {}) {
    if (age > life) return;
    const { slow = 3, glow = 0, fall = 0, round = 0 } = more;
    for (let i = 0; i < n; i++) {
      const r = (k: number) => dice(s.id * 7.3 + key * 31 + i, k), mine = life * (0.55 + 0.45 * r(1)), t = age / mine; if (t >= 1) continue;
      const gone = (1 - Math.exp(-slow * age)) / slow, fast = 0.25 + 0.75 * r(2), a = r(3) * 2 * Math.PI, z = r(4) * 2 - 1, flat = Math.sqrt(1 - z * z), side = [flat * Math.cos(a), flat * Math.sin(a), z];
      const p = at.map((q, k) => q + (way[k] * v[0] * fast + side[k] * v[1] * (0.4 + 0.6 * r(5))) * gone); p[2] += rise * age * (0.6 + 0.8 * r(6)) - fall * age * age / 2;
      if (fall && p[2] < at[2] - 0.6) continue;
      const grow = 1 - (1 - t) ** 2; this.dot(p, (size[0] + (size[1] - size[0]) * grow) * (0.75 + 0.5 * r(7)), thick * Math.min(1, t * 14 + 0.25) * (1 - t) ** 1.4, tone.map(c => c * (0.85 + 0.3 * r(8))), glow, r(9) * 6 + age * (r(10) - 0.5) * 0.7, round);
    }
  }
  private show(s: Shot, age: number) {
    const up = [0, 0, 1], { at, way } = s, near = (k: number, d: number) => at.map((q, i) => q + way[i] * d + (i === 2 ? k : 0));
    switch (s.kind) {
      case DID.fired: case DID.firedDart:
        this.cloud(s, age, 1, 24, 2.6, at, way, [26, 3.2], 0.35, [0.7, 2.9], 0.62, SMOKE, { slow: 4.5 });
        this.cloud(s, age, 2, 16, 1.9, [at[0], at[1], at[2] - 1.5], way, [5, 9], 0.2, [0.6, 2.4], 0.4, DUST, { slow: 3.2 }); // the blast stirs up the ground
        this.cloud(s, age, 3, 14, 0.13, at, way, [60, 6], 0, [0.7, 1.9], 0.9, FIRE, { slow: 9, glow: 1, round: 1 });
        if (age < 0.09) { this.dot(near(0, 0.5), 5.2 * (1 - age / 0.12), 0.85 * (1 - age / 0.09), HOT, 1, 0, 1); this.dot(near(0, 1.6), 2.6, 1 - age / 0.09, [1, 0.95, 0.8], 1, 0, 1); }
        break;
      case DID.burst: case DID.ground: {
        const earth = s.kind === DID.ground;
        this.cloud(s, age, 1, 26, 4.6, at, way, [4, 6.5], 1.1, [1.1, 4.6], 0.85, earth ? [0.2, 0.17, 0.135] : DARK, { slow: 2.6 });
        if (earth) { this.cloud(s, age, 2, 44, 1.7, at, up, [13, 5.5], 0, [0.18, 0.34], 0.95, EARTH, { slow: 0.4, fall: 9.8, round: 0 }); this.cloud(s, age, 3, 18, 2.6, at, up, [5, 8], 0.2, [0.9, 3.4], 0.5, DUST, { slow: 2.8 }); }
        this.cloud(s, age, 4, 18, 0.55, at, way, [7, 9], 1.5, [1, 2.7], 0.95, FIRE, { slow: 6, glow: 0.55 });
        this.cloud(s, age, 5, 30, 0.6, at, way, [22, 26], 0, [0.1, 0.16], 1, HOT, { slow: 2.2, glow: 1, fall: 9.8, round: 1 });
        if (age < 0.12) { this.dot(at, 9 * (1 - age / 0.2), 0.9 * (1 - age / 0.12), HOT, 1, 0, 1); this.dot(at, 4.2, 1 - age / 0.12, [1, 0.95, 0.8], 1, 0, 1); }
        break;
      }
      case DID.through: case DID.stopped: case DID.bounced:
        this.cloud(s, age, 1, s.kind === DID.bounced ? 34 : 26, 0.65, at, way, [16, 14], 0, [0.08, 0.14], 1, HOT, { slow: 1.8, glow: 1, fall: 9.8, round: 1 });
        this.cloud(s, age, 2, 8, 1.4, at, way, [3, 2.4], 0.4, [0.3, 1.3], 0.3, SMOKE);
        if (age < 0.07) this.dot(at, 2.6, 0.9 * (1 - age / 0.07), HOT, 1, 0, 1);
        break;
      case DID.dust: this.cloud(s, age, 1, 14, 1.8, at, way, [5, 3.4], 0.3, [0.4, 2], 0.36, DUST); this.cloud(s, age, 2, 14, 1, at, way, [8, 3], 0, [0.1, 0.18], 0.9, EARTH, { slow: 0.6, fall: 9.8 }); break;
      case DID.ammunition:
        this.cloud(s, age, 1, 44, 1.5, at, up, [15, 7], 3, [1.5, 4.2], 0.95, FIRE, { slow: 2.4, glow: 0.5 }); this.cloud(s, age, 2, 46, 6, at, up, [9, 7], 2, [1.8, 6.5], 0.9, DARK, { slow: 1.6 });
        this.cloud(s, age, 3, 50, 1.3, at, up, [20, 18], 0, [0.12, 0.2], 1, HOT, { slow: 1, glow: 1, fall: 9.8, round: 1 });
        if (age < 0.16) this.dot(at, 13, 1 - age / 0.16, HOT, 1, 0, 1);
        for (let i = Math.max(0, Math.ceil((age - 3.8) / 0.13)), end = Math.min(age, BURNS); i * 0.13 <= end; i++) { // and goes on burning
          const mine = age - i * 0.13, r = (k: number) => dice(s.id * 7.3 + 500 + i, k), weak = 1 - i * 0.13 / BURNS * 0.6, p = [at[0] + (r(1) - 0.5) * 0.9 + mine * 0.5 * (r(4) - 0.2), at[1] + (r(2) - 0.5) * 0.9 + mine * 0.35, at[2] + 0.5 + mine * (1.7 + 0.8 * r(3))];
          this.dot(p, 0.9 + mine * 1.1, 0.8 * weak * Math.min(1, mine * 3) * (1 - mine / 3.8), DARK, 0, r(5) * 6 + mine * 0.3); if (mine < 0.8) this.dot([p[0], p[1], p[2] - 0.3], 1.3 * (1 - mine * 0.7), 0.85 * weak * (1 - mine / 0.8), FIRE, 0.5, r(6) * 6);
        }
        break;
      default: this.cloud(s, age, 1, 16, 0.6, at, up, [4, 7], 0, [0.07, 0.12], 1, HOT, { slow: 1.6, glow: 1, fall: 9.8, round: 1 });
    }
  }

  /** Splinters on their way to the first thing they hit, and the spark there. */
  private splinters(holes: HoleLog, t: number) {
    for (const all of holes.cars.values()) for (let i = all.length - 1; i >= 0; i--) {
      const h: Hole = all[i]; if (h.t < t - 0.5) break; if (h.kind === WENT.wave || h.born < 0) continue;
      const age = t - h.t; if (age > 0) { if (age < 0.07) this.dot(h.at, (0.05 + h.size * 9) * (1 - age / 0.09), 0.9, HOT, 1, 0, 1); continue; }
      if (t < h.born) continue;
      const u = (t - h.born) / Math.max(h.t - h.born, 1e-6), far = Math.hypot(...h.at.map((v, k) => v - h.from[k])) || 1;
      for (let k = 0; k < 4; k++) { const w = u - k * 0.05 / far; if (w > 0) this.dot(h.at.map((v, a) => h.from[a] + (v - h.from[a]) * w), 0.035 + h.size * 2.5, 0.95 - k * 0.2, k ? FIRE : HOT, 1, 0, 1); }
    }
  }
  /** `log`: what has happened, `t`: the moment to show, `rate`: how fast time runs, `tall`: height of the picture in dots. */
  update(log: Shot[], flying: Flying[], t: number, rate: number, tall: number, holes: HoleLog) {
    this.n = 0; let marks = ''; const burnt: Shot[] = [];
    for (const s of log) { const age = t - s.t; if (age < 0) continue; if (s.kind === DID.ground || s.kind === DID.ammunition) { burnt.push(s); marks += s.id + ' '; } if (age < (s.kind === DID.ammunition ? BURNS + 4 : 6)) this.show(s, age); }
    this.splinters(holes, t);
    const going = log.filter(s => (s.kind === DID.burst || s.kind === DID.ground) && t >= s.t && t < s.t + 0.05).slice(-2);
    this.fronts.forEach((f, k) => { const s = going[k]; f.visible = !!s; if (!s) return; const r = frontAt(t - s.t); f.position.fromArray(s.at); f.scale.setScalar(Math.max(0.1, r)); (f.material as THREE.ShaderMaterial).uniforms.strong.value = Math.min(1, 5 / (r + 1)) * (1 - (t - s.t) / 0.05); });
    const g = this.dots.geometry; for (const k of ['position', 'look', 'tone']) { const a = g.attributes[k] as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); if (this.n) a.needsUpdate = true; } g.setDrawRange(0, this.n); this.dots.visible = this.n > 0;
    (this.dots.material as THREE.ShaderMaterial).uniforms.tall.value = tall;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), v = new THREE.Vector3(), p = new THREE.Vector3(), size = new THREE.Vector3(), count = [0, 0, 0];
    for (const f of flying.slice(0, 8)) {
      const fast = v.fromArray(f.v).length(); q.setFromUnitVectors(z, v.normalize()); p.fromArray(f.at);
      this.streaks.setMatrixAt(count[0]++, m.compose(p, q, size.set(1.3, 1.3, Math.max(0.6, fast * Math.min(1, rate) / 60))));
      const own = f.kind ? this.darts : this.shells; own.setMatrixAt(count[1 + +!!f.kind]++, m.compose(p, q, size.set(1, 1, 1)));
    }
    [this.streaks, this.shells, this.darts].forEach((o, k) => { o.count = count[k]; o.visible = count[k] > 0; if (count[k]) o.instanceMatrix.needsUpdate = true; });
    if (marks === this.shown) return; this.shown = marks;
    const last = burnt.slice(-MARKS); this.marks.count = last.length; this.marks.visible = last.length > 0;
    last.forEach((s, k) => { const n = s.kind === DID.ground ? v.fromArray(s.way) : v.set(0, 0, 1); q.setFromUnitVectors(z, n); p.fromArray(s.at).addScaledVector(n, 0.03); const r = 3.4 + 1.2 * dice(s.id, 3); this.marks.setMatrixAt(k, m.compose(p, q.multiply(new THREE.Quaternion().setFromAxisAngle(z, dice(s.id, 4) * 6)), size.set(r, r, 1))); }); this.marks.instanceMatrix.needsUpdate = true;
  }
}

const canvas = (n: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')!); return new THREE.CanvasTexture(c); };
/** A soft, uneven ball of smoke. */
const puff = () => canvas(128, g => {
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) { const a = dice(i, 1) * 6.3, d = 36 * Math.sqrt(dice(i, 2)), r = 12 + 18 * dice(i, 3), x = 64 + d * Math.cos(a), y = 64 + d * Math.sin(a), s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(255,255,255,.17)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); }
});
export const scorched = () => { const t = canvas(128, g => { for (let i = 0; i < 60; i++) { const a = dice(i, 5) * 6.3, d = 34 * dice(i, 6), r = 10 + 22 * dice(i, 7), x = 64 + d * Math.cos(a), y = 64 + d * Math.sin(a), s = g.createRadialGradient(x, y, 0, x, y, Math.min(r, 62 - d)); s.addColorStop(0, 'rgba(16,13,10,.2)'); s.addColorStop(1, 'rgba(16,13,10,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); } }); t.colorSpace = THREE.SRGBColorSpace; return t; };
const ring = () => { const t = canvas(128, g => { for (const [w, c] of [[13, 'rgba(20,20,20,.7)'], [7, '#fff']] as const) { g.strokeStyle = g.fillStyle = c; g.lineWidth = w; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.stroke(); g.beginPath(); g.arc(64, 64, w * 0.75, 0, 7); g.fill(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; g.beginPath(); g.moveTo(64 + 44 * Math.cos(a), 64 + 44 * Math.sin(a)); g.lineTo(64 + 58 * Math.cos(a), 64 + 58 * Math.sin(a)); g.stroke(); } } }); t.colorSpace = THREE.SRGBColorSpace; return t; };
