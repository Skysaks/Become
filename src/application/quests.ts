import { addDays } from '@/domain/dates';
import type { PlannedQuest } from '@/domain/planner';
import { checkLoggable, checkReschedule, checkUndo, isBackfill } from '@/domain/quests';
import type { LocalizedText, Quality } from '@/domain/types';
import { applyDailyCap, levelForXp, requestedAward, XP_RULE_VERSION, DAILY_POSITIVE_XP_CAP } from '@/domain/xp';
import type { SqlExecutor } from '@/data/db';
import { activeCompletion, getCampaign, getDay, getProfile, getQuestWithDate, lifetimeXpOf, netXpForDay } from '@/data/repo';
import type { OperationRow, QuestWithDateRow } from '@/data/rows';
import { syncAchievements } from './achievements';
import { AppError, hashPayload, nowIso, offsetNow, parseJson, todayIn, write, type AppContext } from './context';
import { insertQuest, loadPlanningEnv, materializeDay } from './planning';

export interface CompletionResult {
  questId: string;
  completionId: string;
  quality: Quality;
  requested: number;
  awarded: number;
  capped: boolean;
  remainingCapForDay: number;
  originalLocalDate: string;
  backfilled: boolean;
  lifetimeXp: number;
  levelBefore: number;
  levelAfter: number;
  unlocked: string[];
  revoked: string[];
}

export interface UndoResult {
  questId: string;
  reversed: number;
  lifetimeXp: number;
  levelBefore: number;
  levelAfter: number;
  revoked: string[];
  reinstated: string[];
}

/** Idempotency: same operation id + same payload => prior result; same id + different payload => conflict. */
async function checkOperation<T>(tx: SqlExecutor, opId: string, kind: string, payload: unknown): Promise<{ replay: T } | { hash: string }> {
  if (!opId || opId.length > 100) throw new AppError('invalid_input', 'Missing operation id.');
  const hash = hashPayload({ kind, payload });
  const prior = await tx.first<OperationRow>('SELECT * FROM operations WHERE id = ?', [opId]);
  if (prior) {
    if (prior.payload_hash !== hash || prior.kind !== kind) throw new AppError('operation_conflict', 'This operation id was already used for a different action.');
    return { replay: JSON.parse(prior.result_json) as T };
  }
  return { hash };
}

async function recordOperation(tx: SqlExecutor, ctx: AppContext, opId: string, profileId: string, kind: string, hash: string, result: unknown) {
  await tx.run('INSERT INTO operations (id, profile_id, kind, payload_hash, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    opId, profileId, kind, hash, JSON.stringify(result), nowIso(ctx),
  ]);
}

async function loadQuestContext(tx: SqlExecutor, ctx: AppContext, questId: string) {
  const profile = await getProfile(tx);
  if (!profile) throw new AppError('no_profile');
  const quest = await getQuestWithDate(tx, questId);
  if (!quest) throw new AppError('not_found', 'Quest not found.');
  const campaign = await getCampaign(tx, quest.campaign_id);
  if (!campaign || campaign.profile_id !== profile.id) throw new AppError('not_found');
  return { profile, quest, campaign, today: todayIn(ctx, campaign.timezone) };
}

function ruleError(code: string | null): void {
  if (code) throw new AppError(code as never);
}

/**
 * Completion transaction: operation check -> state validation -> active completion check ->
 * original-day cap -> append ledger + completion -> quest update -> achievements -> commit.
 */
export async function completeQuest(
  ctx: AppContext,
  input: { questId: string; quality: Quality; operationId: string; note?: string | null },
): Promise<CompletionResult> {
  const note = input.note?.trim() || null;
  if (note && note.length > 500) throw new AppError('invalid_input', 'Notes are limited to 500 characters.');
  if (input.quality !== 'full' && input.quality !== 'partial') throw new AppError('invalid_input');
  return write(ctx, async (tx) => {
    const op = await checkOperation<CompletionResult>(tx, input.operationId, 'complete', { questId: input.questId, quality: input.quality });
    if ('replay' in op) return op.replay;
    const { profile, quest, campaign, today } = await loadQuestContext(tx, ctx, input.questId);
    if (campaign.status === 'completed' || campaign.status === 'abandoned') throw new AppError('campaign_not_active');
    if (quest.day_kind === 'paused') throw new AppError('day_paused');
    if (quest.status === 'completed' || quest.status === 'partial') throw new AppError('already_completed');
    ruleError(checkLoggable(quest.status, quest.local_date, today));
    if (await activeCompletion(tx, quest.id)) throw new AppError('already_completed');

    const xpBefore = await lifetimeXpOf(tx, profile.id);
    const requested = requestedAward(quest.effort, input.quality);
    const cap = applyDailyCap(requested, await netXpForDay(tx, profile.id, quest.local_date));
    const now = nowIso(ctx);
    const completionId = ctx.ids.next();
    const backfilled = isBackfill(quest.local_date, today);
    await tx.run(
      `INSERT INTO completions (id, quest_id, operation_id, quality, amount, requested_amount, evidence_kind, note, completed_at, recorded_at,
         original_local_date, backfilled, xp_rule_version) VALUES (?, ?, ?, ?, ?, ?, 'self_reported', ?, ?, ?, ?, ?, ?)`,
      [completionId, quest.id, input.operationId, input.quality, cap.awarded, cap.requested, note, now, now, quest.local_date, backfilled ? 1 : 0, XP_RULE_VERSION],
    );
    await tx.run(
      `INSERT INTO xp_events (id, profile_id, quest_id, completion_id, operation_id, original_local_date, dimension, delta, reason, rule_version, tz_offset_minutes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completion', ?, ?, ?)`,
      [ctx.ids.next(), profile.id, quest.id, completionId, `${input.operationId}:xp`, quest.local_date, quest.dimension, cap.awarded, XP_RULE_VERSION, offsetNow(ctx, campaign.timezone), now],
    );
    const updated = await tx.run(
      "UPDATE quests SET status = ?, status_changed_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
      [input.quality === 'full' ? 'completed' : 'partial', now, now, quest.id],
    );
    if (updated.changes !== 1) throw new AppError('illegal_transition');
    const changes = await syncAchievements(tx, ctx, profile.id);
    const xpAfter = await lifetimeXpOf(tx, profile.id);
    const result: CompletionResult = {
      questId: quest.id,
      completionId,
      quality: input.quality,
      requested: cap.requested,
      awarded: cap.awarded,
      capped: cap.capped,
      remainingCapForDay: cap.remainingAfter,
      originalLocalDate: quest.local_date,
      backfilled,
      lifetimeXp: xpAfter,
      levelBefore: levelForXp(xpBefore),
      levelAfter: levelForXp(xpAfter),
      unlocked: changes.filter((c) => c.kind !== 'revoke').map((c) => c.id),
      revoked: changes.filter((c) => c.kind === 'revoke').map((c) => c.id),
    };
    await recordOperation(tx, ctx, input.operationId, profile.id, 'complete', op.hash, result);
    return result;
  });
}

/** Undo appends a compensating XP event; the ledger is never edited. Skips are undone without XP. */
export async function undoQuest(ctx: AppContext, input: { questId: string; operationId: string }): Promise<UndoResult> {
  return write(ctx, async (tx) => {
    const op = await checkOperation<UndoResult>(tx, input.operationId, 'undo', { questId: input.questId });
    if ('replay' in op) return op.replay;
    const { profile, quest, campaign, today } = await loadQuestContext(tx, ctx, input.questId);
    if (campaign.status === 'completed' || campaign.status === 'abandoned') throw new AppError('campaign_not_active');
    ruleError(checkUndo(quest.status, quest.local_date, today));
    const xpBefore = await lifetimeXpOf(tx, profile.id);
    const now = nowIso(ctx);
    let reversed = 0;
    if (quest.status !== 'skipped') {
      const completion = await activeCompletion(tx, quest.id);
      if (!completion) throw new AppError('illegal_transition');
      const positive = await tx.first<{ id: string; delta: number; dimension: string; original_local_date: string }>(
        "SELECT id, delta, dimension, original_local_date FROM xp_events WHERE completion_id = ? AND reason = 'completion'",
        [completion.id],
      );
      if (!positive) throw new AppError('illegal_transition', 'Ledger event missing for completion.');
      reversed = positive.delta;
      await tx.run(
        `INSERT INTO xp_events (id, profile_id, quest_id, completion_id, operation_id, original_local_date, dimension, delta, reason, rule_version, tz_offset_minutes, created_at, reverses_event_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reversal', ?, ?, ?, ?)`,
        [ctx.ids.next(), profile.id, quest.id, completion.id, `${input.operationId}:xp`, positive.original_local_date, positive.dimension, -positive.delta, XP_RULE_VERSION, offsetNow(ctx, campaign.timezone), now, positive.id],
      );
      await tx.run('UPDATE completions SET reversed_at = ?, reversal_operation_id = ? WHERE id = ?', [now, input.operationId, completion.id]);
    }
    await tx.run("UPDATE quests SET status = 'pending', status_changed_at = ?, updated_at = ? WHERE id = ?", [now, now, quest.id]);
    const changes = await syncAchievements(tx, ctx, profile.id);
    const xpAfter = await lifetimeXpOf(tx, profile.id);
    const result: UndoResult = {
      questId: quest.id,
      reversed,
      lifetimeXp: xpAfter,
      levelBefore: levelForXp(xpBefore),
      levelAfter: levelForXp(xpAfter),
      revoked: changes.filter((c) => c.kind === 'revoke').map((c) => c.id),
      reinstated: changes.filter((c) => c.kind === 'reinstate').map((c) => c.id),
    };
    await recordOperation(tx, ctx, input.operationId, profile.id, 'undo', op.hash, result);
    return result;
  });
}

export async function skipQuest(ctx: AppContext, input: { questId: string; operationId: string }): Promise<{ questId: string }> {
  return write(ctx, async (tx) => {
    const op = await checkOperation<{ questId: string }>(tx, input.operationId, 'skip', { questId: input.questId });
    if ('replay' in op) return op.replay;
    const { profile, quest, today } = await loadQuestContext(tx, ctx, input.questId);
    if (quest.day_kind === 'paused') throw new AppError('day_paused');
    ruleError(checkLoggable(quest.status, quest.local_date, today));
    const now = nowIso(ctx);
    await tx.run("UPDATE quests SET status = 'skipped', status_changed_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'", [now, now, quest.id]);
    const result = { questId: quest.id };
    await recordOperation(tx, ctx, input.operationId, profile.id, 'skip', op.hash, result);
    return result;
  });
}

/** Switch between the full and the minimal version before completion. The original target is retained. */
export async function setAlternative(ctx: AppContext, input: { questId: string; useAlternative: boolean }): Promise<void> {
  await write(ctx, async (tx) => {
    const { quest } = await loadQuestContext(tx, ctx, input.questId);
    if (quest.status !== 'pending') throw new AppError('illegal_transition');
    const template = ctx.catalog.quests.get(quest.template_id);
    if (!template) throw new AppError('not_found', 'Template no longer in catalog.');
    const now = nowIso(ctx);
    if (input.useAlternative && quest.adapted === 0) {
      await tx.run(
        'UPDATE quests SET adapted = 1, original_criterion_json = criterion_json, criterion_json = ?, minutes = ?, effort = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(template.alternative.criterion), template.alternative.minutes, template.alternative.effort, now, quest.id],
      );
    } else if (!input.useAlternative && quest.adapted === 1 && quest.original_criterion_json) {
      await tx.run(
        'UPDATE quests SET adapted = 0, criterion_json = original_criterion_json, original_criterion_json = NULL, minutes = ?, effort = ?, updated_at = ? WHERE id = ?',
        [template.minutes, template.effort, now, quest.id],
      );
    }
  });
}

/** Alpha: only future pending quests move, to another future eligible date within 7 days. Requirement count is conserved. */
export async function rescheduleFutureQuest(ctx: AppContext, input: { questId: string; targetDate: string }): Promise<{ newQuestId: string }> {
  return write(ctx, async (tx) => {
    const { quest, campaign, today } = await loadQuestContext(tx, ctx, input.questId);
    ruleError(checkReschedule(quest.status, quest.local_date, input.targetDate, today));
    const env = await loadPlanningEnv(tx, ctx);
    if (!env || env.campaign.id !== campaign.id) throw new AppError('campaign_not_active');
    let target = await getDay(tx, campaign.id, input.targetDate);
    if (!target) target = await materializeDay(tx, ctx, env, input.targetDate);
    if (target.kind !== 'eligible') throw new AppError('target_not_eligible');
    const occ = await tx.first<{ m: number | null }>('SELECT MAX(occurrence_index) AS m FROM quests WHERE campaign_id = ? AND template_id = ? AND day_id = ?', [campaign.id, quest.template_id, target.id]);
    const planned: PlannedQuest = toPlannedFromRow(quest);
    const newQuestId = await insertQuest(tx, ctx, {
      campaignId: campaign.id,
      dayId: target.id,
      date: target.local_date,
      quest: planned,
      sortOrder: 50,
      occurrenceIndex: (occ?.m ?? -1) + 1,
      rescheduledFrom: quest.id,
      requirementKey: quest.requirement_key,
    });
    const now = nowIso(ctx);
    await tx.run("UPDATE quests SET status = 'rescheduled', status_changed_at = ?, updated_at = ? WHERE id = ?", [now, now, quest.id]);
    return { newQuestId };
  });
}

function toPlannedFromRow(q: QuestWithDateRow): PlannedQuest {
  return {
    templateId: q.template_id,
    templateVersion: q.template_version,
    title: parseJson<LocalizedText>(q.title_json, { en: '', fr: '' }),
    criterion: parseJson<LocalizedText>(q.criterion_json, { en: '', fr: '' }),
    originalCriterion: q.original_criterion_json ? parseJson<LocalizedText>(q.original_criterion_json, { en: '', fr: '' }) : null,
    dimension: q.dimension,
    effort: q.effort,
    minutes: q.minutes,
    isCore: q.is_core === 1,
    adapted: q.adapted === 1,
    kind: q.kind,
    score: 0,
  };
}

export interface QuestDetail {
  id: string;
  templateId: string;
  title: LocalizedText;
  criterion: LocalizedText;
  originalCriterion: LocalizedText | null;
  alternative: { minutes: number; criterion: LocalizedText } | null;
  safetyNote: LocalizedText | null;
  dimension: QuestWithDateRow['dimension'];
  effort: QuestWithDateRow['effort'];
  minutes: number;
  isCore: boolean;
  kind: 'regular' | 'milestone';
  status: QuestWithDateRow['status'];
  adapted: boolean;
  localDate: string;
  today: string;
  dayKind: string;
  evidenceKind: string;
  potentialXp: { full: number; partial: number };
  remainingCapForDay: number;
  completion: { quality: Quality; amount: number; requested: number; backfilled: boolean; completedAt: string; note: string | null } | null;
  canLog: boolean;
  logBlockedReason: string | null;
  canUndo: boolean;
  canReschedule: boolean;
  rescheduleTargets: string[];
  rescheduledFrom: string | null;
}

export async function getQuestDetail(ctx: AppContext, questId: string): Promise<QuestDetail> {
  return ctx.db.transaction(async (tx) => {
    const { profile, quest, today } = await loadQuestContext(tx, ctx, questId);
    const template = ctx.catalog.quests.get(quest.template_id) ?? null;
    const completion = await activeCompletion(tx, quest.id);
    const net = await netXpForDay(tx, profile.id, quest.local_date);
    const logErr = quest.day_kind === 'paused' ? 'day_paused' : checkLoggable(quest.status, quest.local_date, today);
    const targets: string[] = [];
    if (!checkReschedule(quest.status, quest.local_date, addDays(today, 1), today) || !checkReschedule(quest.status, quest.local_date, addDays(today, 2), today)) {
      for (let i = 1; i <= 7; i++) {
        const d = addDays(today, i);
        if (!checkReschedule(quest.status, quest.local_date, d, today)) targets.push(d);
      }
    }
    return {
      id: quest.id,
      templateId: quest.template_id,
      title: parseJson<LocalizedText>(quest.title_json, { en: '', fr: '' }),
      criterion: parseJson<LocalizedText>(quest.criterion_json, { en: '', fr: '' }),
      originalCriterion: quest.original_criterion_json ? parseJson<LocalizedText>(quest.original_criterion_json, { en: '', fr: '' }) : null,
      alternative: template && quest.adapted === 0 ? { minutes: template.alternative.minutes, criterion: template.alternative.criterion } : null,
      safetyNote: template?.safety_note ?? null,
      dimension: quest.dimension,
      effort: quest.effort,
      minutes: quest.minutes,
      isCore: quest.is_core === 1,
      kind: quest.kind,
      status: quest.status,
      adapted: quest.adapted === 1,
      localDate: quest.local_date,
      today,
      dayKind: quest.day_kind,
      evidenceKind: template?.evidence_kind ?? 'self_reported',
      potentialXp: { full: requestedAward(quest.effort, 'full'), partial: requestedAward(quest.effort, 'partial') },
      remainingCapForDay: Math.max(0, DAILY_POSITIVE_XP_CAP - Math.max(0, net)),
      completion: completion
        ? { quality: completion.quality, amount: completion.amount, requested: completion.requested_amount, backfilled: completion.backfilled === 1, completedAt: completion.completed_at, note: completion.note }
        : null,
      canLog: logErr === null,
      logBlockedReason: logErr,
      canUndo: checkUndo(quest.status, quest.local_date, today) === null,
      canReschedule: targets.length > 0,
      rescheduleTargets: targets,
      rescheduledFrom: quest.rescheduled_from,
    };
  });
}
