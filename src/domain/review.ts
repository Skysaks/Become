import type { AdherenceWindow } from './adherence';
import { MAX_CORE, MIN_DAILY_MINUTES } from './planner';

export const REVIEW_RULE_VERSION = 'review-v1';

export type RecommendationKind = 'reduce' | 'increase' | 'keep' | 'insufficient_data';

export interface WorkloadRecommendation {
  kind: RecommendationKind;
  rule: string;
  from: { dailyMinutes: number; coreCount: number };
  to: { dailyMinutes: number; coreCount: number };
}

export const MIN_ELIGIBLE_DAYS_FOR_RECOMMENDATION = 3;

/**
 * Weekly workload rule. Never applied automatically: the user approves or declines.
 * Physical intensity is never raised from adherence alone; only time and count change.
 */
export function recommendWorkload(input: {
  adherence: AdherenceWindow;
  dailyMinutes: number;
  coreCount: number;
  budgetCapMinutes: number;
  wantsMore: boolean;
}): WorkloadRecommendation {
  const from = { dailyMinutes: input.dailyMinutes, coreCount: input.coreCount };
  const { ratio, eligibleDays } = input.adherence;
  if (eligibleDays < MIN_ELIGIBLE_DAYS_FOR_RECOMMENDATION || ratio === null) {
    return { kind: 'insufficient_data', rule: `${REVIEW_RULE_VERSION}:eligible<3`, from, to: from };
  }
  if (ratio < 0.5) {
    const dailyMinutes = Math.max(MIN_DAILY_MINUTES, Math.round(input.dailyMinutes * 0.75));
    const coreCount = input.coreCount >= 3 ? input.coreCount - 1 : input.coreCount;
    const to = { dailyMinutes, coreCount: Math.max(1, coreCount) };
    if (to.dailyMinutes === from.dailyMinutes && to.coreCount === from.coreCount)
      return { kind: 'keep', rule: `${REVIEW_RULE_VERSION}:low-at-minimum`, from, to: from };
    return { kind: 'reduce', rule: `${REVIEW_RULE_VERSION}:adherence<0.5:-25%`, from, to };
  }
  if (ratio > 0.85 && input.wantsMore) {
    const cap = Math.max(MIN_DAILY_MINUTES, input.budgetCapMinutes);
    const dailyMinutes = Math.min(cap, Math.ceil(input.dailyMinutes * 1.1));
    const to = { dailyMinutes, coreCount: Math.min(MAX_CORE, input.coreCount) };
    if (to.dailyMinutes === from.dailyMinutes)
      return { kind: 'keep', rule: `${REVIEW_RULE_VERSION}:high-at-budget-cap`, from, to: from };
    return { kind: 'increase', rule: `${REVIEW_RULE_VERSION}:adherence>0.85+wants-more:+10%`, from, to };
  }
  return { kind: 'keep', rule: `${REVIEW_RULE_VERSION}:keep`, from, to: from };
}

export const OBSTACLES = ['time', 'energy', 'unclear', 'too_big', 'forgot', 'life_event', 'none'] as const;
export type Obstacle = (typeof OBSTACLES)[number];
