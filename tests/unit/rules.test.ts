import { adherenceOver, consecutiveMissedBefore, currentStreak, momentumScore, needsComeback, type DaySummary } from '@/domain/adherence';
import { diffAchievements, earnedAchievementIds, type AchievementStats } from '@/domain/achievements';
import { addDays } from '@/domain/dates';
import { elapsedMs, finishFocus, pauseFocus, resumeFocus, type FocusState } from '@/domain/focus';
import { compareOutcome, parseNumericInput, validateObservationValue } from '@/domain/outcomes';
import { checkLoggable, checkReschedule, checkUndo, shouldExpire } from '@/domain/quests';
import { recommendWorkload } from '@/domain/review';
import { campaignDayFor, campaignElapsed, dayKindFor, pausedDaysBetween, projectedEndDate } from '@/domain/schedule';
import { suggestTitle } from '@/domain/titles';

const day = (date: string, p: Partial<DaySummary> = {}): DaySummary => ({
  date, kind: 'eligible', coreDue: 1, coreFull: 0, corePartial: 0, anyFull: false, anyPartial: false, ...p,
});

describe('adherence and momentum', () => {
  const today = '2026-12-09';
  it('A19: 7 due core, 4 full, 1 partial => 4/7, partial separate, today excluded', () => {
    const days = [
      day('2026-12-02', { coreFull: 1 }),
      day('2026-12-03', { coreFull: 1 }),
      day('2026-12-04', { coreFull: 1 }),
      day('2026-12-05', { coreFull: 1 }),
      day('2026-12-06', { corePartial: 1 }),
      day('2026-12-07'),
      day('2026-12-08'),
      day(today, { coreFull: 1, coreDue: 3 }),
    ];
    const w = adherenceOver(days, today, 7);
    expect(w).toMatchObject({ due: 7, full: 4, partial: 1, eligibleDays: 7 });
    expect(w.ratio).toBeCloseTo(4 / 7);
    expect(momentumScore(w)).toBe(57);
  });

  it('A20: no eligible days => not enough data, never NaN or 100%', () => {
    const w = adherenceOver([day('2026-12-05', { kind: 'rest' }), day('2026-12-06', { kind: 'paused' })], today, 7);
    expect(w.ratio).toBeNull();
    expect(momentumScore(w)).toBeNull();
    expect(adherenceOver([], today, 7).ratio).toBeNull();
  });

  it('streak ignores rest/paused days and a pending today', () => {
    const days = [
      day('2026-12-04', { coreFull: 0 }),
      day('2026-12-05', { coreFull: 1 }),
      day('2026-12-06', { kind: 'rest', coreDue: 0 }),
      day('2026-12-07', { coreFull: 2 }),
      day('2026-12-08', { kind: 'paused', coreDue: 0 }),
      day(today, { coreFull: 0 }),
    ];
    expect(currentStreak(days, today)).toBe(2);
    expect(currentStreak([...days.slice(0, -1), day(today, { coreFull: 1 })], today)).toBe(3);
  });

  it('A21: three consecutive missed eligible days trigger comeback; partial or rest days do not count as missed', () => {
    const days = [day('2026-12-05'), day('2026-12-06'), day('2026-12-07', { kind: 'rest', coreDue: 0 }), day('2026-12-08')];
    expect(consecutiveMissedBefore(days, today)).toBe(3);
    expect(needsComeback(days, today)).toBe(true);
    const withPartial = [...days.slice(0, 3), day('2026-12-08', { corePartial: 1 })];
    expect(needsComeback(withPartial, today)).toBe(false);
  });
});

describe('schedule: rest and pause (A06)', () => {
  it('rest days count toward elapsed campaign days; paused days do not and extend the campaign', () => {
    const start = '2026-12-01';
    const pauses = [{ start: '2026-12-05', end: '2026-12-07' }];
    expect(dayKindFor('2026-12-05', [0, 1, 2, 3, 4, 5, 6], pauses)).toBe('paused');
    expect(dayKindFor('2026-12-06', [1, 2, 3, 4, 5], [])).toBe('rest'); // Sunday not scheduled
    expect(pausedDaysBetween(start, '2026-12-10', pauses)).toBe(2);
    expect(campaignDayFor(start, '2026-12-04', pauses)).toBe(4);
    expect(campaignDayFor(start, '2026-12-07', pauses)).toBe(5);
    expect(projectedEndDate(start, 7, [])).toBe('2026-12-07');
    expect(projectedEndDate(start, 7, pauses)).toBe('2026-12-09');
    expect(projectedEndDate(start, 7, [{ start: '2026-12-05', end: null }])).toBeNull();
    expect(campaignElapsed(start, 7, '2026-12-09', pauses)).toBe(false);
    expect(campaignElapsed(start, 7, '2026-12-10', pauses)).toBe(true);
  });
});

describe('quest transition rules (A17, A18)', () => {
  it('rejects future completions and backfills older than 7 days', () => {
    expect(checkLoggable('pending', '2026-12-10', '2026-12-09')).toBe('future_completion');
    expect(checkLoggable('pending', '2026-12-01', '2026-12-09')).toBe('backfill_window_exceeded');
    expect(checkLoggable('pending', '2026-12-02', '2026-12-09')).toBeNull();
    expect(checkLoggable('completed', '2026-12-09', '2026-12-09')).toBe('illegal_transition');
    expect(checkUndo('completed', '2026-12-01', '2026-12-09')).toBe('undo_window_exceeded');
    expect(checkUndo('pending', '2026-12-09', '2026-12-09')).toBe('illegal_transition');
    expect(shouldExpire('pending', '2026-12-01', '2026-12-09')).toBe(true);
    expect(shouldExpire('completed', '2026-12-01', '2026-12-09')).toBe(false);
  });
  it('only reschedules future pending quests to another future date within the horizon', () => {
    expect(checkReschedule('pending', '2026-12-09', '2026-12-11', '2026-12-09')).toBe('reschedule_not_future');
    expect(checkReschedule('pending', '2026-12-10', '2026-12-12', '2026-12-09')).toBeNull();
    expect(checkReschedule('pending', '2026-12-10', '2026-12-10', '2026-12-09')).toBe('reschedule_target_invalid');
    expect(checkReschedule('pending', '2026-12-10', addDays('2026-12-09', 9), '2026-12-09')).toBe('reschedule_target_invalid');
  });
});

describe('weekly review recommendation (A22)', () => {
  const w = (ratio: number | null, eligibleDays = 7) => ({ due: 10, full: 0, partial: 0, eligibleDays, ratio });
  it('reduces by 25% (min 5 min) when adherence < 0.5', () => {
    const r = recommendWorkload({ adherence: w(0.3), dailyMinutes: 20, coreCount: 2, budgetCapMinutes: 20, wantsMore: false });
    expect(r.kind).toBe('reduce');
    expect(r.to).toEqual({ dailyMinutes: 15, coreCount: 2 });
    const r3 = recommendWorkload({ adherence: w(0.3), dailyMinutes: 6, coreCount: 3, budgetCapMinutes: 60, wantsMore: false });
    expect(r3.to).toEqual({ dailyMinutes: 5, coreCount: 2 });
  });
  it('increases by 10% only when > 0.85 and the user wants more, capped at budget', () => {
    expect(recommendWorkload({ adherence: w(0.9), dailyMinutes: 20, coreCount: 2, budgetCapMinutes: 40, wantsMore: true }).to.dailyMinutes).toBe(22);
    expect(recommendWorkload({ adherence: w(0.9), dailyMinutes: 20, coreCount: 2, budgetCapMinutes: 40, wantsMore: false }).kind).toBe('keep');
    expect(recommendWorkload({ adherence: w(0.9), dailyMinutes: 20, coreCount: 2, budgetCapMinutes: 20, wantsMore: true }).kind).toBe('keep');
  });
  it('requires at least 3 eligible days', () => {
    expect(recommendWorkload({ adherence: w(0.1, 2), dailyMinutes: 20, coreCount: 2, budgetCapMinutes: 20, wantsMore: false }).kind).toBe('insufficient_data');
  });
});

describe('achievements (A25)', () => {
  const zero: AchievementStats = { fullQuests: 0, activeDays: 0, focusMinutes: 0, completedCampaigns: 0, outcomesLogged: 0, comebackCompletions: 0, distinctDimensionsFull: 0 };
  it('unlocks once, revokes on reversal and reinstates without duplicates', () => {
    expect(earnedAchievementIds({ ...zero, fullQuests: 5 })).toEqual(new Set(['first_quest', 'quests_5']));
    expect(diffAchievements({ ...zero, fullQuests: 5 }, [{ achievementId: 'first_quest', status: 'earned', firstEarnedAt: 'x' }])).toEqual([{ kind: 'unlock', id: 'quests_5' }]);
    const stored = [
      { achievementId: 'first_quest', status: 'earned' as const, firstEarnedAt: 'x' },
      { achievementId: 'quests_5', status: 'earned' as const, firstEarnedAt: 'y' },
    ];
    expect(diffAchievements({ ...zero, fullQuests: 4 }, stored)).toEqual([{ kind: 'revoke', id: 'quests_5' }]);
    expect(diffAchievements({ ...zero, fullQuests: 5 }, [stored[0]!, { ...stored[1]!, status: 'revoked' }])).toEqual([{ kind: 'reinstate', id: 'quests_5' }]);
    expect(diffAchievements({ ...zero, fullQuests: 5 }, stored)).toEqual([]);
  });
});

describe('focus timer (A23)', () => {
  it('computes elapsed from timestamps across pause/resume and process death', () => {
    let s: FocusState = { status: 'running', accumulatedMs: 0, activeSinceMs: 1_000 };
    expect(elapsedMs(s, 61_000)).toBe(60_000);
    s = pauseFocus(s, 61_000) as FocusState;
    expect(elapsedMs(s, 999_999)).toBe(60_000); // paused time does not count
    s = resumeFocus(s, 100_000) as FocusState;
    // "Process death": only the persisted state + a new now() are needed.
    const restored: FocusState = JSON.parse(JSON.stringify(s));
    expect(elapsedMs(restored, 130_000)).toBe(90_000);
    expect(elapsedMs(restored, 50_000)).toBe(60_000); // clock moved backwards: never negative
    expect(finishFocus(restored, 130_000)).toEqual({ status: 'finished', accumulatedMs: 90_000, activeSinceMs: null });
    expect(pauseFocus({ status: 'paused', accumulatedMs: 0, activeSinceMs: null }, 0)).toBe('not_running');
  });
});

describe('outcomes (A24)', () => {
  it('validates values and never compares across units', () => {
    expect(validateObservationValue(-1, true)).toBe('negative_not_allowed');
    expect(validateObservationValue(-1, false)).toBeNull();
    expect(validateObservationValue(Number.POSITIVE_INFINITY, false)).toBe('not_finite');
    expect(parseNumericInput('12,5')).toBe(12.5);
    expect(parseNumericInput('abc')).toBeNull();
    expect(parseNumericInput('')).toBeNull();
    const pts = [
      { id: '1', value: 10, unit: 'km', localDate: '2026-12-01', observedAt: 'a', source: 'self_reported' as const },
      { id: '2', value: 8, unit: 'mi', localDate: '2026-12-02', observedAt: 'b', source: 'self_reported' as const },
      { id: '3', value: 12, unit: 'km', localDate: '2026-12-03', observedAt: 'c', source: 'self_reported' as const },
    ];
    const c = compareOutcome(pts, 'higher', 'km', null)!;
    expect(c.unit).toBe('km');
    expect(c.comparable.map((p) => p.id)).toEqual(['1', '3']);
    expect(c.excludedOtherUnits).toBe(1);
    expect(c.delta).toBe(2);
    expect(c.trend).toBe('improved');
    expect(compareOutcome([pts[1]!], 'higher', 'mi', null)!.baseline).toBeNull();
  });
});

describe('title suggestion', () => {
  it('suggests only with enough evidence, offers choice on ties', () => {
    expect(suggestTitle({ completedLast30: 4, positiveXpByDimension: { physical: 100 } }).kind).toBe('none');
    expect(suggestTitle({ completedLast30: 6, positiveXpByDimension: { physical: 60, cognitive: 40 } })).toMatchObject({ kind: 'single', title: 'athlete' });
    expect(suggestTitle({ completedLast30: 6, positiveXpByDimension: { physical: 50, career: 50 } })).toMatchObject({ kind: 'tie' });
    expect(suggestTitle({ completedLast30: 6, positiveXpByDimension: { physical: 30, career: 30, social: 40 } })).toMatchObject({ kind: 'single', title: 'connector' });
  });
});
