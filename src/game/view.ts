import { Sim, CAP_MAX } from '../core/sim.ts';
import type { Cloud, LaunchResult, SimEvent } from '../core/sim.ts';
import { pourable } from '../core/level.ts';
import type { LevelDef } from '../core/level.ts';
import { BEADS } from '../core/palette.ts';
import { beadSprite, cloudSprite, clearSprites, CLOUD_H, drawScene, fusedSprite, haze, INK, isDark, makeCanvas, skyIsNight } from './draw.ts';
import type { Expr } from './draw.ts';
import { sfx } from './audio.ts';
import { buzz } from './platform.ts';
import { save } from './save.ts';

interface Vis { x: number; y: number; s: number; fx: number; fy: number; fs: number; t: number; dur: number; place: string; shake: number; hop: number; seed: number; flip: number }
interface Falling { color: number; x: number; y: number; x0: number; y0: number; start: number; land: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; spin: number; kind: 'dot' | 'confetti' | 'puff' }
interface Label { text: string; x: number; y: number; t: number; color: string }

export interface ViewHooks {
  won(): void;
  lost(cloud: Cloud): void;
  event(e: SimEvent): void;
  refused(r: LaunchResult): void;
  plucked(): void;
  progress(p: number): void;
}

const FONT = '"Baloo 2", system-ui, sans-serif';
const ease = (t: number): number => 1 - (1 - t) ** 3;
const back = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

export class GameView {
  sim!: Sim;
  level!: LevelDef;
  sky = 'day';
  /** 'attract' shows only scenery behind the menus. */
  mode: 'attract' | 'play' = 'attract';
  paused = false;
  plucking = false;
  /** Tutorial pointer target, recalculated every frame while set. */
  pointHint = false;
  clean = 0;
  readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private g: CanvasRenderingContext2D;
  private W = 0; private H = 0; private dpr = 1;
  private scene: HTMLCanvasElement | null = null;
  private peg: HTMLCanvasElement | null = null;
  private beads!: HTMLCanvasElement; private bg!: CanvasRenderingContext2D;
  private cell = 16; private bx = 0; private by = 0; private bw = 0; private bh = 0;
  private laneY = 0; private restY = 0; private qY = 0; private cw = 70; private colW = 80;
  private top = 0; private bottom = 0;
  private vis = new Map<number, Vis>();
  private falling: Falling[] = [];
  private colLand: number[] = [];
  private parts: Particle[] = [];
  private labels: Label[] = [];
  private time = 0;
  private fuse = -1;
  private endAt = 0;
  private flash = 0;
  private quake = 0;
  private idle = 0;
  private autoWait = 0;
  private restPulse = 0;
  private canvas: HTMLCanvasElement;
  private hooks: ViewHooks;

  constructor(canvas: HTMLCanvasElement, hooks: ViewHooks) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.g = canvas.getContext('2d', { alpha: false })!;
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.tap(((e.clientX - r.left) * this.W) / r.width, ((e.clientY - r.top) * this.H) / r.height);
    });
  }

  resize(w: number, h: number, top: number, bottom: number): void {
    this.W = w; this.H = h; this.top = top; this.bottom = bottom;
    this.dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    clearSprites();
    this.layout();
  }

  setSky(sky: string): void { this.sky = sky; this.scene = null; }

  start(level: LevelDef, sky: string): void {
    this.level = level;
    this.mode = 'play';
    this.paused = false;
    this.plucking = false;
    this.pointHint = false;
    this.vis.clear();
    this.falling = []; this.parts = []; this.labels = [];
    this.colLand = new Array(level.w).fill(0);
    this.fuse = -1; this.endAt = 0; this.clean = 0; this.idle = 0; this.flash = 0;
    this.sim = new Sim(level, (e) => this.on(e));
    this.sky = sky;
    this.layout();
  }

  attract(sky: string): void { this.mode = 'attract'; this.paused = false; this.sky = sky; this.scene = null; this.parts = []; this.labels = []; }

  private get trayEnd(): number { return this.H - this.bottom - 4; }

  private layout(): void {
    if (!this.W) return;
    const { W, H } = this;
    this.scene = null;
    if (this.mode !== 'play' || !this.level) return;
    const l = this.level;
    const avail = H - this.top - this.bottom;
    const cols = l.q.length;
    this.colW = Math.min(92, (W - 20) / Math.max(cols, 4));
    this.cw = Math.min(74, this.colW - 7, avail * 0.105);
    const lane = this.cw * CLOUD_H + 10;
    const restH = this.cw * CLOUD_H + 18;
    const queueH = this.cw * 2.05;
    const size = Math.min(W - 36, avail - lane - restH - queueH - 26, 440);
    this.cell = size / l.w;
    this.bw = this.cell * l.w;
    this.bh = this.cell * l.h;
    this.bx = (W - this.bw) / 2;
    const slack = Math.max(0, avail - lane - this.bh - restH - queueH - 26);
    this.laneY = this.top + lane / 2 + slack * 0.2;
    this.by = this.laneY + lane / 2 + 7;
    this.restY = this.by + this.bh + 15 + slack * 0.2 + restH / 2;
    this.qY = this.restY + restH / 2 + 9 + slack * 0.15 + (this.cw * CLOUD_H) / 2;
    this.buildBoard();
  }

  private buildBoard(): void {
    const { dpr, cell, level: l } = this;
    const px = Math.ceil(cell * dpr);
    const [peg, p] = makeCanvas((this.bw + 24) * dpr, (this.bh + 24) * dpr);
    p.scale(dpr, dpr);
    p.translate(12, 12);
    p.fillStyle = 'rgba(43,47,99,.22)';
    p.beginPath(); p.roundRect(-9, -5, this.bw + 18, this.bh + 18, 16); p.fill();
    p.fillStyle = '#ffffff';
    p.beginPath(); p.roundRect(-9, -9, this.bw + 18, this.bh + 18, 16); p.fill();
    p.fillStyle = '#EEF0FB';
    p.beginPath(); p.roundRect(-3, -3, this.bw + 6, this.bh + 6, 9); p.fill();
    for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
      const hex = BEADS[l.pal[this.sim.grid[y * l.w + x]]].hex;
      const cx = (x + 0.5) * cell, cy = this.bh - (y + 0.5) * cell;
      p.fillStyle = hex === '#FBFBFF' ? '#D3D9EE' : hex;
      p.globalAlpha = hex === '#FBFBFF' ? 0.5 : 0.36;
      p.beginPath(); p.arc(cx, cy, cell * 0.44, 0, 7); p.fill();
      p.globalAlpha = 1;
      p.fillStyle = 'rgba(255,255,255,.95)';
      p.beginPath(); p.arc(cx, cy, cell * 0.15, 0, 7); p.fill();
      if (save.settings.marks) this.mark(p, l.pal[this.sim.grid[y * l.w + x]], cx, cy, cell * 0.72, 'rgba(43,47,99,.75)');
    }
    this.peg = peg;
    const [b, bg] = makeCanvas(this.bw * dpr, this.bh * dpr);
    this.beads = b; this.bg = bg;
    const pending = new Set(this.falling.map((f) => f.y * l.w + f.x));
    for (let x = 0; x < l.w; x++) for (let y = 0; y < this.sim.heights[x]; y++) if (!pending.has(y * l.w + x)) this.stamp(x, y, l.pal[this.sim.grid[y * l.w + x]], px);
  }
  refreshMarks(): void { if (this.mode === 'play') this.buildBoard(); }

  private mark(g: CanvasRenderingContext2D, color: number, x: number, y: number, size: number, fill: string): void {
    g.fillStyle = fill;
    g.font = `700 ${size}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(BEADS[color].mark, x, y + size * 0.05);
  }

  private stamp(x: number, y: number, color: number, px = Math.ceil(this.cell * this.dpr)): void {
    const s = this.cell * this.dpr;
    this.bg.drawImage(beadSprite(color, px), x * s, this.beads.height - (y + 1) * s, s, s);
  }

  /* ------------------------------ input ------------------------------ */

  private place(kind: 'q' | 'r', i: number, d = 0): { x: number; y: number; s: number } {
    if (kind === 'q') {
      const n = this.sim.queues.length;
      const x = this.W / 2 + (i - (n - 1) / 2) * this.colW;
      return { x, y: this.qY + d * this.cw * 0.66, s: d === 0 ? 1 : 0.86 };
    }
    const n = this.sim.cap;
    const gap = Math.min(this.cw + 12, (this.W - 28) / n);
    return { x: this.W / 2 + (i - (n - 1) / 2) * gap, y: this.restY, s: Math.min(0.94, gap / (this.cw + 4)) };
  }

  tap(x: number, y: number): void {
    if (this.mode !== 'play' || this.paused || this.sim.status !== 'play') return;
    const hw = this.colW / 2, hh = this.cw * CLOUD_H * 0.62;
    for (let i = 0; i < this.sim.rest.length; i++) {
      const p = this.place('r', i);
      if (this.sim.rest[i] && Math.abs(x - p.x) < hw * 0.98 && Math.abs(y - p.y) < hh) {
        if (this.plucking) return this.nope(this.sim.rest[i]!, 'none');
        return this.answer(this.sim.launchRest(i), this.sim.rest[i]);
      }
    }
    for (let c = 0; c < this.sim.queues.length; c++) {
      const q = this.sim.queues[c];
      for (let d = 0; d < Math.min(q.length, 4); d++) {
        const p = this.place('q', c, d);
        const low = d === 0 ? -hh : -this.cw * 0.16;
        if (Math.abs(x - p.x) >= hw || y - p.y < low || y - p.y > hh) continue;
        const cloud = q[d];
        if (this.plucking) {
          const r = this.sim.pluck(c, d);
          if (r === 'ok') { this.plucking = false; this.hooks.plucked(); }
          return this.answer(r, cloud);
        }
        if (d > 0) return this.nope(cloud, 'blocked');
        return this.answer(this.sim.launchQueue(c), cloud);
      }
    }
  }
  private answer(r: LaunchResult, cloud: Cloud | null): void {
    this.idle = 0;
    if (r === 'ok') { this.pointHint = false; buzz.tap(); return; }
    if (cloud) this.nope(cloud, r);
  }
  private nope(cloud: Cloud, r: LaunchResult): void {
    const v = this.vis.get(cloud.id);
    if (v) v.shake = 0.35;
    sfx.no();
    this.hooks.refused(r);
  }

  /** What a thoughtful player might tap next; drives tutorial and idle hints. */
  suggestion(): { kind: 'q' | 'r'; i: number } | null {
    const s = this.sim;
    if (s.sky.length >= 4) return null;
    let best: { kind: 'q' | 'r'; i: number } | null = null;
    let top = -1;
    const use = (c: Cloud): number => pourable(s.grid, s.w, s.h, s.heights, c.color, c.n) / c.n;
    s.rest.forEach((c, i) => { if (c) { const u = use(c); if (u > 0 && u + (u === 1 ? 1 : 0) > top) { top = u + (u === 1 ? 1 : 0); best = { kind: 'r', i }; } } });
    s.queues.forEach((q, i) => {
      if (!q[0] || s.checkQueue(i) !== 'ok') return;
      const u = use(q[0]) + (use(q[0]) === 1 ? 0.8 : 0) + (s.rest.some((r) => r?.color === q[0].color) ? 0.3 : 0);
      if (u > top) { top = u; best = { kind: 'q', i }; }
    });
    return best;
  }

  /* ------------------------------ events ------------------------------ */

  private on(e: SimEvent): void {
    const v = 'cloud' in e ? this.vis.get(e.cloud.id) : undefined;
    switch (e.t) {
      case 'launch': sfx.launch(); break;
      case 'pour': {
        const color = this.level.pal[e.color];
        const x0 = this.bx + (e.x + 0.5) * this.cell;
        const y0 = v ? v.y + this.cw * 0.2 : this.laneY;
        this.drop(e.x, e.y, e.count, color, x0, y0);
        if (v) v.hop = 0.16;
        break;
      }
      case 'empty':
        if (e.clean) {
          this.clean++;
          sfx.clean(this.clean);
          if (this.clean % 3 === 0) this.label(['Lovely!', 'Smooth!', 'Splendid!', 'Wonderful!'][Math.floor(this.clean / 3 - 1) % 4], e.cloud);
        }
        this.puff(e.cloud);
        this.vis.delete(e.cloud.id);
        break;
      case 'rest': this.clean = 0; sfx.rest(); if (this.sim.freeSpots === 0) this.restPulse = 1; break;
      case 'merge': {
        this.clean = 0;
        sfx.merge(); buzz.thud();
        const p = this.place('r', e.slot);
        const to = this.vis.get(e.into.id);
        if (to) to.hop = 0.35;
        this.vis.delete(e.cloud.id);
        this.burst(p.x, p.y, BEADS[this.level.pal[e.into.color]].hex, 12);
        this.labels.push({ text: 'Merged!', x: p.x, y: p.y - 34, t: 0, color: INK });
        break;
      }
      case 'thaw': sfx.thaw(); if (v) { v.shake = 0.3; this.burst(v.x, v.y, '#CFF1FF', 14); } break;
      case 'reveal': if (v) { v.flip = 1; this.burst(v.x, v.y, '#ffffff', 8); } break;
      case 'dissolve': this.puff(e.cloud); this.vis.delete(e.cloud.id); break;
      case 'rainbow': {
        sfx.rainbow(); buzz.good();
        for (const c of e.cells) this.drop(c.x, c.y, 1, this.level.pal[c.color], this.bx + (c.x + 0.5) * this.cell, this.laneY, c.x * 0.03);
        this.flash = 0.6;
        break;
      }
      case 'lost': sfx.thunder(); buzz.bad(); this.flash = 1; this.quake = this.reduced ? 0 : 0.5; this.endAt = this.time + 0.9; break;
      case 'won': this.endAt = -1; break;
    }
    if (e.t === 'pour' || e.t === 'rainbow') this.hooks.progress(this.sim.progress);
    this.hooks.event(e);
  }

  private drop(x: number, y: number, count: number, color: number, x0: number, y0: number, delay = 0): void {
    for (let k = 0; k < count; k++) {
      const ty = this.by + this.bh - (y + k + 0.5) * this.cell;
      const start = this.time + delay + k * 0.032;
      const land = Math.max(start + Math.sqrt(Math.max(8, ty - y0) / 900), this.colLand[x] + 0.02);
      this.colLand[x] = land;
      this.falling.push({ color, x, y: y + k, x0, y0, start, land });
    }
  }
  private puff(c: Cloud): void {
    const v = this.vis.get(c.id);
    if (!v) return;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28;
      this.parts.push({ x: v.x + Math.cos(a) * 12, y: v.y + Math.sin(a) * 8, vx: Math.cos(a) * 50, vy: Math.sin(a) * 34 - 12, life: 0, max: 0.45, size: 11 + (i % 3) * 4, color: '#ffffff', spin: 0, kind: 'puff' });
    }
  }
  private burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = 60 + Math.random() * 110;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0, max: 0.5 + Math.random() * 0.2, size: 3 + Math.random() * 3, color, spin: 0, kind: 'dot' });
    }
  }
  confetti(): void {
    if (this.reduced) return;
    for (let i = 0; i < 90; i++) {
      const left = i % 2 === 0;
      this.parts.push({
        x: left ? -6 : this.W + 6, y: this.by + this.bh * 0.55, vx: (left ? 1 : -1) * (90 + Math.random() * 330), vy: -260 - Math.random() * 420,
        life: 0, max: 1.8 + Math.random() * 0.8, size: 6 + Math.random() * 6, color: BEADS[[0, 1, 2, 3, 6, 9, 11][i % 7]].hex, spin: Math.random() * 6, kind: 'confetti',
      });
    }
  }
  private label(text: string, c: Cloud): void {
    const v = this.vis.get(c.id);
    if (v) this.labels.push({ text, x: Math.max(80, Math.min(this.W - 80, v.x)), y: v.y + 8, t: 0, color: INK });
  }

  /* ------------------------------ frame ------------------------------ */

  frame(dt: number): void {
    dt = Math.min(dt, 0.05);
    if (!this.W) return;
    if (!this.paused) this.time += dt;
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.scene) this.scene = drawScene(this.sky, this.W, this.H, this.dpr, this.mode === 'play' ? this.by + this.bh * 0.8 : this.H * 0.66);
    g.drawImage(this.scene, 0, 0, this.W, this.H);
    const drift = this.reduced ? 0 : this.time;
    g.globalAlpha = skyIsNight(this.sky) ? 0.16 : 0.5;
    for (const [i, y, w, sp] of [[0, 0.11, 130, 5], [1, 0.24, 90, 8], [2, 0.4, 170, 3.4], [3, 0.55, 110, 6]]) {
      const x = ((i * 173 + drift * sp) % (this.W + w * 2)) - w;
      g.drawImage(haze(w * 2), x, y * this.H, w, w * CLOUD_H);
    }
    g.globalAlpha = 1;
    if (this.mode === 'play') this.playFrame(this.paused ? 0 : dt);
    this.drawParticles(this.paused ? 0 : dt);
    if (this.flash > 0) {
      this.flash -= dt * 2.4;
      g.globalAlpha = Math.max(0, this.flash) * (this.reduced ? 0.25 : 0.6);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, this.W, this.H);
      g.globalAlpha = 1;
    }
  }

  private playFrame(dt: number): void {
    const { g, sim } = this;
    // Rules run on a fixed step so behaviour is identical at 60 and 120 Hz.
    const rate = sim.homeStretch ? 1.5 : 1;
    for (let left = dt * rate; left > 1e-6 && sim.status === 'play'; left -= 1 / 120) sim.step(Math.min(left, 1 / 120));
    if (sim.homeStretch && !this.paused) {
      this.autoWait -= dt;
      if (this.autoWait <= 0 && sim.sky.length < 3) {
        const i = sim.bestRest();
        if (i >= 0) { sim.launchRest(i); this.autoWait = 0.35; }
      }
    }
    if (sim.status === 'play' && !sim.sky.length) this.idle += dt; else this.idle = 0;

    if (this.quake > 0) {
      this.quake -= dt;
      g.translate(Math.sin(this.time * 70) * this.quake * 9, Math.cos(this.time * 83) * this.quake * 6);
    }
    this.drawBoard(dt);
    this.drawRest();
    this.drawQueue();
    this.syncVis(dt);
    this.drawClouds();
    this.drawHint();
    if (sim.status === 'won') this.endSequence(dt);
    if (sim.status === 'lost' && this.endAt > 0 && this.time >= this.endAt) { this.endAt = 0; this.hooks.lost(sim.stranded!); }
  }

  private drawBoard(dt: number): void {
    const { g, cell, sim, level: l } = this;
    g.drawImage(this.peg!, this.bx - 12, this.by - 12, this.bw + 24, this.bh + 24);
    // Next bead needed in each column.
    if (sim.status === 'play') {
      const pulse = 0.55 + (this.reduced ? 0.2 : Math.sin(this.time * 4) * 0.2);
      for (let x = 0; x < l.w; x++) {
        const c = sim.frontier(x);
        if (c < 0) continue;
        const hex = BEADS[l.pal[c]].hex;
        const cx = this.bx + (x + 0.5) * cell, cy = this.by + this.bh - (sim.heights[x] + 0.5) * cell;
        g.globalAlpha = pulse;
        g.strokeStyle = hex === '#FBFBFF' ? '#9FA9CC' : hex;
        g.lineWidth = cell * 0.2;
        g.beginPath(); g.arc(cx, cy, cell * 0.36, 0, 7); g.stroke();
      }
      g.globalAlpha = 1;
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      if (this.time < f.land) continue;
      this.stamp(f.x, f.y, f.color);
      this.falling.splice(i, 1);
      sfx.plop(f.y / l.h);
      if (Math.random() < 0.25) this.burst(this.bx + (f.x + 0.5) * cell, this.by + this.bh - (f.y + 0.6) * cell, BEADS[f.color].hex, 2);
    }
    g.drawImage(this.beads, this.bx, this.by, this.bw, this.bh);
    const px = Math.ceil(cell * this.dpr);
    for (const f of this.falling) {
      if (this.time < f.start) continue;
      const p = (this.time - f.start) / (f.land - f.start);
      const tx = this.bx + f.x * cell, ty = this.by + this.bh - (f.y + 1) * cell;
      const stretch = 1 + p * 0.25;
      g.drawImage(beadSprite(f.color, px), tx, f.y0 + (ty - f.y0) * p * p, cell, cell * stretch);
    }
    if (this.fuse >= 0) this.drawFuse(dt);
  }

  private drawFuse(dt: number): void {
    const { g, cell, level: l } = this;
    this.fuse += dt;
    const p = Math.min(1, this.fuse / 0.9);
    const rows = p * (l.h + 2);
    const px = Math.ceil(cell * this.dpr);
    for (let y = 0; y < Math.min(l.h, Math.floor(rows)); y++) for (let x = 0; x < l.w; x++) {
      g.drawImage(fusedSprite(l.pal[this.sim.grid[y * l.w + x]], px), this.bx + x * cell, this.by + this.bh - (y + 1) * cell, cell + 0.6, cell + 0.6);
    }
    if (p < 1) {
      const y = this.by + this.bh - rows * cell;
      const grad = g.createLinearGradient(0, y - 34, 0, y + 34);
      grad.addColorStop(0, 'rgba(255,240,190,0)');
      grad.addColorStop(0.5, 'rgba(255,246,214,.95)');
      grad.addColorStop(1, 'rgba(255,240,190,0)');
      g.fillStyle = grad;
      g.save();
      g.beginPath(); g.roundRect(this.bx - 9, this.by - 9, this.bw + 18, this.bh + 18, 16); g.clip();
      g.fillRect(this.bx - 9, y - 34, this.bw + 18, 68);
      g.restore();
    }
  }

  private endSequence(_dt: number): void {
    if (this.falling.length) return;
    if (this.fuse < 0) { this.fuse = 0; sfx.fuse(); this.endAt = this.time + 1; }
    else if (this.endAt > 0 && this.time >= this.endAt) {
      this.endAt = 0;
      this.confetti(); sfx.win(); buzz.good();
      this.hooks.won();
    }
  }

  private drawRest(): void {
    const { g, sim } = this;
    const n = sim.cap;
    const a = this.place('r', 0), b = this.place('r', n - 1);
    const h = this.cw * CLOUD_H + 12;
    const danger = sim.freeSpots === 0;
    this.restPulse = Math.max(0, this.restPulse - 0.012);
    const pad = this.cw * 0.62;
    g.fillStyle = danger ? `rgba(255,120,130,${0.55 + 0.2 * Math.sin(this.time * 7)})` : 'rgba(255,255,255,.5)';
    g.beginPath(); g.roundRect(a.x - pad, a.y - h / 2, b.x - a.x + pad * 2, h, h * 0.42); g.fill();
    for (let i = 0; i < n; i++) {
      if (sim.rest[i]) continue;
      const p = this.place('r', i);
      g.globalAlpha = 0.5;
      const w = this.cw * 0.76 * p.s;
      g.drawImage(haze(Math.round(this.cw * 2)), p.x - w / 2, p.y - (w * CLOUD_H) / 2 - 2, w, w * CLOUD_H);
      g.globalAlpha = 1;
    }
  }

  private drawQueue(): void {
    // Tray behind the waiting clouds.
    const { g, sim } = this;
    const n = sim.queues.length;
    const y0 = this.qY - this.cw * CLOUD_H * 0.62;
    g.fillStyle = 'rgba(255,255,255,.24)';
    for (let i = 0; i < n; i++) {
      const p = this.place('q', i);
      g.beginPath(); g.roundRect(p.x - this.colW / 2 + 2.5, y0, this.colW - 5, this.trayEnd - y0, 20); g.fill();
    }
  }

  private syncVis(dt: number): void {
    const { sim } = this;
    const want = (c: Cloud, place: string, x: number, y: number, s: number, dur: number): void => {
      let v = this.vis.get(c.id);
      if (!v) { v = { x, y: y + 26, s, fx: x, fy: y + 40, fs: s, t: 0, dur: 0.35, place, shake: 0, hop: 0, seed: (c.id * 1.7) % 6, flip: 0 }; this.vis.set(c.id, v); }
      if (v.place !== place) { v.fx = v.x; v.fy = v.y; v.fs = v.s; v.t = 0; v.dur = dur; v.place = place; }
      v.t = Math.min(v.dur, v.t + dt);
      const k = v.dur ? v.t / v.dur : 1;
      const e = place[0] === 's' ? ease(k) : Math.min(1.08, back(k));
      v.x = v.fx + (x - v.fx) * ease(k);
      v.y = v.fy + (y - v.fy) * e;
      v.s = v.fs + (s - v.fs) * ease(k);
      v.shake = Math.max(0, v.shake - dt);
      v.hop = Math.max(0, v.hop - dt);
      v.flip = Math.max(0, v.flip - dt * 3);
    };
    sim.queues.forEach((q, i) => q.forEach((c, d) => {
      if (d > 5) return;
      const p = this.place('q', i, d);
      want(c, `q${i}.${d}`, p.x, p.y, p.s, 0.26);
    }));
    sim.rest.forEach((c, i) => { if (c) { const p = this.place('r', i); want(c, `r${i}.${sim.cap}`, p.x, p.y, p.s, 0.34); } });
    for (const c of sim.sky) want(c, 's', this.bx + (c.x + 0.5) * this.cell, this.laneY + (this.reduced ? 0 : Math.sin(this.time * 5 + c.id) * 2.5), 0.95, 0.26);
    if (sim.stranded) want(sim.stranded, 'x', this.W / 2, this.restY - this.cw * 0.85, 1.1, 0.4);
  }

  private drawClouds(): void {
    const { g, sim } = this;
    const end = this.trayEnd;
    g.save();
    g.beginPath(); g.rect(0, 0, this.W, end); g.clip();
    // Deepest first so fronts overlap the clouds behind them.
    for (let d = 5; d >= 0; d--) sim.queues.forEach((q, i) => {
      const c = q[d];
      if (!c) return;
      const v = this.vis.get(c.id);
      if (v && v.y - this.cw < end) this.cloud(c, v, d === 0 ? 'idle' : 'sleepy', d === 0 || this.plucking ? 1 : 0.92, d === 0 && !this.plucking && sim.checkQueue(i) === 'ok');
    });
    // How many more wait below the visible part of each column.
    sim.queues.forEach((q, i) => {
      const shown = Math.floor((end - this.qY + this.cw * 0.12) / (this.cw * 0.66)) + 1;
      const more = q.length - shown;
      if (more <= 0) return;
      const x = this.place('q', i).x;
      g.fillStyle = INK;
      g.beginPath(); g.roundRect(x - 19, end - 23, 38, 21, 10.5); g.fill();
      g.fillStyle = '#fff'; g.font = '800 14px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`+${more}`, x, end - 12);
    });
    // Links are drawn over both partners.
    const seen = new Map<number, Cloud>();
    for (const q of sim.queues) for (const c of q.slice(0, 5)) {
      if (!c.link) continue;
      const o = seen.get(c.link);
      if (!o) { seen.set(c.link, c); continue; }
      const a = this.vis.get(o.id), b = this.vis.get(c.id);
      if (!a || !b) continue;
      for (const [w, col] of [[9, INK], [5.5, '#FFD23F']] as [number, string][]) {
        g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round';
        const dir = Math.sign(b.x - a.x) || 1;
        g.beginPath();
        g.moveTo(a.x + dir * this.cw * 0.36, a.y + 8);
        g.quadraticCurveTo((a.x + b.x) / 2, Math.max(a.y, b.y) + 20, b.x - dir * this.cw * 0.36, b.y + 8);
        g.stroke();
      }
    }
    g.restore();
    const worried = sim.freeSpots === 0;
    sim.rest.forEach((c) => { const v = c && this.vis.get(c.id); if (v) this.cloud(c, v, worried ? 'worried' : 'sleepy', 1, false); });
    for (const c of sim.sky) { const v = this.vis.get(c.id); if (v) this.cloud(c, v, 'happy', 1, false); }
    if (sim.stranded) { const v = this.vis.get(sim.stranded.id); if (v) this.cloud(sim.stranded, v, 'worried', 1, false); }
  }

  private cloud(c: Cloud, v: Vis, expr: Expr, alpha: number, ready: boolean): void {
    const { g } = this;
    const hide = c.mystery || v.flip > 0.5;
    const color = this.level.pal[c.color];
    const bob = ready && !this.reduced ? Math.sin(this.time * 2.4 + v.seed) * 1.6 : 0;
    const hop = Math.sin(Math.min(1, v.hop / 0.16) * Math.PI) * 0.06;
    const w = this.cw * v.s;
    const px = Math.round(this.cw * this.dpr);
    const spr = cloudSprite(hide ? 0 : color, hide ? 'hidden' : expr, px);
    const sw = (w * spr.width) / px, sh = (w * spr.height) / px;
    g.save();
    g.globalAlpha = alpha;
    g.translate(v.x + (v.shake > 0 ? Math.sin(v.shake * 60) * 5 * (v.shake / 0.35) : 0), v.y + bob);
    g.scale((1 + hop) * (v.flip > 0 ? Math.abs(Math.cos(v.flip * Math.PI)) || 0.01 : 1), 1 - hop);
    if (this.plucking) { g.shadowColor = '#fff'; g.shadowBlur = 16; }
    g.drawImage(spr, -sw / 2, -sh / 2, sw, sh);
    g.shadowBlur = 0;
    const text = hide ? '?' : String(c.n);
    const fs = w * (hide ? 0.42 : 0.3);
    const ty = w * (hide ? 0.08 : 0.2);
    const dark = hide || isDark(BEADS[color].hex);
    g.font = `800 ${fs}px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = dark ? '#fff' : INK;
    g.fillText(text, 0, ty);
    if (save.settings.marks && !hide) this.mark(g, color, w * 0.33, w * 0.08, w * 0.17, dark ? '#fff' : INK);
    if (c.ice > 0) {
      g.globalAlpha = 0.72;
      const s = w * 0.98;
      const ice = g.createLinearGradient(0, -s / 2, s / 3, s / 2);
      ice.addColorStop(0, '#F3FCFF'); ice.addColorStop(0.5, '#B5E6FA'); ice.addColorStop(1, '#85C9EE');
      g.fillStyle = ice;
      g.beginPath(); g.roundRect(-s / 2, -s * 0.4, s, s * 0.8, 13); g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke();
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(-s * 0.32, -s * 0.12); g.lineTo(-s * 0.18, -s * 0.27); g.moveTo(-s * 0.33, s * 0.05); g.lineTo(-s * 0.08, -s * 0.24); g.stroke();
      g.fillStyle = INK;
      g.font = `800 ${w * 0.36}px ${FONT}`;
      g.fillText(String(c.ice), 0, 3);
    }
    g.restore();
  }

  private drawHint(): void {
    const { g } = this;
    if (this.sim.status !== 'play' || this.plucking || this.paused) return;
    if (!this.pointHint && this.idle < 7) return;
    if (this.pointHint && this.sim.sky.length) return;
    const s = this.suggestion();
    if (!s) return;
    const p = this.place(s.kind, s.i);
    const t = this.reduced ? 0.3 : (Math.sin(this.time * 5) + 1) / 2;
    g.strokeStyle = '#fff'; g.lineWidth = 3.5; g.globalAlpha = 0.95 - t * 0.5;
    g.beginPath(); g.ellipse(p.x, p.y, this.cw * (0.56 + t * 0.09), this.cw * (0.47 + t * 0.09), 0, 0, 7); g.stroke();
    g.globalAlpha = 1;
    if (!this.pointHint) return;
    // Pointing hand.
    g.save();
    g.translate(p.x + this.cw * 0.2, p.y + this.cw * 0.3 + t * 9);
    g.rotate(-0.35);
    g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 3; g.lineJoin = 'round';
    g.beginPath();
    g.roundRect(-7, 0, 14, 34, 7);
    g.roundRect(-9, 24, 34, 27, 11);
    g.stroke(); g.fill();
    g.restore();
  }

  private drawParticles(dt: number): void {
    const { g } = this;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life += dt;
      if (p.life >= p.max) { this.parts.splice(i, 1); continue; }
      const k = p.life / p.max;
      p.vy += (p.kind === 'confetti' ? 620 : p.kind === 'dot' ? 380 : 0) * dt;
      if (p.kind === 'confetti') p.vx *= 1 - dt * 1.2;
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.globalAlpha = p.kind === 'puff' ? (1 - k) * 0.85 : 1 - k ** 3;
      g.fillStyle = p.color;
      if (p.kind === 'confetti') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.spin + p.life * 7); g.scale(1, Math.cos(p.life * 9 + p.spin));
        g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66); g.restore();
      } else { g.beginPath(); g.arc(p.x, p.y, p.size * (p.kind === 'puff' ? 1 - k * 0.5 : 1 - k), 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.t += dt;
      if (l.t > 1) { this.labels.splice(i, 1); continue; }
      g.globalAlpha = Math.min(1, (1 - l.t) * 2.5);
      g.font = `800 ${23 + Math.min(1, l.t * 8) * 5}px ${FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = '#fff'; g.fillStyle = l.color;
      const y = l.y - ease(l.t) * 30;
      g.strokeText(l.text, l.x, y); g.fillText(l.text, l.x, y);
    }
    g.globalAlpha = 1;
  }

  get canAddSpot(): boolean { return this.sim.cap < CAP_MAX; }
  get busy(): boolean { return this.falling.length > 0; }
}
