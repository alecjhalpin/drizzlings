import { decodeGrid } from './level.ts';
import type { LevelDef } from './level.ts';

export interface Cloud {
  id: number;
  color: number;
  n: number;
  mystery: boolean;
  link: number;
  ice: number;
  /** Position over the board in columns while in the sky. */
  x: number;
  /** Last column already poured on during this pass. */
  col: number;
  /** Beads placed during the current pass. */
  poured: number;
  /** Passes started so far. */
  passes: number;
}

export type SimEvent =
  | { t: 'launch'; cloud: Cloud; from: 'queue' | 'rest'; index: number; depth: number }
  | { t: 'pour'; cloud: Cloud; x: number; y: number; count: number; color: number }
  | { t: 'empty'; cloud: Cloud; clean: boolean }
  | { t: 'rest'; cloud: Cloud; slot: number }
  | { t: 'merge'; cloud: Cloud; into: Cloud; slot: number }
  | { t: 'thaw'; cloud: Cloud; col: number }
  | { t: 'reveal'; cloud: Cloud; col: number }
  | { t: 'dissolve'; cloud: Cloud }
  | { t: 'rainbow'; cells: { x: number; y: number; color: number }[] }
  | { t: 'spot'; cap: number }
  | { t: 'lost'; cloud: Cloud }
  | { t: 'won' };

export type SimStatus = 'play' | 'won' | 'lost';

export const SKY_MAX = 5;
export const CAP_MAX = 8;
const GAP = 2.7;
const START_X = -3.2;
const EXIT = 1.6;

/** Why a tap was refused; the UI turns this into feedback. */
export type LaunchResult = 'ok' | 'sky-full' | 'ice' | 'link' | 'blocked' | 'none';

/**
 * Real-time rules engine. Rendering listens to events and never mutates state,
 * so the same class runs in unit tests, the level pipeline and the live game.
 */
export class Sim {
  readonly level: LevelDef;
  readonly w: number;
  readonly h: number;
  readonly grid: Uint8Array;
  readonly heights: Int16Array;
  readonly total: number;
  queues: Cloud[][];
  rest: (Cloud | null)[];
  sky: Cloud[] = [];
  status: SimStatus = 'play';
  stranded: Cloud | null = null;
  placed = 0;
  launches = 0;
  speed: number;
  private emit: (e: SimEvent) => void;

  constructor(level: LevelDef, emit: (e: SimEvent) => void = () => {}) {
    this.level = level;
    this.w = level.w;
    this.h = level.h;
    this.grid = decodeGrid(level);
    this.heights = new Int16Array(level.w);
    this.total = level.w * level.h;
    this.emit = emit;
    let id = 1;
    this.queues = level.q.map((col) =>
      col.map(([color, n, mod]) => ({
        id: id++, color, n, mystery: !!mod?.m, link: mod?.l ?? 0, ice: mod?.i ?? 0,
        x: 0, col: -1, poured: 0, passes: 0,
      })),
    );
    this.rest = new Array(level.cap).fill(null);
    this.speed = (level.w + 4) / 1.9;
    for (const col of this.queues) if (col[0]) col[0].mystery = false;
  }

  get cap(): number { return this.rest.length; }
  get progress(): number { return this.placed / this.total; }
  get freeSpots(): number { return this.rest.reduce((s, c) => s + (c ? 0 : 1), 0); }
  get queued(): number { return this.queues.reduce((s, q) => s + q.length, 0); }

  /** Colour each column needs next, or -1 when the column is finished. */
  frontier(x: number): number {
    const y = this.heights[x];
    return y >= this.h ? -1 : this.grid[y * this.w + x];
  }

  private partnerColumn(cloud: Cloud, col: number): number {
    if (!cloud.link) return -1;
    return this.queues.findIndex((q, i) => i !== col && q.some((c) => c.link === cloud.link));
  }

  checkQueue(col: number): LaunchResult {
    const cloud = this.queues[col]?.[0];
    if (!cloud || this.status !== 'play') return 'none';
    if (cloud.ice > 0) return 'ice';
    const pc = this.partnerColumn(cloud, col);
    if (pc >= 0) {
      const p = this.queues[pc][0];
      if (p.link !== cloud.link || p.ice > 0) return 'link';
      if (this.sky.length + 2 > SKY_MAX) return 'sky-full';
    }
    return this.sky.length + 1 > SKY_MAX ? 'sky-full' : 'ok';
  }

  launchQueue(col: number): LaunchResult {
    const r = this.checkQueue(col);
    if (r !== 'ok') return r;
    const cloud = this.queues[col][0];
    const pc = this.partnerColumn(cloud, col);
    this.queues[col].shift();
    this.enterSky(cloud, 'queue', col, 0);
    if (pc >= 0) {
      const p = this.queues[pc].shift()!;
      this.enterSky(p, 'queue', pc, 0);
      cloud.link = p.link = 0;
    }
    this.afterLaunch();
    return 'ok';
  }

  launchRest(slot: number): LaunchResult {
    const cloud = this.rest[slot];
    if (!cloud || this.status !== 'play') return 'none';
    if (this.sky.length + 1 > SKY_MAX) return 'sky-full';
    this.rest[slot] = null;
    this.enterSky(cloud, 'rest', slot, 0);
    this.afterLaunch();
    return 'ok';
  }

  private enterSky(cloud: Cloud, from: 'queue' | 'rest', index: number, depth: number): void {
    let x = START_X;
    for (const c of this.sky) x = Math.min(x, c.x - GAP);
    cloud.x = x;
    cloud.col = -1;
    cloud.poured = 0;
    cloud.passes++;
    cloud.mystery = false;
    this.sky.push(cloud);
    this.launches++;
    this.emit({ t: 'launch', cloud, from, index, depth });
  }

  private afterLaunch(): void {
    this.queues.forEach((q, col) => {
      const f = q[0];
      if (f && f.ice > 0 && !f.mystery) {
        f.ice--;
        if (f.ice === 0) this.emit({ t: 'thaw', cloud: f, col });
      }
    });
    this.revealFronts();
  }

  private revealFronts(): void {
    this.queues.forEach((q, col) => {
      if (q[0]?.mystery) {
        q[0].mystery = false;
        this.emit({ t: 'reveal', cloud: q[0], col });
      }
    });
  }

  /** Never leave the player with nothing to tap: thaw ice if it is the only thing left. */
  private unblock(): void {
    if (this.sky.length || this.rest.some(Boolean)) return;
    if (this.queues.some((_, i) => this.checkQueue(i) === 'ok')) return;
    this.queues.forEach((q, col) => {
      if (q[0]?.ice) {
        q[0].ice = 0;
        this.emit({ t: 'thaw', cloud: q[0], col });
      }
    });
  }

  step(dt: number): void {
    if (this.status !== 'play') return;
    for (const cloud of [...this.sky]) {
      cloud.x += this.speed * dt;
      const reach = Math.min(this.w - 1, Math.floor(cloud.x));
      while (cloud.col < reach) {
        cloud.col++;
        this.pour(cloud, cloud.col);
        if (cloud.n === 0) break;
      }
      if (cloud.n === 0) {
        this.sky.splice(this.sky.indexOf(cloud), 1);
        this.emit({ t: 'empty', cloud, clean: cloud.passes === 1 });
        if (this.placed >= this.total) return this.win();
      } else if (cloud.x >= this.w + EXIT) {
        this.sky.splice(this.sky.indexOf(cloud), 1);
        this.settle(cloud);
        if (this.status !== 'play') return;
      }
    }
    this.unblock();
  }

  private pour(cloud: Cloud, x: number): void {
    const y0 = this.heights[x];
    let y = y0;
    while (y < this.h && cloud.n > 0 && this.grid[y * this.w + x] === cloud.color) {
      y++;
      cloud.n--;
    }
    const count = y - y0;
    if (!count) return;
    this.heights[x] = y;
    this.placed += count;
    cloud.poured += count;
    this.emit({ t: 'pour', cloud, x, y: y0, count, color: cloud.color });
  }

  private settle(cloud: Cloud): void {
    const same = this.rest.findIndex((c) => c?.color === cloud.color);
    if (same >= 0) {
      const into = this.rest[same]!;
      into.n += cloud.n;
      this.emit({ t: 'merge', cloud, into, slot: same });
      return;
    }
    const free = this.rest.indexOf(null);
    if (free >= 0) {
      this.rest[free] = cloud;
      this.emit({ t: 'rest', cloud, slot: free });
      return;
    }
    this.status = 'lost';
    this.stranded = cloud;
    this.emit({ t: 'lost', cloud });
  }

  private win(): void {
    this.status = 'won';
    this.emit({ t: 'won' });
  }

  /** Booster / continue: open one more rest spot. Also resumes a lost level. */
  addSpot(): boolean {
    if (this.cap >= CAP_MAX) return false;
    this.rest.push(null);
    this.emit({ t: 'spot', cap: this.cap });
    if (this.status === 'lost' && this.stranded) {
      const c = this.stranded;
      this.stranded = null;
      this.status = 'play';
      this.settle(c);
    }
    return true;
  }

  /** Booster: launch any queued cloud, wherever it sits. */
  pluck(col: number, depth: number): LaunchResult {
    const cloud = this.queues[col]?.[depth];
    if (!cloud || this.status !== 'play') return 'none';
    if (this.sky.length + 1 > SKY_MAX) return 'sky-full';
    this.unlink(cloud);
    cloud.ice = 0;
    this.queues[col].splice(depth, 1);
    this.enterSky(cloud, 'queue', col, depth);
    this.afterLaunch();
    return 'ok';
  }

  /** Booster: place the next `rows` beads in every column, whatever their colour. */
  rainbow(rows = 2): boolean {
    if (this.status !== 'play') return false;
    const cells: { x: number; y: number; color: number }[] = [];
    const used = new Map<number, number>();
    for (let x = 0; x < this.w; x++) {
      for (let k = 0; k < rows; k++) {
        const y = this.heights[x];
        if (y >= this.h) break;
        const color = this.grid[y * this.w + x];
        this.heights[x]++;
        this.placed++;
        cells.push({ x, y, color });
        used.set(color, (used.get(color) ?? 0) + 1);
      }
    }
    this.emit({ t: 'rainbow', cells });
    for (const [color, count] of used) this.removeSupply(color, count);
    this.revealFronts();
    if (this.placed >= this.total) this.win();
    return true;
  }

  /** Supply always equals demand, so free beads must come out of waiting clouds. */
  private removeSupply(color: number, count: number): void {
    let left = count;
    const take = (c: Cloud): boolean => {
      const k = Math.min(c.n, left);
      c.n -= k;
      left -= k;
      if (c.n > 0) return false;
      this.unlink(c);
      this.emit({ t: 'dissolve', cloud: c });
      return true;
    };
    for (let i = 0; i < this.rest.length && left; i++) {
      const c = this.rest[i];
      if (c?.color === color && take(c)) this.rest[i] = null;
    }
    const depthMax = Math.max(0, ...this.queues.map((q) => q.length));
    for (let d = 0; d < depthMax && left; d++) {
      for (const q of this.queues) {
        const c = q[d];
        if (left && c && c.n > 0 && c.color === color) take(c);
      }
    }
    this.queues = this.queues.map((q) => q.filter((c) => c.n > 0));
    for (const c of [...this.sky]) {
      if (left && c.color === color && take(c)) this.sky.splice(this.sky.indexOf(c), 1);
    }
  }

  private unlink(cloud: Cloud): void {
    if (!cloud.link) return;
    const id = cloud.link;
    for (const q of this.queues) for (const c of q) if (c.link === id) c.link = 0;
    cloud.link = 0;
  }

  /** Only resting clouds remain: the picture is guaranteed, so the game can play it out. */
  get homeStretch(): boolean {
    return this.status === 'play' && this.queued === 0;
  }

  /** Best resting cloud to send during the home stretch, or -1. */
  bestRest(): number {
    let best = -1;
    let score = 0;
    this.rest.forEach((c, i) => {
      if (!c) return;
      let s = 0;
      for (let x = 0; x < this.w; x++) if (this.frontier(x) === c.color) s++;
      if (s > score) { score = s; best = i; }
    });
    return best;
  }
}
