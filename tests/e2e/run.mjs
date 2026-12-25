// Plays the real built game in a browser. Scenarios run side by side. Usage: npm run build && npm run test:e2e
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
// Served over http: Chromium can report empty localStorage at the start of a file:// reload.
const html = readFileSync('dist/www/index.html');
const server = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(html); }).listen(0);
await new Promise((r) => server.once('listening', r));
const url = `http://localhost:${server.address().port}/`;

const base = { v: 1, level: 1, gems: 2000, boosters: { spot: 2, pluck: 2, rainbow: 2 }, unlocked: ['spot', 'pluck', 'rainbow'], seen: ['starter-offer', 'mystery', 'links', 'ice'], gift: { last: '', day: 0 } };
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('drizzlings.save')));
/** Drives the live game through real taps on the canvas, using the in-game hint logic to choose. */
const autoplay = (p, ms) => p.evaluate(async (ms) => {
  const { view } = window.__drizzlings;
  const end = performance.now() + ms;
  const t0 = performance.now();
  while (performance.now() < end && view.sim.status === 'play') {
    const s = view.suggestion();
    if (s && view.sim.sky.length < 3) { const q = view.place(s.kind, s.i); view.tap(q.x, q.y); }
    await new Promise((r) => setTimeout(r, 330));
  }
  return { status: view.sim.status, seconds: Math.round((performance.now() - t0) / 1000), progress: view.sim.progress };
}, ms);

const tests = {
  'new player: tutorial level is winnable and saves progress': { run: async (p) => {
    await p.waitForSelector('#coach:not([hidden])');
    const r = await autoplay(p, 60000);
    assert.equal(r.status, 'won', JSON.stringify(r));
    await p.waitForSelector('.sheet h2');
    assert.equal(await p.textContent('.sheet h2'), 'Mushroom');
    const s = await state(p);
    assert.equal(s.level, 2);
    assert.ok(s.gems > 600);
    await p.click('[data-act=next]');
    await p.waitForFunction(() => document.querySelector('#hud h2')?.textContent === 'Level 2');
    return `${r.seconds}s`;
  } },
  'mid game level plays to an end at human pace': { save: { ...base, level: 32, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('#play');
    await p.waitForTimeout(1900);
    const r = await autoplay(p, 100000);
    assert.notEqual(r.status, 'play', JSON.stringify(r));
    await p.waitForSelector('.sheet');
    return `${r.status} in ${r.seconds}s at ${Math.round(r.progress * 100)}%`;
  } },
  'losing, then continuing with gems, restores play': { save: { ...base, level: 40, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('#play');
    await p.waitForTimeout(1900);
    await lose(p);
    const before = (await state(p)).gems;
    await p.click('[data-act=pay]');
    assert.equal(await p.evaluate(() => window.__drizzlings.view.sim.status), 'play');
    assert.equal((await state(p)).gems, before - 500);
    assert.equal(await p.evaluate(() => window.__drizzlings.view.sim.cap), 4);
  } },
  'broke player: ad continue works once, rescue pack pays out and resumes': { save: { ...base, gems: 10, level: 40, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('#play');
    await p.waitForTimeout(1900);
    await lose(p);
    await p.click('[data-act=ad]');
    await p.waitForSelector('#modal[hidden]', { state: 'attached', timeout: 8000 });
    await lose(p);
    assert.equal(await p.locator('#modal [data-act=ad]').count(), 0);
    await p.click('[data-act=rescue]');
    await p.click('[data-r="1"]');
    await p.waitForSelector('#modal[hidden]', { state: 'attached' });
    const s = await state(p);
    assert.equal(s.gems, 2010);
    assert.equal(s.boosters.spot, 4);
    assert.equal(await p.evaluate(() => window.__drizzlings.view.sim.status), 'play');
  } },
  'no ads purchase persists and stops interstitials': { save: { ...base, level: 20, gift: { last: 'today', day: 1 } }, run: async (p) => {
    const due = () => p.evaluate(() => { const { ads } = window.__drizzlings; ads.noteWin(); ads.noteWin(); return ads.due(20, Date.now() + 1e6); });
    assert.equal(await due(), true);
    await p.click('[data-act=noads]');
    await p.click('[data-act=a]');
    await p.click('[data-r="1"]');
    await p.waitForSelector('#modal[hidden]', { state: 'attached' });
    assert.equal(await due(), false);
    await p.reload();
    await p.waitForFunction(() => window.__drizzlings);
    assert.equal(await due(), false);
    assert.equal(await p.locator('[data-act=noads]').count(), 0);
  } },
  'cancelled purchase grants nothing': { save: { ...base, level: 12, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('[data-act=shop]');
    await p.click('[data-k=gems4]');
    await p.click('[data-r=""]');
    await p.waitForTimeout(200);
    assert.equal((await state(p)).gems, 2000);
  } },
  'daily gift, daily picture and album': { save: { ...base, level: 20 }, run: async (p) => {
    await p.click('[data-act=claim]');
    assert.equal((await state(p)).gems, 2050);
    await p.click('[data-act=album]');
    await p.waitForSelector('.chapter .pic canvas');
    await p.click('.sheet .x');
    await p.click('[data-act=daily]');
    await p.click('[data-act=go]');
    await p.waitForFunction(() => document.querySelector('#hud h2')?.textContent === 'Daily picture');
    await finish(p);
    await p.click('[data-act=next]');
    const s = await state(p);
    assert.equal(s.daily.streak, 1);
    assert.equal(s.level, 20, 'daily must not advance the main path');
  } },
  'every booster works from its button': { save: { ...base, level: 28, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('#play');
    await p.waitForTimeout(1900);
    await p.click('[data-id=spot]');
    assert.equal(await p.evaluate(() => window.__drizzlings.view.sim.cap), 4);
    await p.click('[data-id=rainbow]');
    assert.ok(await p.evaluate(() => window.__drizzlings.view.sim.placed) > 20);
    await p.click('[data-id=pluck]');
    await p.evaluate(() => { const v = window.__drizzlings.view; const q = v.place('q', 0, 1); v.tap(q.x, q.y + 8); });
    const s = await state(p);
    assert.deepEqual(s.boosters, { spot: 1, pluck: 1, rainbow: 1 });
  } },
  'finishing a chapter pays the reward; last level leads to the encore': { save: { ...base, level: 12, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('#play');
    await finish(p);
    await p.click('[data-act=next]');
    await p.waitForFunction(() => document.querySelector('.sheet h2')?.textContent.includes('complete'));
    await p.click('[data-act=ok]');
    assert.equal((await state(p)).level, 13);
    await p.evaluate(() => { window.__drizzlings.save.level = 241; window.__drizzlings.goHome(); });
    await p.click('#play');
    await p.waitForFunction(() => document.querySelector('#hud h2')?.textContent === 'Level 241');
  } },
  'corrupt save falls back to a fresh game': { rawSave: '{"level":"NaN",', run: async (p) => { await p.waitForFunction(() => document.querySelector('#hud h2')?.textContent === 'Level 1'); } },
  'notch size arriving after a cold start moves the board below the progress bar': { viewport: { width: 402, height: 874 }, save: { ...base, level: 21, gift: { last: 'today', day: 1 } }, run: async (p) => {
    await p.click('#play');
    await p.waitForTimeout(1900);
    const top = () => p.evaluate(() => { const v = window.__drizzlings.view; return v.laneY - v.cw * 0.4; });
    const before = await top();
    await p.evaluate(() => { const s = document.documentElement.style; s.setProperty('--t', '62px'); s.setProperty('--b', '34px'); });
    await p.waitForTimeout(300);
    const hud = await p.evaluate(() => Math.max(...[...document.querySelectorAll('#hud, #hud *')].map((e) => e.getBoundingClientRect().bottom)));
    assert.ok(await top() > before + 30, `clouds moved from ${before} to ${await top()}`);
    assert.ok(await top() >= hud - 4, `clouds at ${await top()}, progress bar ends at ${hud}`);
  } },
  'small phone: board, queue and boosters all fit': { viewport: { width: 375, height: 667 }, save: { ...base, level: 60, gift: { last: 'today', day: 1 } }, run: async (p) => {
    const box = await p.locator('.tabs').boundingBox();
    assert.ok(box.y + box.height <= 667, 'home fits');
    await p.click('#play');
    await p.waitForTimeout(1900);
    const g = await p.evaluate(() => { const v = window.__drizzlings.view; return { cell: v.cell, q: v.qY, end: v.trayEnd, cw: v.cw }; });
    assert.ok(g.cell > 11, `bead size ${g.cell}`);
    assert.ok(g.end - g.q > g.cw * 0.9, 'queue visible');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/small.png` });
  } },
};
async function lose(p) {
  await p.evaluate(async () => {
    const { view: v } = window.__drizzlings;
    for (let i = 0; i < 400 && v.sim.status === 'play'; i++) {
      // Worst possible play: always send whatever is least useful.
      for (let c = 0; c < v.sim.queues.length; c++) { const f = v.sim.queues[c][0]; if (f && ![...Array(v.sim.w).keys()].some((x) => v.sim.frontier(x) === f.color) && v.sim.launchQueue(c) === 'ok') break; }
      if (!v.sim.sky.length) v.sim.queues.some((_, c) => v.sim.launchQueue(c) === 'ok');
      await new Promise((r) => setTimeout(r, 40));
    }
  });
  await p.waitForFunction(() => document.querySelector('.sheet h2')?.textContent === 'No room to rest', null, { timeout: 20000 });
}
async function finish(p) {
  await p.evaluate(() => { const v = window.__drizzlings.view; for (let i = 0; i < 40 && v.sim.status === 'play'; i++) v.sim.rainbow(2); });
  await p.waitForSelector('.sheet .frame', { timeout: 15000 });
}

const only = process.argv[2];
const browser = await chromium.launch();
let failed = 0;
const today = new Date();
const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
await Promise.all(Object.entries(tests).filter(([n]) => !only || n.includes(only)).map(async ([name, t]) => {
  const ctx = await browser.newContext({ viewport: t.viewport ?? { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  const text = t.rawSave ?? (t.save ? JSON.stringify(t.save).replaceAll('"today"', `"${stamp}"`) : null);
  if (text) await p.addInitScript((v) => { if (!localStorage.getItem('drizzlings.save')) localStorage.setItem('drizzlings.save', v); }, text);
  try {
    await p.goto(url);
    await p.waitForFunction(() => window.__drizzlings);
    const note = await t.run(p);
    assert.deepEqual(errors, []);
    console.log(`ok    ${name}${note ? ` (${note})` : ''}`);
  } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.stack).split('\n').filter((l) => l.trim()).slice(0, 7).join('\n      ')} ${errors.join('; ')}`); }
  await ctx.close();
}));
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
