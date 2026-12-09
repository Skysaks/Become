// Prints the environment facts needed to reproduce the build, and precise blockers.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const run = (cmd) => {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null;
  }
};
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const installed = (name) => {
  try {
    return JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;
  } catch {
    return null;
  }
};
const nodeMajor = Number(process.versions.node.split('.')[0]);
const lines = [
  ['node', process.versions.node],
  ['npm', run('npm --version')],
  ['expo (installed)', installed('expo')],
  ['react-native (installed)', installed('react-native')],
  ['expo-router (installed)', installed('expo-router')],
  ['expo-sqlite (installed)', installed('expo-sqlite')],
  ['typescript (installed)', installed('typescript')],
  ['xcode-select', run('xcode-select -p')],
];
for (const [k, v] of lines) console.log(`${k.padEnd(26)} ${v ?? '—'}`);
const blockers = [];
if (!(nodeMajor === 22 || nodeMajor === 24 || nodeMajor >= 26)) blockers.push('Use Node 22 LTS (>=22.13) or 24 LTS for Expo SDK 58.');
if (!existsSync('node_modules')) blockers.push('Run `npm ci` first.');
if (!existsSync('package-lock.json')) blockers.push('package-lock.json is missing: run `npm install` once, then commit the lockfile.');
if (installed('expo') && !installed('expo').startsWith(pkg.dependencies.expo.replace(/[~^]/, '').split('.')[0]))
  blockers.push('Installed expo does not match package.json: run `npm ci`.');
if (!lines.find(([k]) => k === 'xcode-select')[1]) console.log('note: Xcode not found — use Expo Go on a physical iPhone (`npm start`), not the iOS simulator.');
console.log(blockers.length ? `\nBLOCKERS:\n- ${blockers.join('\n- ')}` : '\nNo blockers detected for local development.');
