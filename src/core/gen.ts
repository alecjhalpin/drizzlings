import { decodeGrid, pourable } from './level.ts';
import type { CloudDef, LevelDef } from './level.ts';
import { randInt } from './rng.ts';
import type { Rng } from './rng.ts';

export interface GenParams {
  /** Number of queue columns the player can draw from. */
  cols: number;
  cap: number;
  /** Chance that a cloud is made bigger than it can use right now, forcing a rest. */
  over: number;
  maxN: number;
  minN: number;
  /** 0 = pick colours evenly, 1 = favour whatever covers most ground. */
  greed: number;
  mystery: number;
  links: number;
  ice: number;
}

/** A move in the known solution: launch the next cloud, or resend a resting colour. */
export type Move = { new: number } | { rest: number };

export interface Generated {
  q: CloudDef[][];
  solution: Move[];
  /** Column of each generated cloud, in launch order. */
  column: number[];
}

/**
 * Builds clouds by actually playing the picture forwards and recording what was needed,
 * which means every generated level has at least one known winning order.
 */
export function generate(
  pic: Pick<LevelDef, 'w' | 'h' | 'grid' | 'pal'>, p: GenParams, rng: Rng,
): Generated | null {
  const { w, h } = pic;
  const grid = decodeGrid(pic);
  const k = pic.pal.length;
  const heights = new Int16Array(w);
  const unsupplied = new Int32Array(k);
  for (const c of grid) unsupplied[c]++;
  const resting = new Int32Array(k);
  const clouds: { c: number; n: number }[] = [];
  const solution: Move[] = [];
  let placed = 0;
  const total = w * h;

  const pass = (c: number, n: number): number => {
    let left = n;
    for (let x = 0; x < w && left > 0; x++) {
      while (heights[x] < h && left > 0 && grid[heights[x] * w + x] === c) {
        heights[x]++;
        left--;
      }
    }
    placed += n - left;
    return left;
  };

  for (let guard = 0; placed < total; guard++) {
    if (guard > 600) return null;
    const used = resting.reduce((s, v) => s + (v > 0 ? 1 : 0), 0);
    const opts: { c: number; rest: boolean; reach: number; weight: number }[] = [];
    for (let c = 0; c < k; c++) {
      const reach = pourable(grid, w, h, heights, c, total);
      if (!reach) continue;
      if (resting[c] > 0) opts.push({ c, rest: true, reach, weight: Math.min(1, reach / resting[c]) * 1.5 });
      if (unsupplied[c] > 0) opts.push({ c, rest: false, reach, weight: Math.pow(reach, p.greed) });
    }
    if (!opts.length) return null;
    let r = rng() * opts.reduce((s, o) => s + o.weight, 0);
    const pick = opts.find((o) => (r -= o.weight) <= 0) ?? opts[opts.length - 1];

    if (pick.rest) {
      const left = pass(pick.c, resting[pick.c]);
      resting[pick.c] = left;
      solution.push({ rest: pick.c });
      continue;
    }

    const supply = unsupplied[pick.c];
    const roomToRest = resting[pick.c] > 0 || used < p.cap;
    let n = Math.min(pick.reach, supply, p.maxN);
    if (roomToRest && rng() < p.over) n = Math.min(supply, p.maxN, n + randInt(rng, 2, 8));
    if (n < p.minN && roomToRest) n = Math.min(supply, p.minN);
    if (supply - n > 0 && supply - n < p.minN && (roomToRest || supply <= pick.reach)) n = supply;
    unsupplied[pick.c] -= n;
    clouds.push({ c: pick.c, n });
    solution.push({ new: clouds.length - 1 });
    const left = pass(pick.c, n);
    if (left) {
      if (!roomToRest) return null;
      resting[pick.c] += left;
    }
  }
  if (clouds.length < p.cols) return null;

  // Deal clouds into columns in solution order, so the next needed cloud is always at a front.
  const q: CloudDef[][] = Array.from({ length: p.cols }, () => []);
  const column: number[] = [];
  const shuffledStart = [...q.keys()].sort(() => rng() - 0.5);
  clouds.forEach((cl, i) => {
    let col: number;
    if (i < p.cols) col = shuffledStart[i];
    else {
      const min = Math.min(...q.map((x) => x.length));
      const ok = [...q.keys()].filter((x) => q[x].length <= min + 2);
      col = ok[Math.floor(rng() * ok.length)];
    }
    column.push(col);
    q[col].push([cl.c, cl.n]);
  });

  // Modifiers. Links join clouds that are consecutive in the solution, which can never deadlock.
  const at = clouds.map((_, i) => {
    let d = 0;
    for (let j = 0; j < i; j++) if (column[j] === column[i]) d++;
    return { col: column[i], d };
  });
  const cell = (i: number): CloudDef => q[at[i].col][at[i].d];
  const newOrder = solution.flatMap((m, i) => ('new' in m ? [{ i, cloud: m.new }] : []));
  let linkId = 1;
  for (let tries = 0; tries < 60 && linkId <= p.links; tries++) {
    const j = randInt(rng, 1, newOrder.length - 2);
    const a = newOrder[j];
    const b = newOrder[j + 1];
    if (!a || !b || b.i !== a.i + 1 || column[a.cloud] === column[b.cloud]) continue;
    if (cell(a.cloud)[2] || cell(b.cloud)[2]) continue;
    cell(a.cloud)[2] = { l: linkId };
    cell(b.cloud)[2] = { l: linkId };
    linkId++;
  }
  // Ice: thaw time must fit between reaching the front and being needed.
  const launchAt = new Map(newOrder.map((o) => [o.cloud, o.i]));
  let iced = 0;
  for (let tries = 0; tries < 80 && iced < p.ice; tries++) {
    const i = randInt(rng, 2, clouds.length - 1);
    if (cell(i)[2]) continue;
    const above = clouds.findLastIndex((_, j) => j < i && column[j] === column[i]);
    const wait = launchAt.get(i)! - (above < 0 ? 0 : launchAt.get(above)!);
    if (wait < 2) continue;
    cell(i)[2] = { i: Math.min(5, wait) };
    iced++;
  }
  clouds.forEach((_, i) => {
    if (at[i].d > 0 && !cell(i)[2] && rng() < p.mystery) cell(i)[2] = { m: 1 };
  });
  return { q, solution, column };
}
