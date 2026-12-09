import { ACHIEVEMENTS, diffAchievements, progressToward, type AchievementChange, type AchievementStats } from '@/domain/achievements';
import { consecutiveMissedBefore, type DaySummary } from '@/domain/adherence';
import { placeholders, type SqlExecutor } from '@/data/db';
import { daySummaries, listAchievements, listCampaigns } from '@/data/repo';
import type { AchievementRow } from '@/data/rows';
import { nowIso, type AppContext } from './context';

export function comebackCompletionsIn(days: readonly DaySummary[]): number {
  let n = 0;
  for (const d of days) if (d.kind === 'eligible' && d.coreFull > 0 && consecutiveMissedBefore(days, d.date) >= 3) n++;
  return n;
}

/** Stats are derived from the ledger and actual logs only. */
export async function computeStats(tx: SqlExecutor, profileId: string): Promise<AchievementStats> {
  const campaigns = await listCampaigns(tx, profileId);
  const ids = campaigns.map((c) => c.id);
  const inCampaigns = ids.length ? `q.campaign_id IN (${placeholders(ids.length)})` : '0';
  const full = await tx.first<{ n: number; dims: number }>(
    `SELECT COUNT(*) AS n, COUNT(DISTINCT q.dimension) AS dims FROM completions c JOIN quests q ON q.id = c.quest_id
     WHERE c.reversed_at IS NULL AND c.quality = 'full' AND ${inCampaigns}`,
    ids,
  );
  const active = await tx.first<{ n: number }>(
    `SELECT COUNT(DISTINCT c.original_local_date) AS n FROM completions c JOIN quests q ON q.id = c.quest_id
     WHERE c.reversed_at IS NULL AND ${inCampaigns}`,
    ids,
  );
  const focus = await tx.first<{ ms: number | null }>(
    "SELECT SUM(accumulated_ms) AS ms FROM focus_sessions WHERE profile_id = ? AND status = 'finished'",
    [profileId],
  );
  const obs = await tx.first<{ n: number }>(
    'SELECT COUNT(*) AS n FROM observations o JOIN metric_definitions m ON m.id = o.metric_id WHERE m.profile_id = ?',
    [profileId],
  );
  let comebacks = 0;
  for (const c of campaigns) comebacks += comebackCompletionsIn(await daySummaries(tx, c.id, '0000-01-01', '9999-12-31'));
  return {
    fullQuests: full?.n ?? 0,
    distinctDimensionsFull: full?.dims ?? 0,
    activeDays: active?.n ?? 0,
    focusMinutes: Math.floor((focus?.ms ?? 0) / 60000),
    completedCampaigns: campaigns.filter((c) => c.status === 'completed').length,
    outcomesLogged: obs?.n ?? 0,
    comebackCompletions: comebacks,
  };
}

/** Re-evaluates achievements inside the caller's transaction. One reveal per unlock. */
export async function syncAchievements(tx: SqlExecutor, ctx: AppContext, profileId: string): Promise<AchievementChange[]> {
  const stats = await computeStats(tx, profileId);
  const stored = await listAchievements(tx, profileId);
  const changes = diffAchievements(
    stats,
    stored.map((s) => ({ achievementId: s.achievement_id, status: s.status, firstEarnedAt: s.first_earned_at })),
  );
  const now = nowIso(ctx);
  for (const c of changes) {
    if (c.kind === 'unlock') {
      await tx.run(
        `INSERT INTO achievements (profile_id, achievement_id, first_earned_at, status, last_changed_at, revealed_at)
         VALUES (?, ?, ?, 'earned', ?, NULL)`,
        [profileId, c.id, now, now],
      );
    } else if (c.kind === 'revoke') {
      await tx.run(`UPDATE achievements SET status = 'revoked', last_changed_at = ? WHERE profile_id = ? AND achievement_id = ?`, [now, profileId, c.id]);
    } else {
      // Reinstate keeps the original first_earned_at and reveal; no duplicate history.
      await tx.run(`UPDATE achievements SET status = 'earned', last_changed_at = ? WHERE profile_id = ? AND achievement_id = ?`, [now, profileId, c.id]);
    }
  }
  return changes;
}

export interface AchievementView {
  id: string;
  motif: (typeof ACHIEVEMENTS)[number]['motif'];
  tint: (typeof ACHIEVEMENTS)[number]['tint'];
  metric: (typeof ACHIEVEMENTS)[number]['metric'];
  threshold: number;
  status: 'locked' | 'earned' | 'revoked';
  firstEarnedAt: string | null;
  lastChangedAt: string | null;
  revealed: boolean;
  progressValue: number;
  progressRatio: number;
}

export function achievementViews(stats: AchievementStats, rows: readonly AchievementRow[]): AchievementView[] {
  const byId = new Map(rows.map((r) => [r.achievement_id, r]));
  return ACHIEVEMENTS.map((def) => {
    const row = byId.get(def.id);
    const p = progressToward(def, stats);
    return {
      id: def.id,
      motif: def.motif,
      tint: def.tint,
      metric: def.metric,
      threshold: def.threshold,
      status: row ? row.status : 'locked',
      firstEarnedAt: row?.first_earned_at ?? null,
      lastChangedAt: row?.last_changed_at ?? null,
      revealed: !!row?.revealed_at,
      progressValue: p.value,
      progressRatio: p.ratio,
    };
  });
}
