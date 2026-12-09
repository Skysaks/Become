import { createProfile, initialize, type OnboardingInput, updateProfile } from '@/application/profile';
import { onboarding } from '../helpers/fixtures';
import { getHistory, getProgress, getToday, respondToComeback } from '@/application/queries';
import { completeQuest, getQuestDetail, rescheduleFutureQuest, setAlternative, skipQuest, undoQuest } from '@/application/quests';
import { ensurePlanTx } from '@/application/planning';
import { write, runUseCase } from '@/application/context';
import { changeTimezone, pauseCampaign, resumeCampaign, setRestDay, getCampaignTimeline } from '@/application/campaigns';
import { addDays } from '@/domain/dates';
import { daySummaries, netXpForDay, lifetimeXpOf, getProfile } from '@/data/repo';
import { createSqlJsDatabase } from '@/data/sqljsDatabase';
import { count, faulty, makeEnv, sqlJs, SeqIds, type TestEnv } from '../helpers/testContext';

const MON = '2026-12-07';


async function refresh(env: TestEnv) {
  await write(env.ctx, (tx) => ensurePlanTx(tx, env.ctx));
  return (await getToday(env.ctx))!;
}

async function ready(over: Partial<OnboardingInput> = {}) {
  const env = await makeEnv({ date: MON });
  await createProfile(env.ctx, onboarding(over));
  return env;
}

let opSeq = 0;
const op = () => `op-${++opSeq}`;

describe('onboarding → campaign → daily quest (A01, A02, A04, A05)', () => {
  it('creates a real profile with a deterministic first plan and no synthetic progress', async () => {
    const env = await ready();
    const today = (await getToday(env.ctx))!;
    expect(today.profile.isDemo).toBe(false);
    expect(today.campaign).toMatchObject({ templateId: 'reset', campaignDay: 1, phaseId: 'foundation', notStarted: false });
    expect(today.core.length).toBeGreaterThanOrEqual(1);
    expect(today.coreMinutesPlanned).toBeLessThanOrEqual(20);
    expect(today.xp.xp).toBe(0);
    expect(today.momentum).toBeNull();
    expect(await count(env.db, 'completions')).toBe(0);
    expect(await count(env.db, 'achievements')).toBe(0);
  });

  it('A04: re-opening the same date five times yields identical quest ids and no duplicates', async () => {
    const env = await ready();
    const first = await refresh(env);
    const before = await count(env.db, 'quests');
    for (let i = 0; i < 5; i++) {
      await initialize(env.ctx);
      const again = await refresh(env);
      expect(again.core.map((q) => q.id)).toEqual(first.core.map((q) => q.id));
      expect(again.optional.map((q) => q.id)).toEqual(first.optional.map((q) => q.id));
    }
    expect(await count(env.db, 'quests')).toBe(before);
    expect(await count(env.db, 'campaign_days')).toBe(3); // today + 2-day lookahead
  });

  it('A05: a 10-minute budget keeps core time <= 10 with optional quests separate', async () => {
    const env = await ready({ dailyMinutes: 10, intensity: 'ambitious' });
    const t = (await getToday(env.ctx))!;
    expect(t.coreMinutesPlanned).toBeLessThanOrEqual(10);
    expect(t.core.length).toBeGreaterThanOrEqual(1);
    expect(t.optional.every((q) => !q.isCore)).toBe(true);
  });

  it('starts tomorrow when the user does not opt in to today', async () => {
    const env = await ready({ startToday: false });
    const t = (await getToday(env.ctx))!;
    expect(t.campaign!.notStarted).toBe(true);
    expect(t.core).toHaveLength(0);
    env.clock.setLocal(addDays(MON, 1), 9);
    const t2 = await refresh(env);
    expect(t2.campaign!.campaignDay).toBe(1);
    expect(t2.core.length).toBeGreaterThan(0);
  });
});

describe('completion ledger (A08–A16)', () => {
  it('A08: completing a standard quest awards +20 to its primary dimension once', async () => {
    const env = await ready();
    const t = (await getToday(env.ctx))!;
    const q = t.core.find((c) => c.effort === 'standard') ?? t.core[0]!;
    const r = await completeQuest(env.ctx, { questId: q.id, quality: 'full', operationId: op() });
    const expected = { micro: 10, standard: 20, stretch: 35, milestone: 60 }[q.effort];
    expect(r.awarded).toBe(expected);
    expect(await count(env.db, 'completions', 'reversed_at IS NULL')).toBe(1);
    const p = (await getProgress(env.ctx))!;
    expect(p.xp.xp).toBe(expected);
    expect(p.byDimension[q.dimension]).toBe(expected);
    expect(r.unlocked).toContain('first_quest');
  });

  it('A09: duplicate taps and retried operations never award twice; reused ids with other payloads conflict', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    const id = op();
    const [a, b] = await Promise.all([
      completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: id }),
      completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: id }),
    ]);
    expect(b).toEqual(a);
    const retry = await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: id });
    expect(retry).toEqual(a);
    const second = await runUseCase(() => completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() }));
    expect(second).toMatchObject({ ok: false, error: 'already_completed' });
    const conflict = await runUseCase(() => completeQuest(env.ctx, { questId: q!.id, quality: 'partial', operationId: id }));
    expect(conflict).toMatchObject({ ok: false, error: 'operation_conflict' });
    expect(await count(env.db, 'xp_events')).toBe(1);
  });

  it('A10: a partial stretch quest awards 17 and gets no full adherence credit', async () => {
    const env = await ready({ dimensions: ['discipline'], dailyMinutes: 60 });
    env.clock.setLocal(addDays(MON, 20), 9); // day 21: Apply phase
    const t = await refresh(env);
    const stretch = [...t.core, ...t.optional].find((q) => q.effort === 'stretch')!;
    expect(stretch).toBeDefined();
    const r = await completeQuest(env.ctx, { questId: stretch.id, quality: 'partial', operationId: op() });
    expect(r.awarded).toBe(17);
    const detail = await getQuestDetail(env.ctx, stretch.id);
    expect(detail.status).toBe('partial');
    const [today] = await daySummaries(env.db, t.campaign!.id, t.today, t.today);
    expect(today!.coreFull).toBe(stretch.isCore ? 0 : today!.coreFull);
    if (stretch.isCore) expect(today!.corePartial).toBe(1);
  });

  it('A11/A25: undo then recomplete gives +,-,+ events; achievements revoke and reinstate without duplicates', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    const c1 = await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() });
    const firstEarned = await env.db.first<{ first_earned_at: string }>("SELECT first_earned_at FROM achievements WHERE achievement_id = 'first_quest'");
    env.clock.advanceMinutes(5);
    const u = await undoQuest(env.ctx, { questId: q!.id, operationId: op() });
    expect(u.reversed).toBe(c1.awarded);
    expect(u.revoked).toContain('first_quest');
    env.clock.advanceMinutes(5);
    const c2 = await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() });
    expect(c2.unlocked).toContain('first_quest');
    const deltas = (await env.db.all<{ delta: number }>('SELECT delta FROM xp_events ORDER BY created_at, rowid')).map((r) => r.delta);
    expect(deltas).toEqual([c1.awarded, -c1.awarded, c2.awarded]);
    expect(c2.lifetimeXp).toBe(c1.awarded);
    expect(await count(env.db, 'achievements', "achievement_id = 'first_quest'")).toBe(1);
    const row = await env.db.first<{ status: string; first_earned_at: string }>("SELECT status, first_earned_at FROM achievements WHERE achievement_id = 'first_quest'");
    expect(row).toEqual({ status: 'earned', first_earned_at: firstEarned!.first_earned_at });
    expect((await getQuestDetail(env.ctx, q!.id)).status).toBe('completed');
  });

  it('A12: six 35-XP quests on one day are capped at 150 and undo restores capacity', async () => {
    const env = await ready();
    const t = (await getToday(env.ctx))!;
    const day = await env.db.first<{ id: string }>('SELECT id FROM campaign_days WHERE local_date = ?', [t.today]);
    await env.db.run('DELETE FROM quests WHERE day_id = ?', [day!.id]);
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const id = `stretch-${i}`;
      ids.push(id);
      await env.db.run(
        `INSERT INTO quests (id, campaign_id, day_id, template_id, template_version, occurrence_index, requirement_key, title_json, criterion_json, dimension, effort, minutes, is_core, kind, status, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, 'discipline.finish', 1, ?, ?, '{"en":"x","fr":"x"}', '{"en":"x","fr":"x"}', 'discipline', 'stretch', 25, 1, 'regular', 'pending', ?, 'now', 'now')`,
        [id, t.campaign!.id, day!.id, i, `k${i}`, i],
      );
    }
    const awards: number[] = [];
    for (const id of ids) awards.push((await completeQuest(env.ctx, { questId: id, quality: 'full', operationId: op() })).awarded);
    expect(awards).toEqual([35, 35, 35, 35, 10, 0]);
    const profile = (await getProfile(env.db))!;
    expect(await netXpForDay(env.db, profile.id, t.today)).toBe(150);
    expect((await getToday(env.ctx))!.capRemaining).toBe(0);
    await undoQuest(env.ctx, { questId: ids[0]!, operationId: op() });
    expect((await getToday(env.ctx))!.capRemaining).toBe(35);
    expect((await completeQuest(env.ctx, { questId: ids[0]!, quality: 'full', operationId: op() })).awarded).toBe(35);
    expect(await netXpForDay(env.db, profile.id, t.today)).toBe(150);
  });

  it('A13: undo after the date rolls over adjusts the original date, not the new one', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    const c = await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() });
    env.clock.setLocal(addDays(MON, 1), 10);
    await refresh(env);
    await undoQuest(env.ctx, { questId: q!.id, operationId: op() });
    const profile = (await getProfile(env.db))!;
    expect(await netXpForDay(env.db, profile.id, MON)).toBe(0);
    expect(await netXpForDay(env.db, profile.id, addDays(MON, 1))).toBe(0);
    const reversal = await env.db.first<{ original_local_date: string; delta: number }>("SELECT original_local_date, delta FROM xp_events WHERE reason = 'reversal'");
    expect(reversal).toEqual({ original_local_date: MON, delta: -c.awarded });
  });

  it('A15: a failure mid-completion rolls back every write', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    const broken = { ...env.ctx, db: faulty(env.db, /UPDATE quests SET status/) };
    const r = await runUseCase(() => completeQuest(broken, { questId: q!.id, quality: 'full', operationId: op() }));
    expect(r.ok).toBe(false);
    expect(await count(env.db, 'completions')).toBe(0);
    expect(await count(env.db, 'xp_events')).toBe(0);
    expect(await count(env.db, 'operations')).toBe(0);
    expect(await count(env.db, 'achievements')).toBe(0);
    expect((await getQuestDetail(env.ctx, q!.id)).status).toBe('pending');
  });

  it('A16: state persists across a relaunch and derived values match the ledger', async () => {
    const env = await ready();
    const [q1, q2] = (await getToday(env.ctx))!.core;
    await completeQuest(env.ctx, { questId: q1!.id, quality: 'full', operationId: op() });
    if (q2) await completeQuest(env.ctx, { questId: q2.id, quality: 'partial', operationId: op() });
    // Relaunch simulation: a new context over the same database with a fresh id generator and clock.
    const relaunched = { ...env.ctx, ids: new SeqIds('r') };
    await initialize(relaunched);
    const t = (await getToday(relaunched))!;
    const ledger = await lifetimeXpOf(env.db, (await getProfile(env.db))!.id);
    expect(t.xp.xp).toBe(ledger);
    expect(t.core.find((c) => c.id === q1!.id)!.status).toBe('completed');
  });
});

describe('statuses, windows and scheduling (A06, A17, A18, A21)', () => {
  it('A17: skip, undo skip, expiry and future reschedule without double counting', async () => {
    const env = await ready();
    const t = (await getToday(env.ctx))!;
    const q = t.core[0]!;
    await skipQuest(env.ctx, { questId: q.id, operationId: op() });
    expect(await count(env.db, 'xp_events')).toBe(0);
    expect((await getQuestDetail(env.ctx, q.id)).status).toBe('skipped');
    await undoQuest(env.ctx, { questId: q.id, operationId: op() });
    expect((await getQuestDetail(env.ctx, q.id)).status).toBe('pending');

    // Reschedule a quest planned for tomorrow to +3 days.
    const tomorrow = addDays(MON, 1);
    const tomorrowQuest = await env.db.first<{ id: string }>(
      'SELECT q.id FROM quests q JOIN campaign_days d ON d.id = q.day_id WHERE d.local_date = ? AND q.is_core = 1 ORDER BY q.sort_order LIMIT 1',
      [tomorrow],
    );
    const before = await daySummaries(env.db, t.campaign!.id, MON, addDays(MON, 3));
    const dueBefore = before.reduce((s, d) => s + d.coreDue, 0);
    const todayReschedule = await runUseCase(() => rescheduleFutureQuest(env.ctx, { questId: q.id, targetDate: addDays(MON, 2) }));
    expect(todayReschedule).toMatchObject({ ok: false, error: 'reschedule_not_future' });
    const r = await rescheduleFutureQuest(env.ctx, { questId: tomorrowQuest!.id, targetDate: addDays(MON, 3) });
    expect((await getQuestDetail(env.ctx, tomorrowQuest!.id)).status).toBe('rescheduled');
    expect((await getQuestDetail(env.ctx, r.newQuestId)).rescheduledFrom).toBe(tomorrowQuest!.id);
    const after = await daySummaries(env.db, t.campaign!.id, MON, addDays(MON, 3));
    // MON+3 was outside the lookahead, so it was planned on demand; the moved quest adds 1 there and the original no longer counts.
    const targetDue = after.find((d) => d.date === addDays(MON, 3))!.coreDue;
    expect(before.find((d) => d.date === addDays(MON, 3))).toBeUndefined();
    expect(after.reduce((s, d) => s + d.coreDue, 0) - dueBefore - (targetDue - 1)).toBe(0);
    expect(after.find((d) => d.date === tomorrow)!.coreDue).toBe(before.find((d) => d.date === tomorrow)!.coreDue - 1);

    // Expiry: 9 days later, untouched pending quests of day 1 are expired.
    env.clock.setLocal(addDays(MON, 9), 9);
    await refresh(env);
    expect((await getQuestDetail(env.ctx, q.id)).status).toBe('expired');
  });

  it('A18: future completion and backfill beyond 7 days are rejected; recent backfill is marked', async () => {
    const env = await ready();
    const tomorrowQuest = await env.db.first<{ id: string }>(
      'SELECT q.id FROM quests q JOIN campaign_days d ON d.id = q.day_id WHERE d.local_date = ? LIMIT 1',
      [addDays(MON, 1)],
    );
    expect(await runUseCase(() => completeQuest(env.ctx, { questId: tomorrowQuest!.id, quality: 'full', operationId: op() }))).toMatchObject({ ok: false, error: 'future_completion' });
    const [q] = (await getToday(env.ctx))!.core;
    const [q2] = (await getToday(env.ctx))!.core.slice(1);
    env.clock.setLocal(addDays(MON, 3), 9);
    await refresh(env);
    const back = await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() });
    expect(back.backfilled).toBe(true);
    expect(back.originalLocalDate).toBe(MON);
    if (q2) {
      env.clock.setLocal(addDays(MON, 8), 9);
      await refresh(env);
      const late = await runUseCase(() => completeQuest(env.ctx, { questId: q2.id, quality: 'full', operationId: op() }));
      expect(late.ok).toBe(false);
      expect(['illegal_transition', 'backfill_window_exceeded']).toContain((late as { error: string }).error);
    }
  });

  it('A06: rest day and a two-day pause produce no required quests; pause extends, rest does not', async () => {
    const env = await ready();
    const tomorrow = addDays(MON, 1);
    await setRestDay(env.ctx, tomorrow, true);
    env.clock.setLocal(addDays(MON, 2), 9);
    await refresh(env);
    await pauseCampaign(env.ctx);
    env.clock.setLocal(addDays(MON, 3), 9);
    const paused = await refresh(env);
    expect(paused.dayKind).toBe('paused');
    expect(paused.core).toHaveLength(0);
    env.clock.setLocal(addDays(MON, 4), 9);
    await resumeCampaign(env.ctx);
    const resumed = (await getToday(env.ctx))!;
    expect(resumed.dayKind).toBe('eligible');
    expect(resumed.core.length).toBeGreaterThan(0);
    // start Mon; rest Tue counts; pause Wed+Thu does not => Fri is campaign day 3.
    expect(resumed.campaign!.campaignDay).toBe(3);
    const days = await daySummaries(env.db, resumed.campaign!.id, MON, addDays(MON, 4));
    expect(days.find((d) => d.date === tomorrow)).toMatchObject({ kind: 'rest', coreDue: 0 });
    expect(days.filter((d) => d.kind === 'paused').map((d) => d.date)).toEqual([addDays(MON, 2), addDays(MON, 3)]);
    const timeline = (await getCampaignTimeline(env.ctx, 'en'))!;
    expect(timeline.projectedEnd).toBe(addDays(MON, 29 + 2));
    // Adherence excludes rest and paused days.
    expect(resumed.adherence7.eligibleDays).toBe(1);
  });

  it('A21: three missed eligible days trigger one comeback suggestion without resetting XP', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() });
    const xp = (await getToday(env.ctx))!.xp.xp;
    env.clock.setLocal(addDays(MON, 4), 9);
    const t = await refresh(env);
    expect(t.comeback).toBe(true);
    expect(t.xp.xp).toBe(xp);
    await respondToComeback(env.ctx, true);
    const after = (await getToday(env.ctx))!;
    expect(after.comeback).toBe(false);
    expect(after.core[0]!.adapted).toBe(true); // one achievable action
    // A comeback completion unlocks the comeback achievement.
    const r = await completeQuest(env.ctx, { questId: after.core[0]!.id, quality: 'full', operationId: op() });
    expect(r.unlocked).toContain('first_comeback');
  });

  it('A07: a future-only time zone change never rewrites or duplicates local dates', async () => {
    const env = await ready();
    env.clock.setLocal(MON, 23, 'Europe/Paris'); // 23:00 Paris = next day 12:00 in Kiritimati (UTC+14)
    const before = await env.db.all<{ local_date: string; id: string }>('SELECT local_date, id FROM campaign_days ORDER BY local_date');
    await changeTimezone(env.ctx, 'Pacific/Kiritimati');
    const t = (await getToday(env.ctx))!;
    expect(t.today).toBe(addDays(MON, 1));
    const after = await env.db.all<{ local_date: string; id: string }>('SELECT local_date, id FROM campaign_days ORDER BY local_date');
    for (const b of before) expect(after).toContainEqual(b);
    expect(new Set(after.map((a) => a.local_date)).size).toBe(after.length);
  });
});

describe('alternatives and locale snapshots (A38)', () => {
  it('switches to the minimal version, keeps the original target, and shows history in the new locale', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    await setAlternative(env.ctx, { questId: q!.id, useAlternative: true });
    const d = await getQuestDetail(env.ctx, q!.id);
    expect(d.adapted).toBe(true);
    expect(d.originalCriterion).not.toBeNull();
    await completeQuest(env.ctx, { questId: q!.id, quality: 'full', operationId: op() });
    await updateProfile(env.ctx, { locale: 'fr' });
    const history = await getHistory(env.ctx, 7);
    const entry = history.flatMap((h) => h.quests).find((x) => x.id === q!.id)!;
    expect(entry.title.fr.length).toBeGreaterThan(0);
    expect(entry.title.en.length).toBeGreaterThan(0);
    expect(entry.status).toBe('completed');
  });
});

describe('sql.js adapter sanity', () => {
  it('rolls back explicit transactions on error', async () => {
    const db = createSqlJsDatabase(await sqlJs());
    await db.exec('CREATE TABLE t (x INTEGER)');
    await expect(db.transaction(async (tx) => { await tx.run('INSERT INTO t VALUES (1)'); throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await count(db, 't')).toBe(0);
  });
});
