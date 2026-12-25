import { decodeGrid, pourable } from './level.ts';
import type { LevelDef } from './level.ts';
import type { Rng } from './rng.ts';

/**
 * Turn-based stand-in for a casual player. It judges clouds the way people do:
 * "how much of this one can I use right now?", with slips at rate `slip`.
 * Returns the fraction of the picture finished (1 = win).
 */
export function playBot(level: LevelDef, rng: Rng, slip: number, grid = decodeGrid(level)): number {
  const { w, h } = level;
  const heights = new Int16Array(w);
  const heads = level.q.map(() => 0);
  const ice = level.q.map((q) => q.map((c) => c[2]?.i ?? 0));
  const rest = new Map<number, number>();
  const total = w * h;
  let placed = 0;

  for (let guard = 0; guard < 800; guard++) {
    const opts: { col: number; c: number; n: number; use: number; score: number }[] = [];
    level.q.forEach((q, col) => {
      const cl = q[heads[col]];
      if (!cl || ice[col][heads[col]] > 0) return;
      const link = cl[2]?.l;
      if (link) {
        const ready = level.q.some((o, oc) => oc !== col && o[heads[oc]]?.[2]?.l === link);
        if (!ready) return;
      }
      const use = pourable(grid, w, h, heights, cl[0], cl[1]);
      let score = use / cl[1];
      if (use < cl[1] && rest.has(cl[0])) score += 0.45;
      if (use === cl[1]) score += 0.5;
      opts.push({ col, c: cl[0], n: cl[1], use, score });
    });
    for (const [c, n] of rest) {
      const use = pourable(grid, w, h, heights, c, n);
      if (!use) continue;
      opts.push({ col: -1, c, n, use, score: use / n + (use === n ? 0.7 : -0.2) + (rest.size >= level.cap ? 0.3 : 0) });
    }
    if (!opts.length) {
      let thawed = false;
      level.q.forEach((q, col) => {
        if (q[heads[col]] && ice[col][heads[col]] > 0) { ice[col][heads[col]] = 0; thawed = true; }
      });
      if (!thawed) return placed / total;
      continue;
    }
    let pick = opts[Math.floor(rng() * opts.length)];
    if (rng() >= slip) for (const o of opts) if (o.score > pick.score) pick = o;

    const send = [pick];
    if (pick.col < 0) rest.delete(pick.c);
    else {
      const link = level.q[pick.col][heads[pick.col]][2]?.l;
      heads[pick.col]++;
      if (link) {
        const oc = level.q.findIndex((o, i) => i !== pick.col && o[heads[i]]?.[2]?.l === link);
        const cl = level.q[oc][heads[oc]];
        send.push({ col: oc, c: cl[0], n: cl[1], use: 0, score: 0 });
        heads[oc]++;
      }
    }
    level.q.forEach((q, col) => { if (q[heads[col]] && ice[col][heads[col]] > 0) ice[col][heads[col]]--; });
    for (const s of send) {
      let left = s.n;
      for (let x = 0; x < w && left > 0; x++) {
        while (heights[x] < h && left > 0 && grid[heights[x] * w + x] === s.c) { heights[x]++; left--; }
      }
      placed += s.n - left;
      if (placed === total) return 1;
      if (left) {
        if (!rest.has(s.c) && rest.size >= level.cap) return placed / total;
        rest.set(s.c, (rest.get(s.c) ?? 0) + left);
      }
    }
  }
  return placed / total;
}

export function winRate(level: LevelDef, rng: Rng, slip: number, runs: number): number {
  const grid = decodeGrid(level);
  let wins = 0;
  for (let i = 0; i < runs; i++) if (playBot(level, rng, slip, grid) === 1) wins++;
  return wins / runs;
}
