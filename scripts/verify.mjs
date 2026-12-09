// Repository hygiene checks, run locally and in CI:
//  - dist/become.html: single file, strict CSP, no external resource, size budget, rights notice
//  - every tracked text file: no secret, no personal address, no absolute machine path
// Optional private terms (one per line, never committed) can be listed in .prive-termes.txt.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';

const failures = [];
const fail = (m) => failures.push(m);

// ---- built file ------------------------------------------------------------
const DIST = 'dist/become.html';
if (!existsSync(DIST)) fail(`${DIST} is missing: run "npm run build".`);
else {
  const html = readFileSync(DIST, 'utf8');
  const size = statSync(DIST).size;
  if (size > 4 * 1024 * 1024) fail(`${DIST} is ${(size / 1048576).toFixed(2)} MB (budget 4 MB).`);
  if (!/<meta http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*connect-src 'none'/.test(html)) fail('Strict CSP meta tag missing.');
  if (/'unsafe-eval'/.test(html.slice(0, 4000))) fail("CSP must not allow 'unsafe-eval'.");
  if (!html.includes('Tous droits réservés')) fail('Rights notice missing from the built file.');
  const externals = [
    ...html.matchAll(/\b(?:src|href)\s*=\s*["'](?:https?:)?\/\/[^"']+/gi),
    ...html.matchAll(/@import\s+(?:url\()?["']?(?:https?:)?\/\//gi),
    ...html.matchAll(/url\(\s*["']?(?:https?:)?\/\/[^)]+\)/gi),
  ];
  for (const m of externals) fail(`External resource in ${DIST}: ${m[0].slice(0, 120)}`);
  if (/<script\b[^>]*\ssrc\s*=/i.test(html)) fail('Scripts must be inlined (no src attribute).');
}

// ---- tracked files ---------------------------------------------------------
let files = [];
try {
  files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
} catch {
  fail('Not a git repository: cannot list tracked files.');
}
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|yml|yaml|html|txt|py|example|gitignore|gitattributes|editorconfig|nvmrc)$|^[^.]+$/;
const rules = [
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'API secret key'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/\b(?:api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"'\s]{12,}["']/i, 'hard-coded credential'],
  [/(?:\/home\/[a-z]|\/root\/|\/mnt\/|\/Users\/[A-Za-z]|C:\\Users\\)/, 'absolute machine path'],
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const ALLOWED_EMAIL = /@users\.noreply\.github\.com$|@example\.(com|org)$/;
const privateTerms = existsSync('.prive-termes.txt')
  ? readFileSync('.prive-termes.txt', 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)
  : [];

for (const f of files) {
  if (f.startsWith('docs/licences/') || f === 'package-lock.json' || f === DIST) continue;
  if (!TEXT.test(f.split('/').pop() ?? '')) continue;
  const text = readFileSync(f, 'utf8');
  for (const [re, label] of rules) if (re.test(text)) fail(`${f}: ${label}`);
  for (const m of text.matchAll(EMAIL)) if (!ALLOWED_EMAIL.test(m[0]) && !/\.(png|jpe?g|svg)$/.test(m[0])) fail(`${f}: e-mail address ${m[0]}`);
  for (const term of privateTerms) if (text.toLowerCase().includes(term.toLowerCase())) fail(`${f}: private term`);
}

if (failures.length) {
  console.error(`verify: ${failures.length} problem(s)`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log(`verify: OK (${files.length} tracked files, ${DIST} offline with strict CSP)`);
