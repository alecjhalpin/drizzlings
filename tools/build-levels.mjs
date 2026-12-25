// Searches seeds for each picture until the simulated casual player's win rate hits the target.
// Usage: npm run levels
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { generate } from '../src/core/gen.ts';
import { winRate } from '../src/core/bots.ts';
import { hashSeed, makeRng } from '../src/core/rng.ts';

export const CAP = 3;
export const SLIP = 0.15;
/** Target win rate and label per level. Every 5th level is hard, every 10th very hard. */
function target(i) {
  const lv = i + 1;
  if (lv <= 3) return { d: 0, win: 1 };
  if (lv < 10) return { d: 0, win: 0.92 };
  if (lv % 10 === 0) return { d: 2, win: lv < 30 ? 0.42 : 0.3 };
  if (lv % 5 === 0) return { d: 1, win: lv < 30 ? 0.6 : 0.5 };
  const ramp = Math.min(1, lv / 160);
  const breather = (lv % 10 === 1 || lv % 10 === 6) ? 0.1 : 0;
  return { d: 0, win: 0.86 - ramp * 0.16 + breather };
}
const pick = (rng, lo, hi) => lo + rng() * (hi - lo);

function solve(pic, i, daily) {
  const lv = i + 1;
  const goal = daily ? { d: 1, win: 0.6 } : target(i);
  let best = null;
  const tries = lv <= 3 && !daily ? 12 : 170;
  for (let s = 0; s < tries; s++) {
    const rng = makeRng(hashSeed(daily ? 99 : 31, i, s));
    const cols = lv <= 2 ? 2 : lv <= 8 ? 3 : lv <= 24 ? (rng() < 0.5 ? 3 : 4) : 3 + Math.floor(rng() * 3);
    const mystery = daily ? 0.15 : lv < 13 ? 0 : lv === 13 ? 0.35 : rng() < 0.5 ? pick(rng, 0.1, 0.35) : 0;
    const links = daily ? 1 : lv < 22 ? 0 : lv === 22 ? 2 : rng() < 0.45 ? 1 + Math.floor(rng() * 3) : 0;
    const ice = daily ? 1 : lv < 36 ? 0 : lv === 36 ? 3 : rng() < 0.45 ? 1 + Math.floor(rng() * 4) : 0;
    const g = generate(pic, {
      cols, cap: CAP, over: pick(rng, 0.1, 0.65), maxN: Math.round(pick(rng, lv <= 8 ? 14 : 11, 24)),
      minN: 4, greed: pick(rng, 0.2, 1), mystery, links, ice,
    }, rng);
    if (!g) continue;
    const n = g.q.flat().length;
    if (n > 46) continue;
    const lvl = { ...pic, q: g.q, cap: CAP, d: goal.d, win: 0 };
    let w = winRate(lvl, makeRng(hashSeed(5, s)), SLIP, 40);
    if (Math.abs(w - goal.win) < 0.12) w = winRate(lvl, makeRng(hashSeed(6, s)), SLIP, 200);
    const err = Math.abs(w - goal.win) + Math.max(0, n - 38) * 0.01;
    if (!best || err < best.err) best = { err, lvl: { ...lvl, win: Math.round(w * 100) } };
    if (best.err < 0.015) break;
  }
  // Label by measured difficulty, so a level never surprises the player.
  const { win } = best.lvl;
  best.lvl.d = win < 42 ? 2 : win < 62 ? 1 : 0;
  return best.lvl;
}

if (!isMainThread) {
  parentPort.on('message', ({ kind, i, pic }) => parentPort.postMessage({ kind, i, lvl: solve(pic, i, kind === 'daily') }));
} else {
  const { chapters, pics, daily } = JSON.parse(readFileSync('src/data/pictures.json'));
  const jobs = [...pics.map((pic, i) => ({ kind: 'main', i, pic })), ...daily.map((pic, i) => ({ kind: 'daily', i, pic }))];
  const out = { main: [], daily: [] };
  let next = 0, done = 0;
  await new Promise((resolve, reject) => {
    for (let k = 0; k < availableParallelism(); k++) {
      const w = new Worker(new URL(import.meta.url));
      const feed = () => (next < jobs.length ? w.postMessage(jobs[next++]) : w.terminate());
      w.on('message', ({ kind, i, lvl }) => { out[kind][i] = lvl; if (++done === jobs.length) resolve(); feed(); });
      w.on('error', reject);
      feed();
    }
  });
  writeFileSync('src/data/levels.json', JSON.stringify({ chapters, levels: out.main, daily: out.daily }));
  const by = (f) => out.main.filter(f).map((l) => l.win);
  const avg = (a) => Math.round(a.reduce((s, v) => s + v, 0) / a.length);
  console.log('levels', out.main.length, 'daily', out.daily.length);
  for (let c = 0; c < 20; c += 1) console.log(chapters[c].name.padEnd(10), out.main.slice(c * 12, c * 12 + 12).map((l) => `${['', '*', '!'][l.d]}${l.win}`).join(' '));
  console.log('avg win: normal', avg(by((l) => l.d === 0)), 'hard', avg(by((l) => l.d === 1)), 'very hard', avg(by((l) => l.d === 2)));
}
