import type { Catalog, CampaignTemplate, QuestTemplate } from './catalog';
import { phaseForDay } from './catalog';
import type { Dimension, Effort, LocalDate, LocalizedText } from './types';

export interface PlannerPreferences {
  dailyMinutes: number;
  coreCount: number;
  /** 1–3 selected dimensions; the first is the primary goal. */
  selectedDimensions: readonly Dimension[];
  exclusions: readonly string[];
}

export interface PlannerHistory {
  /** Template id -> times planned in the 6 local dates before this one (repetition limit window). */
  plannedLast6Days: Readonly<Record<string, number>>;
  yesterdayTemplates: readonly string[];
  /** Template id -> skip count in the last 14 local dates. */
  skipsLast14Days: Readonly<Record<string, number>>;
  /** Selected dimensions with no full completion in the last 7 eligible days. */
  neglectedDimensions: readonly Dimension[];
}

export const EMPTY_HISTORY: PlannerHistory = {
  plannedLast6Days: {},
  yesterdayTemplates: [],
  skipsLast14Days: {},
  neglectedDimensions: [],
};

export interface PlannedQuest {
  templateId: string;
  templateVersion: number;
  title: LocalizedText;
  criterion: LocalizedText;
  dimension: Dimension;
  effort: Effort;
  minutes: number;
  isCore: boolean;
  adapted: boolean;
  originalCriterion: LocalizedText | null;
  kind: 'regular' | 'milestone';
  score: number;
}

export interface DayPlan {
  campaignDay: number;
  phaseId: string;
  core: PlannedQuest[];
  optional: PlannedQuest[];
  coreMinutes: number;
  fallback: 'none' | 'alternative' | 'micro';
}

export const MAX_CORE = 3;
export const MAX_OPTIONAL = 2;
export const MIN_DAILY_MINUTES = 5;
export const MAX_DAILY_MINUTES = 120;

/** Deterministic 32-bit FNV-1a hash used for stable, seeded tie-breaks. */
export function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function scoreTemplate(
  t: QuestTemplate,
  phaseId: string,
  prefs: PlannerPreferences,
  history: PlannerHistory,
): number {
  let s = 0;
  const primary = prefs.selectedDimensions[0];
  if (primary && t.dimension === primary) s += 30; // primary goal match
  if (t.tags.includes(phaseId)) s += 20; // phase match
  if (prefs.selectedDimensions.includes(t.dimension)) s += 15; // chosen preference
  if (history.neglectedDimensions.includes(t.dimension)) s += 10; // neglected selected dimension
  if (history.yesterdayTemplates.includes(t.id) && !t.recurring) s -= 20;
  if ((history.skipsLast14Days[t.id] ?? 0) >= 2) s -= 30; // repeatedly skipped recently
  return s;
}

function toPlanned(t: QuestTemplate, isCore: boolean, score: number, kind: PlannedQuest['kind'], adapted = false): PlannedQuest {
  return {
    templateId: t.id,
    templateVersion: t.version,
    title: t.title,
    criterion: adapted ? t.alternative.criterion : t.criterion,
    dimension: t.dimension,
    effort: adapted ? t.alternative.effort : t.effort,
    minutes: adapted ? t.alternative.minutes : t.minutes,
    isCore,
    adapted,
    originalCriterion: adapted ? t.criterion : null,
    kind,
    score,
  };
}

export function clampPreferences(p: PlannerPreferences): PlannerPreferences {
  return {
    ...p,
    dailyMinutes: Math.min(MAX_DAILY_MINUTES, Math.max(MIN_DAILY_MINUTES, Math.floor(p.dailyMinutes || 0))),
    coreCount: Math.min(MAX_CORE, Math.max(1, Math.floor(p.coreCount || 1))),
  };
}

/**
 * Deterministic daily planner. Same inputs => same plan, so re-opening never drifts.
 * Core quests respect the time budget; optional quests are shown separately.
 */
export function planDay(input: {
  campaign: CampaignTemplate;
  catalog: Catalog;
  campaignDay: number;
  localDate: LocalDate;
  prefs: PlannerPreferences;
  history: PlannerHistory;
  seed: string;
}): DayPlan {
  const prefs = clampPreferences(input.prefs);
  const { campaign, catalog, campaignDay, history } = input;
  const phase = phaseForDay(campaign, campaignDay);
  const tiebreak = (id: string) => fnv1a(`${input.seed}|${input.localDate}|${id}`);

  const candidates = phase.quest_ids
    .map((id) => catalog.quests.get(id))
    .filter((t): t is QuestTemplate => !!t)
    .filter((t) => !prefs.exclusions.includes(t.id))
    .filter((t) => (history.plannedLast6Days[t.id] ?? 0) + 1 <= t.max_per_7_days)
    .map((t) => ({ t, score: scoreTemplate(t, phase.id, prefs, history) }))
    .sort((a, b) => b.score - a.score || tiebreak(a.t.id) - tiebreak(b.t.id) || a.t.id.localeCompare(b.t.id));

  const core: PlannedQuest[] = [];
  let minutes = 0;
  const used = new Set<string>();
  // Pass 1 prefers distinct dimensions; pass 2 fills remaining slots.
  for (const pass of [1, 2]) {
    for (const { t, score } of candidates) {
      if (core.length >= prefs.coreCount) break;
      if (used.has(t.id)) continue;
      if (minutes + t.minutes > prefs.dailyMinutes) continue;
      if (pass === 1 && core.some((q) => q.dimension === t.dimension)) continue;
      core.push(toPlanned(t, true, score, 'regular'));
      used.add(t.id);
      minutes += t.minutes;
    }
  }

  let fallback: DayPlan['fallback'] = 'none';
  if (core.length === 0) {
    // Safe fallback: the minimal version of the best candidate, else any fitting micro template.
    const best = candidates.find(({ t }) => t.alternative.minutes <= prefs.dailyMinutes);
    if (best) {
      core.push(toPlanned(best.t, true, best.score, 'regular', true));
      used.add(best.t.id);
      minutes = best.t.alternative.minutes;
      fallback = 'alternative';
    } else {
      const micro = catalog.questList
        .filter((t) => t.effort === 'micro' && t.minutes <= prefs.dailyMinutes && !prefs.exclusions.includes(t.id))
        .sort((a, b) => tiebreak(a.id) - tiebreak(b.id))[0];
      if (micro) {
        core.push(toPlanned(micro, true, 0, 'regular'));
        used.add(micro.id);
        minutes = micro.minutes;
        fallback = 'micro';
      }
    }
  }

  const optional: PlannedQuest[] = [];
  // Boss mission: opt-in milestone on the last day of a phase only.
  if (campaignDay === phase.end_day) {
    for (const id of phase.milestone_ids) {
      const m = catalog.quests.get(id);
      if (m && !prefs.exclusions.includes(m.id) && optional.length < MAX_OPTIONAL) {
        optional.push(toPlanned(m, false, 0, 'milestone'));
        used.add(m.id);
      }
    }
  }
  for (const { t, score } of candidates) {
    if (optional.length >= MAX_OPTIONAL) break;
    if (used.has(t.id)) continue;
    optional.push(toPlanned(t, false, score, 'regular'));
    used.add(t.id);
  }

  return { campaignDay, phaseId: phase.id, core, optional, coreMinutes: minutes, fallback };
}
