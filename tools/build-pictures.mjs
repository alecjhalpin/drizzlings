// Turns vector art into bead mosaics: composes a scene, snaps to the bead palette, limits colours.
// Usage: node tools/build-pictures.mjs <svg dir> [contact-sheet.png]
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
import { BEADS } from '../src/core/palette.ts';
import { hashSeed, makeRng } from '../src/core/rng.ts';
import { CHAPTERS, DAILY } from './art-list.mjs';

const [dir, sheet] = process.argv.slice(2);
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const oklab = (r, g, b) => {
  [r, g, b] = [lin(r / 255), lin(g / 255), lin(b / 255)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const LAB = BEADS.map((b) => oklab(...[1, 3, 5].map((i) => parseInt(b.hex.slice(i, i + 2), 16))));
const d2 = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.6, (a[2] - b[2]) * 1.6);
const dist = (i, j) => d2(LAB[i], LAB[j]);
const cache = new Map();
const nearest = (r, g, b) => {
  const k = (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10);
  if (!cache.has(k)) { const lab = oklab(r, g, b); cache.set(k, LAB.reduce((best, c, i) => (d2(c, lab) < d2(LAB[best], lab) ? i : best), 0)); }
  return cache.get(k);
};

// Backdrops: [sky, ground, accent, motif]
const SCENES = {
  day: [[6, 3, 15, 'clouds', 7, 4], [18, 4, 15, 'clouds', 6, 3], [7, 3, 15, 'clouds', 8, 4]],
  mint: [[18, 5, 15, 'dots', 6, 4], [2, 3, 15, 'dots', 1, 4], [6, 4, 15, 'clouds', 18, 3]],
  sea: [[7, 14, 6, 'bubbles', 8, 1], [5, 14, 18, 'bubbles', 7, 13], [8, 5, 6, 'bubbles', 7, 4], [6, 14, 15, 'bubbles', 7, 1]],
  pink: [[11, 12, 15, 'dots', 19, 9], [18, 11, 15, 'dots', 6, 12], [10, 9, 15, 'stripes', 11, 8], [6, 11, 15, 'dots', 10, 12]],
  night: [[8, 9, 2, 'stars', 7, 12], [9, 8, 2, 'stars', 8, 7], [7, 8, 15, 'stars', 9, 17]],
  dusk: [[10, 9, 15, 'stars', 11, 8], [9, 8, 11, 'stars', 12, 7], [6, 7, 15, 'clouds', 10, 8], [19, 12, 15, 'clouds', 11, 9]],
  peach: [[19, 1, 15, 'clouds', 2, 0], [2, 1, 15, 'dots', 19, 13], [18, 4, 15, 'clouds', 2, 3], [6, 5, 15, 'clouds', 19, 4]],
  lilac: [[10, 11, 15, 'stripes', 6, 12], [18, 5, 15, 'stripes', 10, 7], [2, 1, 15, 'stripes', 11, 0], [6, 7, 15, 'dots', 10, 8]],
};

async function subject(name, n, size) {
  const S = 10;
  const px = size * S;
  const { data } = await sharp(`${dir}/${name}.svg`, { density: Math.ceil((72 * px) / 32) }).resize(px, px).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cells = new Int8Array(n * n).fill(-1);
  const ox = Math.floor((n - size) / 2);
  const oy = Math.max(0, Math.floor((n - size) / 2));
  for (let cy = 0; cy < size; cy++) for (let cx = 0; cx < size; cx++) {
    const votes = new Float32Array(BEADS.length);
    let solid = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = ((cy * S + y) * px + cx * S + x) * 4;
      if (data[i + 3] < 128) continue;
      solid++;
      const c = nearest(data[i], data[i + 1], data[i + 2]);
      votes[c] += c === 17 || c === 8 ? 1.7 : c === 15 ? 1.25 : 1; // keep eyes and highlights
    }
    if (solid < S * S * 0.45) continue;
    cells[(oy + cy) * n + ox + cx] = votes.indexOf(Math.max(...votes));
  }
  return cells;
}

function backdrop([sky, ground, accent, motif, sky2, ground2], n, rng, bands) {
  const g = new Int8Array(n * n).fill(sky);
  const base = n * 0.8;
  const phase = rng() * 6;
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < n && y < n && g[y * n + x] === sky) g[y * n + x] = c; };
  for (let x = 0; x < n; x++) for (let y = Math.round(base + Math.sin(x * 0.42 + phase) * n * 0.055); y < n; y++) g[y * n + x] = ground;
  if (motif === 'clouds') for (const [fx, fy] of [[0.02, 0.1], [0.72, 0.04], [0.8, 0.42]]) {
    const x = Math.round(fx * n + rng() * 2), y = Math.round(fy * n + rng() * 2);
    for (let i = 0; i < 5; i++) put(x + i, y + 1, accent);
    for (let i = 1; i < 4; i++) put(x + i, y, accent);
  } else if (motif === 'stripes') { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if ((x + y) % 8 < 2) put(x, y, accent); }
  else if (motif === 'dots') { for (let y = 1; y < n; y += 5) for (let x = (y % 10 < 5 ? 1 : 4); x < n; x += 6) { put(x, y, accent); put(x + 1, y, accent); put(x, y + 1, accent); put(x + 1, y + 1, accent); } }
  else if (motif === 'bubbles') for (let i = 0; i < n * 0.6; i++) { const x = Math.floor(rng() * n), y = Math.floor(rng() * n); put(x, y, accent); if (rng() < 0.5) { put(x + 1, y, accent); put(x, y + 1, accent); put(x + 1, y + 1, accent); } }
  else for (let i = 0; i < n * 0.7; i++) { const x = Math.floor(rng() * n), y = Math.floor(rng() * n * 0.8); put(x, y, accent); if (rng() < 0.35) { put(x - 1, y, accent); put(x + 1, y, accent); put(x, y - 1, accent); put(x, y + 1, accent); } }
  // Later levels layer the sky and the ground, which adds colours to juggle.
  if (bands >= 1) for (let x = 0; x < n; x++) for (let y = 0; y < Math.round(n * 0.3 + Math.sin(x * 0.55 + phase * 2) * n * 0.07); y++) if (g[y * n + x] === sky) g[y * n + x] = sky2;
  if (bands >= 2) for (let x = 0; x < n; x++) for (let y = Math.round(n * 0.92 + Math.sin(x * 0.8 + phase) * 0.8); y < n; y++) if (g[y * n + x] === ground) g[y * n + x] = ground2;
  return g;
}

async function picture(entry, sky, n, maxColors, seed, bands = 0) {
  const [file, label = file] = entry.split('|');
  const size = Math.round(n * 0.84);
  const subj = await subject(file, n, size);
  const rng = makeRng(seed);
  // Pick the backdrop that contrasts best with the outline of the subject.
  let best = null;
  SCENES[sky].forEach((scene, k) => {
    let clash = 0, edge = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const c = subj[y * n + x];
      if (c < 0) continue;
      const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < n && Y < n && subj[Y * n + X] < 0; });
      if (!open) continue;
      edge++;
      if (dist(c, y > n * 0.8 ? scene[1] : bands && y < n * 0.3 ? scene[4] : scene[0]) < 0.23) clash++;
    }
    const score = clash / edge + k * 0.06;
    if (!best || score < best.score) best = { score, scene };
  });
  const g = backdrop(best.scene, n, rng, bands);
  for (let i = 0; i < g.length; i++) if (subj[i] >= 0) g[i] = subj[i];

  const count = () => { const m = new Map(); for (const c of g) m.set(c, (m.get(c) ?? 0) + 1); return m; };
  const recolor = (a, b) => { for (let i = 0; i < g.length; i++) if (g[i] === a) g[i] = b; };
  for (;;) {
    const m = count();
    const cols = [...m.keys()];
    let pair = null;
    for (const a of cols) for (const b of cols) if (a < b) { const d = dist(a, b); if (!pair || d < pair.d) pair = { a, b, d }; }
    if (pair && pair.d < 0.125) { m.get(pair.a) < m.get(pair.b) ? recolor(pair.a, pair.b) : recolor(pair.b, pair.a); continue; }
    const small = cols.filter((c) => m.get(c) < 5);
    if (cols.length <= maxColors && !small.length) break;
    if (cols.length <= 3) break;
    // Merge the colour whose loss changes the picture least.
    let merge = null;
    for (const a of small.length ? small : cols) for (const b of cols) if (a !== b) {
      const cost = dist(a, b) * Math.sqrt(m.get(a));
      if (!merge || cost < merge.cost) merge = { a, b, cost };
    }
    recolor(merge.a, merge.b);
  }
  const m = count();
  const pal = [...m.keys()].sort((a, b) => m.get(b) - m.get(a));
  let grid = '';
  for (let y = n - 1; y >= 0; y--) for (let x = 0; x < n; x++) grid += pal.indexOf(g[y * n + x]).toString(36);
  return { name: label, w: n, h: n, pal, grid };
}

const sizeFor = (i) => (i < 3 ? 14 : i < 12 ? 16 : i < 36 ? 18 : i < 96 ? 20 : 22);
const colorsFor = (i) => (i < 2 ? 4 : i < 6 ? 5 : i < 14 ? 6 : i < 36 ? 7 : i < 90 ? 8 : 9);
const bandsFor = (i) => (i < 8 ? 0 : i < 30 ? 1 : 2);
const jobs = [];
CHAPTERS.forEach((ch, c) => ch.art.forEach((a, k) => { const i = c * 12 + k; jobs.push(picture(a, ch.sky, sizeFor(i), colorsFor(i), hashSeed(7, i), bandsFor(i))); }));
const skies = Object.keys(SCENES);
DAILY.forEach((a, i) => jobs.push(picture(a, skies[i % skies.length], 20, 8, hashSeed(11, i), 2)));
const pics = await Promise.all(jobs);
const total = CHAPTERS.length * 12;
writeFileSync('src/data/pictures.json', JSON.stringify({ chapters: CHAPTERS.map((c) => ({ name: c.name, sky: c.sky })), pics: pics.slice(0, total), daily: pics.slice(total) }));
console.log('pictures', pics.length, 'colours', JSON.stringify(pics.reduce((o, p) => ((o[p.pal.length] = (o[p.pal.length] ?? 0) + 1), o), {})));

if (sheet) {
  const cols = 20, cell = 92, rows = Math.ceil(pics.length / cols);
  const comps = await Promise.all(pics.map(async (p, i) => {
    const buf = Buffer.alloc(p.w * p.h * 3);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const hex = BEADS[p.pal[parseInt(p.grid[(p.h - 1 - y) * p.w + x], 36)]].hex;
      for (let k = 0; k < 3; k++) buf[(y * p.w + x) * 3 + k] = parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
    }
    const input = await sharp(buf, { raw: { width: p.w, height: p.h, channels: 3 } }).resize(cell - 6, cell - 6, { kernel: 'nearest' }).png().toBuffer();
    return { input, left: (i % cols) * cell + 3, top: Math.floor(i / cols) * cell + 3 };
  }));
  await sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: '#fff' } }).composite(comps).png().toFile(sheet);
}
