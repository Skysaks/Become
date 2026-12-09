// Regenerates docs/captures/ (French, phone size) and the 1280×640 social card from dist/become.html.
// Usage: npm run build && npm run captures   (set CHROME_PATH to use a local Chrome)
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = 'docs/captures';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
const page = await ctx.newPage();
const shot = async (name) => {
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${name}.png` });
};

await page.goto(`file://${resolve('dist/become.html')}`);
await page.getByRole('button', { name: 'Créer mon profil' }).waitFor();
await shot('accueil');
await page.getByRole('button', { name: 'Créer mon profil' }).click();
await page.getByRole('button', { name: 'Continuer' }).click();
await page.getByRole('checkbox', { name: 'Discipline' }).click();
await page.getByRole('checkbox', { name: 'Cognitif' }).click();
await shot('objectifs');
await page.goto(`file://${resolve('dist/become.html')}`);
await page.getByRole('button', { name: /Découvrir une démo/ }).click();
await page.getByText('Jour 21 sur 30').waitFor({ timeout: 30_000 });
await shot('aujourdhui');
await page.getByRole('button', { name: 'Options' }).first().click();
await shot('quete');
await page.getByRole('button', { name: 'Retour' }).click();
await page.getByRole('tab', { name: 'Progrès' }).click();
await shot('progres');
await page.getByRole('tab', { name: 'Collection' }).click();
await shot('collection');
await page.getByRole('tab', { name: 'Progrès' }).click();
await page.getByRole('button', { name: 'Faire le bilan de ma semaine' }).click();
await shot('bilan');

const img = (n) => `data:image/png;base64,${readFileSync(`${OUT}/${n}.png`).toString('base64')}`;
const card = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
await card.setContent(`<!doctype html><html><body style="margin:0;width:1280px;height:640px;overflow:hidden;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:radial-gradient(ellipse at 75% 35%,rgba(208,176,109,.28),transparent 60%),linear-gradient(#1E2A24,#0D100F);color:#F3F0E7">
<div style="position:absolute;left:72px;top:150px;width:470px">
<div style="letter-spacing:6px;color:#D0B06D;font-weight:700;font-size:20px">BECOME</div>
<div style="font-size:50px;font-weight:800;line-height:1.08;margin-top:22px;letter-spacing:-1px">Build who you are.</div>
<div style="font-size:22px;line-height:1.45;color:#B9C4BA;margin-top:22px">Quêtes de la vraie vie, campagnes, XP et preuves de progrès. Hors ligne, sans compte.</div>
<div style="font-size:16px;color:#B9C4BA;margin-top:34px">Expo · React Native · TypeScript · SQLite</div></div>
${['aujourdhui', 'progres', 'collection'].map((n, i) => `<img src="${img(n)}" style="position:absolute;top:${70 + i * 18}px;left:${600 + i * 215}px;width:240px;border-radius:30px;box-shadow:0 24px 60px rgba(0,0,0,.55);border:1px solid #33403A">`).join('')}
</body></html>`);
await card.screenshot({ path: `${OUT}/carte-sociale.png` });
await browser.close();
console.log(`Captures written to ${OUT}/`);
