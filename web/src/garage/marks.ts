// Pictures drawn for the player's car only: sponsors, the number plate and the race number. All the names are made up.
import * as THREE from 'three';

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; };
const done = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const FONT = '"Barlow Semi Condensed","Arial Narrow",sans-serif';

/** A race number: black on a white disc, or as chosen. */
export function numbered(n: string, look = 'none') {
  const [c, g] = canvas(256, 256), w = 256, ink = look === 'black' || look === 'plain' ? '#f5f4ef' : '#15161a';
  if (look !== 'plain') { g.fillStyle = look === 'black' ? '#15161a' : look === 'yellow' ? '#f0b90b' : '#f5f4ef'; g.strokeStyle = ink; g.lineWidth = 5; if (look === 'yellow') { g.fillRect(8, 8, 240, 240); g.strokeRect(16, 16, 224, 224); } else { g.beginPath(); g.arc(w / 2, w / 2, w * 0.48, 0, 7); g.fill(); g.beginPath(); g.arc(w / 2, w / 2, w * 0.455, 0, 7); g.stroke(); } }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${(n.length > 1 ? 158 : 190) * (look === 'plain' ? 1.3 : 1)}px ${FONT}`; if (look === 'plain') { g.lineJoin = 'round'; g.lineWidth = 18; g.strokeStyle = '#15161a'; g.strokeText(n, w / 2, w * 0.54); } g.fillStyle = ink; g.fillText(n, w / 2, w * 0.54); return done(c);
}

export const PLATES: Record<string, [string, string]> = { none: ['#eeeee9', '#15161a'], yellow: ['#f2c230', '#15161a'], black: ['#17181a', '#eeeee9'], blue: ['#17448f', '#f4f4f0'] };
/** `ratio`: width over height of the plate on this car. */
export function plate(text: string, look: string, ratio: number) {
  const h = 128, [c, g] = canvas(Math.round(h * ratio), h), [back, ink] = PLATES[look] ?? PLATES.none, w = c.width; g.fillStyle = back; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 100px ${FONT}`; const wide = g.measureText(text).width, by = Math.min(1.25, (w - 44) / wide); g.save(); g.translate(w / 2, h * 0.54); g.scale(by, 1); g.fillText(text, 0, 0); g.restore(); return done(c);
}

type Mark = [text: string, x: number, y: number, size: number, ink: string, back?: string];
const SPONSORS: Record<string, Mark[]> = { // places from 0 to 1, from nose to tail and from top to sill; size as a share of the height
  few: [['Node & Beam', 0.31, 0.3, 0.14, '#ffffff', '#15161a'], ['GRIP-O-MATIC', 0.31, 0.5, 0.12, '#15161a', '#f0b90b'], ['Curbside', 0.7, 0.36, 0.17, '#ffffff', '#c8160f']],
  race: [['BUMPER COLA', 0.5, 0.79, 0.3, '#ffffff', '#c8160f'], ['Node & Beam', 0.305, 0.2, 0.12, '#ffffff', '#15161a'], ['GRIP-O-MATIC', 0.305, 0.36, 0.11, '#15161a', '#f0b90b'], ['Slipstream Oil', 0.305, 0.52, 0.12, '#17448f', '#f5f4ef'], ['Curbside Tires', 0.69, 0.22, 0.15, '#f5f4ef', '#17448f'], ['LUGNUT', 0.69, 0.43, 0.16, '#15161a', '#f5f4ef'], ['Hold My Wrench', 0.94, 0.3, 0.1, '#15161a', '#f0b90b'], ['CRUMPLE', 0.06, 0.35, 0.12, '#f5f4ef', '#15161a']],
  retro: [['Slipstream', 0.33, 0.78, 0.34, '#f3e3c3'], ['MOTOR OIL', 0.63, 0.8, 0.2, '#f3e3c3']],
};
export function sponsors(kind: string, ratio: number) {
  const h = 256, [c, g] = canvas(Math.min(2048, Math.round(h * ratio)), h), w = c.width; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === 'retro') for (const [y, t, ink] of [[0.58, 0.05, '#e2700f'], [0.63, 0.34, '#1f4f63'], [0.97, 0.05, '#e2700f']] as const) { g.fillStyle = ink; g.fillRect(w * 0.16, y * h, w * 0.7, t * h); }
  for (const [text, x, y, size, ink, back] of SPONSORS[kind] ?? []) {
    const high = size * h; g.font = `${/^[A-Z -]+$/.test(text) ? '700' : 'italic 700'} ${high * 0.86}px ${FONT}`; const wide = g.measureText(text).width; if (back) { g.fillStyle = back; g.beginPath(); g.roundRect(x * w - wide / 2 - high * 0.25, y * h - high * 0.55, wide + high * 0.5, high * 1.1, high * 0.15); g.fill(); }
    g.fillStyle = ink; g.fillText(text, x * w, y * h + high * 0.05);
  }
  return done(c);
}

/** The part of a brake that does not turn: a block around the edge of the disc, on one side of the axle. For a wheel of 0.31 m; +y is outside. */
export function caliper(radius: number, front: boolean): THREE.BufferGeometry {
  const k = radius / 0.31, pos: number[] = [], idx: number[] = [], at = front ? Math.PI : 0, n = 10, ring: [number, number][] = [[0.1, 0.032], [0.146, 0.036], [0.162, 0.024], [0.162, -0.03], [0.1, -0.034], [0.1, 0.032]];
  for (let i = 0; i <= n; i++) { const a = at + (i / n - 0.5) * 1.05, thin = i === 0 || i === n ? 0.86 : 1; for (const [r, y] of ring) pos.push((0.13 + (r - 0.13) * thin) * Math.cos(a) * k, y * thin * k, (0.13 + (r - 0.13) * thin) * Math.sin(a) * k); }
  const m = ring.length; for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const a = i * m + j, b = a + m; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  for (const i of [0, n]) for (let j = 1; j + 2 < m; j++) idx.push(i * m, i * m + j, i * m + j + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const flat = g.toNonIndexed(); flat.computeVertexNormals(); return flat;
}
