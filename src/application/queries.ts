import { adherenceOver, currentStreak, momentumScore, needsComeback, type AdherenceWindow } from '@/domain/adherence';
import { phaseForDay } from '@/domain/catalog';
import { addDays, compareLocalDate, startOfIsoWeek } from '@/domain/dates';
import { checkUndo } from '@/domain/quests';
import { campaignDayFor, campaignElapsed, isPausedOn } from '@/domain/schedule';
import { suggestTitle, type TitleSuggestion } from '@/domain/titles';
import { DIMENSIONS, type DayKind, type Dimension, type Effort, type LocalDate, type LocalizedText, type QuestStatus } from '@/domain/types';
import { DAILY_POSITIVE_XP_CAP, levelProgress, requestedAward, type LevelProgress } from '@/domain/xp';
import { placeholders } from '@/data/db';
import { daySummaries, getDay, getOpenCampaign, getOpenFocus, getPauses, getPreferences, getProfile, lifetimeXpOf, listAchievements, netXpForDay, questsForDay, xpByDimension } from '@/data/repo';
import type { QuestRow } from '@/data/rows';
import { achievementViews, computeStats, type AchievementView } from './achievements';
import { listArchives, type CampaignArchive } from './campaigns';
import { nowIso, parseJson, todayIn, write, type AppContext } from './context';
import { MIN_ELIGIBLE_DAYS_FOR_RECOMMENDATION } from '@/domain/review';

export interface QuestCard {
  id: string;
  title: LocalizedText;
  criterion: LocalizedText;
  dimension: Dimension;
  effort: Effort;
  minutes: number;
  isCore: boolean;
  kind: 'regular' | 'milestone';
  status: QuestStatus;
  adapted: boolean;
  localDate: LocalDate;
  xp: number;
}

function toCard(q: QuestRow, date: LocalDate): QuestCard {
  return {
    id: q.id,
    title: parseJson<LocalizedText>(q.title_json, { en: '', fr: '' }),
    criterion: parseJson<LocalizedText>(q.criterion_json, { en: '', fr: '' }),
    dimension: q.dimension,
    effort: q.effort,
    minutes: q.minutes,
    isCore: q.is_core === 1,
    kind: q.kind,
    status: q.status,
    adapted: q.adapted === 1,
    localDate: date,
    xp: requestedAward(q.effort, 'full'),
  };
}

export interface TodayView {
  profile: { displayName: string | null; title: string | null; titlesEnabled: boolean; isDemo: boolean; identityStatement: string | null };
  campaign: {
    id: string;
    templateId: string;
    status: string;
    campaignDay: number;
    durationDays: number;
    phaseId: string;
    startDate: LocalDate;
    notStarted: boolean;
    elapsed: boolean;
  } | null;
  today: LocalDate;
  dayKind: DayKind | null;
  core: QuestCard[];
  optional: QuestCard[];
  backlog: QuestCard[];
  xp: LevelProgress;
  todayNet: number;
  capRemaining: number;
  momentum: number | null;
  adherence7: AdherenceWindow;
  streak: number;
  comeback: boolean;
  nextMilestone: { date: LocalDate; phaseId: string; daysAway: number } | null;
  coreMinutesPlanned: number;
  coreMinutesDone: number;
  unrevealed: string[];
  reviewAvailable: boolean;
  focus: { id: string; status: string; questId: string | null } | null;
}

const EMPTY_WINDOW: AdherenceWindow = { due: 0, full: 0, partial: 0, eligibleDays: 0, ratio: null };

export async function getToday(ctx: AppContext): Promise<TodayView | null> {
  return ctx.db.transaction(async (tx) => {
    const profile = await getProfile(tx);
    if (!profile) return null;
    const campaign = await getOpenCampaign(tx, profile.id);
    const tz = campaign?.timezone ?? profile.timezone;
    const today = todayIn(ctx, tz);
    const xp = levelProgress(await lifetimeXpOf(tx, profile.id));
    const todayNet = await netXpForDay(tx, profile.id, today);
    const achievements = await listAchievements(tx, profile.id);
    const focus = await getOpenFocus(tx, profile.id);
    const base: TodayView = {
      profile: {
        displayName: profile.display_name,
        title: profile.title,
        titlesEnabled: profile.titles_enabled === 1,
        isDemo: profile.is_demo === 1,
        identityStatement: profile.identity_statement,
      },
      campaign: null,
      today,
      dayKind: null,
      core: [],
      optional: [],
      backlog: [],
      xp,
      todayNet,
      capRemaining: Math.max(0, DAILY_POSITIVE_XP_CAP - Math.max(0, todayNet)),
      momentum: null,
      adherence7: EMPTY_WINDOW,
      streak: 0,
      comeback: false,
      nextMilestone: null,
      coreMinutesPlanned: 0,
      coreMinutesDone: 0,
      unrevealed: achievements.filter((a) => a.status === 'earned' && !a.revealed_at).map((a) => a.achievement_id),
      reviewAvailable: false,
      focus: focus ? { id: focus.id, status: focus.status, questId: focus.quest_id } : null,
    };
    if (!campaign) return base;
    const template = ctx.catalog.campaigns.get(campaign.template_id);
    if (!template) return base;
    const pauses = await getPauses(tx, campaign.id);
    const rawDay = campaignDayFor(campaign.start_local_date, today, pauses);
    const campaignDay = Math.max(1, Math.min(campaign.duration_days, rawDay));
    const phase = phaseForDay(template, campaignDay);
    const day = await getDay(tx, campaign.id, today);
    const quests = day ? await questsForDay(tx, day.id) : [];
    const visible = quests.filter((q) => q.status !== 'rescheduled');
    const core = visible.filter((q) => q.is_core === 1).map((q) => toCard(q, today));
    const optional = visible.filter((q) => q.is_core === 0).map((q) => toCard(q, today));
    const backlogRows = await tx.all<QuestRow & { local_date: string }>(
      `SELECT q.*, d.local_date FROM quests q JOIN campaign_days d ON d.id = q.day_id
       WHERE q.campaign_id = ? AND q.status = 'pending' AND q.is_core = 1 AND d.kind = 'eligible' AND d.local_date < ? AND d.local_date >= ?
       ORDER BY d.local_date DESC, q.sort_order LIMIT 6`,
      [campaign.id, today, addDays(today, -7)],
    );
    const summaries = await daySummaries(tx, campaign.id, addDays(today, -30), today);
    const adherence7 = adherenceOver(summaries, today, 7);
    const weekStart = startOfIsoWeek(today);
    const comebackRow = await tx.first<{ state: string }>('SELECT state FROM comeback_prompts WHERE campaign_id = ? AND week_start_local_date = ?', [campaign.id, weekStart]);
    const reviewRow = await tx.first<{ id: string }>('SELECT id FROM reviews WHERE campaign_id = ? AND week_start_local_date = ?', [campaign.id, weekStart]);

    let nextMilestone: TodayView['nextMilestone'] = null;
    for (const ph of template.phases) {
      if (ph.milestone_ids.length === 0 || ph.end_day < campaignDay) continue;
      for (let i = 0; i <= 120; i++) {
        const d = addDays(today, i);
        if (!isPausedOn(d, pauses) && campaignDayFor(campaign.start_local_date, d, pauses) === ph.end_day) {
          nextMilestone = { date: d, phaseId: ph.id, daysAway: i };
          break;
        }
      }
      if (nextMilestone) break;
    }
    return {
      ...base,
      campaign: {
        id: campaign.id,
        templateId: campaign.template_id,
        status: campaign.status,
        campaignDay,
        durationDays: campaign.duration_days,
        phaseId: phase.id,
        startDate: campaign.start_local_date,
        notStarted: compareLocalDate(today, campaign.start_local_date) < 0,
        elapsed: campaignElapsed(campaign.start_local_date, campaign.duration_days, today, pauses),
      },
      dayKind: day?.kind ?? null,
      core,
      optional,
      backlog: backlogRows.map((q) => toCard(q, q.local_date)),
      momentum: momentumScore(adherence7),
      adherence7,
      streak: currentStreak(summaries, today),
      comeback: needsComeback(summaries, today) && (!comebackRow || comebackRow.state === 'shown'),
      nextMilestone,
      coreMinutesPlanned: core.reduce((s, q) => s + q.minutes, 0),
      coreMinutesDone: core.filter((q) => q.status === 'completed' || q.status === 'partial').reduce((s, q) => s + q.minutes, 0),
      reviewAvailable: !reviewRow && adherenceOver(summaries, today, 7).eligibleDays >= MIN_ELIGIBLE_DAYS_FOR_RECOMMENDATION,
    };
  });
}

export async function respondToComeback(ctx: AppContext, accept: boolean): Promise<void> {
  await write(ctx, async (tx) => {
    const profile = await getProfile(tx);
    if (!profile) return;
    const campaign = await getOpenCampaign(tx, profile.id);
    if (!campaign) return;
    const today = todayIn(ctx, campaign.timezone);
    const weekStart = startOfIsoWeek(today);
    const now = nowIso(ctx);
    await tx.run(
      `INSERT INTO comeback_prompts (id, campaign_id, week_start_local_date, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(campaign_id, week_start_local_date) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
      [ctx.ids.next(), campaign.id, weekStart, accept ? 'accepted' : 'dismissed', now, now],
    );
    if (accept) {
      // One achievable core action: switch today's first pending core quest to its minimal version.
      const day = await getDay(tx, campaign.id, today);
      if (!day) return;
      const first = (await questsForDay(tx, day.id)).find((q) => q.is_core === 1 && q.status === 'pending' && q.adapted === 0);
      const tpl = first ? ctx.catalog.quests.get(first.template_id) : undefined;
      if (first && tpl) {
        await tx.run(
          'UPDATE quests SET adapted = 1, original_criterion_json = criterion_json, criterion_json = ?, minutes = ?, effort = ?, updated_at = ? WHERE id = ?',
          [JSON.stringify(tpl.alternative.criterion), tpl.alternative.minutes, tpl.alternative.effort, now, first.id],
        );
      }
    }
  });
}

export interface ProgressView {
  xp: LevelProgress;
  byDimension: Record<Dimension, number>;
  adherence7: AdherenceWindow;
  adherence30: AdherenceWindow;
  adherence90: AdherenceWindow;
  counts: { full: number; partial: number; skipped: number; missed: number };
  focusMinutes: number;
  activeDays: number;
  streak: number;
  dailyXp: { date: LocalDate; xp: number }[];
  titleSuggestion: TitleSuggestion;
  hasCampaign: boolean;
}

export async function getProgress(ctx: AppContext): Promise<ProgressView | null> {
  return ctx.db.transaction(async (tx) => {
    const profile = await getProfile(tx);
    if (!profile) return null;
    const campaign = await getOpenCampaign(tx, profile.id);
    const today = todayIn(ctx, campaign?.timezone ?? profile.timezone);
    const dims = await xpByDimension(tx, profile.id);
    const byDimension = Object.fromEntries(DIMENSIONS.map((d) => [d, dims[d] ?? 0])) as Record<Dimension, number>;
    const summaries = campaign ? await daySummaries(tx, campaign.id, addDays(today, -90), today) : [];
    const counts = await tx.first<{ full: number; partial: number; skipped: number; missed: number }>(
      `SELECT SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS full,
              SUM(CASE WHEN status = 'partial' THEN 1 ELSE 0 END) AS partial,
              SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped,
              SUM(CASE WHEN status = 'expired' AND is_core = 1 THEN 1 ELSE 0 END) AS missed
       FROM quests WHERE campaign_id IN (SELECT id FROM campaigns WHERE profile_id = ?)`,
      [profile.id],
    );
    const stats = await computeStats(tx, profile.id);
    const daily = await tx.all<{ d: string; n: number }>(
      'SELECT original_local_date AS d, SUM(delta) AS n FROM xp_events WHERE profile_id = ? AND original_local_date BETWEEN ? AND ? GROUP BY original_local_date',
      [profile.id, addDays(today, -13), today],
    );
    const dailyMap = new Map(daily.map((r) => [r.d, Math.max(0, r.n)]));
    const dailyXp = Array.from({ length: 14 }, (_, i) => {
      const date = addDays(today, i - 13);
      return { date, xp: dailyMap.get(date) ?? 0 };
    });
    const last30 = await tx.first<{ n: number }>(
      `SELECT COUNT(*) AS n FROM completions c JOIN quests q ON q.id = c.quest_id JOIN campaigns k ON k.id = q.campaign_id
       WHERE k.profile_id = ? AND c.reversed_at IS NULL AND c.original_local_date >= ?`,
      [profile.id, addDays(today, -29)],
    );
    return {
      xp: levelProgress(await lifetimeXpOf(tx, profile.id)),
      byDimension,
      adherence7: adherenceOver(summaries, today, 7),
      adherence30: adherenceOver(summaries, today, 30),
      adherence90: adherenceOver(summaries, today, 90),
      counts: { full: counts?.full ?? 0, partial: counts?.partial ?? 0, skipped: counts?.skipped ?? 0, missed: counts?.missed ?? 0 },
      focusMinutes: stats.focusMinutes,
      activeDays: stats.activeDays,
      streak: currentStreak(summaries, today),
      dailyXp,
      titleSuggestion: suggestTitle({ completedLast30: last30?.n ?? 0, positiveXpByDimension: await xpByDimension(tx, profile.id, addDays(today, -29)) }),
      hasCampaign: !!campaign,
    };
  });
}

export interface HistoryEntry {
  date: LocalDate;
  dayKind: DayKind;
  quests: (QuestCard & { awarded: number | null; backfilled: boolean; canUndo: boolean })[];
}

export async function getHistory(ctx: AppContext, days = 30): Promise<HistoryEntry[]> {
  return ctx.db.transaction(async (tx) => {
    const profile = await getProfile(tx);
    if (!profile) return [];
    const campaign = await getOpenCampaign(tx, profile.id);
    const today = todayIn(ctx, campaign?.timezone ?? profile.timezone);
    const rows = await tx.all<QuestRow & { local_date: string; day_kind: DayKind; amount: number | null; backfilled: number | null; campaign_status: string }>(
      `SELECT q.*, d.local_date, d.kind AS day_kind, c.amount, c.backfilled, k.status AS campaign_status
       FROM quests q JOIN campaign_days d ON d.id = q.day_id JOIN campaigns k ON k.id = q.campaign_id
       LEFT JOIN completions c ON c.quest_id = q.id AND c.reversed_at IS NULL
       WHERE k.profile_id = ? AND d.local_date BETWEEN ? AND ? AND q.status != 'rescheduled'
       ORDER BY d.local_date DESC, q.is_core DESC, q.sort_order`,
      [profile.id, addDays(today, -days), today],
    );
    const restDays = await tx.all<{ local_date: string; kind: DayKind }>(
      `SELECT d.local_date, d.kind FROM campaign_days d JOIN campaigns k ON k.id = d.campaign_id
       WHERE k.profile_id = ? AND d.kind != 'eligible' AND d.local_date BETWEEN ? AND ?`,
      [profile.id, addDays(today, -days), today],
    );
    const byDate = new Map<string, HistoryEntry>();
    for (const r of restDays) byDate.set(r.local_date, { date: r.local_date, dayKind: r.kind, quests: [] });
    for (const r of rows) {
      const entry = byDate.get(r.local_date) ?? { date: r.local_date, dayKind: r.day_kind, quests: [] };
      entry.quests.push({
        ...toCard(r, r.local_date),
        awarded: r.amount,
        backfilled: r.backfilled === 1,
        canUndo: (r.campaign_status === 'active' || r.campaign_status === 'paused') && checkUndo(r.status, r.local_date, today) === null,
      });
      byDate.set(r.local_date, entry);
    }
    return [...byDate.values()].sort((a, b) => compareLocalDate(b.date, a.date));
  });
}

export interface CollectionView {
  achievements: AchievementView[];
  archives: { id: string; templateId: string; status: string; closedAt: string | null; archive: CampaignArchive | null }[];
}

export async function getCollection(ctx: AppContext): Promise<CollectionView | null> {
  const profile = await getProfile(ctx.db);
  if (!profile) return null;
  const achievements = await ctx.db.transaction(async (tx) => achievementViews(await computeStats(tx, profile.id), await listAchievements(tx, profile.id)));
  return { achievements, archives: await listArchives(ctx) };
}

export async function markAchievementsRevealed(ctx: AppContext, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await write(ctx, async (tx) => {
    const profile = await getProfile(tx);
    if (!profile) return;
    await tx.run(
      `UPDATE achievements SET revealed_at = ? WHERE profile_id = ? AND revealed_at IS NULL AND achievement_id IN (${placeholders(ids.length)})`,
      [nowIso(ctx), profile.id, ...ids],
    );
  });
}

export async function getSettings(ctx: AppContext) {
  const profile = await getProfile(ctx.db);
  if (!profile) return null;
  const prefs = await getPreferences(ctx.db, profile.id);
  if (!prefs) return null;
  return {
    profile,
    prefs,
    dimensions: parseJson<Dimension[]>(prefs.selected_dimensions_json, []),
    weekdays: parseJson<number[]>(prefs.weekdays_json, []),
    exclusions: parseJson<string[]>(prefs.exclusions_json, []),
    goals: parseJson<string[]>(profile.goals_json, []),
  };
}
