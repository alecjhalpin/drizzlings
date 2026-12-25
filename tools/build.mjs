// Bundles the game into one self-contained page: dist/www/index.html (used by the iOS app and the web demo).
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const font = (pkg, file) => readFileSync(`node_modules/@fontsource/${pkg}/files/${file}`).toString('base64');
const face = (fam, w, b64) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
const fonts = face('Baloo 2', 800, font('baloo-2', 'baloo-2-latin-800-normal.woff2')) + face('Nunito', 700, font('nunito', 'nunito-latin-700-normal.woff2')) + face('Nunito', 800, font('nunito', 'nunito-latin-800-normal.woff2'));

const out = await build({ entryPoints: ['src/game/main.ts'], bundle: true, write: false, format: 'iife', target: ['safari16'], minify: true, loader: { '.json': 'json' }, legalComments: 'none' });
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
const search = '<meta name="claude:search" content="Drizzlings is a playable colour puzzle game. The player launches cloud characters that rain beads to build pixel pictures from the bottom up, with levels, boosters, an album and a demo shop. Bright cartoon skies and fuse-bead mosaics. Similar to colour sort, colour flow and bead art games.">';
const page = readFileSync('src/index.html', 'utf8')
  .replace('<!--SEARCH-->', () => search)
  .replace('/*CSS*/', () => fonts + css)
  .replace('/*JS*/', () => js);
mkdirSync('dist/www', { recursive: true });
writeFileSync('dist/www/index.html', page);
console.log(`dist/www/index.html ${(page.length / 1024).toFixed(0)} KB`);
if (process.argv.includes('--serve')) createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(readFileSync('dist/www/index.html')); }).listen(5173, () => console.log('http://localhost:5173'));
