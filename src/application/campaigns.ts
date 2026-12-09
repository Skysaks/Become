import { adherenceOver } from '@/domain/adherence';
import { addDays, compareLocalDate, diffDays, isValidTimeZone } from '@/domain/dates';
import { campaignElapsed, campaignDayFor, dayKindFor, projectedEndDate } from '@/domain/schedule';
import type { Dimension, LocalDate } from '@/domain/types';
import type { SqlExecutor } from '@/data/db';
import { daySummaries, getCampaign, getDay, getOpenCampaign, getPauses, getProfile, lifetimeXpOf } from '@/data/repo';
import { syncAchievements } from './achievements';
import { AppError, nowIso, parseJson, todayIn, write, type AppContext } from './context';
import { dropUntouchedFutureDays, ensurePlanTx, loadPlanningEnv, LOOKAHEAD_DAYS, materializeDay } from './planning';

export async function startCampaignTx(
  tx: SqlExecutor,
  ctx: AppContext,
  args: { profileId: string; timezone: string; templateId: string; startToday: boolean; replace: boolean; goalLabel?: string | null },
): Promise<string> {
  const template = ctx.catalog.campaigns.get(args.templateId);
  if (!template) throw new AppError('unknown_campaign_template');
  const open = await getOpenCampaign(tx, args.profileId);
  if (open) {
    if (!args.replace) throw new AppError('campaign_already_active');
    await closeCampaignTx(tx, ctx, open.id, 'abandoned');
  }
  const today = todayIn(ctx, args.timezone);
  const id = ctx.ids.next();
  await tx.run(
    `INSERT INTO campaigns (id, profile_id, template_id, template_version, goal_label, start_local_date, duration_days, timezone, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    [id, args.profileId, template.id, template.version, args.goalLabel?.trim() || null, args.startToday ? today : addDays(today, 1), template.duration_days, args.timezone, nowIso(ctx)],
  );
  await ensurePlanTx(tx, ctx);
  return id;
}

export async function startCampaign(ctx: AppContext, args: { templateId: string; startToday: boolean; replace: boolean; goalLabel?: string | null }): Promise<string> {
  return write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    return startCampaignTx(tx, ctx, { profileId: p.id, timezone: p.timezone, ...args });
  });
}

async function openCampaignOrThrow(tx: SqlExecutor) {
  const p = await getProfile(tx);
  if (!p) throw new AppError('no_profile');
  const c = await getOpenCampaign(tx, p.id);
  if (!c) throw new AppError('no_campaign');
  return { profile: p, campaign: c };
}

/** Pause from today. Paused days are excluded from adherence and extend the campaign. */
export async function pauseCampaign(ctx: AppContext): Promise<void> {
  await write(ctx, async (tx) => {
    const { campaign } = await openCampaignOrThrow(tx);
    if (campaign.status !== 'active') throw new AppError('campaign_not_active');
    const today = todayIn(ctx, campaign.timezone);
    await tx.run('INSERT INTO campaign_pauses (id, campaign_id, start_local_date, end_local_date, created_at) VALUES (?, ?, ?, NULL, ?)', [ctx.ids.next(), campaign.id, today, nowIso(ctx)]);
    await tx.run("UPDATE campaigns SET status = 'paused' WHERE id = ?", [campaign.id]);
    await tx.run(
      `DELETE FROM quests WHERE campaign_id = ? AND status = 'pending'
         AND day_id IN (SELECT id FROM campaign_days WHERE campaign_id = ? AND local_date >= ?)`,
      [campaign.id, campaign.id, today],
    );
    await tx.run("UPDATE campaign_days SET kind = 'paused', original_required_count = 0 WHERE campaign_id = ? AND local_date >= ?", [campaign.id, today]);
  });
}

export async function resumeCampaign(ctx: AppContext): Promise<void> {
  await write(ctx, async (tx) => {
    const { campaign } = await openCampaignOrThrow(tx);
    if (campaign.status !== 'paused') throw new AppError('campaign_not_paused');
    const today = todayIn(ctx, campaign.timezone);
    await tx.run('UPDATE campaign_pauses SET end_local_date = ? WHERE campaign_id = ? AND end_local_date IS NULL', [today, campaign.id]);
    // A same-day pause/resume leaves a zero-length interval: drop it.
    await tx.run('DELETE FROM campaign_pauses WHERE campaign_id = ? AND end_local_date IS NOT NULL AND end_local_date <= start_local_date', [campaign.id]);
    await tx.run("UPDATE campaigns SET status = 'active' WHERE id = ?", [campaign.id]);
    // Days from today that were materialized as paused are re-planned; a day with logged activity keeps its quests.
    await tx.run(
      `DELETE FROM campaign_days WHERE campaign_id = ? AND local_date >= ? AND kind = 'paused'
         AND NOT EXISTS (SELECT 1 FROM quests q WHERE q.day_id = campaign_days.id)`,
      [campaign.id, today],
    );
    const env = await loadPlanningEnv(tx, ctx);
    if (env) {
      await tx.run(
        `UPDATE campaign_days SET kind = ? WHERE campaign_id = ? AND local_date = ? AND kind = 'paused'`,
        [dayKindFor(today, env.weekdays, env.pauses), campaign.id, today],
      );
    }
    await ensurePlanTx(tx, ctx);
  });
}

/** Mark today or a near-future eligible day as planned rest (excluded from adherence). */
export async function setRestDay(ctx: AppContext, date: LocalDate, rest: boolean): Promise<void> {
  await write(ctx, async (tx) => {
    const { campaign } = await openCampaignOrThrow(tx);
    const env = await loadPlanningEnv(tx, ctx);
    if (!env) throw new AppError('no_campaign');
    const ahead = diffDays(env.today, date);
    if (ahead < 0 || ahead > 7) throw new AppError('invalid_input', 'Rest days can be set for today or the next 7 days.');
    let day = await getDay(tx, campaign.id, date);
    if (!day) day = await materializeDay(tx, ctx, env, date);
    if (day.kind === 'paused') throw new AppError('day_paused');
    const activity = await tx.first<{ n: number }>(
      "SELECT COUNT(*) AS n FROM quests WHERE day_id = ? AND (status != 'pending' OR rescheduled_from IS NOT NULL)",
      [day.id],
    );
    if ((activity?.n ?? 0) > 0) throw new AppError('day_has_activity');
    if (rest) {
      await tx.run('DELETE FROM quests WHERE day_id = ?', [day.id]);
      await tx.run("UPDATE campaign_days SET kind = 'rest', original_required_count = 0 WHERE id = ?", [day.id]);
    } else {
      await tx.run('DELETE FROM campaign_days WHERE id = ?', [day.id]);
      await materializeDay(tx, ctx, env, date);
    }
  });
}

export interface CampaignArchive {
  templateId: string;
  startDate: LocalDate;
  endDate: LocalDate;
  durationDays: number;
  pausedDays: number;
  coreDue: number;
  coreFull: number;
  corePartial: number;
  adherence: number | null;
  xpEarned: number;
  milestonesOffered: number;
  milestonesCompleted: number;
  dimensions: Partial<Record<Dimension, number>>;
  status: 'completed' | 'abandoned';
}

async function buildArchive(tx: SqlExecutor, ctx: AppContext, campaignId: string, status: CampaignArchive['status']): Promise<CampaignArchive> {
  const c = await getCampaign(tx, campaignId);
  if (!c) throw new AppError('not_found');
  const today = todayIn(ctx, c.timezone);
  const days = await daySummaries(tx, c.id, c.start_local_date, addDays(today, 1));
  const past = days.filter((d) => compareLocalDate(d.date, today) <= 0);
  const all = adherenceOver(past, addDays(today, 1), 10_000);
  const xp = await tx.first<{ n: number | null }>(
    `SELECT SUM(e.delta) AS n FROM xp_events e JOIN quests q ON q.id = e.quest_id WHERE q.campaign_id = ?`,
    [c.id],
  );
  const ms = await tx.first<{ offered: number; done: number }>(
    `SELECT COUNT(*) AS offered, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS done FROM quests WHERE campaign_id = ? AND kind = 'milestone' AND status != 'rescheduled'`,
    [c.id],
  );
  const dims = await tx.all<{ dimension: Dimension; n: number }>(
    `SELECT e.dimension, SUM(e.delta) AS n FROM xp_events e JOIN quests q ON q.id = e.quest_id WHERE q.campaign_id = ? GROUP BY e.dimension`,
    [c.id],
  );
  return {
    templateId: c.template_id,
    startDate: c.start_local_date,
    endDate: past.length ? past[past.length - 1]!.date : c.start_local_date,
    durationDays: c.duration_days,
    pausedDays: past.filter((d) => d.kind === 'paused').length,
    coreDue: all.due,
    coreFull: all.full,
    corePartial: all.partial,
    adherence: all.ratio,
    xpEarned: Math.max(0, xp?.n ?? 0),
    milestonesOffered: ms?.offered ?? 0,
    milestonesCompleted: ms?.done ?? 0,
    dimensions: Object.fromEntries(dims.map((d) => [d.dimension, Math.max(0, d.n)])),
    status,
  };
}

async function closeCampaignTx(tx: SqlExecutor, ctx: AppContext, campaignId: string, status: 'completed' | 'abandoned'): Promise<CampaignArchive> {
  const c = await getCampaign(tx, campaignId);
  if (!c) throw new AppError('not_found');
  const today = todayIn(ctx, c.timezone);
  await dropUntouchedFutureDays(tx, c.id, today);
  const now = nowIso(ctx);
  await tx.run(`UPDATE quests SET status = 'expired', status_changed_at = ?, updated_at = ? WHERE campaign_id = ? AND status = 'pending'`, [now, now, c.id]);
  await tx.run('UPDATE campaign_pauses SET end_local_date = ? WHERE campaign_id = ? AND end_local_date IS NULL', [today, c.id]);
  const archive = await buildArchive(tx, ctx, c.id, status);
  await tx.run('UPDATE campaigns SET status = ?, closed_at = ?, archive_json = ? WHERE id = ?', [status, now, JSON.stringify(archive), c.id]);
  return archive;
}

export async function getFinishPreview(ctx: AppContext): Promise<{ archive: CampaignArchive; elapsed: boolean; lifetimeXp: number }> {
  return ctx.db.transaction(async (tx) => {
    const { campaign, profile } = await openCampaignOrThrow(tx);
    const today = todayIn(ctx, campaign.timezone);
    const pauses = await getPauses(tx, campaign.id);
    return {
      archive: await buildArchive(tx, ctx, campaign.id, 'completed'),
      elapsed: campaignElapsed(campaign.start_local_date, campaign.duration_days, today, pauses),
      lifetimeXp: await lifetimeXpOf(tx, profile.id),
    };
  });
}

/** Completion requires the unpaused duration to have elapsed + the user closing the review. Never requires perfection. */
export async function finishCampaign(ctx: AppContext): Promise<{ archive: CampaignArchive; unlocked: string[] }> {
  return write(ctx, async (tx) => {
    const { campaign, profile } = await openCampaignOrThrow(tx);
    const today = todayIn(ctx, campaign.timezone);
    if (!campaignElapsed(campaign.start_local_date, campaign.duration_days, today, await getPauses(tx, campaign.id)))
      throw new AppError('campaign_not_elapsed');
    const archive = await closeCampaignTx(tx, ctx, campaign.id, 'completed');
    const changes = await syncAchievements(tx, ctx, profile.id);
    return { archive, unlocked: changes.filter((c) => c.kind !== 'revoke').map((c) => c.id) };
  });
}

/** End early. Logged XP and history are kept; it does not count as a completed campaign. */
export async function abandonCampaign(ctx: AppContext): Promise<CampaignArchive> {
  return write(ctx, async (tx) => {
    const { campaign } = await openCampaignOrThrow(tx);
    return closeCampaignTx(tx, ctx, campaign.id, 'abandoned');
  });
}

/** Future-only timezone change: prior local dates are never rewritten. */
export async function changeTimezone(ctx: AppContext, timezone: string): Promise<void> {
  if (!isValidTimeZone(timezone)) throw new AppError('invalid_input', 'Unknown time zone.');
  await write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    await tx.run('UPDATE profiles SET timezone = ?, updated_at = ? WHERE id = ?', [timezone, nowIso(ctx), p.id]);
    const c = await getOpenCampaign(tx, p.id);
    if (c) {
      await tx.run('UPDATE campaigns SET timezone = ? WHERE id = ?', [timezone, c.id]);
      await ensurePlanTx(tx, ctx);
    }
  });
}

export interface CampaignTimeline {
  campaignId: string;
  templateId: string;
  status: string;
  startDate: LocalDate;
  today: LocalDate;
  campaignDay: number;
  durationDays: number;
  projectedEnd: LocalDate | null;
  elapsed: boolean;
  pausedDays: number;
  goalLabel: string | null;
  phases: { id: string; startDay: number; endDay: number; current: boolean; milestoneIds: string[] }[];
  upcoming: { date: LocalDate; kind: string; quests: { id: string; title: string; minutes: number; isCore: boolean; kind: string; status: string }[] }[];
}

export async function getCampaignTimeline(ctx: AppContext, locale: 'en' | 'fr'): Promise<CampaignTimeline | null> {
  return ctx.db.transaction(async (tx) => {
    const p = await getProfile(tx);
    if (!p) return null;
    const c = await getOpenCampaign(tx, p.id);
    if (!c) return null;
    const template = ctx.catalog.campaigns.get(c.template_id);
    if (!template) return null;
    const today = todayIn(ctx, c.timezone);
    const pauses = await getPauses(tx, c.id);
    const day = Math.max(1, Math.min(c.duration_days, campaignDayFor(c.start_local_date, today, pauses)));
    const upcomingDays = await tx.all<{ id: string; local_date: string; kind: string }>(
      'SELECT id, local_date, kind FROM campaign_days WHERE campaign_id = ? AND local_date > ? AND local_date <= ? ORDER BY local_date',
      [c.id, today, addDays(today, LOOKAHEAD_DAYS + 7)],
    );
    const upcoming: CampaignTimeline['upcoming'] = [];
    for (const d of upcomingDays) {
      const qs = await tx.all<{ id: string; title_json: string; minutes: number; is_core: number; kind: string; status: string }>(
        "SELECT id, title_json, minutes, is_core, kind, status FROM quests WHERE day_id = ? AND status != 'rescheduled' ORDER BY is_core DESC, sort_order",
        [d.id],
      );
      upcoming.push({
        date: d.local_date,
        kind: d.kind,
        quests: qs.map((q) => ({ id: q.id, title: parseJson<{ en: string; fr: string }>(q.title_json, { en: '', fr: '' })[locale], minutes: q.minutes, isCore: q.is_core === 1, kind: q.kind, status: q.status })),
      });
    }
    const pausedDays = (await tx.first<{ n: number }>("SELECT COUNT(*) AS n FROM campaign_days WHERE campaign_id = ? AND kind = 'paused'", [c.id]))?.n ?? 0;
    return {
      campaignId: c.id,
      templateId: c.template_id,
      status: c.status,
      startDate: c.start_local_date,
      today,
      campaignDay: day,
      durationDays: c.duration_days,
      projectedEnd: projectedEndDate(c.start_local_date, c.duration_days, pauses),
      elapsed: campaignElapsed(c.start_local_date, c.duration_days, today, pauses),
      pausedDays,
      goalLabel: c.goal_label,
      phases: template.phases.map((ph) => ({ id: ph.id, startDay: ph.start_day, endDay: ph.end_day, current: day >= ph.start_day && day <= ph.end_day, milestoneIds: ph.milestone_ids })),
      upcoming,
    };
  });
}

export async function listArchives(ctx: AppContext): Promise<{ id: string; templateId: string; status: string; closedAt: string | null; archive: CampaignArchive | null }[]> {
  const p = await getProfile(ctx.db);
  if (!p) return [];
  const rows = await ctx.db.all<{ id: string; template_id: string; status: string; closed_at: string | null; archive_json: string | null }>(
    "SELECT id, template_id, status, closed_at, archive_json FROM campaigns WHERE profile_id = ? AND status IN ('completed','abandoned') ORDER BY closed_at DESC",
    [p.id],
  );
  return rows.map((r) => ({ id: r.id, templateId: r.template_id, status: r.status, closedAt: r.closed_at, archive: parseJson<CampaignArchive | null>(r.archive_json, null) }));
}
