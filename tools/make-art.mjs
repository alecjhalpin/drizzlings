// Renders the app icon, splash screen and App Store screenshots from the game's own drawing code.
// Usage: npm run build && node tools/make-art.mjs
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import sharp from 'sharp';
import { createServer } from 'node:http';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const lib = (await build({ entryPoints: ['src/game/draw.ts'], bundle: true, write: false, format: 'iife', globalName: 'D' })).outputFiles[0].text;
const game = readFileSync('dist/www/index.html');
const server = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(game); }).listen(0);
await new Promise((r) => server.once('listening', r));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

async function icon() {
  const p = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.setContent('<style>body{margin:0}canvas{display:block}</style><canvas id=c width=1024 height=1024></canvas>');
  await p.addScriptTag({ content: lib });
  await p.evaluate(() => {
    const g = document.getElementById('c').getContext('2d');
    const s = g.createLinearGradient(0, 0, 0, 1024);
    s.addColorStop(0, '#2f8df0'); s.addColorStop(1, '#a5e6ff');
    g.fillStyle = s; g.fillRect(0, 0, 1024, 1024);
    const sun = g.createRadialGradient(840, 150, 20, 840, 150, 520);
    sun.addColorStop(0, 'rgba(255,255,230,.8)'); sun.addColorStop(1, 'rgba(255,255,230,0)');
    g.fillStyle = sun; g.fillRect(0, 0, 1024, 1024);
    const b = 146, x0 = 74;
    [0, 1, 2, 3, 7, 9].forEach((k, x) => g.drawImage(D.beadSprite(k, b), x0 + x * b, 872));
    for (const [x, y, k] of [[1, 706, 1], [2, 668, 2], [3, 716, 3], [4, 676, 7]]) g.drawImage(D.beadSprite(k, b), x0 + x * b, y);
    const w = 812;
    const c = D.cloudSprite(11, 'blank', w);
    const left = 512 - w / 2, top = 34;
    g.save();
    g.shadowColor = 'rgba(30,40,110,.3)'; g.shadowBlur = 40; g.shadowOffsetY = 20;
    g.drawImage(c, 512 - c.width / 2, top - (c.width - w) / 2);
    g.restore();
    g.translate(left + w * 0.5, top + w * 0.5);
    g.scale(1.85, 1.85);
    g.translate(-w * 0.5, -w * 0.4);
    D.drawFace(g, w, 'happy', false);
  });
  const png = await p.locator('#c').screenshot();
  await sharp(png).removeAlpha().png().toFile('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
  await sharp(png).removeAlpha().png().toFile('store/icon-1024.png');
  await p.close();
}
async function splash() {
  const p = await browser.newPage({ viewport: { width: 1366, height: 1366 }, deviceScaleFactor: 2 });
  await p.setContent('<style>body{margin:0}canvas{display:block}</style><canvas id=c width=2732 height=2732 style="width:1366px"></canvas>');
  await p.addScriptTag({ content: lib });
  await p.evaluate(() => {
    const g = document.getElementById('c').getContext('2d');
    g.fillStyle = '#58b7f5'; g.fillRect(0, 0, 2732, 2732);
    const c = D.cloudSprite(11, 'happy', 430);
    g.drawImage(c, 1366 - c.width / 2, 1366 - c.height / 2);
  });
  const png = await sharp(await p.locator('#c').screenshot()).removeAlpha().png({ palette: true }).toBuffer();
  for (const f of ['splash-2732x2732', 'splash-2732x2732-1', 'splash-2732x2732-2']) writeFileSync(`ios/App/App/Assets.xcassets/Splash.imageset/${f}.png`, png);
  await p.close();
}

const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const base = { v: 1, gems: 3480, boosters: { spot: 3, pluck: 2, rainbow: 2 }, unlocked: ['spot', 'pluck', 'rainbow'], barrel: 0, streak: 4, noAds: true, seen: ['rest', 'merge', 'full', 'mystery', 'links', 'ice', 'starter-offer'], gift: { last: today, day: 3 }, daily: { last: today, streak: 6, done: [] } };
const play = (n, ms) => async (p) => {
  await p.click('#play'); await p.waitForTimeout(1900);
  await p.evaluate(async (stop) => {
    const { view } = window.__drizzlings;
    while (view.sim.progress < stop && view.sim.status === 'play') { const s = view.suggestion(); if (s && view.sim.sky.length < 3) { const q = view.place(s.kind, s.i); view.tap(q.x, q.y); } await new Promise((r) => setTimeout(r, 260)); }
  }, n);
  await p.waitForTimeout(ms);
};
const SHOTS = [
  ['1-play', 'Tap a cloud.<br>Make it rain.', '#ffc931', '#2b2f63', 45, play(0.55, 120)],
  ['2-album', '240 pictures<br>to bring to life', '#f2497a', '#fff', 41, async (p) => { await p.click('[data-act=album]'); await p.evaluate(() => { document.querySelector('.sheet').scrollTop = 0; }); await p.waitForTimeout(500); }],
  ['3-win', 'Fuse the beads.<br>Keep the art.', '#2f6fe4', '#fff', 59, async (p) => { await p.click('#play'); await p.waitForTimeout(1900); await p.evaluate(() => { const v = window.__drizzlings.view; for (let i = 0; i < 40 && v.sim.status === 'play'; i++) v.sim.rainbow(2); }); await p.waitForSelector('.sheet .frame'); await p.waitForTimeout(450); }],
  ['4-think', 'Easy to start.<br>Tricky to master.', '#1c9b84', '#fff', 88, play(0.4, 60)],
  ['5-home', 'No lives.<br>No countdowns.', '#7a45d0', '#fff', 57, async (p) => p.waitForTimeout(700)],
];
async function shot([name, title, bg, fg, level, run]) {
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript((v) => localStorage.setItem('drizzlings.save', v), JSON.stringify({ ...base, level }));
  await p.goto(url);
  await p.waitForFunction(() => window.__drizzlings);
  await run(p);
  const img = (await p.screenshot()).toString('base64');
  await ctx.close();
  const q = await browser.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3 });
  const font = readFileSync('node_modules/@fontsource/baloo-2/files/baloo-2-latin-800-normal.woff2').toString('base64');
  await q.setContent(`<style>@font-face{font-family:B;font-weight:800;src:url(data:font/woff2;base64,${font})}body{margin:0;height:956px;overflow:hidden;background:${bg};text-align:center}h1{margin:40px 0 25px;font:800 52px/1 B;color:${fg};letter-spacing:-.015em}img{display:block;width:392px;margin:auto;border-radius:44px 44px 0 0;border:9px solid #1d2047;border-bottom:0;box-sizing:border-box}</style><h1>${title}</h1><img src="data:image/png;base64,${img}">`);
  await q.evaluate(() => document.fonts.ready);
  await q.waitForTimeout(150);
  await sharp(await q.screenshot()).removeAlpha().png().toFile(`store/screenshots/${name}.png`);
  await q.close();
}
rmSync('store/screenshots', { recursive: true, force: true });
(await import('node:fs')).mkdirSync('store/screenshots', { recursive: true });
await Promise.all([icon(), splash(), ...SHOTS.map(shot)]);
await browser.close();
server.close();
