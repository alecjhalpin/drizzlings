import { BEADS } from '../core/palette.ts';
import type { LevelDef } from '../core/level.ts';

export const INK = '#2B2F63';
export type Expr = 'idle' | 'happy' | 'sleepy' | 'worried' | 'hidden' | 'blank';

const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number): string => {
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
export const isDark = (h: string): boolean => { const [r, g, b] = rgb(h); return r * 0.3 + g * 0.59 + b * 0.11 < 150; };

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
}

const cache = new Map<string, HTMLCanvasElement>();
export const clearSprites = (): void => cache.clear();
const memo = (key: string, make: () => HTMLCanvasElement): HTMLCanvasElement => {
  let c = cache.get(key);
  if (!c) { c = make(); cache.set(key, c); }
  return c;
};

/** Cloud body proportions: width 1, height CLOUD_H. */
export const CLOUD_H = 0.8;
const PUFFS: [number, number, number][] = [
  [0.21, 0.55, 0.17], [0.38, 0.36, 0.2], [0.62, 0.31, 0.21], [0.8, 0.53, 0.17], [0.5, 0.56, 0.26],
  [0.2, 0.67, 0.14], [0.81, 0.67, 0.14],
];
function body(g: CanvasRenderingContext2D, w: number, grow: number): void {
  g.beginPath();
  for (const [x, y, r] of PUFFS) { g.moveTo((x + r) * w + grow, y * w); g.arc(x * w, y * w, r * w + grow, 0, 7); }
  g.roundRect(0.08 * w - grow, 0.5 * w - grow, 0.84 * w + grow * 2, 0.29 * w + grow * 2, 0.145 * w + grow);
  g.fill();
}

/** A drizzling: puffy body, small face, room below for its bead count. */
export function cloudSprite(color: number, expr: Expr, px: number): HTMLCanvasElement {
  return memo(`c${color}|${expr}|${px}`, () => {
    const pad = px * 0.06;
    const [c, g] = makeCanvas(px + pad * 2, px * CLOUD_H + pad * 2);
    g.translate(pad, pad);
    const base = expr === 'hidden' ? '#7D86A8' : BEADS[color].hex;
    const dark = isDark(base);
    g.fillStyle = mix(base, INK, dark ? 0.45 : 0.38);
    body(g, px, px * 0.028);
    const grad = g.createLinearGradient(0, px * 0.1, 0, px * 0.8);
    grad.addColorStop(0, mix(base, '#ffffff', dark ? 0.32 : 0.45));
    grad.addColorStop(0.5, base);
    grad.addColorStop(1, mix(base, INK, 0.13));
    g.fillStyle = grad;
    body(g, px, 0);
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath(); g.ellipse(px * 0.56, px * 0.185, px * 0.085, px * 0.035, -0.35, 0, 7); g.fill();
    g.beginPath(); g.ellipse(px * 0.31, px * 0.255, px * 0.05, px * 0.024, -0.6, 0, 7); g.fill();
    if (expr !== 'hidden' && expr !== 'blank') drawFace(g, px, expr, dark);
    return c;
  });
}

/** Face for a cloud whose body is `px` wide, drawn at the cloud's own origin. */
export function drawFace(g: CanvasRenderingContext2D, px: number, expr: Expr, dark: boolean): void {
    const ey = px * 0.385, ex = px * 0.115;
    const eye = dark ? '#ffffff' : INK;
    g.strokeStyle = g.fillStyle = eye;
    g.lineWidth = px * 0.03;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      const x = px * 0.5 + s * ex;
      g.beginPath();
      if (expr === 'happy') { g.arc(x, ey + px * 0.018, px * 0.036, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); }
      else if (expr === 'sleepy') { g.arc(x, ey - px * 0.012, px * 0.036, Math.PI * 0.1, Math.PI * 0.9); g.stroke(); }
      else {
        g.ellipse(x, ey, px * 0.03, px * (expr === 'worried' ? 0.044 : 0.04), 0, 0, 7); g.fill();
        g.fillStyle = dark ? INK : '#fff';
        g.beginPath(); g.arc(x + px * 0.009, ey - px * 0.014, px * 0.011, 0, 7); g.fill();
        g.fillStyle = eye;
      }
    }
    g.beginPath();
    g.lineWidth = px * 0.024;
    if (expr === 'happy') { g.arc(px * 0.5, ey + px * 0.02, px * 0.036, 0, Math.PI); g.fill(); }
    else if (expr === 'worried') { g.arc(px * 0.5, ey + px * 0.068, px * 0.026, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    else { g.arc(px * 0.5, ey + px * 0.018, px * 0.026, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); }
    g.fillStyle = dark ? 'rgba(255,190,210,.45)' : 'rgba(255,90,130,.32)';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(px * 0.5 + s * px * 0.195, ey + px * 0.045, px * 0.038, px * 0.024, 0, 0, 7); g.fill(); }
}

/** Fuse bead seen from above: a glossy ring with a hole. */
export function beadSprite(color: number, px: number): HTMLCanvasElement {
  return memo(`b${color}|${px}`, () => {
    const [c, g] = makeCanvas(px, px);
    const base = BEADS[color].hex;
    const r = px / 2;
    g.fillStyle = mix(base, INK, 0.34);
    g.beginPath(); g.arc(r, r, r * 0.97, 0, 7); g.fill();
    const grad = g.createRadialGradient(r * 0.7, r * 0.6, r * 0.1, r, r, r);
    grad.addColorStop(0, mix(base, '#ffffff', 0.5));
    grad.addColorStop(0.5, base);
    grad.addColorStop(1, mix(base, INK, 0.12));
    g.fillStyle = grad;
    g.beginPath(); g.arc(r, r * 0.97, r * 0.89, 0, 7); g.fill();
    g.fillStyle = mix(base, INK, 0.42);
    g.beginPath(); g.arc(r, r, r * 0.34, 0, 7); g.fill();
    g.fillStyle = mix(base, INK, 0.2);
    g.beginPath(); g.arc(r, r * 1.09, r * 0.27, 0, 7); g.fill();
    return c;
  });
}

/** The same bead after ironing: melted into its neighbours with a small dimple left. */
export function fusedSprite(color: number, px: number): HTMLCanvasElement {
  return memo(`f${color}|${px}`, () => {
    const [c, g] = makeCanvas(px, px);
    const base = BEADS[color].hex;
    g.fillStyle = base;
    g.fillRect(0, 0, px, px);
    const glow = g.createRadialGradient(px * 0.42, px * 0.38, 0, px / 2, px / 2, px * 0.52);
    glow.addColorStop(0, mix(base, '#ffffff', 0.2));
    glow.addColorStop(1, base);
    g.fillStyle = glow;
    g.fillRect(0, 0, px, px);
    g.fillStyle = mix(base, INK, 0.2);
    g.beginPath(); g.arc(px / 2, px / 2, px * 0.09, 0, 7); g.fill();
    return c;
  });
}

export type PictureStyle = 'fused' | 'flat' | 'locked';
export function drawPicture(g: CanvasRenderingContext2D, l: Pick<LevelDef, 'w' | 'h' | 'pal' | 'grid'>, x: number, y: number, size: number, style: PictureStyle): void {
  const s = size / l.w;
  for (let r = 0; r < l.h; r++) for (let c = 0; c < l.w; c++) {
    const color = l.pal[parseInt(l.grid[r * l.w + c], 36)];
    const px = x + c * s, py = y + (l.h - 1 - r) * s;
    if (style === 'fused') g.drawImage(fusedSprite(color, Math.ceil(s)), px, py, s + 0.5, s + 0.5);
    else if (style === 'flat') { g.fillStyle = BEADS[color].hex; g.fillRect(px, py, s + 0.5, s + 0.5); }
    else { g.fillStyle = 'rgba(43,47,99,.13)'; g.beginPath(); g.arc(px + s / 2, py + s / 2, s * 0.16, 0, 7); g.fill(); }
  }
}

export function thumb(l: Pick<LevelDef, 'w' | 'h' | 'pal' | 'grid'>, px: number, style: PictureStyle): HTMLCanvasElement {
  const s = Math.max(1, Math.round(px / l.w)) * l.w;
  const [c, g] = makeCanvas(s, s);
  drawPicture(g, l, 0, 0, s, style);
  return c;
}

/** Chapter scenery: [sky top, sky bottom, far hill, near hill, night?] */
export const SKIES: Record<string, [string, string, string, string, boolean]> = {
  day: ['#58B7F5', '#D9F3FF', '#A7DDA0', '#6FC36F', false],
  mint: ['#6AD4C4', '#E9FBEA', '#9ADFA9', '#54BE8A', false],
  sea: ['#2E8FE0', '#A6ECEF', '#57C4CF', '#F3D9A4', false],
  pink: ['#FF9CC2', '#FFEDE4', '#FFB9CD', '#F0739F', false],
  night: ['#1E2462', '#6B5BC0', '#43418F', '#2F2F73', true],
  dusk: ['#5B4BB5', '#FFB59E', '#A877C6', '#6D53AE', true],
  peach: ['#FFA97A', '#FFF0D2', '#FFC58A', '#EE9A5C', false],
  lilac: ['#9C86EE', '#FBE4FA', '#C7B1F5', '#9C82E4', false],
};
export const skyIsNight = (sky: string): boolean => SKIES[sky][4];

export function drawScene(sky: string, w: number, h: number, dpr: number, ground: number): HTMLCanvasElement {
  const [c, g] = makeCanvas(w * dpr, h * dpr);
  g.scale(dpr, dpr);
  const [top, low, far, near, night] = SKIES[sky];
  const grad = g.createLinearGradient(0, 0, 0, ground + 60);
  grad.addColorStop(0, top);
  grad.addColorStop(1, low);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  if (night) {
    g.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = 0.25 + ((i * 37) % 60) / 100;
      g.beginPath(); g.arc((i * 97.3) % w, (i * i * 13.7) % (ground * 0.9), 0.6 + (i % 3) * 0.5, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  } else {
    const sun = g.createRadialGradient(w * 0.84, 70, 10, w * 0.84, 70, 210);
    sun.addColorStop(0, 'rgba(255,255,235,.85)');
    sun.addColorStop(0.2, 'rgba(255,255,225,.4)');
    sun.addColorStop(1, 'rgba(255,255,225,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, ground);
  }
  const hill = (base: number, amp: number, k: number, p: number, color: string, to: string): void => {
    const hg = g.createLinearGradient(0, base - amp, 0, h);
    hg.addColorStop(0, color);
    hg.addColorStop(1, to);
    g.fillStyle = hg;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, base + Math.sin(x * k + p) * amp + Math.sin(x * k * 2.3 + p * 2) * amp * 0.35);
    g.lineTo(w, h);
    g.fill();
  };
  hill(ground, 16, 0.013, 1.2, far, far);
  hill(ground + 34, 13, 0.018, 4, near, mix(near, INK, 0.2));
  return c;
}

/** Soft background cloud, no face. */
export function haze(px: number): HTMLCanvasElement {
  return memo(`h${px}`, () => {
    const [c, g] = makeCanvas(px, px * CLOUD_H);
    g.fillStyle = '#fff';
    body(g, px, 0);
    return c;
  });
}
