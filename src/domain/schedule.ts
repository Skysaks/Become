import { addDays, compareLocalDate, diffDays, toEpochDay, weekdayOf } from './dates';
import type { DayKind, LocalDate } from './types';

/** A pause covers whole local dates in [start, end). `end === null` means still paused. */
export interface PauseInterval {
  start: LocalDate;
  end: LocalDate | null;
}

export function isPausedOn(date: LocalDate, pauses: readonly PauseInterval[]): boolean {
  return pauses.some((p) => compareLocalDate(date, p.start) >= 0 && (p.end === null || compareLocalDate(date, p.end) < 0));
}

/** Number of paused whole days in [from, to). */
export function pausedDaysBetween(from: LocalDate, to: LocalDate, pauses: readonly PauseInterval[]): number {
  const a = toEpochDay(from);
  const b = toEpochDay(to);
  if (b <= a) return 0;
  // Merge overlapping intervals defensively.
  const ranges = pauses
    .map((p) => [Math.max(a, toEpochDay(p.start)), Math.min(b, p.end === null ? b : toEpochDay(p.end))] as const)
    .filter(([s, e]) => e > s)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let curS = -Infinity;
  let curE = -Infinity;
  for (const [s, e] of ranges) {
    if (s > curE) {
      if (curE > curS) total += curE - curS;
      curS = s;
      curE = e;
    } else curE = Math.max(curE, e);
  }
  if (curE > curS) total += curE - curS;
  return total;
}

/** campaign_day = calendar difference + 1 - paused whole days before the date. Rest days count as elapsed. */
export function campaignDayFor(start: LocalDate, date: LocalDate, pauses: readonly PauseInterval[]): number {
  return diffDays(start, date) + 1 - pausedDaysBetween(start, date, pauses);
}

/** weekdays: 0=Sun..6=Sat days the user schedules quests on. Others are planned rest. */
export function dayKindFor(
  date: LocalDate,
  weekdays: readonly number[],
  pauses: readonly PauseInterval[],
  restOverrides: ReadonlySet<LocalDate> = new Set(),
): DayKind {
  if (isPausedOn(date, pauses)) return 'paused';
  if (restOverrides.has(date)) return 'rest';
  return weekdays.includes(weekdayOf(date)) ? 'eligible' : 'rest';
}

/** Last calendar date of the campaign given known pauses (open pause => unknown => null). */
export function projectedEndDate(
  start: LocalDate,
  durationDays: number,
  pauses: readonly PauseInterval[],
): LocalDate | null {
  if (pauses.some((p) => p.end === null)) return null;
  // campaign_day never decreases and grows by one per unpaused date, so scan forward.
  let date = addDays(start, durationDays - 1);
  for (let i = 0; i < 1000; i++) {
    if (!isPausedOn(date, pauses) && campaignDayFor(start, date, pauses) === durationDays) return date;
    date = addDays(date, 1);
  }
  return null;
}

/** True when every unpaused day of the campaign has elapsed before `today`. */
export function campaignElapsed(
  start: LocalDate,
  durationDays: number,
  today: LocalDate,
  pauses: readonly PauseInterval[],
): boolean {
  return campaignDayFor(start, today, pauses) > durationDays;
}

export const ALL_WEEKDAYS: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
