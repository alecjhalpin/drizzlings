import { icon } from './icons.ts';
import { sfx } from './audio.ts';
import { cloudSprite } from './draw.ts';
import type { Expr } from './draw.ts';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => root.querySelector(sel) as T;
export const fmt = (n: number): string => Math.floor(n).toLocaleString('en-US');
export const show = (el: HTMLElement, on: boolean): void => { el.hidden = !on; };

export type Actions = Record<string, (el: HTMLElement) => void>;

/** One delegated listener per root: buttons carry data-act and the handler lives beside the markup. */
export function bind(root: HTMLElement, acts: () => Actions): void {
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    const f = acts()[el.dataset.act!];
    if (f) { sfx.tap(); f(el); }
  });
}

let sheetActs: Actions = {};
let onDismiss: (() => void) | null = null;
let modalBound = false;

export interface SheetOpts { label: string; tall?: boolean; acts: Actions; dismiss?: () => void }
export function sheet(html: string, o: SheetOpts): HTMLElement {
  const m = $('#modal');
  if (!modalBound) {
    modalBound = true;
    bind(m, () => ({ close: () => dismiss(), ...sheetActs }));
    m.addEventListener('click', (e) => { if (e.target === m) dismiss(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dismiss(); });
  }
  sheetActs = o.acts;
  onDismiss = o.dismiss ?? null;
  m.innerHTML = `<section class="sheet${o.tall ? ' tall' : ''}" role="dialog" aria-modal="true" aria-label="${o.label}" tabindex="-1">${html}</section>`;
  show(m, true);
  const s = m.firstElementChild as HTMLElement;
  s.focus({ preventScroll: true });
  return s;
}
/** Closes without running the dismiss handler. */
export function closeSheet(): void { const m = $('#modal'); show(m, false); m.innerHTML = ''; onDismiss = null; sheetActs = {}; }
export function dismiss(): void { const f = onDismiss; if (!f) return; closeSheet(); f(); }
export const sheetOpen = (): boolean => !$('#modal').hidden;

export const closeX = `<button class="x" data-act="close" aria-label="Close">${icon.x}</button>`;

let toastTimer = 0;
export function toast(text: string, ms = 1900): void {
  const t = $('#toast');
  t.textContent = text;
  show(t, false);
  void t.offsetWidth;
  show(t, true);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => show(t, false), ms);
}

export function cover(on: boolean): void {
  const c = $('#cover');
  c.innerHTML = on ? '<div class="spin" role="status" aria-label="Please wait"></div>' : '';
  show(c, on);
}

/** Browser builds have no ad network, so rewards are demonstrated with a clearly marked stand-in. */
export function demoAd(rewarded: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const c = $('#cover');
    let n = 3;
    c.innerHTML = `<div class="ad"><h2>Demo ad</h2><p>A real ${rewarded ? 'rewarded video' : 'ad'} plays here in the iPhone app.</p><div class="num">${n}</div></div>`;
    show(c, true);
    const t = setInterval(() => {
      n--;
      if (n > 0) { $('.num', c).textContent = String(n); return; }
      clearInterval(t);
      show(c, false);
      c.innerHTML = '';
      resolve(true);
    }, 800);
  });
}

export function hero(color: number, expr: Expr, px = 236): HTMLCanvasElement {
  const src = cloudSprite(color, expr, px);
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d')!.drawImage(src, 0, 0);
  c.className = 'hero';
  return c;
}
