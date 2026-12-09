import type { Effort, Quality } from './types';

export const XP_RULE_VERSION = 1;
export const DAILY_POSITIVE_XP_CAP = 150;

export const EFFORT_BASE_XP: Record<Effort, number> = {
  micro: 10,
  standard: 20,
  stretch: 35,
  milestone: 60,
};

export function toNonNegativeInt(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

/** Requested award before the daily cap: full = base, partial = floor(base / 2). */
export function requestedAward(effort: Effort, quality: Quality): number {
  const base = EFFORT_BASE_XP[effort];
  return quality === 'full' ? base : Math.floor(base / 2);
}

export interface CapDecision {
  requested: number;
  awarded: number;
  capped: boolean;
  /** Remaining capacity for that original scheduled day after this award. */
  remainingAfter: number;
}

/**
 * Applies the per-original-day cap. `netAwardedForDay` is the net of positive awards
 * minus reversals already recorded for the ORIGINAL scheduled local date.
 */
export function applyDailyCap(requested: number, netAwardedForDay: number): CapDecision {
  const req = toNonNegativeInt(requested);
  const used = toNonNegativeInt(netAwardedForDay);
  const remaining = Math.max(0, DAILY_POSITIVE_XP_CAP - used);
  const awarded = Math.min(req, remaining);
  return { requested: req, awarded, capped: awarded < req, remainingAfter: remaining - awarded };
}

/** Level L starts at 50 * L * (L - 1) XP. */
export function thresholdForLevel(level: number): number {
  const l = Math.max(1, Math.floor(level));
  return 50 * l * (l - 1);
}

export function levelForXp(xp: number): number {
  const x = toNonNegativeInt(xp);
  let level = 1 + Math.floor((Math.sqrt(1 + (8 * x) / 100) - 1) / 2);
  // Integer correction against floating-point edge cases.
  while (thresholdForLevel(level + 1) <= x) level++;
  while (level > 1 && thresholdForLevel(level) > x) level--;
  return level;
}

export interface LevelProgress {
  xp: number;
  level: number;
  currentThreshold: number;
  nextThreshold: number;
  intoLevel: number;
  neededForNext: number;
  ratio: number;
}

export function levelProgress(xp: number): LevelProgress {
  const x = toNonNegativeInt(xp);
  const level = levelForXp(x);
  const currentThreshold = thresholdForLevel(level);
  const nextThreshold = thresholdForLevel(level + 1);
  const span = nextThreshold - currentThreshold;
  return {
    xp: x,
    level,
    currentThreshold,
    nextThreshold,
    intoLevel: x - currentThreshold,
    neededForNext: nextThreshold - x,
    ratio: span > 0 ? (x - currentThreshold) / span : 0,
  };
}

/** Lifetime XP is the clamped sum of immutable signed ledger events. */
export function lifetimeXp(deltas: readonly number[]): number {
  let sum = 0;
  for (const d of deltas) sum += Math.trunc(d);
  return Math.max(0, sum);
}
