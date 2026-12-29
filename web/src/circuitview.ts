// Draws what stands beside the race track and is painted on it: curbs, start line, grid, barriers, boards, the pits and a stand. In the physics' z-up space.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bends, TRACK_HALF } from './circuit.ts';
import { groundAt, type Land } from './land.ts';

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const shown = (c: HTMLCanvasElement, repeat = false) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

export function drawCircuit(land: Land, order: number): THREE.Group {
  const group = new THREE.Group(), p = land.roads[0].points, n = p.length / 3 - 1, wrap = (i: number) => ((i % n) + n) % n;
  /** Place and direction `s` m past the start line. */
  const at = (s: number) => {
    const f = s / 2, i = Math.floor(f), u = f - i, q = (k: number) => { const o = wrap(k) * 3; return [p[o], p[o + 1]]; }, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
    const t = [0, 1].map(k => (1 - u) * (c[k] - a[k]) + u * (d[k] - b[k])), l = Math.hypot(t[0], t[1]); return { x: b[0] + (c[0] - b[0]) * u, y: b[1] + (c[1] - b[1]) * u, tx: t[0] / l, ty: t[1] / l };
  };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; o.renderOrder = order; group.add(o); return o; };
  /** A strip that lies on the ground between two distances from the middle. `u` counts metres along it, `v` runs across. */
  const strip = (from: number, to: number, off0: number, off1: number, lift: number, crest = 0) => {
    const steps = Math.max(1, Math.round((to - from) / 0.5)), wide = Math.max(1, Math.ceil(Math.abs(off1 - off0) / 0.7)), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= steps; i++) { const s = from + (to - from) * i / steps, c = at(s); for (let j = 0; j <= wide; j++) { const v = j / wide, o = off0 + (off1 - off0) * v, x = c.x - c.ty * o, y = c.y + c.tx * o; pos.push(x, y, groundAt(land.height, x, y)[0] + lift + crest * Math.sin(Math.PI * v)); uv.push(s - from, v); if (i < steps && j < wide) { const a = i * (wide + 1) + j, b = a + wide + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (off1 > off0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]]; g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const flat = (map?: THREE.Texture, color = '#ffffff') => new THREE.MeshLambertMaterial({ map: map ?? null, color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });

  // ---- curbs: red and white, inside of every corner and outside of its way in and out
  const [kc, k2] = canvas(64, 8); k2.fillStyle = '#c2241c'; k2.fillRect(0, 0, 32, 8); k2.fillStyle = '#e9e7e0'; k2.fillRect(32, 0, 32, 8);
  const stripes = shown(kc, true), bend = bends(p, 3, 6), curbs: THREE.BufferGeometry[] = [];
  const curb = (from: number, to: number, side: number) => { const g = strip(from * 2, to * 2, side * (TRACK_HALF - 0.12), side * (TRACK_HALF + 0.95), 0.03, 0.03), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 3); curbs.push(g); };
  for (let i = 0; i < n; i++) {
    if (!(Math.abs(bend[i]) > 0.007) || Math.abs(bend[wrap(i - 1)]) > 0.007) continue;
    let end = i; while (Math.abs(bend[wrap(end + 1)]) > 0.007 && end - i < n) end++;
    const inner = Math.sign(bend[wrap((i + end) >> 1)]); curb(i + 1, end - 1, inner); curb(i - 14, i + 1, -inner); curb(end - 2, end + 16, -inner);
  }
  add(mergeGeometries(curbs), flat(stripes), false);

  // ---- start line, and ten places on the grid
  const [lc, l2] = canvas(256, 64); for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { l2.fillStyle = (i + j) % 2 ? '#18181a' : '#eceae4'; l2.fillRect(i * 16, j * 16, 16, 16); }
  const line = strip(-0.8, 0.8, -TRACK_HALF + 0.35, TRACK_HALF - 0.35, 0.012), uv = line.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) / 1.6); add(line, flat(shown(lc)), false);
  const marks: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 10; k++) { const s = -9 - k * 9, side = k % 2 ? -1 : 1; marks.push(strip(s, s + 0.15, side * 1.5, side * 3.9, 0.012), strip(s - 1.2, s, side * 1.5, side * 1.65, 0.012), strip(s - 1.2, s, side * 3.75, side * 3.9, 0.012)); }
  add(mergeGeometries(marks), flat(undefined, '#dedcd5'), false);

  // ---- concrete blocks with a coloured top edge
  const blocks = land.walls.filter(w => w.kind === 'block'), box = new THREE.BoxGeometry(1, 1, 1), concrete = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: '#b7b5ad' }), blocks.length), rail = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: '#ffffff' }), blocks.length);
  const m = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1), red = new THREE.Color('#b8251d'), white = new THREE.Color('#e6e4dd'), blue = new THREE.Color('#1f4f8f');
  blocks.forEach((w, i) => {
    const c = Math.cos(w.yaw), s = Math.sin(w.yaw), rise = w.rise ?? 0, top = w.base + w.height - Math.abs(rise) / 2; // the tops follow the hills
    const put = (list: THREE.InstancedMesh, from: number, to: number) => list.setMatrixAt(i, m.set(2 * w.halfX * c, -2 * w.halfY * s, 0, w.x, 2 * w.halfX * s, 2 * w.halfY * c, 0, w.y, rise, 0, to - from, (from + to) / 2, 0, 0, 0, 1));
    put(concrete, w.base - 0.6, top - 0.22); put(rail, top - 0.22, top); rail.setColorAt(i, i % 2 ? white : w.pit ? blue : red);
  });
  for (const o of [concrete, rail]) { o.castShadow = o.receiveShadow = true; o.renderOrder = order; o.frustumCulled = false; group.add(o); }

  // ---- posts with a net on the blocks in front of the stand and at the corners, all in one piece
  const steel = new THREE.MeshLambertMaterial({ color: '#8d9297' }), posts: THREE.BufferGeometry[] = [];
  const bar = (w: number, d: number, h: number, x: number, y: number, z: number, yaw: number) => new THREE.BoxGeometry(w, d, h).rotateZ(yaw).translate(x, y, z);
  for (const w of blocks) if (!w.mark && !w.pit) { const c = Math.cos(w.yaw), s = Math.sin(w.yaw), rise = w.rise ?? 0, top = w.base + w.height - Math.abs(rise) / 2; posts.push(bar(0.07, 0.07, 1.9, w.x - c * w.halfX, w.y - s * w.halfX, top - rise / 2 + 0.95, w.yaw)); for (const z of [0.6, 1.2, 1.85]) { const g = new THREE.BoxGeometry(2 * w.halfX, 0.02, 0.025), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) / (2 * w.halfX) * rise); posts.push(g.rotateZ(w.yaw).translate(w.x, w.y, top + z)); } }
  add(mergeGeometries(posts), steel);

  // ---- boards that say how far it is to a corner
  for (const mark of [150, 100, 50]) {
    const [c, g] = canvas(256, 160); g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#17181a'; g.font = '700 120px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(mark), 128, 86);
    const face = new THREE.MeshLambertMaterial({ map: shown(c), side: THREE.DoubleSide });
    for (const w of blocks) if (w.mark === mark) { const o = add(new THREE.PlaneGeometry(2, 1.25), face), x = new THREE.Vector3(Math.sin(w.yaw), -Math.cos(w.yaw), 0), y = Z.clone(); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); o.position.set(w.x, w.y, w.base + w.height + 0.95); add(bar(0.08, 0.08, 0.4, w.x, w.y, w.base + w.height + 0.2, w.yaw), steel); }
  }

  // ---- a bridge over the start line, standing outside the barriers
  const s0 = at(0), yaw = Math.atan2(s0.ty, s0.tx), side = TRACK_HALF + 5.4, over = groundAt(land.height, s0.x, s0.y)[0], dark = new THREE.MeshLambertMaterial({ color: '#26282b' }), put = (g: THREE.BufferGeometry, material: THREE.Material, on: number, off: number, z: number) => { const o = add(g, material); o.position.set(s0.x + s0.tx * on - s0.ty * off, s0.y + s0.ty * on + s0.tx * off, z); o.rotation.z = yaw; return o; };
  for (const o of [-side, side]) put(new THREE.BoxGeometry(0.5, 0.5, 9), dark, 0, o, over + 3.2);
  put(new THREE.BoxGeometry(1, 2 * side + 0.5, 1.5), dark, 0, 0, over + 7);
  const [bc, bg] = canvas(1024, 96); bg.fillStyle = '#17181a'; bg.fillRect(0, 0, 1024, 96); bg.fillStyle = '#f7c600'; bg.fillRect(0, 88, 1024, 8); bg.fillStyle = '#f2f0ea'; bg.font = '700 66px Arial, sans-serif'; bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.fillText('START  ·  FINISH', 512, 46);
  for (const face of [-1, 1]) { const o = put(new THREE.PlaneGeometry(2 * side - 1, 1.3), new THREE.MeshLambertMaterial({ map: shown(bc), emissive: '#ffffff', emissiveMap: shown(bc), emissiveIntensity: 0.25 }), face * 0.52, 0, over + 7), x = new THREE.Vector3(-face * s0.ty, face * s0.tx, 0), y = Z.clone(); o.rotation.set(0, 0, 0); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); }

  // ---- the pits and the stand
  for (const w of land.walls) {
    if (w.kind === 'block' || w.kind === 'strip') continue; // stripview.ts draws those
    const g = new THREE.Group(); g.position.set(w.x, w.y, w.base); g.rotation.z = w.yaw; group.add(g);
    const part = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, material); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.renderOrder = order; g.add(o); }, X = w.halfX, Y = w.halfY, H = w.height, pale = new THREE.MeshLambertMaterial({ color: '#d9d7d0' }), glass = new THREE.MeshStandardMaterial({ color: '#2c3d47', roughness: 0.15, metalness: 0.4 });
    if (w.kind === 'pits') { // doors below, windows above, towards the track
      part(new THREE.BoxGeometry(2 * X, 2 * Y, H + 1), pale, 0, 0, H / 2 - 0.5); part(new THREE.BoxGeometry(2 * X + 1.6, 2 * Y + 3, 0.3), dark, 0, 1, H + 0.1);
      const door = new THREE.MeshLambertMaterial({ color: '#3f454b' }), signal = new THREE.MeshLambertMaterial({ color: '#b8251d' });
      for (let k = 0; k < 11; k++) { const x = -X + 4 + k * 8; part(new THREE.BoxGeometry(6, 0.12, 3), door, x, Y + 0.03, 1.5); part(new THREE.BoxGeometry(6.8, 0.1, 1.5), glass, x, Y + 0.04, 5); }
      part(new THREE.BoxGeometry(2 * X, 0.14, 0.35), signal, 0, Y + 0.04, 3.7);
    } else { // rows of seats that rise away from the track, below a roof
      const rows = 9, seats = [new THREE.MeshLambertMaterial({ color: '#2a5da8' }), new THREE.MeshLambertMaterial({ color: '#c9c7bf' })];
      for (let k = 0; k < rows; k++) { const y = -Y + (k + 0.5) * 2 * Y / rows, h = 1 + k * 0.6; part(new THREE.BoxGeometry(2 * X, 2 * Y / rows, h + 1), pale, 0, y, h / 2 - 0.5); part(new THREE.BoxGeometry(2 * X - 2, 0.45, 0.4), seats[k % 2], 0, y + 0.25, h + 0.2); }
      part(new THREE.BoxGeometry(2 * X + 1, 2 * Y + 1.5, 0.25), dark, 0, -0.6, H + 1.4); for (let k = 0; k < 7; k++) part(new THREE.BoxGeometry(0.3, 0.3, H + 1.4), steel, -X + 0.6 + k * (2 * X - 1.2) / 6, Y - 0.2, (H + 1.4) / 2);
    }
  }
  return group;
}
