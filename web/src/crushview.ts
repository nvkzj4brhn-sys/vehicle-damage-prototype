// The window of the crash challenges, and the best results so far. The rules are in crush.ts; what is seen while driving is in pursuitview.ts.
import { money } from './career.ts';
import { CRUSHES, type Crush } from './crush.ts';

const KEY = 'crushBest';
export function bestCrush(): Record<string, number> { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}')).filter((e): e is [string, number] => typeof e[1] === 'number')); } catch { return {}; } }
export function keepCrush(id: string, n: number) { try { localStorage.setItem(KEY, JSON.stringify({ ...bestCrush(), [id]: Math.round(n) })); } catch { /* private window */ } }
/** 0 none, 1 bronze, 2 silver, 3 gold. */
export const medalOf = (c: Crush, n: number) => c.goals.filter(g => n >= g).length;
export interface CrushHooks { button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; vehicle(): string; open(): void; go(c: Crush): void }
export class CrushView {
  readonly dialog = document.getElementById('crushSetup') as HTMLDialogElement; private h: CrushHooks;
  constructor(h: CrushHooks) {
    this.h = h; document.getElementById('crushCancel')!.onclick = () => this.dialog.close(); this.dialog.onclick = e => { if (e.target === this.dialog) this.dialog.close(); };
    for (const b of document.querySelectorAll<HTMLElement>('.crushOpen')) b.onclick = () => { b.blur(); h.open(); };
  }
  show() {
    const best = bestCrush(); document.getElementById('crushList')!.replaceChildren(...CRUSHES.map(c => { const n = best[c.id] ?? 0, m = medalOf(c, n), b = this.h.button(c.name, () => { this.dialog.close(); this.h.go(c); }, c.id, `${c.about}. Bronze ${money(c.goals[0])}, silver ${money(c.goals[1])}, gold ${money(c.goals[2])}${n ? `. Your best: ${money(n)}` : ''}`), e = document.createElement('em'); e.textContent = '★'.repeat(m) + '☆'.repeat(3 - m); b.prepend(e); return b; }));
    if (!this.dialog.open) this.dialog.showModal(); this.dialog.scrollTop = 0;
  }
}
