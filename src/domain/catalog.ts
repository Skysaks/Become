import { z } from 'zod';
import { DIMENSIONS, EFFORTS, EVIDENCE_KINDS } from './types';
import type { Dimension, Effort, LocalizedText } from './types';

// No runtime code generation: keeps a strict Content-Security-Policy (no 'unsafe-eval') on the web build.
z.config({ jitless: true });

const localized = z.object({ en: z.string().trim().min(1).max(400), fr: z.string().trim().min(1).max(400) });

export const questTemplateSchema = z.object({
  id: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  version: z.number().int().min(1),
  dimension: z.enum(DIMENSIONS),
  title: localized,
  criterion: localized,
  minutes: z.number().int().min(1).max(240),
  effort: z.enum(EFFORTS),
  tags: z.array(z.string().min(1)).min(1),
  evidence_kind: z.enum(EVIDENCE_KINDS),
  alternative: z.object({
    minutes: z.number().int().min(1).max(60),
    criterion: localized,
    effort: z.enum(EFFORTS),
  }),
  max_per_7_days: z.number().int().min(1).max(7),
  recurring: z.boolean(),
  safety_note: localized,
});

export const questCatalogSchema = z.object({
  schema_version: z.literal(1),
  items: z.array(questTemplateSchema).min(1),
});

export const phaseSchema = z.object({
  id: z.enum(['foundation', 'build', 'apply']),
  start_day: z.number().int().min(1),
  end_day: z.number().int().min(1),
  title: localized,
  quest_ids: z.array(z.string()).min(1),
  milestone_ids: z.array(z.string()),
});

export const campaignTemplateSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  version: z.number().int().min(1),
  title: localized,
  duration_days: z.number().int().min(1).max(365),
  dimensions: z.array(z.enum(DIMENSIONS)).min(1).max(4),
  default_daily_minutes: z.number().int().min(5).max(120),
  default_core_count: z.number().int().min(1).max(3),
  phases: z.array(phaseSchema).min(1),
  description: localized,
});

export const campaignCatalogSchema = z.object({
  schema_version: z.literal(1),
  items: z.array(campaignTemplateSchema).min(1),
});

export type QuestTemplate = z.infer<typeof questTemplateSchema>;
export type CampaignTemplate = z.infer<typeof campaignTemplateSchema>;
export type Phase = z.infer<typeof phaseSchema>;

export interface Catalog {
  quests: ReadonlyMap<string, QuestTemplate>;
  campaigns: ReadonlyMap<string, CampaignTemplate>;
  questList: readonly QuestTemplate[];
  campaignList: readonly CampaignTemplate[];
}

/** Editorial safety lint: wording the catalog must never contain. */
const UNSAFE_PATTERNS: readonly RegExp[] = [
  /\bcalori/i,
  /\bkcal\b/i,
  /weight[- ]?loss|lose weight|perdre du poids/i,
  /\bdiet\b|\brégime\b/i,
  /\binvest(?:ir|issement|ment)?\b|\bcrypto|\bstocks?\b|\bbourse\b/i,
  /diagnos/i,
  /medicat|médicament/i,
  /\bpunish|\bpunir|\bshame\b|\bhonte\b/i,
  /no pain|sans douleur|push through pain/i,
  /\bmust\b|\bdoit\b|\bobligatoire\b/i,
];

function lintText(path: string, text: LocalizedText, issues: string[]) {
  for (const locale of ['en', 'fr'] as const) {
    for (const re of UNSAFE_PATTERNS) {
      if (re.test(text[locale])) issues.push(`${path}.${locale}: unsafe wording matches ${re}`);
    }
  }
}

export interface CatalogValidation {
  ok: boolean;
  issues: string[];
  catalog: Catalog | null;
}

export function validateCatalogs(questJson: unknown, campaignJson: unknown): CatalogValidation {
  const issues: string[] = [];
  const q = questCatalogSchema.safeParse(questJson);
  const c = campaignCatalogSchema.safeParse(campaignJson);
  if (!q.success) issues.push(...q.error.issues.map((i) => `quest_catalog ${i.path.join('.')}: ${i.message}`));
  if (!c.success) issues.push(...c.error.issues.map((i) => `campaign_catalog ${i.path.join('.')}: ${i.message}`));
  if (!q.success || !c.success) return { ok: false, issues, catalog: null };

  const quests = new Map<string, QuestTemplate>();
  for (const t of q.data.items) {
    if (quests.has(t.id)) issues.push(`quest ${t.id}: duplicate id`);
    quests.set(t.id, t);
    if (!t.id.startsWith(`${t.dimension}.`)) issues.push(`quest ${t.id}: id prefix must match dimension ${t.dimension}`);
    if (t.alternative.minutes >= t.minutes) issues.push(`quest ${t.id}: alternative must be shorter than main version`);
    if (EFFORT_RANK[t.alternative.effort] > EFFORT_RANK[t.effort])
      issues.push(`quest ${t.id}: alternative effort must not exceed main effort`);
    const isMilestone = t.tags.includes('milestone');
    if (isMilestone !== (t.effort === 'milestone')) issues.push(`quest ${t.id}: milestone tag/effort mismatch`);
    lintText(`quest ${t.id}.title`, t.title, issues);
    lintText(`quest ${t.id}.criterion`, t.criterion, issues);
    lintText(`quest ${t.id}.alternative.criterion`, t.alternative.criterion, issues);
  }

  const campaigns = new Map<string, CampaignTemplate>();
  for (const camp of c.data.items) {
    if (campaigns.has(camp.id)) issues.push(`campaign ${camp.id}: duplicate id`);
    campaigns.set(camp.id, camp);
    lintText(`campaign ${camp.id}.title`, camp.title, issues);
    lintText(`campaign ${camp.id}.description`, camp.description, issues);
    // Phases must cover 1..duration exactly, inclusive, no gaps or overlaps.
    const sorted = [...camp.phases].sort((a, b) => a.start_day - b.start_day);
    let expected = 1;
    for (const p of sorted) {
      if (p.end_day < p.start_day) issues.push(`campaign ${camp.id}.${p.id}: end before start`);
      if (p.start_day !== expected)
        issues.push(`campaign ${camp.id}.${p.id}: expected start_day ${expected}, got ${p.start_day} (gap/overlap)`);
      expected = p.end_day + 1;
      for (const id of p.quest_ids) {
        const tpl = quests.get(id);
        if (!tpl) issues.push(`campaign ${camp.id}.${p.id}: unknown quest ${id}`);
        else if (tpl.effort === 'milestone') issues.push(`campaign ${camp.id}.${p.id}: milestone ${id} listed in quest_ids`);
      }
      for (const id of p.milestone_ids) {
        const tpl = quests.get(id);
        if (!tpl) issues.push(`campaign ${camp.id}.${p.id}: unknown milestone ${id}`);
        else if (tpl.effort !== 'milestone') issues.push(`campaign ${camp.id}.${p.id}: ${id} is not a milestone`);
      }
      if (new Set(p.quest_ids).size !== p.quest_ids.length) issues.push(`campaign ${camp.id}.${p.id}: duplicate quest ids`);
    }
    if (expected - 1 !== camp.duration_days)
      issues.push(`campaign ${camp.id}: phases end at ${expected - 1}, duration is ${camp.duration_days}`);
    if (new Set(camp.phases.map((p) => p.id)).size !== camp.phases.length) issues.push(`campaign ${camp.id}: duplicate phase id`);
  }
  if (!campaigns.has('reset')) issues.push('campaign catalog must contain the default "reset" campaign');

  const catalog: Catalog = {
    quests,
    campaigns,
    questList: q.data.items,
    campaignList: c.data.items,
  };
  return { ok: issues.length === 0, issues, catalog };
}

export const EFFORT_RANK: Record<Effort, number> = { micro: 0, standard: 1, stretch: 2, milestone: 3 };

export function phaseForDay(template: CampaignTemplate, campaignDay: number): Phase {
  const day = Math.min(Math.max(1, campaignDay), template.duration_days);
  const phase = template.phases.find((p) => day >= p.start_day && day <= p.end_day);
  if (!phase) throw new Error(`No phase for day ${day} in ${template.id}`);
  return phase;
}

/** Campaign suggestion: rank by overlap with the user's selected dimensions (first = primary). */
export function rankCampaignsForDimensions(
  campaigns: readonly CampaignTemplate[],
  selected: readonly Dimension[],
): CampaignTemplate[] {
  const score = (c: CampaignTemplate) => {
    let s = 0;
    selected.forEach((d, i) => {
      const idx = c.dimensions.indexOf(d);
      if (idx >= 0) s += (i === 0 ? 30 : 15) + (idx === 0 ? 5 : 0);
    });
    if (c.id === 'reset') s += 3; // default campaign wins ties
    return s;
  };
  return [...campaigns].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
}
