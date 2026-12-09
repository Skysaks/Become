// Builds dist/become.html: the Expo web export of the app inlined into ONE offline HTML file
// (JavaScript, SQLite WebAssembly, styles), with a strict Content-Security-Policy.
//   node scripts/build-single-file.mjs            export + inline
//   node scripts/build-single-file.mjs --check    fail if dist/become.html differs from a fresh build
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'dist/become.html';
const EXPORT_DIR = '.web-export';
const check = process.argv.includes('--check');

rmSync(EXPORT_DIR, { recursive: true, force: true });
execSync(`npx expo export --platform web --output-dir ${EXPORT_DIR} --clear`, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CI: '1' } });

const jsDir = join(EXPORT_DIR, '_expo/static/js/web');
const bundles = readdirSync(jsDir).filter((f) => f.endsWith('.js'));
if (bundles.length !== 1) throw new Error(`Expected one web bundle, found ${bundles.length} (asyncRoutes.web must be false).`);
const js = readFileSync(join(jsDir, bundles[0]), 'utf8').replace(/<\/script/gi, '<\\/script');

export const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// Navigation is kept in memory: the same file works from disk (file://), from a sub-path
// (GitHub Pages) or inside a sandboxed frame, where rewriting the URL is impossible or unwanted.
const shim = `<script>(function(){
  function wrap(fn){ return function(state, title){ try { return fn.call(history, state, title); } catch (e) {} }; }
  history.pushState = wrap(history.pushState);
  history.replaceState = wrap(history.replaceState);
})();</script>`;

let html = readFileSync(join(EXPORT_DIR, 'index.html'), 'utf8');
const scriptTag = /<script[^>]*src="[^"]*_expo\/static\/js\/web\/[^"]+"[^>]*><\/script>/;
if (!scriptTag.test(html)) throw new Error('Bundle script tag not found in index.html');
html = html
  .replace(scriptTag, () => `${shim}\n<script>${js}</script>`)
  .replace(/<link rel="icon"[^>]*>/, '')
  .replace('<head>', `<head>\n<!-- BECOME — © 2026 Florian Iglesias. Tous droits réservés / All rights reserved. -->\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n<meta name="referrer" content="no-referrer">`)
  .replace(/<meta httpEquiv="X-UA-Compatible"[^>]*>/, '');
if (/(src|href)="(https?:)?\/\//i.test(html) || /src="\/_expo/.test(html)) throw new Error('External resource reference remains');

rmSync(EXPORT_DIR, { recursive: true, force: true });
if (check) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (current !== html) {
    let i = 0;
    while (i < current.length && current[i] === html[i]) i++;
    console.error(`${OUT} is out of date: run "npm run build" and commit the result.`);
    console.error(`first difference at character ${i} (committed ${current.length}, fresh ${html.length}):`);
    console.error(`  committed: ${JSON.stringify(current.slice(Math.max(0, i - 120), i + 120))}`);
    console.error(`  fresh:     ${JSON.stringify(html.slice(Math.max(0, i - 120), i + 120))}`);
    process.exit(1);
  }
  console.log(`${OUT} matches the sources.`);
} else {
  mkdirSync('dist', { recursive: true });
  writeFileSync(OUT, html);
  console.log(`Wrote ${OUT} (${(html.length / 1024 / 1024).toFixed(2)} MB, single file, offline).`);
}
