import type { Dimension } from './types';

export const TITLES = ['athlete', 'strategist', 'builder', 'connector', 'scholar', 'explorer', 'polymath'] as const;
export type Title = (typeof TITLES)[number];

/** Mapping from dominant activity dimension to a suggested (never imposed) title. */
export const DIMENSION_TITLE: Record<Dimension, Title> = {
  physical: 'athlete',
  cognitive: 'scholar',
  discipline: 'strategist',
  social: 'connector',
  career: 'builder',
  financial: 'strategist',
  emotional: 'explorer',
  lifestyle: 'explorer',
};

export type TitleSuggestion =
  | { kind: 'none'; reason: 'not_enough_quests' | 'no_dominant_dimension' }
  | { kind: 'single'; title: Title; dimension: Dimension; share: number }
  | { kind: 'tie'; options: Title[]; dimensions: Dimension[] };

/**
 * G1 rule: >= 5 completed quests in trailing 30 days and one dimension >= 40% of earned positive XP.
 * Ties => user choice. Never infers personality or health; never replaces identity automatically.
 */
export function suggestTitle(input: {
  completedLast30: number;
  positiveXpByDimension: Partial<Record<Dimension, number>>;
}): TitleSuggestion {
  if (input.completedLast30 < 5) return { kind: 'none', reason: 'not_enough_quests' };
  const entries = Object.entries(input.positiveXpByDimension).filter(([, v]) => (v ?? 0) > 0) as [Dimension, number][];
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total <= 0) return { kind: 'none', reason: 'no_dominant_dimension' };
  const qualifying = entries.filter(([, v]) => v / total >= 0.4).sort((a, b) => b[1] - a[1]);
  if (qualifying.length === 0) return { kind: 'none', reason: 'no_dominant_dimension' };
  const top = qualifying[0]!;
  const tied = qualifying.filter(([, v]) => v === top[1]);
  if (tied.length > 1) {
    const dims = tied.map(([d]) => d);
    return { kind: 'tie', dimensions: dims, options: [...new Set(dims.map((d) => DIMENSION_TITLE[d]))] };
  }
  return { kind: 'single', title: DIMENSION_TITLE[top[0]], dimension: top[0], share: top[1] / total };
}
