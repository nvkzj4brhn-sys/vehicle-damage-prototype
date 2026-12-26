// Draws what marks a course in the park: gates over the start and the finish, a line on the road below them, and boards with arrows at the turns. In the physics' z-up space.
import * as THREE from 'three';
import { at, postsOf, spot, STEP, type Course, type Post } from './courses.ts';
import { groundAt, type Land } from './land.ts';

function sign(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
export function drawCourse(c: Course, land: Land): THREE.Group {
  const group = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#2a2c2e', roughness: 0.6 }), posts = postsOf(c, land);
  const box = (p: Post, m: THREE.Material | THREE.Material[]) => { const o = new THREE.Mesh(new THREE.BoxGeometry(p.halfX * 2, p.halfY * 2, p.height), m); o.position.set(p.x, p.y, p.base + p.height / 2); o.rotation.z = p.yaw; o.castShadow = o.receiveShadow = true; group.add(o); };
  const gates = posts.filter(p => p.kind === 'gate');
  for (const p of gates) box(p, steel);
  for (let k = 0; k < gates.length; k += 2) {
    const [a, b] = [gates[k], gates[k + 1]], wide = Math.hypot(a.x - b.x, a.y - b.y), top = Math.max(a.base + a.height, b.base + b.height), end = !c.loop && k > 0, text = c.loop ? 'START · FINISH' : end ? 'FINISH' : 'START';
    const face = sign(1024, 128, g => { g.fillStyle = '#f7c600'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#1b1b1b'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { g.fillRect(i * 32, j * 32, 32, 32); g.fillRect(896 + i * 32, j * 32, 32, 32); } g.font = 'bold 92px "Barlow Semi Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 68); });
    const front = new THREE.MeshStandardMaterial({ map: face, roughness: 0.7 }), beam = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.44, 0.3, 1), [steel, steel, front, front, steel, steel]); // its long side lies across the road
    beam.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, top - 0.5); beam.up.set(0, 0, 1); beam.rotation.set(0, 0, a.yaw + Math.PI / 2); beam.castShadow = true; group.add(beam);
    for (const m of [face]) { m.center.set(0.5, 0.5); } const uv = beam.geometry.attributes.uv, turned = [[0, 0], [0, 1], [1, 0], [1, 1]]; // the two large faces of a box stand on their sides in a z-up world
    for (const f of [2, 3]) for (let v = 0; v < 4; v++) { const i = f * 4 + v, x = beam.geometry.attributes.position.getX(i) / (wide + 0.44) + 0.5, z = beam.geometry.attributes.position.getZ(i) + 0.5; uv.setXY(i, f === 3 ? x : 1 - x, z); void turned; }
    const s = c.loop ? 0 : end ? c.finish : c.start, h = c.half[at(c, Math.round(s / STEP))] + 1, pos: number[] = [], look: number[] = [], idx: number[] = [], N = 16; // checkered line on the road
    for (let i = 0; i <= N; i++) for (const d of [-0.6, 0, 0.6]) { const p = spot(c, s + d, -h + 2 * h * i / N); pos.push(p.x, p.y, groundAt(land.height, p.x, p.y)[0] + 0.03); look.push(i / N * 8, d / 0.6 / 2 + 0.5); }
    for (let i = 0; i < N; i++) for (const j of [0, 1]) { const o = i * 3 + j; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(look, 2)); g.setIndex(idx); g.computeVertexNormals();
    const check = sign(32, 32, q => { q.fillStyle = '#eceae4'; q.fillRect(0, 0, 32, 32); q.fillStyle = '#1b1b1b'; q.fillRect(0, 0, 16, 16); q.fillRect(16, 16, 16, 16); }); check.wrapS = check.wrapT = THREE.RepeatWrapping; check.magFilter = THREE.NearestFilter;
    const line = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: check, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); line.receiveShadow = true; line.renderOrder = -1; group.add(line);
  }
  const arrows = [1, -1].map(way => new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, map: sign(512, 256, g => { g.fillStyle = '#c2241c'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#fff'; g.lineWidth = 44; for (const x of [110, 256, 402]) { g.beginPath(); g.moveTo(x + way * 42, 28); g.lineTo(x - way * 42, 128); g.lineTo(x + way * 42, 228); g.stroke(); } }) }));
  for (const p of posts) if (p.kind === 'arrow') {
    box({ ...p, height: 1 }, steel); const m = new THREE.Mesh(new THREE.PlaneGeometry(p.halfY * 2, 1.7), arrows[p.way > 0 ? 0 : 1]), M = new THREE.Matrix4(), out = new THREE.Vector3(-Math.cos(p.yaw), -Math.sin(p.yaw), 0), up = new THREE.Vector3(0, 0, 1);
    M.makeBasis(new THREE.Vector3().crossVectors(up, out), up, out).setPosition(p.x + out.x * (p.halfX + 0.02), p.y + out.y * (p.halfX + 0.02), p.base + 1.05); m.matrixAutoUpdate = false; m.matrix.copy(M); m.castShadow = true; group.add(m);
    box({ ...p, base: p.base + 0.2, height: 1.7 }, steel);
  }
  return group;
}
