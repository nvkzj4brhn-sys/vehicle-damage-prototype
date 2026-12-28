// The picture of the off-road map's fine ground: rocks, ledges, logs and mud, and the boards at the trails. The shapes come from offroad.ts.
import * as THREE from 'three';
import { dice, groundAt, noise, type Land } from './land.ts';
import { boardsOf, HUES, LEVELS, patchAt, TONES, TRIALS, type Board, type Patch } from './offroad.ts';
import { beside } from './longroad.ts';
import { HOLE, RutView, type Ruts } from './ruts.ts';
import { grain } from './yardview.ts';

const CHUNK = 54, NEAR = 26, MID = 70, FAR = 170, RING = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [2, -2], [-2, 2], [-2, -2]];
const SAND = new THREE.Color(0.40, 0.215, 0.11), MUD = new THREE.Color(0.085, 0.05, 0.03), WET = new THREE.Color(0.15, 0.095, 0.06), WOOD = new THREE.Color('#5b4a3e'), ROCK = ['#b5714a', '#a4644a', '#c08a63', '#9a6f5c', '#b78363', '#8f5a45'].map(c => new THREE.Color(c)), PALE = new THREE.Color('#cf9d75'), DEEP = new THREE.Color('#9c5438');

/** `out`: how far a place stands out over the ground around it, metres. */
function paint(x: number, y: number, h: number, out: number, stone: number, c: THREE.Color) {
  const speck = 0.93 + 0.14 * dice(Math.round(x * 5), Math.round(y * 5)), wave = noise(x / 5, y / 5);
  if (stone >= 10) c.copy(ROCK[stone % ROCK.length]).multiplyScalar(0.84 + 0.28 * (stone / 255));
  else if (stone === TONES.mud) c.copy(MUD).lerp(WET, Math.max(0, Math.min(1, 0.5 + out * 5 + wave)));
  else if (stone === TONES.wood) c.copy(WOOD).multiplyScalar(0.8 + 0.35 * dice(Math.round(y * 2.2), Math.round(x * 0.2)));
  else if (stone === TONES.slab || stone === TONES.red) c.copy(DEEP).lerp(PALE, Math.max(0, Math.min(1, 0.5 + 0.42 * Math.sin(h * (stone === TONES.red ? 4.2 : 7) + wave * 2.6) + 0.3 * noise(x / 1.4, y / 1.4)))); // layers in the rock
  else c.copy(SAND).multiplyScalar(0.92 + 0.3 * noise(x / 3.5, y / 3.5));
  return c.multiplyScalar(speck * Math.max(0.42, Math.min(1.16, 0.98 + out * 3)));
}

/** What lies on the ground of an obstacle is painted; the ground itself looks like the wide one around it. */
const bare = (stone: number) => stone === TONES.sand || stone === TONES.road || stone === TONES.dune;
/** A finer piece of ground: near the camera with every height, further off with every second and fourth, and from far away all in one. */
class Fine {
  private tiles: { ci: number; cj: number; x: number; y: number; looks: (THREE.Mesh | undefined)[]; made: boolean[] }[] = []; private whole: THREE.Mesh; private l: Patch; private group: THREE.Group; private material: THREE.Material; private order: number;
  constructor(l: Patch, group: THREE.Group, material: THREE.Material, order: number) {
    this.l = l; this.group = group; this.material = material; this.order = order; this.whole = this.piece(0, 0, l.along - 1, l.across - 1, Math.round(1.6 / l.cell));
    for (let cj = 0; cj < l.across - 1; cj += CHUNK) for (let ci = 0; ci < l.along - 1; ci += CHUNK) this.tiles.push({ ci, cj, x: l.left + (ci + CHUNK / 2) * l.cell, y: l.low + (cj + CHUNK / 2) * l.cell, looks: [], made: [] });
  }
  private piece(ci: number, cj: number, endI: number, endJ: number, step: number) {
    const { along, across, cell, left, low, height: h } = this.l, across1 = across - 1, along1 = along - 1, is: number[] = [], js: number[] = [], pos: number[] = [], normal: number[] = [], hue: number[] = [], uv: number[] = [], idx: number[] = [], c = new THREE.Color(), site = this.l.site, tint: number[] = [], far: number[] = [], pale: number[] = [];
    for (let i = ci; i < endI; i += step) is.push(i); is.push(endI); for (let j = cj; j < endJ; j += step) js.push(j); js.push(endJ);
    for (const j of js) for (const i of is) {
      const o = j * along + i, x = left + i * cell, y = low + j * cell, a = Math.min(i, step), b = Math.min(along1 - i, step), d = Math.min(j, step), e = Math.min(across1 - j, step), sx = (h[o + b] - h[o - a]) / ((a + b) * cell), sy = (h[o + e * along] - h[o - d * along]) / ((d + e) * cell), k = 1 / Math.hypot(sx, sy, 1);
      pos.push(x, y, h[o]); normal.push(-sx * k, -sy * k, k); let around = 0; for (const [p, q] of RING) around += h[Math.min(across1, Math.max(0, j + q)) * along + Math.min(along1, Math.max(0, i + p))];
      paint(x, y, h[o], h[o] - around / RING.length, this.l.stone[o], c); if (site !== undefined) { const s = this.l.stone[o]; tint.push(c.r, c.g, c.b, +!bare(s)); far.push(beside(site, x, y)); pale.push(+(s === TONES.dune)); continue; } hue.push(c.r, c.g, c.b); uv.push((x + h[o] * 0.7) / 2.5, (y + h[o] * 0.7) / 2.5); // steep faces keep their grain
    }
    const n = is.length, m = js.length; for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); } // with step 1 the same triangles as in groundAt
    const rim: number[] = []; for (let i = 0; i < n; i++) rim.push(i); for (let j = 1; j < m; j++) rim.push(j * n + n - 1); for (let i = n - 2; i >= 0; i--) rim.push((m - 1) * n + i); for (let j = m - 2; j > 0; j--) rim.push(j * n);
    const from = pos.length / 3; for (const v of rim) { pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2] - 0.7); normal.push(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]); if (site !== undefined) { tint.push(...tint.slice(v * 4, v * 4 + 4)); far.push(far[v]); pale.push(pale[v]); continue; } hue.push(hue[v * 3], hue[v * 3 + 1], hue[v * 3 + 2]); uv.push(uv[v * 2], uv[v * 2 + 1]); } // hangs down all around, hiding gaps to coarser neighbours
    rim.forEach((a, k) => { const b = rim[(k + 1) % rim.length], s = from + k, t = from + (k + 1) % rim.length; idx.push(a, s, b, b, s, t); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); if (site !== undefined) { g.setAttribute('paint', new THREE.Float32BufferAttribute(tint, 4)); g.setAttribute('beside', new THREE.Float32BufferAttribute(far, 1)); g.setAttribute('woods', new THREE.Float32BufferAttribute(pale, 1)); } else { g.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); } g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.material); mesh.receiveShadow = true; mesh.castShadow = step < 4; mesh.renderOrder = this.order; this.group.add(mesh); return mesh;
  }
  /** `due`: what one of all of them may build in this picture; `all`: everything at once, before a drive begins. */
  look(x: number, y: number, all: boolean): { far: number; build: () => void } | undefined {
    const { l } = this, off = Math.hypot(Math.max(l.left - x, 0, x - l.left - l.along * l.cell), Math.max(l.low - y, 0, y - l.low - l.across * l.cell)), far = off > FAR || !this.tiles.every(t => t.made.some(Boolean)); let best: { far: number; build: () => void } | undefined;
    this.whole.visible = far; if (off > FAR + 30) { for (const t of this.tiles) for (const m of t.looks) if (m) m.visible = false; return; }
    for (const t of this.tiles) {
      const d = Math.max(0, Math.hypot(t.x - x, t.y - y) - CHUNK * l.cell / 2), now = t.looks.findIndex(m => m?.visible), want = d < NEAR + (now === 0 ? 5 : 0) ? 0 : d < MID + (now === 1 ? 5 : 0) ? 1 : 2, build = () => { t.looks[want] = this.piece(t.ci, t.cj, Math.min(t.ci + CHUNK, l.along - 1), Math.min(t.cj + CHUNK, l.across - 1), [1, 2, 4][want]); t.made[want] = true; };
      if (!t.made[want]) { if (all) build(); else { const first = t.made.some(Boolean) ? d + 60 : d; if (!best || first < best.far) best = { far: first, build }; } }
      const show = far ? -1 : t.made[want] ? want : t.made.findIndex(Boolean); for (let k = 0; k < 3; k++) if (t.looks[k]) t.looks[k]!.visible = k === show;
    }
    return best;
  }
}

/** The fine ground, with holes where wheels have pressed it; or those places. */
function earth(map: THREE.Texture, rut: boolean, at?: number[]) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map }); m.customProgramCacheKey = () => `earth${rut}${at ?? ''}`;
  m.onBeforeCompile = s => {
    if (!rut) Object.assign(s.uniforms, HOLE.uniforms); const own = rut ? 'varying float vPressed;' : 'varying vec3 vPlace;';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${rut ? 'attribute float pressed; ' : ''}${own}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${rut ? 'vPressed = pressed;' : 'vPlace = (modelMatrix * vec4(position, 1.0)).xyz;'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${own}${rut ? '' : HOLE.head}`).replace('#include <map_fragment>', `${rut ? '' : HOLE.test('vPlace', at)}\n#include <map_fragment>\n${rut ? 'diffuseColor.rgb *= vPressed > 0.0 ? 1.0 - 0.5 * smoothstep(0.02, 0.9, vPressed) : 1.0 - 0.9 * max(vPressed, -0.4);' : ''}`);
  };
  return m;
}

export class OffroadView {
  group = new THREE.Group(); readonly ruts: RutView; private fine: Fine[];
  constructor(land: Land, order: number, marks: number, ruts: Ruts, sand: THREE.Material, [own, ownRut]: THREE.Material[], at?: number[]) {
    const map = grain(), material = earth(map, false, at), place = [0, 0, 0];
    this.ruts = new RutView(ruts, land, { mud: earth(map, true), sand, site: ownRut }, order, (x, y, z, c) => { const lanes = patchAt(land.patches, x, y); if (!lanes) { paint(x, y, groundAt(land.height, x, y, place)[0], 0, TONES.sand, c); return TONES.sand; } const { along, across, cell, left, low, height: h } = lanes, i = Math.max(3, Math.min(along - 4, Math.round((x - left) / cell))), j = Math.max(3, Math.min(across - 4, Math.round((y - low) / cell))); let around = 0; for (const [p, q] of RING) around += h[(j + q) * along + i + p]; paint(x, y, z, z - around / RING.length, lanes.stone[j * along + i], c); return lanes.stone[Math.round((y - low) / cell) * along + Math.round((x - left) / cell)]; }); this.group.add(this.ruts.group);
    this.fine = land.patches!.map(p => new Fine(p, this.group, p.site === undefined ? material : own, order)); this.boards(boardsOf(land), order); this.lines(land, marks);
  }
  look(x: number, y: number, all = false) { let first: { far: number; build: () => void } | undefined; for (const f of this.fine) { const d = f.look(x, y, all); if (d && (!first || d.far < first.far)) first = d; } first?.build(); this.ruts.look(x, y, all); }

  /** Solid boards of wood, with the name of the trail, how hard it is and what waits there. */
  private boards(list: Board[], order: number) {
    const texts = [...new Set(list.map(b => b.text.join('|')))], cols = 4, W = 512, H = 256, rows = Math.ceil(texts.length / cols), canvas = document.createElement('canvas'); canvas.width = cols * W; canvas.height = rows * H; const g = canvas.getContext('2d')!, font = getComputedStyle(document.body).fontFamily; g.textAlign = 'center'; g.textBaseline = 'middle';
    texts.forEach((t, k) => {
      const [title, more, hue] = t.split('|'), x = (k % cols) * W, y = Math.floor(k / cols) * H, cx = x + W / 2; g.fillStyle = hue; g.fillRect(x, y, W, H); g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.strokeRect(x + 12, y + 12, W - 24, H - 24);
      if (title === 'FINISH') { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(x + i * 32, y + j * 32, 32, 32); g.fillRect(x + i * 32, y + H - 64 + j * 32, 32, 32); } }
      g.fillStyle = '#fff'; g.font = `800 ${more ? 86 : 118}px ${font}`; g.fillText(title, cx, y + (more ? 100 : 134), W - 60); if (more) { g.font = `600 44px ${font}`; g.fillText(more, cx, y + 186, W - 60); }
    });
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const pos: number[] = [], uv: number[] = [], normal: number[] = [], hue: number[] = [], idx: number[] = [], quad = (a: number[], ux: number[], up: number[], n: number[], cell: number[], c: number) => { const o = pos.length / 3; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(a[0] + ux[0] * i + up[0] * j, a[1] + ux[1] * i + up[1] * j, a[2] + ux[2] * i + up[2] * j); normal.push(...n); uv.push(cell[0] + (cell[2] - cell[0]) * i, cell[1] + (cell[3] - cell[1]) * j); hue.push(c, c, c); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const b of list) {
      const k = texts.indexOf(b.text.join('|')), i = k % cols, j = Math.floor(k / cols), fx = Math.cos(b.yaw), fy = Math.sin(b.yaw), sx = -fy, sy = fx, t = b.thick, w = b.half, z = b.z - 0.6, top = b.z + b.high, full = [i / cols, 1 - (j + 1) / rows, (i + 1) / cols, 1 - j / rows], edge = [(i + 0.004) / cols, 1 - (j + 0.99) / rows, (i + 0.008) / cols, 1 - (j + 0.985) / rows], low = top - w; // the picture is twice as wide as high
      for (const s of [1, -1]) { quad([b.x + fx * t * s + sx * -w * s, b.y + fy * t * s + sy * -w * s, low], [sx * 2 * w * s, sy * 2 * w * s, 0], [0, 0, w], [fx * s, fy * s, 0], full, 1); quad([b.x + fx * t * s + sx * -w * s, b.y + fy * t * s + sy * -w * s, z], [sx * 2 * w * s, sy * 2 * w * s, 0], [0, 0, low - z], [fx * s, fy * s, 0], edge, 0.4); quad([b.x + sx * w * s + fx * t * s, b.y + sy * w * s + fy * t * s, z], [-fx * 2 * t * s, -fy * 2 * t * s, 0], [0, 0, top - z], [sx * s, sy * s, 0], edge, 0.5); }
      quad([b.x - fx * t - sx * w, b.y - fy * t - sy * w, top], [fx * 2 * t, fy * 2 * t, 0], [sx * 2 * w, sy * 2 * w, 0], [0, 0, 1], edge, 0.8);
    }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g2.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3)); g2.setIndex(idx);
    const m = new THREE.Mesh(g2, new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; m.renderOrder = order; this.group.add(m);
  }
  /** Where the clock starts and stops: a line sprayed across the ground. */
  private lines(land: Land, order: number) {
    const pos: number[] = [], hue: number[] = [], idx: number[] = [], c = new THREE.Color();
    for (const t of TRIALS) for (const end of [0, 1]) { const w = t.way, [p, q] = end ? [w[w.length - 1], w[w.length - 2]] : [w[0], w[1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, half = Math.min(t.wide / 2, 5), n = Math.ceil(half * 2 / 0.4);
      for (let k = 0; k <= n; k++) { const s = -half + 2 * half * k / n; for (const d of [-0.16, 0.16]) { const x = p[0] - uy * s + ux * d, y = p[1] + ux * s + uy * d; pos.push(x, y, groundAt(land.height, x, y)[0] + 0.03); c.set(end ? (k % 4 < 2 ? '#ffffff' : '#1b1b1b') : HUES[t.level]); hue.push(c.r, c.g, c.b); } if (k) { const o = pos.length / 3 - 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o, o + 2, o + 1, o + 1, o + 2, o + 3); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 })); m.renderOrder = order; this.group.add(m);
  }
}
