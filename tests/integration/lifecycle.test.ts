import { finishCampaign, getFinishPreview, startCampaign } from '@/application/campaigns';
import { runUseCase, write } from '@/application/context';
import { seedDemo } from '@/application/demo';
import { finishFocus, getActiveFocus, pauseFocus, resumeFocus, startFocus } from '@/application/focus';
import { createMetric, deleteObservation, editMetric, editObservation, listMetrics, logObservation } from '@/application/outcomes';
import { ensurePlanTx } from '@/application/planning';
import { createProfile, initialize } from '@/application/profile';
import { getCollection, getProgress, getToday } from '@/application/queries';
import { completeQuest, getQuestDetail, undoQuest } from '@/application/quests';
import { getReviewDraft, submitReview } from '@/application/review';
import { exportProfile, importProfile, isEmpty, resetProfile } from '@/application/transfer';
import { addDays } from '@/domain/dates';
import { migrate, LATEST_SCHEMA_VERSION } from '@/data/migrations';
import { getPreferences, getProfile } from '@/data/repo';
import { USER_TABLES } from '@/data/rows';
import { count, makeEnv, type TestEnv } from '../helpers/testContext';
import { onboarding } from '../helpers/fixtures';

const MON = '2026-12-07';
let n = 0;
const op = () => `lc-${++n}`;

async function refresh(env: TestEnv) {
  await write(env.ctx, (tx) => ensurePlanTx(tx, env.ctx));
  return (await getToday(env.ctx))!;
}

async function ready(over = {}) {
  const env = await makeEnv({ date: MON });
  await createProfile(env.ctx, onboarding(over));
  return env;
}

async function completeAllCore(env: TestEnv) {
  const t = (await getToday(env.ctx))!;
  for (const q of t.core) if (q.status === 'pending') await completeQuest(env.ctx, { questId: q.id, quality: 'full', operationId: op() });
}

describe('focus timer (A23)', () => {
  it('restores elapsed time from timestamps across pause/resume/relaunch and never completes the quest', async () => {
    const env = await ready();
    const [q] = (await getToday(env.ctx))!.core;
    await startFocus(env.ctx, q!.id);
    expect(await runUseCase(() => startFocus(env.ctx, null))).toMatchObject({ ok: false, error: 'focus_already_open' });
    env.clock.advanceMinutes(10);
    await pauseFocus(env.ctx);
    env.clock.advanceMinutes(30); // paused time must not count
    await resumeFocus(env.ctx);
    env.clock.advanceMinutes(5);
    // "Process death": a new context reads the persisted session.
    const relaunched = { ...env.ctx };
    await initialize(relaunched);
    expect((await getActiveFocus(relaunched))!.elapsedMs).toBe(15 * 60_000);
    const done = await finishFocus(relaunched);
    expect(done.status).toBe('finished');
    expect(done.elapsedMs).toBe(15 * 60_000);
    expect((await getQuestDetail(env.ctx, q!.id)).status).toBe('pending');
    expect((await getProgress(env.ctx))!.focusMinutes).toBe(15);
  });
});

describe('outcomes (A24)', () => {
  it('validates input, never compares across units, and updates on edit/delete', async () => {
    const env = await ready();
    expect(await runUseCase(() => createMetric(env.ctx, { label: '', unit: 'km', direction: 'higher', nonNegative: true, baseline: null }))).toMatchObject({ ok: false, error: 'invalid_input' });
    const id = await createMetric(env.ctx, { label: 'Run distance', unit: 'km', direction: 'higher', nonNegative: true, baseline: 3 });
    expect(await runUseCase(() => logObservation(env.ctx, id, { value: -2 }))).toMatchObject({ ok: false, error: 'invalid_input' });
    expect(await runUseCase(() => logObservation(env.ctx, id, { value: Number.NaN }))).toMatchObject({ ok: false });
    expect(await runUseCase(() => logObservation(env.ctx, id, { value: 2, localDate: addDays(MON, 1) }))).toMatchObject({ ok: false });
    const first = await logObservation(env.ctx, id, { value: 4 });
    expect(first.unlocked).toContain('first_outcome');
    let [m] = await listMetrics(env.ctx);
    expect(m!.comparison).toMatchObject({ unit: 'km', delta: 1, trend: 'improved', baseline: { source: 'baseline' } });
    await editMetric(env.ctx, id, { label: 'Run distance', unit: 'mi', direction: 'higher', nonNegative: true, baseline: null });
    env.clock.advanceMinutes(1);
    const o2 = await logObservation(env.ctx, id, { value: 3 });
    [m] = await listMetrics(env.ctx);
    expect(m!.observations.map((o) => o.unit)).toEqual(['km', 'mi']);
    expect(m!.comparison).toMatchObject({ unit: 'mi', delta: null, excludedOtherUnits: 1 });
    await editObservation(env.ctx, o2.id, { value: 5 });
    [m] = await listMetrics(env.ctx);
    expect(m!.comparison!.latest.value).toBe(5);
    await deleteObservation(env.ctx, o2.id);
    await deleteObservation(env.ctx, first.id);
    expect((await listMetrics(env.ctx))[0]!.comparison).toBeNull();
    const coll = (await getCollection(env.ctx))!;
    expect(coll.achievements.find((a) => a.id === 'first_outcome')!.status).toBe('revoked');
  });
});

describe('weekly review (A22)', () => {
  it('never changes the plan automatically; an accepted recommendation applies to future dates only', async () => {
    const env = await ready();
    // Four missed eligible days => adherence 0.
    env.clock.setLocal(addDays(MON, 4), 9);
    await refresh(env);
    const draft = await getReviewDraft(env.ctx, false);
    expect(draft.recommendation.kind).toBe('reduce');
    expect(draft.recommendation.to.dailyMinutes).toBe(15);
    await submitReview(env.ctx, { wantsMore: false, obstacles: ['time'], decision: 'declined' });
    const profile = (await getProfile(env.db))!;
    expect((await getPreferences(env.db, profile.id))!.daily_minutes).toBe(20);
    expect(await runUseCase(() => submitReview(env.ctx, { wantsMore: false, obstacles: [], decision: 'accepted' }))).toMatchObject({ ok: false, error: 'already_reviewed' });

    // Next week, still low: accept.
    env.clock.setLocal(addDays(MON, 8), 9);
    const before = await refresh(env);
    const todayIds = before.core.map((q) => q.id);
    const r = await submitReview(env.ctx, { wantsMore: false, obstacles: ['energy'], decision: 'accepted', priorityDimension: 'emotional' });
    expect(r.applied).toBe(true);
    const prefs = (await getPreferences(env.db, profile.id))!;
    expect(prefs.daily_minutes).toBe(15);
    expect(prefs.budget_cap_minutes).toBe(20);
    expect(JSON.parse(prefs.selected_dimensions_json)[0]).toBe('emotional');
    const after = (await getToday(env.ctx))!;
    expect(after.core.map((q) => q.id)).toEqual(todayIds); // today untouched
    const future = await env.db.all<{ original_budget: number; local_date: string }>('SELECT original_budget, local_date FROM campaign_days WHERE local_date > ?', [after.today]);
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((d) => d.original_budget === 15)).toBe(true);
    const reviews = await env.db.all<{ user_decision: string; recommendation_rule: string }>('SELECT user_decision, recommendation_rule FROM reviews ORDER BY week_start_local_date');
    expect(reviews.map((x) => x.user_decision)).toEqual(['declined', 'accepted']);
    expect(reviews[0]!.recommendation_rule).toMatch(/adherence<0.5/);
  });
});

describe('campaign completion (A26)', () => {
  it('can finish with an incomplete milestone; the archive reports actual outcomes', async () => {
    const env = await ready({ campaignTemplateId: 'exploration', dimensions: ['lifestyle'] });
    for (let i = 0; i < 7; i++) {
      env.clock.setLocal(addDays(MON, i), 9);
      await refresh(env);
      if (i % 2 === 0) await completeAllCore(env);
    }
    expect(await runUseCase(() => finishCampaign(env.ctx))).toMatchObject({ ok: false, error: 'campaign_not_elapsed' });
    env.clock.setLocal(addDays(MON, 7), 9);
    const t = await refresh(env);
    expect(t.campaign!.elapsed).toBe(true);
    expect(t.core).toHaveLength(0);
    const preview = await getFinishPreview(env.ctx);
    expect(preview.elapsed).toBe(true);
    const { archive, unlocked } = await finishCampaign(env.ctx);
    expect(archive.status).toBe('completed');
    expect(archive.milestonesOffered).toBeGreaterThanOrEqual(1);
    expect(archive.milestonesCompleted).toBe(0);
    expect(archive.coreFull).toBeGreaterThan(0);
    expect(archive.coreFull).toBeLessThan(archive.coreDue);
    expect(unlocked).toContain('first_campaign');
    expect((await getToday(env.ctx))!.campaign).toBeNull();
    await startCampaign(env.ctx, { templateId: 'reset', startToday: true, replace: false });
    expect((await getToday(env.ctx))!.campaign!.templateId).toBe('reset');
    expect((await getCollection(env.ctx))!.archives).toHaveLength(1);
  });
});

describe('export / import / reset / migration (A27–A30)', () => {
  async function busyEnv() {
    const env = await ready();
    for (let i = 0; i < 3; i++) {
      env.clock.setLocal(addDays(MON, i), 9);
      await refresh(env);
      await completeAllCore(env);
    }
    const [q] = (await getToday(env.ctx))!.core;
    await undoQuest(env.ctx, { questId: q!.id, operationId: op() });
    await startFocus(env.ctx, null);
    env.clock.advanceMinutes(12);
    await finishFocus(env.ctx);
    const m = await createMetric(env.ctx, { label: 'Pages', unit: 'pages', direction: 'higher', nonNegative: true, baseline: null });
    await logObservation(env.ctx, m, { value: 12 });
    return env;
  }

  async function tableDump(env: TestEnv) {
    const out: Record<string, unknown[]> = {};
    for (const t of USER_TABLES) out[t] = await env.db.all(`SELECT * FROM ${t} ORDER BY rowid`);
    return out;
  }

  it('A27: round-trips the full ledger, preferences, quest state and observations; no secrets or op logs', async () => {
    const src = await busyEnv();
    const json = await exportProfile(src.ctx, '0.1.0');
    expect(json).not.toMatch(/operations|api[_-]?key|secret|password/i);
    const parsed = JSON.parse(json);
    expect(parsed.format).toBe('become-export');
    const dst = await makeEnv({ date: addDays(MON, 2) });
    const r = await importProfile(dst.ctx, json, { replace: false, appVersion: '0.1.0' });
    expect(r.rows).toBeGreaterThan(20);
    expect(await tableDump(dst)).toEqual(await tableDump(src));
    expect((await getProgress(dst.ctx))!.xp).toEqual((await getProgress(src.ctx))!.xp);
  });

  it('A28: malformed, duplicate, oversized, unknown-version and tampered imports are rejected atomically', async () => {
    const src = await busyEnv();
    const good = JSON.parse(await exportProfile(src.ctx, '0.1.0'));
    const target = await busyEnv();
    const before = await tableDump(target);
    const backups: string[] = [];
    const attempt = (text: string) => runUseCase(() => importProfile(target.ctx, text, { replace: true, appVersion: '0.1.0', backup: async (j) => void backups.push(j) }));

    expect(await attempt('{not json')).toMatchObject({ ok: false, error: 'import_invalid' });
    expect(await attempt(JSON.stringify({ ...good, version: 99 }))).toMatchObject({ ok: false, error: 'import_version_unsupported' });
    expect(await attempt(' '.repeat(5 * 1024 * 1024 + 1))).toMatchObject({ ok: false, error: 'import_too_large' });
    const dup = structuredClone(good);
    dup.tables.quests.push(dup.tables.quests[0]);
    expect(await attempt(JSON.stringify(dup))).toMatchObject({ ok: false, error: 'import_invalid' });
    const tampered = structuredClone(good);
    tampered.tables.xp_events[0].delta = 9999;
    expect(await attempt(JSON.stringify(tampered))).toMatchObject({ ok: false, error: 'import_invalid' });
    const orphan = structuredClone(good);
    orphan.tables.observations[0].metric_id = 'missing';
    expect(await attempt(JSON.stringify(orphan))).toMatchObject({ ok: false, error: 'import_invalid' });
    const badColumn = structuredClone(good);
    badColumn.tables.profiles[0].evil = 'x';
    expect(await attempt(JSON.stringify(badColumn))).toMatchObject({ ok: false, error: 'import_invalid' });
    expect(await tableDump(target)).toEqual(before);
    expect(await runUseCase(() => importProfile(target.ctx, JSON.stringify(good), { replace: false, appVersion: '0.1.0' }))).toMatchObject({ ok: false, error: 'import_not_empty' });
    // A valid full replace requires and performs a pre-import backup.
    const ok = await attempt(JSON.stringify(good));
    expect(ok.ok).toBe(true);
    expect(backups.length).toBeGreaterThan(0);
    expect(JSON.parse(backups[backups.length - 1]!).format).toBe('become-export');
  });

  it('A29: upgrading from schema v1 retains data and repeated initialization is safe', async () => {
    const env = await makeEnv({ date: MON, migrateTo: 1 });
    expect((await env.db.first<{ user_version: number }>('PRAGMA user_version'))!.user_version).toBe(1);
    await createProfile(env.ctx, onboarding());
    const questsV1 = await count(env.db, 'quests');
    const r = await migrate(env.db);
    expect(r).toEqual({ from: 1, to: LATEST_SCHEMA_VERSION });
    expect(await count(env.db, 'quests')).toBe(questsV1);
    for (let i = 0; i < 3; i++) await initialize(env.ctx);
    expect(await count(env.db, 'quests')).toBe(questsV1);
    expect((await getToday(env.ctx))!.core.length).toBeGreaterThan(0);
  });

  it('A30: reset clears every user table and returns to first run', async () => {
    const env = await busyEnv();
    await resetProfile(env.ctx);
    expect(await isEmpty(env.ctx)).toBe(true);
    expect(await count(env.db, 'operations')).toBe(0);
    expect(await getToday(env.ctx)).toBeNull();
    await createProfile(env.ctx, onboarding());
    expect((await getToday(env.ctx))!.xp.xp).toBe(0);
  });
});

describe('demo isolation (A02)', () => {
  it.each([0, 1, 2, 3, 4, 5, 6])('seeds consistent showcase data whatever the weekday (offset %i)', async (offset) => {
    const demo = await makeEnv({ date: addDays(MON, offset), hour: 15 });
    await seedDemo(demo.ctx, 'fr', 'Europe/Paris');
    const metrics = await listMetrics(demo.ctx);
    expect(metrics[0]!.observations).toHaveLength(3);
    const earned = (await getCollection(demo.ctx))!.achievements.filter((a) => a.status === 'earned').map((a) => a.id);
    expect(earned).toEqual(expect.arrayContaining(['first_quest', 'quests_5', 'first_outcome', 'first_comeback', 'focus_60']));
    expect(await count(demo.db, 'reviews')).toBe(1);
  });

  it('seeds a labelled demo through the real engine in its own database', async () => {
    const demo = await makeEnv({ date: MON, hour: 15 });
    const real = await makeEnv({ date: MON, hour: 15 });
    await seedDemo(demo.ctx, 'en', 'Europe/Paris');
    const t = (await getToday(demo.ctx))!;
    expect(t.profile.isDemo).toBe(true);
    expect(t.xp.xp).toBeGreaterThan(0);
    const coll = (await getCollection(demo.ctx))!;
    expect(coll.achievements.filter((a) => a.status === 'earned').map((a) => a.id)).toEqual(expect.arrayContaining(['first_quest', 'quests_5', 'first_outcome', 'first_comeback']));
    expect(await isEmpty(real.ctx)).toBe(true);
    const metrics = await listMetrics(demo.ctx);
    expect(metrics).toHaveLength(1);
    expect(metrics[0]!.observations.length).toBeGreaterThanOrEqual(2);
  });
});

describe('performance with 90 days of history (A36, automated proxy)', () => {
  it('keeps Today/Progress queries fast with ~450 quests', async () => {
    const env = await makeEnv({ date: '2026-09-01' });
    await createProfile(env.ctx, onboarding({ campaignTemplateId: 'builder', intensity: 'ambitious', dailyMinutes: 60, dimensions: ['career', 'discipline'] }));
    for (let i = 0; i < 90; i++) {
      env.clock.setLocal(addDays('2026-09-01', i), 9);
      await refresh(env);
      if (i % 3 !== 2) await completeAllCore(env);
    }
    // The catalog's repetition limits yield ~3.8 quests/day; pad with copies (new occurrence) to reach the A36 volume.
    await env.db.run(
      `INSERT INTO quests (id, campaign_id, day_id, template_id, template_version, occurrence_index, requirement_key, title_json, criterion_json,
         original_criterion_json, dimension, effort, minutes, is_core, kind, status, adapted, rescheduled_from, sort_order, status_changed_at, created_at, updated_at)
       SELECT id || '-pad', campaign_id, day_id, template_id, template_version, occurrence_index + 1, requirement_key || '-pad', title_json, criterion_json,
         original_criterion_json, dimension, effort, minutes, 0, kind, 'skipped', adapted, NULL, sort_order + 10, status_changed_at, created_at, updated_at
       FROM quests WHERE is_core = 1 LIMIT 120`,
    );
    const quests = await count(env.db, 'quests');
    expect(quests).toBeGreaterThanOrEqual(450);
    const t0 = performance.now();
    await getToday(env.ctx);
    const t1 = performance.now();
    await getProgress(env.ctx);
    const t2 = performance.now();
    // Recorded for docs; generous bound for CI (sql.js/WASM is slower than native SQLite).
    console.log(`A36 sql.js: ${quests} quests, getToday ${(t1 - t0).toFixed(1)} ms, getProgress ${(t2 - t1).toFixed(1)} ms`);
    expect(t1 - t0).toBeLessThan(500);
    expect(t2 - t1).toBeLessThan(1000);
  }, 120_000);
});
