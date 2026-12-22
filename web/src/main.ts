import carJson from '../../cars/sedan.json';
import bodyJson from '../../cars/sedan.body.json';
import { PRESETS } from './presets.ts';
import { Scene, type View } from './scene.ts';
import { NO_INPUT, type CarFile, type Controls } from './sim.ts';
import type { FromWorker, Snapshot, ToWorker } from './worker.ts';
import PhysicsWorker from './worker.ts?worker&inline';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RATES = [1, 0.25, 0.1, 0.025];
const SPINS = ['spin0', 'spin1', 'spin2', 'spin3', 'spin4', 'spin5', 'spin6', 'spin7'] as const; // four per car
const DELAY = 25; // ms: draw slightly in the past so there is always a snapshot on both sides

function start() {
  let scene: Scene;
  try { scene = new Scene($<HTMLCanvasElement>('view'), carJson as CarFile, bodyJson); }
  catch { return fail('This browser could not start 3D graphics. Turn on hardware acceleration or try another browser.'); }

  const worker = new PhysicsWorker();
  const send = (m: ToWorker) => worker.postMessage(m);
  let preset = PRESETS[0], run = 0, rate = 1, paused = false, view: View = 'body', maxDent = 0, otherDent = 0;
  let snaps: Snapshot[] = [];

  worker.onerror = () => fail('The physics could not start in this browser.');
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (data.type === 'error') return fail(data.message);
    if (data.run !== run) return;
    snaps.push(data);
    if (snaps.length > 12) snaps.shift();
    maxDent = Math.max(maxDent, data.stats.dent); otherDent = Math.max(otherDent, data.stats.otherDent);
  };

  const speed = $<HTMLInputElement>('speed');
  const auto = $<HTMLInputElement>('auto');
  const crash = () => {
    scene.repair();
    snaps = []; maxDent = otherDent = 0; paused = false; run++;
    send({ type: 'rate', rate });
    send({ type: 'start', preset: preset.id, speed: preset.drive ? 0 : Number(speed.value), run });
    sync();
  };
  const choose = (i: number) => {
    preset = PRESETS[i];
    if (!preset.drive) speed.value = String(preset.speed);
    document.body.classList.toggle('drive', !!preset.drive);
    $('crash').textContent = preset.drive ? 'Repair car' : 'Crash again';
    send({ type: 'autoSlow', on: auto.checked && !preset.drive });
    scene.setPreset(preset);
    crash();
  };
  const setRate = (r: number) => { rate = r; send({ type: 'rate', rate: paused ? 0 : rate }); sync(); };
  const pause = () => { paused = !paused; send({ type: 'rate', rate: paused ? 0 : rate }); sync(); };
  const setView = (v: View) => { view = v; scene.setView(v); sync(); };

  $('presets').append(...PRESETS.map((p, i) => button(p.name, () => choose(i), p.id)));
  $('rates').append(...RATES.map(r => button(r === 1 ? 'Real time' : `1/${1 / r}`, () => setRate(r), String(r))));
  $('views').append(...(['body', 'both', 'beams'] as View[]).map(v => button({ body: 'Body', both: 'X-ray', beams: 'Beams' }[v], () => setView(v), v)));
  $('crash').onclick = crash;
  $('pause').onclick = pause;
  $('camera').onclick = () => scene.switchCamera();
  auto.onchange = () => send({ type: 'autoSlow', on: auto.checked && !preset.drive });
  speed.oninput = sync;
  speed.onchange = crash;
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(), i = Number(k); // 0 is free drive
    if (/^\d$/.test(k) && PRESETS[i]) choose(i);
    else if (k === 'r') crash();
    else if (k === 'p') pause();
    else if (k === 't') setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]);
    else if (k === 'b') setView(view === 'body' ? 'both' : view === 'both' ? 'beams' : 'body');
    else if (k === 'c') scene.switchCamera();
  });

  // Driving: held keys and held on-screen pedals feed the same controls.
  const KEYS: Record<string, keyof typeof held> = {
    KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand',
  };
  const held = { gas: false, brake: false, left: false, right: false, hand: false };
  let sent = JSON.stringify(NO_INPUT);
  const steerCar = () => {
    const c: Controls = { gas: +held.gas, brake: +held.brake, steer: +held.left - +held.right, handbrake: +held.hand };
    if (JSON.stringify(c) !== sent) { sent = JSON.stringify(c); send({ type: 'controls', controls: c }); }
  };
  const release = () => { for (const k in held) held[k as keyof typeof held] = false; steerCar(); };
  const key = (e: KeyboardEvent, down: boolean) => {
    const k = KEYS[e.code];
    if (!k || !preset.drive || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // Space would press the focused button, arrows would scroll or move the slider
    held[k] = down; steerCar();
  };
  addEventListener('keydown', e => key(e, true));
  addEventListener('keyup', e => key(e, false));
  addEventListener('blur', release);
  for (const b of $('pedals').querySelectorAll<HTMLElement>('button')) {
    const k = b.dataset.k as keyof typeof held;
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); held[k] = true; steerCar(); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { held[k] = false; steerCar(); };
    b.oncontextmenu = e => e.preventDefault();
  }

  function sync() {
    const press = (id: string, on: string) => { for (const b of $(id).children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === on)); };
    press('presets', preset.id); press('rates', String(rate)); press('views', view);
    $('speedOut').textContent = `${speed.value} km/h`;
    $('pause').textContent = paused ? 'Resume' : 'Pause';
  }

  let shown = 0;
  function frame(now: number) {
    requestAnimationFrame(frame);
    const at = performance.timeOrigin + performance.now() - DELAY;
    const b = snaps.find(s => s.at >= at) ?? snaps.at(-1);
    if (b) {
      const a = snaps[snaps.indexOf(b) - 1];
      let pos = b.pos;
      if (a && at > a.at && at < b.at) {
        const u = (at - a.at) / (b.at - a.at);
        pos = a.pos.map((v, i) => v + (b.pos[i] - v) * u);
      }
      const t = b.stats, was = a?.stats ?? t, u = a ? Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))) : 1;
      scene.update(pos, b.strain, SPINS.map(k => blendAngle(was[k], t[k], u)), b.asleep);
      if (now - shown > 90) { shown = now; readout(b); }
    }
    scene.render();
  }

  function readout(s: Snapshot) {
    const t = s.stats, e = t.startEnergy || 1;
    $('v').textContent = (Math.hypot(t.vx, t.vy) * 3.6).toFixed(0);
    $('dent').textContent = (maxDent * 100).toFixed(0);
    $('g').textContent = t.peakG.toFixed(0);
    $('broken').textContent = String(t.brokenBeams);
    $('gear').textContent = t.gear < 0 ? 'R' : String(t.gear);
    $('rpm').textContent = String(Math.round(t.rpm / 50) * 50);
    $('engine').textContent = `${Math.round(t.engine * 100)}%`;
    const partsLine = (car: number) => {
      const named = (state: number) => (carJson as CarFile).parts.filter((_, i) => s.parts[car][i] === state).map(p => p.label).join(', ');
      const loose = named(1), off = named(2);
      return [off && `Came off: ${off}.`, loose && `Hanging loose: ${loose}.`].filter(Boolean).join(' ') || 'All parts attached.';
    };
    $('parts').textContent = partsLine(0);
    $('otherCar').hidden = s.parts.length < 2;
    if (s.parts.length > 1) $('otherCar').textContent = `Blue car: dent ${(otherDent * 100).toFixed(0)} cm. ${partsLine(1)}`;
    const energy = { moving: t.kinetic, bent: t.plastic + t.fracture, other: t.damping + t.friction + Math.max(t.stored, 0) };
    for (const [id, v] of Object.entries(energy)) {
      const pct = Math.min(100, Math.max(0, v / e * 100));
      $(id).style.width = `${pct}%`; $(id + 'Out').textContent = `${pct.toFixed(0)}%`;
    }
    $('status').textContent = paused ? 'Paused'
      : s.behind ? 'Playing slower than real time: this device is at its limit'
      : `${s.rate === 1 ? 'Real time' : `Slow motion, 1/${Math.round(1 / s.rate)}`}. Physics uses ${(s.load * 100).toFixed(0)}% of real time`;
    document.body.dataset.time = t.time.toFixed(3);
    document.body.dataset.run = `${preset.id}-${s.run}`; // lets the browser test tell runs apart
  }

  choose(0);
  requestAnimationFrame(frame);
}

function blendAngle(a: number, b: number, u: number) {
  const d = ((b - a + 3 * Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * u;
}
function button(label: string, act: () => void, v: string) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label; b.dataset.v = v; b.onclick = act;
  return b;
}
function fail(message: string) { $('fail').textContent = message; $('fail').hidden = false; }

start();
