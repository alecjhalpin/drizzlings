// Downloads only the pictures we use. Usage: node tools/fetch-art.mjs <fluentui-emoji checkout> <out dir>
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { CHAPTERS, DAILY } from './art-list.mjs';
const [repo, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const all = execFileSync('git', ['-C', repo, 'ls-tree', '-r', 'HEAD', '--name-only'], { maxBuffer: 1e8 }).toString().split('\n').filter((f) => f.endsWith('_flat.svg'));
const byName = new Map();
for (const f of all) { const n = f.split('/')[1]; if (!byName.has(n) || f.includes('/Flat/')) byName.set(n, f); }
const names = [...new Set([...CHAPTERS.flatMap((c) => c.art), ...DAILY].map((s) => s.split('|')[0]))];
const missing = names.filter((n) => !byName.has(n));
if (missing.length) { console.error('missing', missing); process.exit(1); }
const todo = names.filter((n) => !existsSync(`${out}/${n}.svg`));
await Promise.all(Array.from({ length: 24 }, async (_, k) => {
  for (let i = k; i < todo.length; i += 24) {
    const n = todo[i];
    const r = await fetch(`https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/${byName.get(n).split('/').map(encodeURIComponent).join('/')}`);
    if (!r.ok) throw new Error(`${n}: ${r.status}`);
    writeFileSync(`${out}/${n}.svg`, await r.text());
  }
}));
console.log(names.length, 'pictures ready');
