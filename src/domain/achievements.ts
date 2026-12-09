import type { Dimension } from './types';

export interface AchievementStats {
  fullQuests: number;
  activeDays: number;
  focusMinutes: number;
  completedCampaigns: number;
  outcomesLogged: number;
  comebackCompletions: number;
  distinctDimensionsFull: number;
}

export type AchievementMetric = keyof AchievementStats;

export interface AchievementDefinition {
  id: string;
  metric: AchievementMetric;
  threshold: number;
  /** Emblem motif for the original vector medal. */
  motif: 'spark' | 'steps' | 'tower' | 'summit' | 'sun' | 'calendar' | 'hourglass' | 'flame' | 'laurel' | 'pin' | 'return' | 'prism';
  tint: Dimension | 'brass';
}

/** Predefined milestones only. Earned exclusively from ledger/log-derived stats. */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { id: 'first_quest', metric: 'fullQuests', threshold: 1, motif: 'spark', tint: 'brass' },
  { id: 'quests_5', metric: 'fullQuests', threshold: 5, motif: 'steps', tint: 'discipline' },
  { id: 'quests_25', metric: 'fullQuests', threshold: 25, motif: 'tower', tint: 'career' },
  { id: 'quests_100', metric: 'fullQuests', threshold: 100, motif: 'summit', tint: 'physical' },
  { id: 'active_days_5', metric: 'activeDays', threshold: 5, motif: 'sun', tint: 'lifestyle' },
  { id: 'active_days_30', metric: 'activeDays', threshold: 30, motif: 'calendar', tint: 'emotional' },
  { id: 'focus_60', metric: 'focusMinutes', threshold: 60, motif: 'hourglass', tint: 'cognitive' },
  { id: 'focus_600', metric: 'focusMinutes', threshold: 600, motif: 'flame', tint: 'discipline' },
  { id: 'first_campaign', metric: 'completedCampaigns', threshold: 1, motif: 'laurel', tint: 'brass' },
  { id: 'first_outcome', metric: 'outcomesLogged', threshold: 1, motif: 'pin', tint: 'financial' },
  { id: 'first_comeback', metric: 'comebackCompletions', threshold: 1, motif: 'return', tint: 'social' },
  { id: 'three_dimensions', metric: 'distinctDimensionsFull', threshold: 3, motif: 'prism', tint: 'cognitive' },
];

export function earnedAchievementIds(stats: AchievementStats): Set<string> {
  return new Set(ACHIEVEMENTS.filter((a) => stats[a.metric] >= a.threshold).map((a) => a.id));
}

export type AchievementStatus = 'earned' | 'revoked';

export interface StoredAchievement {
  achievementId: string;
  status: AchievementStatus;
  firstEarnedAt: string;
}

export type AchievementChange =
  | { kind: 'unlock'; id: string }
  | { kind: 'revoke'; id: string }
  | { kind: 'reinstate'; id: string };

/** Diff current eligibility against stored rows. Unlock once; revoke/reinstate without duplicating history. */
export function diffAchievements(stats: AchievementStats, stored: readonly StoredAchievement[]): AchievementChange[] {
  const earned = earnedAchievementIds(stats);
  const byId = new Map(stored.map((s) => [s.achievementId, s]));
  const changes: AchievementChange[] = [];
  for (const def of ACHIEVEMENTS) {
    const row = byId.get(def.id);
    const isEarned = earned.has(def.id);
    if (!row && isEarned) changes.push({ kind: 'unlock', id: def.id });
    else if (row?.status === 'earned' && !isEarned) changes.push({ kind: 'revoke', id: def.id });
    else if (row?.status === 'revoked' && isEarned) changes.push({ kind: 'reinstate', id: def.id });
  }
  return changes;
}

export function progressToward(def: AchievementDefinition, stats: AchievementStats): { value: number; ratio: number } {
  const value = Math.max(0, stats[def.metric]);
  return { value, ratio: Math.min(1, value / def.threshold) };
}
