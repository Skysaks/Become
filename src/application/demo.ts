import { addDays, localDateOf, parseLocalDate, utcOffsetMinutes } from '@/domain/dates';
import type { Locale } from '@/domain/types';
import type { AppContext } from './context';
import { write } from './context';
import { finishFocus, startFocus } from './focus';
import { createMetric, logObservation } from './outcomes';
import { ensurePlanTx } from './planning';
import { createProfile } from './profile';
import { getToday } from './queries';
import { completeQuest, skipQuest } from './quests';
import { submitReview } from './review';

export const DEMO_DAYS = 21;

function localNoon(date: string, timeZone: string): number {
  const { y, m, day } = parseLocalDate(date);
  const guess = Date.UTC(y, m - 1, day, 12);
  return guess - utcOffsetMinutes(guess, timeZone) * 60_000;
}

/**
 * Seeds an ISOLATED demo database by replaying three weeks through the real use cases with a
 * scripted clock. Every number shown in demo mode is derived from that ledger; nothing is hard-coded.
 * Must only ever be called on the demo database.
 */
export async function seedDemo(ctx: AppContext, locale: Locale, timeZone: string): Promise<void> {
  const realNow = ctx.clock.now();
  const today = localDateOf(realNow, timeZone);
  const start = addDays(today, -(DEMO_DAYS - 1));
  let t = localNoon(start, timeZone);
  const sctx: AppContext = { ...ctx, clock: { now: () => t }, onChange: undefined };

  await createProfile(sctx, {
    locale,
    timezone: timeZone,
    displayName: locale === 'fr' ? 'Alex (démo)' : 'Alex (demo)',
    identityStatement: locale === 'fr' ? 'Quelqu’un qui tient ses engagements envers soi-même, à un rythme durable.' : 'Someone who keeps promises to themself, at a sustainable pace.',
    dimensions: ['discipline', 'emotional', 'lifestyle'],
    weekdays: [1, 2, 3, 4, 5, 6],
    dailyMinutes: 20,
    intensity: 'steady',
    campaignTemplateId: 'reset',
    startToday: true,
    isDemo: true,
  });
  const metricId = await createMetric(sctx, {
    label: locale === 'fr' ? 'Pages lues' : 'Pages read',
    unit: 'pages',
    direction: 'higher',
    nonNegative: true,
    baseline: 5,
  });

  // Three consecutive missed scheduled days from day 6 demonstrate the Comeback Protocol honestly.
  let missedEligible = 0;
  for (let i = 0; i < DEMO_DAYS - 1; i++) {
    const date = addDays(start, i);
    t = localNoon(date, timeZone);
    await write(sctx, (tx) => ensurePlanTx(tx, sctx));
    // Outcome measurements and the weekly review do not depend on the quest schedule (rest days included).
    if (i === 3 || i === 10 || i === 17) {
      await logObservation(sctx, metricId, { value: 6 + i, localDate: date });
    }
    if (i === 15) {
      await submitReview(sctx, { wantsMore: false, obstacles: ['time'], decision: 'declined', priorityDimension: null });
    }
    const view = await getToday(sctx);
    if (!view || view.dayKind !== 'eligible') continue;
    if (i >= 5 && missedEligible < 3) {
      missedEligible++;
      continue;
    }
    let j = 0;
    for (const q of view.core) {
      t += 30 * 60_000;
      const op = `demo-${date}-${j++}`;
      if (i === 12 && j === 2) await skipQuest(sctx, { questId: q.id, operationId: op });
      else await completeQuest(sctx, { questId: q.id, quality: i === 13 && j === 1 ? 'partial' : 'full', operationId: op });
    }
    if (i % 4 === 1 && view.optional[0]) {
      t += 30 * 60_000;
      await completeQuest(sctx, { questId: view.optional[0].id, quality: 'full', operationId: `demo-${date}-opt` });
    }
    if (i % 3 === 0) {
      t += 60_000;
      await startFocus(sctx, view.core[0]?.id ?? null);
      t += (18 + (i % 5) * 3) * 60_000;
      await finishFocus(sctx);
    }
  }
  t = realNow;
  await write(sctx, (tx) => ensurePlanTx(tx, sctx));
}
