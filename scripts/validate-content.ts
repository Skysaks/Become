/* Validates content/*.json against the Zod schemas, references, phase coverage and safety lint. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateCatalogs } from '../src/domain/catalog';

const root = join(__dirname, '..');
const quests = JSON.parse(readFileSync(join(root, 'content/quest_catalog.json'), 'utf8'));
const campaigns = JSON.parse(readFileSync(join(root, 'content/campaign_catalog.json'), 'utf8'));
const result = validateCatalogs(quests, campaigns);
if (!result.ok || !result.catalog) {
  console.error(`Content validation FAILED (${result.issues.length} issue(s)):`);
  for (const issue of result.issues) console.error(` - ${issue}`);
  process.exit(1);
}
const c = result.catalog!;
const dims = new Set(c.questList.map((q) => q.dimension));
console.log(
  `Content validation passed: ${c.questList.length} quest templates across ${dims.size} dimensions, ` +
    `${c.campaignList.length} campaigns (${c.campaignList.map((x) => `${x.id}:${x.duration_days}d`).join(', ')}).`,
);
