// Fuel as one sees it: what drips out of a torn tank and stays on the road as a trail and a puddle, and the hose of a gas pump. In the physics' z-up space.
import * as THREE from 'three';

const MOST = 2400, DROPS = 44, FILM = 1e-3, THIN = 5e-4; // quads and drops; m: how deep a puddle is, and a trail of a car that drives
interface Spot { quad: number; x: number; y: number; litres: number; from: number; key: string }

/** The wet road. Quads as in marks.ts, each with the time it was made, so that the replay can go back. */
export class Spill {
  readonly group = new THREE.Group(); private mesh: THREE.Mesh; private drops: THREE.Points;
  private pos = new Float32Array(MOST * 12); private look = new Float32Array(MOST * 16); // look: -1 to 1 across and along, when it began, when it was as wide as it is
  private next = 0; private used = 0; private low = MOST; private high = -1; private ends = new Map<string, { x: number; y: number; z: number; edge?: number[]; time: number; key: string }>(); private spots = new Map<string, Spot>();
  private base = 0; private last = 0; private uniforms = { now: { value: 0 } }; private at = new Float32Array(DROPS * 6 * 3);
  constructor(order: number) {
    const g = new THREE.BufferGeometry(), index = new Uint16Array(MOST * 6); for (let i = 0; i < MOST; i++) index.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6);
    g.setIndex(new THREE.BufferAttribute(index, 1)); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12, uniforms: this.uniforms,
      vertexShader: `attribute vec4 look; varying vec4 l; varying vec3 w; varying float far; void main() { l = look; w = position; vec4 p = modelViewMatrix * vec4(position, 1.); far = -p.z; gl_Position = projectionMatrix * p; vec4 near = projectionMatrix * vec4(p.xyz * .996, 1.); gl_Position.z = near.z / near.w * gl_Position.w; }`,
      // A puddle grows with the area; its edge is uneven. Fuel on water-tight ground is dark, with a thin film of colors where it is thinnest.
      fragmentShader: `uniform float now; varying vec4 l; varying vec3 w; varying float far;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
        void main() {
          if (now < l.z) discard; float big = l.w > l.z ? sqrt(clamp((now - l.z) / (l.w - l.z), 0., 1.)) : 1., rough = n(w.xy * 5.) * .7 + n(w.xy * 17.) * .3, r = length(l.xy) / max(big, .02) + (rough - .5) * .42;
          float a = 1. - smoothstep(.78, .9, r); a *= 1. - smoothstep(140., 280., far); if (a < .01) discard;
          vec3 film = .5 + .5 * cos(6.283 * (vec3(0., .33, .67) + r * 1.6 + rough * 1.2)); float thin = smoothstep(.35, .85, r);
          gl_FragColor = vec4(mix(vec3(.012, .013, .016), film * .11, thin * .55), a * mix(.66, .46, thin));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
    const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage)); d.setDrawRange(0, 0);
    this.drops = new THREE.Points(d, new THREE.PointsMaterial({ color: '#c9a94e', size: 0.028, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false })); this.drops.frustumCulled = false; this.drops.renderOrder = order + 1.6;
    this.group.add(this.mesh, this.drops);
  }
  clear() { this.next = this.used = 0; this.low = MOST; this.high = -1; this.ends.clear(); this.spots.clear(); this.base = this.last = 0; this.mesh.visible = false; this.mesh.geometry.setDrawRange(0, 0); this.drops.geometry.setDrawRange(0, 0); }
  /** The same place once more: what is there stays, and is older than everything to come. */
  again() { this.base += this.last + 1; this.last = 0; this.ends.clear(); this.spots.clear(); this.drops.geometry.setDrawRange(0, 0); }
  set time(t: number) { this.uniforms.now.value = this.base + t; }
  get quads() { return this.used; }

  /** One tank that loses `rate` L/s at this place. `ground`: how high the ground is there. From every state of the physics, not only those that are drawn. */
  lay(id: string, key: string, time: number, x: number, y: number, z: number, rate: number, ground: (x: number, y: number, z: number) => number) {
    this.last = Math.max(this.last, time); const was = this.ends.get(id), t = this.base + time;
    if (rate < 1e-5 || !was || was.key !== key || time <= was.time) { if (rate < 1e-5) { this.ends.delete(id); this.spots.delete(id); } else this.ends.set(id, { x, y, z, time, key }); return; }
    const dx = x - was.x, dy = y - was.y, d = Math.hypot(dx, dy), dt = time - was.time, spot = this.spots.get(id); if (d > 4) { this.ends.set(id, { x, y, z, time, key }); this.spots.delete(id); return; } // set down somewhere else
    if (d / dt < 1.2) { // standing, or nearly: one puddle that grows, and the next one beside it
      const litres = (spot?.litres ?? 0) + rate * dt; let s = spot; const wide = Math.sqrt(litres / 1000 / FILM / Math.PI);
      if (!s || Math.hypot(x - s.x, y - s.y) > 0.25 + wide * 0.5) { s = { quad: this.take(), x, y, litres: 0, from: t, key }; this.spots.set(id, s); }
      s.litres += rate * dt; const r = 0.05 + Math.min(3, Math.sqrt(s.litres / 1000 / FILM / Math.PI)), list: number[] = [];
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = s.x + u * r, py = s.y + v * r; list.push(px, py, ground(px, py, z) + 0.013); }
      this.put(s.quad, list, [-1, -1, 1, -1, -1, 1, 1, 1], s.from, t); this.ends.set(id, { x, y, z, time, key }); return;
    }
    this.spots.delete(id); if (d < 0.2) return; // the drops of so short a way go with the next bit
    const half = Math.min(0.35, Math.max(0.025, rate * dt / 1000 / THIN / d / 2)), nx = -dy / d * half, ny = dx / d * half, side = (px: number, py: number, pz: number) => [px + nx, py + ny, ground(px + nx, py + ny, pz) + 0.012, px - nx, py - ny, ground(px - nx, py - ny, pz) + 0.012];
    const edge = side(x, y, z); this.put(this.take(), [...was.edge ?? side(was.x, was.y, was.z), ...edge], [-1, 0, 1, 0, -1, 0, 1, 0], t, t); this.ends.set(id, { x, y, z, time, edge, key });
  }
  private take() { const i = this.next; this.next = (i + 1) % MOST; this.used = Math.max(this.used, i + 1); return i; }
  private put(i: number, pos: number[], uv: number[], from: number, to: number) { this.pos.set(pos, i * 12); for (let k = 0; k < 4; k++) this.look.set([uv[k * 2], uv[k * 2 + 1], from, to], (i * 4 + k) * 4); this.low = Math.min(this.low, i); this.high = Math.max(this.high, i); }
  flush() {
    if (this.high < 0) return; const g = this.mesh.geometry, n = this.high - this.low + 1;
    for (const [a, k] of [[g.attributes.position, 12], [g.attributes.look, 16]] as [THREE.BufferAttribute, number][]) { a.addUpdateRange(this.low * k, n * k); a.needsUpdate = true; }
    g.setDrawRange(0, this.used * 6); this.mesh.visible = true; this.low = MOST; this.high = -1;
  }
  /** The drops in the air at this moment: always the same for the same time, so the replay shows them too. */
  fall(time: number, tanks: { at: number[]; rate: number; floor: number }[]) {
    let n = 0; for (const { at, rate, floor } of tanks.slice(-6)) { // the players' own come last
      const many = Math.min(DROPS, Math.ceil(6 + rate * 60)), high = Math.max(0.02, at[2] - floor), last = Math.sqrt(2 * high / 9.81), beat = Math.max(last * 1.05, 0.12);
      for (let i = 0; i < many; i++) { const u = (time / beat + i * 0.618) % 1, s = u * beat, turn = Math.floor(time / beat + i * 0.618) * 2.4 + i; if (s > last) continue; const off = 0.012 + 0.05 * s; this.at.set([at[0] + Math.cos(turn) * off, at[1] + Math.sin(turn) * off, at[2] - 4.905 * s * s], n * 3); n++; }
    }
    const g = this.drops.geometry; if (n || g.drawRange.count) { g.attributes.position.needsUpdate = true; g.setDrawRange(0, n); }
  }
}

/** From a gas pump to the car's side, with the nozzle in it. */
export class Hose {
  readonly group = new THREE.Group(); private pipe: THREE.Mesh; private nozzle = new THREE.Group(); private now = '';
  constructor(order: number) {
    this.pipe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.6 }));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.075), new THREE.MeshStandardMaterial({ color: '#1f7a3a', roughness: 0.55 })), spout = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.16, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b9bec2', metalness: 0.7, roughness: 0.35 }));
    grip.position.x = 0.14; spout.position.x = -0.02; this.nozzle.add(grip, spout); this.group.add(this.pipe, this.nozzle); for (const m of [this.pipe, grip, spout]) { m.castShadow = true; m.frustumCulled = false; m.renderOrder = order; } this.group.visible = false;
  }
  hide() { this.group.visible = false; }
  /** `cap`: where it goes in; `out`: the way out of the car's side there. */
  set(pump: number[], cap: number[], out: number[], floor: number) {
    this.group.visible = true; const key = [...pump, ...cap].map(v => v.toFixed(3)).join(); if (key === this.now) return; this.now = key;
    const end = new THREE.Vector3(cap[0] + out[0] * 0.26, cap[1] + out[1] * 0.26, cap[2] - 0.02), d = new THREE.Vector3(end.x - pump[0], end.y - pump[1], 0), far = d.length() || 1; d.divideScalar(far);
    const start = new THREE.Vector3(pump[0] + d.x * 0.3, pump[1] + d.y * 0.3, pump[2] + 0.45), deep = Math.max(floor + 0.03, Math.min(start.z, end.z) - 1.5 + far * 0.25), low = start.clone().lerp(end, 0.5).setZ(deep);
    const line = new THREE.CatmullRomCurve3([start, start.clone().lerp(low, 0.55).setZ((start.z + deep * 2) / 3), low, end.clone().lerp(low, 0.45).setZ((end.z + deep) / 2).add(new THREE.Vector3(out[0] * 0.12, out[1] * 0.12, 0)), end]);
    this.pipe.geometry.dispose(); this.pipe.geometry = new THREE.TubeGeometry(line, 36, 0.017, 8); this.nozzle.position.set(cap[0], cap[1], cap[2]); this.nozzle.rotation.set(0, 0, Math.atan2(out[1], out[0]));
  }
}
