import type { CampaignTemplate } from '@/domain/catalog';
import { phaseForDay } from '@/domain/catalog';
import { addDays, compareLocalDate, dateRange } from '@/domain/dates';
import { planDay, type PlannedQuest, type PlannerHistory, type PlannerPreferences } from '@/domain/planner';
import { BACKFILL_WINDOW_DAYS } from '@/domain/quests';
import { campaignDayFor, dayKindFor, type PauseInterval } from '@/domain/schedule';
import type { Dimension, LocalDate } from '@/domain/types';
import type { SqlExecutor } from '@/data/db';
import { getOpenCampaign, getPauses, getPreferences, getProfile, listDays } from '@/data/repo';
import type { CampaignRow, DayRow, PreferencesRow, ProfileRow } from '@/data/rows';
import { AppError, nowIso, parseJson, todayIn, type AppContext } from './context';

/** Future days materialized ahead of today so they can be previewed and rescheduled. */
export const LOOKAHEAD_DAYS = 2;
/** On restore/long absence, never generate more than this many historical days. */
export const MAX_HISTORY_GENERATION_DAYS = 90;

export interface PlanningEnv {
  profile: ProfileRow;
  prefs: PreferencesRow;
  campaign: CampaignRow;
  template: CampaignTemplate;
  pauses: PauseInterval[];
  today: LocalDate;
  plannerPrefs: PlannerPreferences;
  weekdays: number[];
}

export function plannerPrefsOf(prefs: PreferencesRow): PlannerPreferences {
  return {
    dailyMinutes: prefs.daily_minutes,
    coreCount: prefs.core_count,
    selectedDimensions: parseJson<Dimension[]>(prefs.selected_dimensions_json, []),
    exclusions: parseJson<string[]>(prefs.exclusions_json, []),
  };
}

export async function loadPlanningEnv(tx: SqlExecutor, ctx: AppContext): Promise<PlanningEnv | null> {
  const profile = await getProfile(tx);
  if (!profile) return null;
  const prefs = await getPreferences(tx, profile.id);
  if (!prefs) return null;
  const campaign = await getOpenCampaign(tx, profile.id);
  if (!campaign) return null;
  const template = ctx.catalog.campaigns.get(campaign.template_id);
  if (!template) throw new AppError('unknown_campaign_template', `Campaign template ${campaign.template_id} is not in the catalog.`);
  return {
    profile,
    prefs,
    campaign,
    template,
    pauses: await getPauses(tx, campaign.id),
    today: todayIn(ctx, campaign.timezone),
    plannerPrefs: plannerPrefsOf(prefs),
    weekdays: parseJson<number[]>(prefs.weekdays_json, [0, 1, 2, 3, 4, 5, 6]),
  };
}

async function historyFor(tx: SqlExecutor, campaignId: string, date: LocalDate, selected: readonly Dimension[]): Promise<PlannerHistory> {
  const rows = await tx.all<{ template_id: string; local_date: string; status: string }>(
    `SELECT q.template_id, d.local_date, q.status FROM quests q JOIN campaign_days d ON d.id = q.day_id
     WHERE q.campaign_id = ? AND d.local_date BETWEEN ? AND ? AND q.status != 'rescheduled'`,
    [campaignId, addDays(date, -14), addDays(date, -1)],
  );
  const sixAgo = addDays(date, -6);
  const yesterday = addDays(date, -1);
  const plannedLast6Days: Record<string, number> = {};
  const skipsLast14Days: Record<string, number> = {};
  const yesterdayTemplates: string[] = [];
  for (const r of rows) {
    if (r.local_date >= sixAgo) plannedLast6Days[r.template_id] = (plannedLast6Days[r.template_id] ?? 0) + 1;
    if (r.local_date === yesterday) yesterdayTemplates.push(r.template_id);
    if (r.status === 'skipped') skipsLast14Days[r.template_id] = (skipsLast14Days[r.template_id] ?? 0) + 1;
  }
  const eligible = await tx.all<{ id: string }>(
    `SELECT id FROM campaign_days WHERE campaign_id = ? AND kind = 'eligible' AND local_date < ? ORDER BY local_date DESC LIMIT 7`,
    [campaignId, date],
  );
  let neglectedDimensions: Dimension[] = [];
  if (eligible.length > 0) {
    const ids = eligible.map((e) => e.id);
    const done = await tx.all<{ dimension: Dimension }>(
      `SELECT DISTINCT dimension FROM quests WHERE status = 'completed' AND day_id IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    const doneSet = new Set(done.map((d) => d.dimension));
    neglectedDimensions = selected.filter((d) => !doneSet.has(d));
  }
  return { plannedLast6Days, skipsLast14Days, yesterdayTemplates, neglectedDimensions };
}

export async function insertQuest(
  tx: SqlExecutor,
  ctx: AppContext,
  args: { campaignId: string; dayId: string; date: LocalDate; quest: PlannedQuest; sortOrder: number; occurrenceIndex?: number; rescheduledFrom?: string | null; requirementKey?: string },
): Promise<string> {
  const id = ctx.ids.next();
  const now = nowIso(ctx);
  const q = args.quest;
  const occ = args.occurrenceIndex ?? 0;
  await tx.run(
    `INSERT INTO quests (id, campaign_id, day_id, template_id, template_version, occurrence_index, requirement_key, title_json,
      criterion_json, original_criterion_json, dimension, effort, minutes, is_core, kind, status, adapted, rescheduled_from,
      sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
    [
      id, args.campaignId, args.dayId, q.templateId, q.templateVersion, occ,
      args.requirementKey ?? `${args.date}:${q.templateId}:${occ}`,
      JSON.stringify(q.title), JSON.stringify(q.criterion), q.originalCriterion ? JSON.stringify(q.originalCriterion) : null,
      q.dimension, q.effort, q.minutes, q.isCore ? 1 : 0, q.kind, q.adapted ? 1 : 0, args.rescheduledFrom ?? null,
      args.sortOrder, now, now,
    ],
  );
  return id;
}

/** Creates one campaign day and its planned quests. Past days get core quests only (no retroactive optionals). */
export async function materializeDay(tx: SqlExecutor, ctx: AppContext, env: PlanningEnv, date: LocalDate): Promise<DayRow> {
  const kind = dayKindFor(date, env.weekdays, env.pauses);
  const campaignDay = Math.max(1, campaignDayFor(env.campaign.start_local_date, date, env.pauses));
  const phase = phaseForDay(env.template, campaignDay);
  const isPast = compareLocalDate(date, env.today) < 0;
  const plan =
    kind === 'eligible'
      ? planDay({
          campaign: env.template,
          catalog: ctx.catalog,
          campaignDay,
          localDate: date,
          prefs: env.plannerPrefs,
          history: await historyFor(tx, env.campaign.id, date, env.plannerPrefs.selectedDimensions),
          seed: env.campaign.id,
        })
      : null;
  const day: DayRow = {
    id: ctx.ids.next(),
    campaign_id: env.campaign.id,
    local_date: date,
    campaign_day: campaignDay,
    kind,
    phase_id: phase.id,
    original_budget: env.prefs.daily_minutes,
    original_required_count: plan?.core.length ?? 0,
    planned_at: nowIso(ctx),
  };
  await tx.run(
    `INSERT INTO campaign_days (id, campaign_id, local_date, campaign_day, kind, phase_id, original_budget, original_required_count, planned_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [day.id, day.campaign_id, day.local_date, day.campaign_day, day.kind, day.phase_id, day.original_budget, day.original_required_count, day.planned_at],
  );
  if (plan) {
    const quests = isPast ? plan.core : [...plan.core, ...plan.optional];
    let order = 0;
    for (const q of quests) await insertQuest(tx, ctx, { campaignId: env.campaign.id, dayId: day.id, date, quest: q, sortOrder: order++ });
  }
  return day;
}

/**
 * Idempotent plan generation for today (+ lookahead). Generates missing dates transactionally,
 * never duplicates (unique campaign/date), caps historical generation, expires stale pending quests.
 */
export async function ensurePlanTx(tx: SqlExecutor, ctx: AppContext): Promise<{ created: number; today: LocalDate } | null> {
  const env = await loadPlanningEnv(tx, ctx);
  if (!env) return null;
  const { campaign, today } = env;
  const start = campaign.start_local_date;
  let from = compareLocalDate(start, addDays(today, -MAX_HISTORY_GENERATION_DAYS)) > 0 ? start : addDays(today, -MAX_HISTORY_GENERATION_DAYS);
  const to = addDays(today, LOOKAHEAD_DAYS);
  let created = 0;
  if (compareLocalDate(from, to) <= 0) {
    const existing = new Set((await listDays(tx, campaign.id, from, to)).map((d) => d.local_date));
    for (const date of dateRange(from, to)) {
      if (existing.has(date)) continue;
      if (compareLocalDate(date, start) < 0) continue;
      if (campaignDayFor(start, date, env.pauses) > campaign.duration_days) break;
      await materializeDay(tx, ctx, env, date);
      created++;
    }
  }
  from = addDays(today, -BACKFILL_WINDOW_DAYS);
  const now = nowIso(ctx);
  await tx.run(
    `UPDATE quests SET status = 'expired', status_changed_at = ?, updated_at = ?
     WHERE campaign_id = ? AND status = 'pending'
       AND day_id IN (SELECT id FROM campaign_days WHERE campaign_id = ? AND local_date < ?)`,
    [now, now, campaign.id, campaign.id, from],
  );
  return { created, today };
}

/**
 * Removes future (after today) materialized days that have no user activity, so they are re-planned
 * with current preferences. Today and the past are never rewritten.
 */
export async function dropUntouchedFutureDays(tx: SqlExecutor, campaignId: string, today: LocalDate): Promise<number> {
  const r = await tx.run(
    `DELETE FROM campaign_days WHERE campaign_id = ? AND local_date > ?
       AND NOT EXISTS (SELECT 1 FROM quests q WHERE q.day_id = campaign_days.id AND (q.status != 'pending' OR q.rescheduled_from IS NOT NULL))`,
    [campaignId, today],
  );
  return r.changes;
}
