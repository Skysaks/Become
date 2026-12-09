// Prepares _site/ for GitHub Pages: the single built file served as index.html.
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

rmSync('_site', { recursive: true, force: true });
mkdirSync('_site');
copyFileSync('dist/become.html', '_site/index.html');
writeFileSync('_site/.nojekyll', '');
console.log('_site/ ready (index.html + .nojekyll)');
