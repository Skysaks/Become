import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve('dist/become.html');
const URL_FILE = `file://${FILE}`;

/** Records CSP violations, page errors and any non-local request. */
async function guard(page) {
  const problems = [];
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!/^(file:|data:|blob:|http:\/\/127\.0\.0\.1)/.test(u)) problems.push(`network: ${u}`);
  });
  return async () => {
    const csp = await page.evaluate(() => window.__csp ?? []);
    return [...problems, ...csp.map((c) => `csp: ${c}`)];
  };
}

test('onboarding → quête du jour → validation → persistance, hors ligne', async ({ page, context }) => {
  await context.setOffline(true);
  const report = await guard(page);
  await page.goto(URL_FILE);
  await page.getByRole('button', { name: 'Start my profile' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('checkbox', { name: 'Discipline' }).click();
  await page.getByRole('checkbox', { name: 'Cognitive' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Your first day')).toBeVisible();
  await page.getByRole('button', { name: 'Start my campaign' }).click();
  await expect(page.getByText('Your next action')).toBeVisible();
  await page.getByRole('button', { name: 'Mark complete' }).first().click();
  await expect(page.getByText(/Logged\. \+\d+ XP/)).toBeVisible();
  await page.reload();
  // XP survived the reload (level bar no longer at 100 XP to go).
  await expect(page.getByText(/^(?!100 )\d+ XP to level 2$/).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Collection' }).click();
  await expect(page.getByRole('button', { name: /First Step\. Earned/ })).toBeVisible();
  expect(await report()).toEqual([]);
});

test('démo : données séparées, bandeau visible, sortie propre', async ({ page }) => {
  const report = await guard(page);
  await page.goto(URL_FILE);
  await page.getByRole('button', { name: 'Explore a demo first' }).click();
  await expect(page.getByText(/DEMO — sample data/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Day 21 of 30')).toBeVisible();
  await page.getByRole('button', { name: 'Exit demo' }).first().click();
  await expect(page.getByRole('button', { name: 'Start my profile' })).toBeVisible();
  expect(await report()).toEqual([]);
});

test('fonctionne sous un sous-chemin (GitHub Pages)', async ({ page }) => {
  const html = readFileSync(FILE);
  const server = createServer((req, res) => {
    if (req.url === '/become/' || req.url === '/become/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try {
    const report = await guard(page);
    await page.goto(`http://127.0.0.1:${port}/become/`);
    await expect(page.getByRole('button', { name: 'Start my profile' })).toBeVisible();
    await page.getByRole('button', { name: 'Start my profile' }).click();
    await expect(page.getByText('Which language?')).toBeVisible();
    expect(page.url()).toBe(`http://127.0.0.1:${port}/become/`);
    expect(await report()).toEqual([]);
  } finally {
    server.close();
  }
});

test('confirmation intégrée : mise en pause puis reprise', async ({ page }) => {
  const report = await guard(page);
  await page.goto(URL_FILE);
  await page.getByRole('button', { name: 'Start my profile' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('checkbox', { name: 'Lifestyle' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Start my campaign' }).click();
  await page.getByRole('tab', { name: 'Journey' }).click();
  await page.getByRole('button', { name: 'Pause campaign' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.getByRole('tab', { name: 'Today' }).click();
  const pausedCard = page.getByText('Paused days do not count and extend your campaign end date.');
  await expect(pausedCard).toBeVisible();
  await pausedCard.locator('..').getByRole('button', { name: 'Resume campaign' }).click();
  await expect(page.getByText('Your next action')).toBeVisible();
  expect(await report()).toEqual([]);
});
