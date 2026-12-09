import type { DaySummary } from '@/domain/adherence';
import type { PauseInterval } from '@/domain/schedule';
import type { Dimension } from '@/domain/types';
import { placeholders, type SqlExecutor } from './db';
import type {
  AchievementRow,
  CampaignRow,
  CompletionRow,
  DayRow,
  FocusRow,
  PreferencesRow,
  ProfileRow,
  QuestRow,
  QuestWithDateRow,
} from './rows';

// Thin, typed query helpers. All writes happen inside application-layer transactions.

export const getProfile = (x: SqlExecutor) => x.first<ProfileRow>('SELECT * FROM profiles ORDER BY created_at LIMIT 1');

export const getPreferences = (x: SqlExecutor, profileId: string) =>
  x.first<PreferencesRow>('SELECT * FROM preferences WHERE profile_id = ?', [profileId]);

export const getOpenCampaign = (x: SqlExecutor, profileId: string) =>
  x.first<CampaignRow>("SELECT * FROM campaigns WHERE profile_id = ? AND status IN ('active','paused') LIMIT 1", [profileId]);

export const getCampaign = (x: SqlExecutor, id: string) => x.first<CampaignRow>('SELECT * FROM campaigns WHERE id = ?', [id]);

export const listCampaigns = (x: SqlExecutor, profileId: string) =>
  x.all<CampaignRow>('SELECT * FROM campaigns WHERE profile_id = ? ORDER BY created_at DESC', [profileId]);

export async function getPauses(x: SqlExecutor, campaignId: string): Promise<PauseInterval[]> {
  const rows = await x.all<{ start_local_date: string; end_local_date: string | null }>(
    'SELECT start_local_date, end_local_date FROM campaign_pauses WHERE campaign_id = ? ORDER BY start_local_date',
    [campaignId],
  );
  return rows.map((r) => ({ start: r.start_local_date, end: r.end_local_date }));
}

export const getDay = (x: SqlExecutor, campaignId: string, date: string) =>
  x.first<DayRow>('SELECT * FROM campaign_days WHERE campaign_id = ? AND local_date = ?', [campaignId, date]);

export const getDayById = (x: SqlExecutor, id: string) => x.first<DayRow>('SELECT * FROM campaign_days WHERE id = ?', [id]);

export const listDays = (x: SqlExecutor, campaignId: string, from: string, to: string) =>
  x.all<DayRow>('SELECT * FROM campaign_days WHERE campaign_id = ? AND local_date BETWEEN ? AND ? ORDER BY local_date', [
    campaignId,
    from,
    to,
  ]);

export const questsForDay = (x: SqlExecutor, dayId: string) =>
  x.all<QuestRow>('SELECT * FROM quests WHERE day_id = ? ORDER BY is_core DESC, sort_order, id', [dayId]);

export const getQuestWithDate = (x: SqlExecutor, id: string) =>
  x.first<QuestWithDateRow>(
    `SELECT q.*, d.local_date AS local_date, d.kind AS day_kind
     FROM quests q JOIN campaign_days d ON d.id = q.day_id WHERE q.id = ?`,
    [id],
  );

export const activeCompletion = (x: SqlExecutor, questId: string) =>
  x.first<CompletionRow>('SELECT * FROM completions WHERE quest_id = ? AND reversed_at IS NULL', [questId]);

export async function netXpForDay(x: SqlExecutor, profileId: string, date: string): Promise<number> {
  const r = await x.first<{ n: number | null }>(
    'SELECT SUM(delta) AS n FROM xp_events WHERE profile_id = ? AND original_local_date = ?',
    [profileId, date],
  );
  return r?.n ?? 0;
}

export async function lifetimeXpOf(x: SqlExecutor, profileId: string): Promise<number> {
  const r = await x.first<{ n: number | null }>('SELECT SUM(delta) AS n FROM xp_events WHERE profile_id = ?', [profileId]);
  return Math.max(0, r?.n ?? 0);
}

export async function xpByDimension(x: SqlExecutor, profileId: string, from?: string): Promise<Partial<Record<Dimension, number>>> {
  const rows = await x.all<{ dimension: Dimension; n: number }>(
    `SELECT dimension, SUM(delta) AS n FROM xp_events WHERE profile_id = ? ${from ? 'AND original_local_date >= ?' : ''} GROUP BY dimension`,
    from ? [profileId, from] : [profileId],
  );
  const out: Partial<Record<Dimension, number>> = {};
  for (const r of rows) out[r.dimension] = Math.max(0, r.n);
  return out;
}

/** One aggregate query per range: no per-row scans (A36). */
export async function daySummaries(x: SqlExecutor, campaignId: string, from: string, to: string): Promise<DaySummary[]> {
  const rows = await x.all<{
    local_date: string;
    kind: DaySummary['kind'];
    core_due: number | null;
    core_full: number | null;
    core_partial: number | null;
    any_full: number | null;
    any_partial: number | null;
  }>(
    `SELECT d.local_date, d.kind,
       SUM(CASE WHEN q.is_core = 1 AND q.status != 'rescheduled' THEN 1 ELSE 0 END) AS core_due,
       SUM(CASE WHEN q.is_core = 1 AND q.status = 'completed' THEN 1 ELSE 0 END) AS core_full,
       SUM(CASE WHEN q.is_core = 1 AND q.status = 'partial' THEN 1 ELSE 0 END) AS core_partial,
       MAX(CASE WHEN q.status = 'completed' THEN 1 ELSE 0 END) AS any_full,
       MAX(CASE WHEN q.status = 'partial' THEN 1 ELSE 0 END) AS any_partial
     FROM campaign_days d LEFT JOIN quests q ON q.day_id = d.id
     WHERE d.campaign_id = ? AND d.local_date BETWEEN ? AND ?
     GROUP BY d.id ORDER BY d.local_date`,
    [campaignId, from, to],
  );
  return rows.map((r) => ({
    date: r.local_date,
    kind: r.kind,
    coreDue: r.core_due ?? 0,
    coreFull: r.core_full ?? 0,
    corePartial: r.core_partial ?? 0,
    anyFull: (r.any_full ?? 0) > 0,
    anyPartial: (r.any_partial ?? 0) > 0,
  }));
}

export const getOpenFocus = (x: SqlExecutor, profileId: string) =>
  x.first<FocusRow>("SELECT * FROM focus_sessions WHERE profile_id = ? AND status IN ('running','paused') LIMIT 1", [profileId]);

export const listAchievements = (x: SqlExecutor, profileId: string) =>
  x.all<AchievementRow>('SELECT * FROM achievements WHERE profile_id = ?', [profileId]);

export async function getMeta(x: SqlExecutor, key: string): Promise<string | null> {
  const r = await x.first<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', [key]);
  return r?.value ?? null;
}

export async function setMeta(x: SqlExecutor, key: string, value: string): Promise<void> {
  await x.run('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}

export async function countWhereIn(x: SqlExecutor, table: string, column: string, ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const r = await x.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} IN (${placeholders(ids.length)})`, ids);
  return r?.n ?? 0;
}
