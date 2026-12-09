import { diffDays } from './dates';
import type { LocalDate, QuestStatus } from './types';

export const BACKFILL_WINDOW_DAYS = 7;
export const UNDO_WINDOW_DAYS = 7;
export const RESCHEDULE_HORIZON_DAYS = 7;

export type QuestRuleError =
  | 'future_completion'
  | 'backfill_window_exceeded'
  | 'illegal_transition'
  | 'undo_window_exceeded'
  | 'reschedule_not_future'
  | 'reschedule_target_invalid';

/** Can a quest scheduled on `date` be completed/skipped today? */
export function checkLoggable(status: QuestStatus, date: LocalDate, today: LocalDate): QuestRuleError | null {
  if (status !== 'pending') return 'illegal_transition';
  const age = diffDays(date, today);
  if (age < 0) return 'future_completion';
  if (age > BACKFILL_WINDOW_DAYS) return 'backfill_window_exceeded';
  return null;
}

export function checkUndo(status: QuestStatus, originalDate: LocalDate, today: LocalDate): QuestRuleError | null {
  if (status !== 'completed' && status !== 'partial' && status !== 'skipped') return 'illegal_transition';
  if (diffDays(originalDate, today) > UNDO_WINDOW_DAYS) return 'undo_window_exceeded';
  return null;
}

/** Alpha rule: only future pending quests can be rescheduled, to another future date within the horizon. */
export function checkReschedule(
  status: QuestStatus,
  date: LocalDate,
  target: LocalDate,
  today: LocalDate,
): QuestRuleError | null {
  if (status !== 'pending') return 'illegal_transition';
  if (diffDays(today, date) <= 0) return 'reschedule_not_future';
  const ahead = diffDays(today, target);
  if (ahead <= 0 || ahead > RESCHEDULE_HORIZON_DAYS || target === date) return 'reschedule_target_invalid';
  return null;
}

export function shouldExpire(status: QuestStatus, date: LocalDate, today: LocalDate): boolean {
  return status === 'pending' && diffDays(date, today) > BACKFILL_WINDOW_DAYS;
}

export function isBackfill(originalDate: LocalDate, today: LocalDate): boolean {
  return diffDays(originalDate, today) > 0;
}
