// The physics on several cores of the processor: one program in several workers that look at the same memory. How the work is shared out is in physics/src/cores.cpp.
// A browser allows such memory only on a page that is closed off from others, see public/isolate.js; everywhere else the physics runs on one core, with the same results.

/** What sim.ts uses of a physics program. */
export type Physics = Record<string, unknown> & { HEAPF32: Float32Array; HEAPF64: Float64Array; HEAP32: Int32Array; HEAPU8: Uint8Array };
interface Seat { module: WebAssembly.Module; memory: WebAssembly.Memory; stack: number; own: number }
const STACK = 1 << 18;

/** What the program asks of its surroundings: more memory, and hardly anything else. Also the whole code of a helper, so it may only use what is in it. */
function surroundings(memory: WebAssembly.Memory) {
  const calls: Record<string, unknown> = {
    memory, emscripten_get_now: () => performance.now(), abort: () => { throw new Error('The physics has stopped'); }, __cxa_throw: () => { throw new Error('The physics has stopped'); },
    emscripten_memcpy_big: (to: number, from: number, n: number) => { new Uint8Array(memory.buffer).copyWithin(to >>> 0, from >>> 0, (from >>> 0) + (n >>> 0)); },
    emscripten_resize_heap: (size: number) => { const need = Math.max(size >>> 0, Math.min(memory.buffer.byteLength * 1.2, (size >>> 0) + 1e8)); try { memory.grow(Math.ceil((need - memory.buffer.byteLength) / 65536)); return 1; } catch { try { memory.grow(Math.ceil(((size >>> 0) - memory.buffer.byteLength) / 65536)); return 1; } catch { return 0; } } },
  };
  return calls;
}
/** Fills in whatever else is on the list: nothing the physics ever gets to. */
function importsOf(module: WebAssembly.Module, calls: Record<string, unknown>) { const env: Record<string, unknown> = { ...calls }; for (const i of WebAssembly.Module.imports(module)) if (i.kind === 'function') env[i.name] ??= () => 0; return { env } as WebAssembly.Imports; }
function helper(seat: Seat, around: typeof surroundings, imports: typeof importsOf) {
  const x = new WebAssembly.Instance(seat.module, imports(seat.module, around(seat.memory))).exports as Record<string, any>; x.__stack_pointer.value = seat.stack; x.__wasm_init_tls(seat.own); x.cores_help();
}
/** The code of a helper as text, for a worker of its own. */
const CODE = `const around=${surroundings.toString()};const imports=${importsOf.toString()};const helper=${helper.toString()};`;
/** Starts a helper; gives back what ends it. */
export type Spawn = (code: string, seat: Seat) => () => void;
const inBrowser: Spawn = (code, seat) => { const at = URL.createObjectURL(new Blob([`${code}onmessage=e=>helper(e.data,around,imports);`], { type: 'text/javascript' })), w = new Worker(at); w.postMessage(seat); return () => w.terminate(); };

/** Whether this page may share memory between workers at all. */
export const canShare = () => typeof SharedArrayBuffer !== 'undefined' && (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;
/** How many helpers there should be at most: one core stays free for the picture, one for everything else. A processor says twice as many as it has if each works on two things at once, so beyond four only half of them count. How many of these are worth it, `Crew` finds out. */
export const helpersFor = (cores: number) => Math.max(0, Math.min(6, cores > 2 ? Math.max(Math.min(4, cores - 2), Math.floor(cores / 2)) : 0));

/** Finds out how many helpers are worth it, while they work: a core that is busy with something else makes all the others wait. Now and then it tries one more or one less for a moment, in turn with what there is, and keeps what was faster. When much is happening all of a sudden, all of them come at once. */
export class Crew {
  now: number; private up = false; private at = 0; private trial = -1; private spent = [0, 0]; private steps = [0, 0]; private readonly most: number; private readonly every: number; private busy = 0; private calm = 0;
  constructor(most: number, every = 150) { this.most = this.now = most; this.every = every; }
  /** After `steps` steps that took `ms`; gives back how many helpers the next ones should have. */
  next(steps: number, ms: number): number {
    if (!this.most || steps <= 0) return this.now; this.busy += (ms / (steps * 0.5) - this.busy) * 0.2; if (this.calm > 0) this.calm--;
    if (this.busy > 0.5 && this.now < this.most && !this.calm) { this.calm = this.every * 25; this.trial = -1; this.at = 0; return (this.now = this.most); } // a step is half a millisecond
    if (this.trial < 0) { if (++this.at < (this.busy > 0.5 ? this.every / 3 : this.every)) return this.now; this.at = 0; this.up = this.now === 0 || (this.now < this.most && !this.up); this.trial = this.now + (this.up ? 1 : -1); this.spent = [0, 0]; this.steps = [0, 0]; return this.trial; }
    const other = this.at++ % 2 === 0; this.spent[+other] += ms; this.steps[+other] += steps;
    if (this.at < 40) return other ? this.now : this.trial;
    if (this.steps[0] && this.steps[1] && this.spent[1] / this.steps[1] < this.spent[0] / this.steps[0] * 0.96) { if (this.busy > 0.5 && this.trial < this.now) this.calm = this.every * 200; this.now = this.trial; } // fewer are better even when much is happening: something else needs those cores
    this.trial = -1; this.at = 0; return this.now;
  }
}

const named = (x: Record<string, any>, memory: WebAssembly.Memory): Physics => {
  let seen: ArrayBufferLike | undefined; const views: Record<string, unknown> = {}, look = () => { if (seen !== memory.buffer) { seen = memory.buffer; views.HEAPF32 = new Float32Array(seen); views.HEAPF64 = new Float64Array(seen); views.HEAP32 = new Int32Array(seen); views.HEAPU8 = new Uint8Array(seen); } return views; }; // after it has asked for more memory, the old views are of no use
  const p = Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === 'function').map(([k, v]) => [`_${k}`, v])); for (const k of ['HEAPF32', 'HEAPF64', 'HEAP32', 'HEAPU8']) Object.defineProperty(p, k, { get: () => look()[k], enumerable: true }); return p as unknown as Physics;
};
/** The physics on the core that asks for it. */
export async function onOne(bytes: BufferSource): Promise<Physics> {
  const module = await WebAssembly.compile(bytes); let memory: WebAssembly.Memory | undefined; const calls = surroundings(new Proxy({} as WebAssembly.Memory, { get: (_, k) => { const v = (memory as unknown as Record<string | symbol, unknown>)[k]; return typeof v === 'function' ? v.bind(memory) : v; } })); delete calls.memory;
  const x = (await WebAssembly.instantiate(module, importsOf(module, calls))).exports as Record<string, any>; memory = x.memory as WebAssembly.Memory; (x.__wasm_call_ctors ?? x._initialize)?.(); return named(x, memory);
}
/** On that one and `helpers` others. */
export async function onSeveral(bytes: BufferSource, helpers: number, spawn: Spawn = inBrowser): Promise<Physics> {
  const module = await WebAssembly.compile(bytes); let memory: WebAssembly.Memory | undefined; for (const most of [32768, 24576, 16384]) try { memory = new WebAssembly.Memory({ initial: 1024, maximum: most, shared: true }); break; } catch { /* a phone may not have as much */ } if (!memory) throw new Error('No room');
  const shared = memory, calls = surroundings(shared); let x: Record<string, any> = {}; calls.__emscripten_init_main_thread_js = (at: number) => x._emscripten_thread_init(at, 1, 1, 0);
  x = (await WebAssembly.instantiate(module, importsOf(module, calls))).exports as Record<string, any>; x.__wasm_init_tls(x.malloc(x.__tls_size.value + 64) + 63 & ~63); x.__wasm_call_ctors();
  const p = named(x, shared);
  const ends: (() => void)[] = []; for (let i = 0; i < helpers; i++) { const at = x.malloc(STACK + x.__tls_size.value + 64), own = at + STACK + 63 & ~63; ends.push(spawn(CODE, { module, memory: shared, stack: at + STACK & ~15, own })); } x.cores_use(helpers);
  p.end = () => ends.forEach(f => f()); return p;
}
