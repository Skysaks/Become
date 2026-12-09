import { addDays, compareLocalDate } from './dates';
import type { DayKind, LocalDate } from './types';

export interface DaySummary {
  date: LocalDate;
  kind: DayKind;
  /** Core quests due on this (current scheduled) date, excluding rescheduled originals. */
  coreDue: number;
  coreFull: number;
  corePartial: number;
  anyFull: boolean;
  anyPartial: boolean;
}

export interface AdherenceWindow {
  due: number;
  full: number;
  partial: number;
  eligibleDays: number;
  /** null => "Not enough data" (denominator 0). Never NaN. */
  ratio: number | null;
}

/** Adherence over the `windowDays` completed local dates before `today`. Today is excluded. */
export function adherenceOver(days: readonly DaySummary[], today: LocalDate, windowDays: number): AdherenceWindow {
  const from = addDays(today, -windowDays);
  let due = 0;
  let full = 0;
  let partial = 0;
  let eligibleDays = 0;
  for (const d of days) {
    if (compareLocalDate(d.date, from) < 0 || compareLocalDate(d.date, today) >= 0) continue;
    if (d.kind !== 'eligible') continue;
    eligibleDays++;
    due += d.coreDue;
    full += Math.min(d.coreFull, d.coreDue);
    partial += d.corePartial;
  }
  return { due, full, partial, eligibleDays, ratio: due === 0 ? null : full / due };
}

export function momentumScore(w: AdherenceWindow): number | null {
  return w.ratio === null ? null : Math.round(100 * w.ratio);
}

export function isMissedDay(d: DaySummary): boolean {
  return d.kind === 'eligible' && d.coreDue > 0 && d.coreFull === 0 && d.corePartial === 0;
}

function byDateDesc(days: readonly DaySummary[]): DaySummary[] {
  return [...days].sort((a, b) => compareLocalDate(b.date, a.date));
}

/**
 * Consecutive eligible days with >= 1 full core completion. Rest/paused days are skipped;
 * today counts only if already achieved (a pending today never breaks the streak).
 */
export function currentStreak(days: readonly DaySummary[], today: LocalDate): number {
  let streak = 0;
  for (const d of byDateDesc(days)) {
    if (compareLocalDate(d.date, today) > 0) continue;
    if (d.kind !== 'eligible') continue;
    if (d.date === today) {
      if (d.coreFull > 0) streak++;
      continue;
    }
    if (d.coreFull > 0) streak++;
    else break;
  }
  return streak;
}

/** Consecutive missed eligible days ending yesterday (rest/paused days are transparent). */
export function consecutiveMissedBefore(days: readonly DaySummary[], date: LocalDate): number {
  let n = 0;
  for (const d of byDateDesc(days)) {
    if (compareLocalDate(d.date, date) >= 0) continue;
    if (d.kind !== 'eligible') continue;
    if (isMissedDay(d)) n++;
    else break;
  }
  return n;
}

export const COMEBACK_THRESHOLD = 3;

export function needsComeback(days: readonly DaySummary[], today: LocalDate): boolean {
  return consecutiveMissedBefore(days, today) >= COMEBACK_THRESHOLD;
}
