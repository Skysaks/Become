import { adherenceOver, type AdherenceWindow } from '@/domain/adherence';
import { addDays, startOfIsoWeek } from '@/domain/dates';
import { OBSTACLES, recommendWorkload, type Obstacle, type WorkloadRecommendation } from '@/domain/review';
import { DIMENSIONS, type Dimension, type LocalDate } from '@/domain/types';
import { daySummaries, getOpenCampaign, getPreferences, getProfile } from '@/data/repo';
import type { ReviewRow } from '@/data/rows';
import { AppError, nowIso, parseJson, todayIn, write, type AppContext } from './context';
import { updatePreferencesTx } from './profile';

export interface ReviewSummary {
  periodStart: LocalDate;
  periodEnd: LocalDate;
  weekStart: LocalDate;
  adherence: AdherenceWindow;
  completedFull: number;
  completedPartial: number;
  skipped: number;
  missed: number;
  restDays: number;
  pausedDays: number;
  xpNet: number;
  focusMinutes: number;
  /** Eligible days with at least one logged action / eligible days. */
  coverage: { daysWithRecords: number; eligibleDays: number };
  byDimension: Partial<Record<Dimension, number>>;
}

export interface ReviewDraft {
  summary: ReviewSummary;
  recommendation: WorkloadRecommendation;
  alreadyReviewed: boolean;
  selectedDimensions: Dimension[];
}

async function buildDraft(ctx: AppContext, wantsMore: boolean): Promise<ReviewDraft & { campaignId: string; profileId: string }> {
  return ctx.db.transaction(async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    const c = await getOpenCampaign(tx, p.id);
    if (!c) throw new AppError('no_campaign');
    const prefs = await getPreferences(tx, p.id);
    if (!prefs) throw new AppError('no_profile');
    const today = todayIn(ctx, c.timezone);
    const periodStart = addDays(today, -7);
    const periodEnd = addDays(today, -1);
    const days = await daySummaries(tx, c.id, periodStart, periodEnd);
    const adherence = adherenceOver(days, today, 7);
    const counts = await tx.first<{ full: number | null; partial: number | null; skipped: number | null; expired: number | null }>(
      `SELECT SUM(CASE WHEN q.status='completed' THEN 1 ELSE 0 END) AS full, SUM(CASE WHEN q.status='partial' THEN 1 ELSE 0 END) AS partial,
              SUM(CASE WHEN q.status='skipped' THEN 1 ELSE 0 END) AS skipped,
              SUM(CASE WHEN q.status IN ('pending','expired') AND q.is_core = 1 THEN 1 ELSE 0 END) AS expired
       FROM quests q JOIN campaign_days d ON d.id = q.day_id WHERE q.campaign_id = ? AND d.local_date BETWEEN ? AND ? AND d.kind = 'eligible'`,
      [c.id, periodStart, periodEnd],
    );
    const xp = await tx.all<{ dimension: Dimension; n: number }>(
      'SELECT dimension, SUM(delta) AS n FROM xp_events WHERE profile_id = ? AND original_local_date BETWEEN ? AND ? GROUP BY dimension',
      [p.id, periodStart, periodEnd],
    );
    const focus = await tx.first<{ ms: number | null }>(
      "SELECT SUM(accumulated_ms) AS ms FROM focus_sessions WHERE profile_id = ? AND status = 'finished' AND local_date BETWEEN ? AND ?",
      [p.id, periodStart, periodEnd],
    );
    const weekStart = startOfIsoWeek(today);
    const existing = await tx.first<{ id: string }>('SELECT id FROM reviews WHERE campaign_id = ? AND week_start_local_date = ?', [c.id, weekStart]);
    const eligible = days.filter((d) => d.kind === 'eligible');
    const summary: ReviewSummary = {
      periodStart,
      periodEnd,
      weekStart,
      adherence,
      completedFull: counts?.full ?? 0,
      completedPartial: counts?.partial ?? 0,
      skipped: counts?.skipped ?? 0,
      missed: counts?.expired ?? 0,
      restDays: days.filter((d) => d.kind === 'rest').length,
      pausedDays: days.filter((d) => d.kind === 'paused').length,
      xpNet: Math.max(0, xp.reduce((s, r) => s + r.n, 0)),
      focusMinutes: Math.floor((focus?.ms ?? 0) / 60000),
      coverage: { daysWithRecords: eligible.filter((d) => d.anyFull || d.anyPartial).length, eligibleDays: eligible.length },
      byDimension: Object.fromEntries(xp.map((r) => [r.dimension, Math.max(0, r.n)])),
    };
    return {
      campaignId: c.id,
      profileId: p.id,
      summary,
      recommendation: recommendWorkload({ adherence, dailyMinutes: prefs.daily_minutes, coreCount: prefs.core_count, budgetCapMinutes: prefs.budget_cap_minutes, wantsMore }),
      alreadyReviewed: !!existing,
      selectedDimensions: parseJson<Dimension[]>(prefs.selected_dimensions_json, []),
    };
  });
}

export async function getReviewDraft(ctx: AppContext, wantsMore: boolean): Promise<ReviewDraft> {
  const { campaignId: _c, profileId: _p, ...draft } = await buildDraft(ctx, wantsMore);
  return draft;
}

/**
 * Saves the weekly review. Recommendations are applied only when the user accepts, and only to
 * future dates (today and history are never rewritten). Decisions and the rule are recorded.
 */
export async function submitReview(
  ctx: AppContext,
  input: { wantsMore: boolean; obstacles: Obstacle[]; decision: 'accepted' | 'declined'; priorityDimension?: Dimension | null },
): Promise<{ applied: boolean; recommendation: WorkloadRecommendation }> {
  if (input.obstacles.some((o) => !OBSTACLES.includes(o))) throw new AppError('invalid_input');
  if (input.priorityDimension && !DIMENSIONS.includes(input.priorityDimension)) throw new AppError('invalid_input');
  const draft = await buildDraft(ctx, input.wantsMore);
  if (draft.alreadyReviewed) throw new AppError('already_reviewed');
  const rec = draft.recommendation;
  const actionable = rec.kind === 'reduce' || rec.kind === 'increase';
  return write(ctx, async (tx) => {
    const dup = await tx.first<{ id: string }>('SELECT id FROM reviews WHERE campaign_id = ? AND week_start_local_date = ?', [draft.campaignId, draft.summary.weekStart]);
    if (dup) throw new AppError('already_reviewed');
    const decision = actionable ? input.decision : 'none';
    await tx.run(
      `INSERT INTO reviews (id, campaign_id, week_start_local_date, period_start, period_end, summary_json, obstacles_json, recommendation_rule, recommendation_json, user_decision, priority_dimension, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ctx.ids.next(), draft.campaignId, draft.summary.weekStart, draft.summary.periodStart, draft.summary.periodEnd, JSON.stringify(draft.summary), JSON.stringify(input.obstacles), rec.rule, JSON.stringify(rec), decision, input.priorityDimension ?? null, nowIso(ctx)],
    );
    let applied = false;
    const patch: Parameters<typeof updatePreferencesTx>[2] = {};
    if (actionable && input.decision === 'accepted') {
      patch.dailyMinutes = rec.to.dailyMinutes;
      patch.coreCount = rec.to.coreCount;
      applied = true;
    }
    if (input.priorityDimension && draft.selectedDimensions.includes(input.priorityDimension) && draft.selectedDimensions[0] !== input.priorityDimension) {
      patch.dimensions = [input.priorityDimension, ...draft.selectedDimensions.filter((d) => d !== input.priorityDimension)];
    }
    if (Object.keys(patch).length > 0) {
      // Keep the user's declared budget cap when applying a recommendation.
      const prefs = await getPreferences(tx, draft.profileId);
      await updatePreferencesTx(tx, ctx, patch);
      if (prefs && patch.dailyMinutes !== undefined)
        await tx.run('UPDATE preferences SET budget_cap_minutes = ? WHERE profile_id = ?', [Math.max(prefs.budget_cap_minutes, patch.dailyMinutes), draft.profileId]);
    }
    return { applied, recommendation: rec };
  });
}

export async function listReviews(ctx: AppContext): Promise<ReviewRow[]> {
  const p = await getProfile(ctx.db);
  if (!p) return [];
  return ctx.db.all<ReviewRow>(
    'SELECT r.* FROM reviews r JOIN campaigns c ON c.id = r.campaign_id WHERE c.profile_id = ? ORDER BY r.week_start_local_date DESC',
    [p.id],
  );
}
