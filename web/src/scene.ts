// Draws the crash lab, the car's structure and its body panels.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Preset } from './presets.ts';
import type { CarFile } from './sim.ts';

export type View = 'body' | 'both' | 'beams';
const PAINT: Record<string, THREE.Color> = {
  paint: new THREE.Color('#d8261c'), glass: new THREE.Color('#1d2b33'), bumper: new THREE.Color('#2a2a2c'),
};
const RAMP = ['#4a5157', '#f2b705', '#e8590c', '#c2126b'].map(c => new THREE.Color(c)); // beam strain 0 → 40%+
const FULL_STRAIN = 0.4;

function chevrons() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7c600'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1b1b1b';
  for (const x of [-128, 0, 128]) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 64, 128); g.lineTo(x + 192, 0); g.lineTo(x + 128, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SUN = new THREE.Vector3(-5, 11, 7);

/** Wheel with its axle along local y. */
function makeWheel(radius: number, width: number) {
  const g = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: '#222325', roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: '#c9ccce', roughness: 0.35, metalness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3a3d40', roughness: 0.7 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(radius, radius, width, 36), rubber);
  add(new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.006, 30), dark);
  for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(radius * 1.3, width + 0.014, 0.05), metal).rotation.y = (i * Math.PI) / 5;
  add(new THREE.CylinderGeometry(0.05, 0.05, width + 0.03, 16), metal);
  return g;
}

export class Scene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private world = new THREE.Group(); // z-up physics space inside three's y-up space
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private controls: OrbitControls;
  private obstacles = new THREE.Group();
  private labMarks = new THREE.Group();
  private driveMarks = new THREE.Group();
  private tris: { nodes: number[]; kind: string; edges: number[] }[] = [];
  private panelGeo = new THREE.BufferGeometry();
  private panelMat: THREE.MeshStandardMaterial;
  private panelMesh: THREE.Mesh;
  private beamGeo = new THREE.BufferGeometry();
  private beamLines: THREE.LineSegments;
  private beams: [number, number][];
  private rest: number[]; // original length of every triangle edge
  private edgeOf = new Map<string, number>();
  private stripes = chevrons();
  private eye: Preset['camera'] = [-1, -7, 3];
  private wheels: { group: THREE.Group; right: number; left: number; top: number; bottom: number }[];
  private sun: THREE.DirectionalLight;
  private frame: [number, number];
  private driving = false;
  private snap = false;       // jump to the chase position instead of gliding there
  private chase = false;      // camera trails the car
  private follow = false;     // camera moves with the car but the viewer picks the angle
  private carAt = new THREE.Vector3();
  private carDir = new THREE.Vector3(1, 0, 0);
  private lastFrame = performance.now();

  constructor(canvas: HTMLCanvasElement, car: CarFile) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new THREE.Color('#d9d6cf');
    this.scene.fog = new THREE.Fog('#d9d6cf', 22, 60);
    this.world.rotation.x = -Math.PI / 2;
    this.scene.add(this.world);
    this.world.add(this.obstacles);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8f8a80', 2.1));
    const sun = new THREE.DirectionalLight('#fff6e6', 2.6);
    sun.position.set(-5, 11, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 });
    this.scene.add(sun, sun.target);
    this.sun = sun;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: '#b9b5ac', roughness: 0.95 }));
    floor.receiveShadow = true;
    this.world.add(floor);
    const marks = new THREE.MeshBasicMaterial({ color: '#f4f2ec' }); // 1 m distance marks beside the lane
    const mark = (x: number, y: number, w: number, l: number, to: THREE.Group) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), marks);
      m.position.set(x, y, 0.004); to.add(m);
    };
    for (let x = -14; x <= 4; x++) for (const y of [-2.6, 2.6]) mark(x, y, 0.06, x % 5 ? 0.35 : 0.9, this.labMarks);
    // The driving area has a 10 m grid of crosses, so speed is visible anywhere.
    const cross = new THREE.PlaneGeometry(0.9, 0.09), grid = new THREE.InstancedMesh(cross, marks, 2 * 41 * 41), at = new THREE.Matrix4();
    let n = 0;
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) for (const turn of [0, Math.PI / 2])
      grid.setMatrixAt(n++, at.makeRotationZ(turn).setPosition(i * 10, j * 10 + 5, 0.004));
    grid.frustumCulled = false;
    this.driveMarks.add(grid);
    for (let x = 0; x < 68; x += 4) for (const y of [-3, 3]) mark(x, y, 2, 0.12, this.driveMarks);
    this.world.add(this.labMarks, this.driveMarks);

    const index = new Map(car.nodes.map((n, i) => [n.id, i]));
    this.frame = [index.get(car.frame.front)! * 3, index.get(car.frame.back)! * 3];
    this.wheels = car.wheels.map(w => {
      const group = makeWheel(w.radius, w.width);
      this.world.add(group);
      return { group, right: index.get(w.right)! * 3, left: index.get(w.left)! * 3, top: index.get(w.top)! * 3, bottom: index.get(w.bottom)! * 3 };
    });
    this.beams = [...car.beams, ...car.struts].map(b => [index.get(b.a)!, index.get(b.b)!]);
    this.beams.forEach(([a, b], i) => this.edgeOf.set(a < b ? `${a},${b}` : `${b},${a}`, i));
    const rest = (a: number, b: number) => Math.hypot(...car.nodes[a].pos.map((v, k) => v - car.nodes[b].pos[k]));
    this.rest = [];
    for (const p of car.panels) {
      const n = p.nodes.map(id => index.get(id)!);
      for (let k = 1; k + 1 < n.length; k++) {
        const t = [n[0], n[k], n[k + 1]];
        const pairs = [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]];
        this.tris.push({ nodes: t, kind: p.kind, edges: pairs.map(([a, b]) => this.edgeOf.get(a < b ? `${a},${b}` : `${b},${a}`) ?? -1) });
        this.rest.push(...pairs.map(([a, b]) => rest(a, b)));
      }
    }
    const buf = (n: number) => new THREE.BufferAttribute(new Float32Array(n), 3).setUsage(THREE.DynamicDrawUsage);
    this.panelGeo.setAttribute('position', buf(this.tris.length * 9));
    this.panelGeo.setAttribute('color', buf(this.tris.length * 9));
    this.panelMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: 0.42, metalness: 0.15 });
    this.panelMesh = new THREE.Mesh(this.panelGeo, this.panelMat);
    this.panelMesh.castShadow = true; this.panelMesh.frustumCulled = false;
    this.beamGeo.setAttribute('position', buf(this.beams.length * 6));
    this.beamGeo.setAttribute('color', buf(this.beams.length * 6));
    this.beamLines = new THREE.LineSegments(this.beamGeo, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.beamLines.frustumCulled = false;
    this.world.add(this.panelMesh, this.beamLines);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, maxPolarAngle: 1.52, minDistance: 2.5, maxDistance: 25 });
    this.camera.aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
    this.controls.addEventListener('start', () => { if (this.chase) { this.chase = false; this.follow = true; } });
    this.setView('body');
  }

  setView(v: View) {
    this.panelMesh.visible = v !== 'beams';
    this.beamLines.visible = v !== 'body';
    this.panelMat.transparent = v === 'both';
    this.panelMat.opacity = v === 'both' ? 0.35 : 1;
    this.panelMat.depthWrite = v !== 'both';
    this.panelMat.needsUpdate = true;
  }

  setPreset(p: Preset) {
    for (const o of this.obstacles.children) (o as THREE.Mesh).geometry?.dispose();
    this.obstacles.clear();
    const add = (m: THREE.Mesh, x: number, y: number, z: number, yaw = 0) => {
      m.position.set(x, y, z); m.rotation.z = yaw; m.castShadow = m.receiveShadow = true; this.obstacles.add(m);
    };
    const concrete = new THREE.MeshStandardMaterial({ color: '#8c8982', roughness: 0.9 });
    for (const b of p.boxes) {
      add(new THREE.Mesh(new THREE.BoxGeometry(b.halfX * 2, b.halfY * 2, b.height), concrete), b.x, b.y, b.height / 2, b.yaw);
      const map = this.stripes.clone(); map.repeat.set(b.halfY * 2 / 0.4, 1); map.needsUpdate = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(b.halfY * 2, 0.4), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
      const out = b.halfX + 0.004, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      face.position.set(b.x - out * c, b.y - out * s, b.height - 0.2);
      face.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(s, -c, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-c, -s, 0)));
      this.obstacles.add(face);
    }
    for (const r of p.ramps ?? []) {
      const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(r.length, 0), new THREE.Vector2(r.length, r.height)]);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: r.halfWidth * 2, bevelEnabled: false });
      geo.rotateX(Math.PI / 2).translate(0, r.halfWidth, 0);
      add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#e0a800', roughness: 0.8 })), r.x, r.y, 0, r.yaw);
    }
    for (const o of p.poles) {
      const map = this.stripes.clone(); map.repeat.set(3, 8); map.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(o.radius, o.radius, 3, 40), new THREE.MeshStandardMaterial({ map, roughness: 0.7 }));
      add(m, o.x, o.y, 1.5); m.rotation.set(Math.PI / 2, 0, 0);
    }
    this.eye = p.camera;
    this.driving = !!p.drive;
    this.labMarks.visible = !p.drive; this.driveMarks.visible = !!p.drive;
    this.resetCamera();
  }

  resetCamera() {
    this.chase = this.driving; this.follow = false;
    if (this.driving) { this.snap = true; return; }
    const far = this.camera.aspect < 1.2 ? 1.35 : 1, [x, y, z] = this.eye;
    this.controls.target.set(-1.3, 0.5, 0);
    this.camera.position.set(x * far, z * far, -y * far); // physics z-up to three y-up
    this.controls.update();
  }

  /** Free camera <-> chase camera while driving; back to the test's viewpoint otherwise. */
  switchCamera() {
    if (this.driving && this.chase) { this.chase = false; this.follow = true; } else this.resetCamera();
  }

  /** `pos` holds xyz per node; `strain` one value per beam, -1 when broken; `spin` one angle per wheel. */
  update(pos: Float32Array, strain: Float32Array, spin: number[]) {
    this.placeWheels(pos, spin);
    const [f, b] = this.frame, before = this.carAt.clone();
    this.carAt.set((pos[f] + pos[b]) / 2, 0.6 + Math.max(0, (pos[f + 2] + pos[b + 2]) / 2 - 0.2), -(pos[f + 1] + pos[b + 1]) / 2);
    this.carDir.set(pos[f] - pos[b], 0, -(pos[f + 1] - pos[b + 1])).normalize();
    this.sun.target.position.set(this.driving ? this.carAt.x : -1, 0, this.driving ? this.carAt.z : 0);
    this.sun.position.copy(this.sun.target.position).add(SUN);
    if (this.follow) {
      const moved = this.carAt.clone().sub(before);
      this.camera.position.add(moved); this.controls.target.add(moved);
    }
    const pp = this.panelGeo.attributes.position.array as Float32Array, pc = this.panelGeo.attributes.color.array as Float32Array;
    this.tris.forEach((t, i) => {
      let torn = t.edges.some(e => e >= 0 && strain[e] < 0);
      for (let k = 0; k < 3 && !torn; k++) {
        const a = t.nodes[k] * 3, b = t.nodes[(k + 1) % 3] * 3;
        torn = Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]) > this.rest[i * 3 + k] * 1.6;
      }
      const c = PAINT[t.kind] ?? PAINT.paint;
      for (let k = 0; k < 3; k++) {
        const n = (torn ? t.nodes[0] : t.nodes[k]) * 3, o = i * 9 + k * 3; // torn panels collapse to a point
        pp[o] = pos[n]; pp[o + 1] = pos[n + 1]; pp[o + 2] = pos[n + 2];
        pc[o] = c.r; pc[o + 1] = c.g; pc[o + 2] = c.b;
      }
    });
    this.panelGeo.attributes.position.needsUpdate = this.panelGeo.attributes.color.needsUpdate = true;
    if (!this.beamLines.visible) return;
    const bp = this.beamGeo.attributes.position.array as Float32Array, bc = this.beamGeo.attributes.color.array as Float32Array;
    const col = new THREE.Color();
    this.beams.forEach(([a, b], i) => {
      const end = strain[i] < 0 ? a : b, o = i * 6; // broken beams vanish
      for (let k = 0; k < 3; k++) { bp[o + k] = pos[a * 3 + k]; bp[o + 3 + k] = pos[end * 3 + k]; }
      const s = Math.min(Math.max(strain[i], 0) / FULL_STRAIN, 1) * (RAMP.length - 1), j = Math.min(Math.floor(s), RAMP.length - 2);
      col.copy(RAMP[j]).lerp(RAMP[j + 1], s - j);
      bc[o] = bc[o + 3] = col.r; bc[o + 1] = bc[o + 4] = col.g; bc[o + 2] = bc[o + 5] = col.b;
    });
    this.beamGeo.attributes.position.needsUpdate = this.beamGeo.attributes.color.needsUpdate = true;
  }

  private placeWheels(pos: Float32Array, spin: number[]) {
    const p = (i: number) => new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]);
    this.wheels.forEach((w, i) => {
      const r = p(w.right), l = p(w.left), axis = l.clone().sub(r).normalize();
      const up = p(w.top).sub(p(w.bottom)), front = up.clone().cross(axis).negate().normalize();
      up.copy(axis).cross(front).negate();
      w.group.position.copy(r).add(l).multiplyScalar(0.5);
      w.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(front, axis, front.clone().cross(axis)));
      w.group.rotateY(spin[i]);
    });
  }

  private chaseCar() {
    const now = performance.now(), ease = this.snap ? 1 : 1 - Math.exp(-(now - this.lastFrame) / 220);
    this.lastFrame = now;
    if (!this.chase) return;
    this.snap = false;
    const far = this.camera.aspect < 1 ? 8.6 : 7;
    const want = this.carAt.clone().addScaledVector(this.carDir, -far); want.y = this.carAt.y + 2.1;
    this.camera.position.lerp(want, ease);
    this.controls.target.lerp(this.carAt.clone().addScaledVector(this.carDir, 1.5), this.snap ? 1 : Math.min(1, ease * 2.5));
  }

  render() {
    const el = this.renderer.domElement, w = el.clientWidth, h = el.clientHeight, r = this.renderer.getPixelRatio();
    if (w && h && (el.width !== Math.floor(w * r) || el.height !== Math.floor(h * r))) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    }
    this.chaseCar();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
