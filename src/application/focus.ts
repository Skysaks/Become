import { elapsedMs, finishFocus as finishState, pauseFocus as pauseState, resumeFocus as resumeState, type FocusState } from '@/domain/focus';
import type { SqlExecutor } from '@/data/db';
import { getOpenFocus, getProfile } from '@/data/repo';
import type { FocusRow } from '@/data/rows';
import { syncAchievements } from './achievements';
import { AppError, nowIso, todayIn, write, type AppContext } from './context';

export interface FocusView {
  id: string;
  questId: string | null;
  status: FocusRow['status'];
  elapsedMs: number;
  accumulatedMs: number;
  activeSinceMs: number | null;
  startedAt: string;
}

const stateOf = (r: FocusRow): FocusState => ({ status: r.status, accumulatedMs: r.accumulated_ms, activeSinceMs: r.active_since_ms });

function view(ctx: AppContext, r: FocusRow): FocusView {
  return { id: r.id, questId: r.quest_id, status: r.status, elapsedMs: elapsedMs(stateOf(r), ctx.clock.now()), accumulatedMs: r.accumulated_ms, activeSinceMs: r.active_since_ms, startedAt: r.started_at };
}

async function save(tx: SqlExecutor, ctx: AppContext, id: string, s: FocusState) {
  const now = nowIso(ctx);
  await tx.run('UPDATE focus_sessions SET status = ?, accumulated_ms = ?, active_since_ms = ?, ended_at = ?, updated_at = ? WHERE id = ?', [
    s.status, Math.round(s.accumulatedMs), s.activeSinceMs, s.status === 'finished' ? now : null, now, id,
  ]);
}

export async function getActiveFocus(ctx: AppContext): Promise<FocusView | null> {
  const p = await getProfile(ctx.db);
  if (!p) return null;
  const r = await getOpenFocus(ctx.db, p.id);
  return r ? view(ctx, r) : null;
}

/** Elapsed time is derived from persisted timestamps, so background/restart never loses or drifts time. */
export async function startFocus(ctx: AppContext, questId: string | null): Promise<FocusView> {
  return write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    const open = await getOpenFocus(tx, p.id);
    if (open) throw new AppError('focus_already_open', 'A focus session is already open.', { id: open.id });
    if (questId) {
      const q = await tx.first<{ id: string }>('SELECT id FROM quests WHERE id = ?', [questId]);
      if (!q) throw new AppError('not_found');
    }
    const id = ctx.ids.next();
    const now = nowIso(ctx);
    await tx.run(
      `INSERT INTO focus_sessions (id, profile_id, quest_id, started_at, accumulated_ms, active_since_ms, status, local_date, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, 'running', ?, ?)`,
      [id, p.id, questId, now, ctx.clock.now(), todayIn(ctx, p.timezone), now],
    );
    const row = await tx.first<FocusRow>('SELECT * FROM focus_sessions WHERE id = ?', [id]);
    return view(ctx, row!);
  });
}

async function transition(ctx: AppContext, fn: (s: FocusState, now: number) => FocusState | string): Promise<FocusView> {
  return write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    const open = await getOpenFocus(tx, p.id);
    if (!open) throw new AppError('focus_not_open');
    const next = fn(stateOf(open), ctx.clock.now());
    if (typeof next === 'string') throw new AppError('illegal_transition', next);
    await save(tx, ctx, open.id, next);
    if (next.status === 'finished') await syncAchievements(tx, ctx, p.id);
    const row = await tx.first<FocusRow>('SELECT * FROM focus_sessions WHERE id = ?', [open.id]);
    return view(ctx, row!);
  });
}

export const pauseFocus = (ctx: AppContext) => transition(ctx, pauseState);
export const resumeFocus = (ctx: AppContext) => transition(ctx, resumeState);
/** Finishing never completes the linked quest automatically; the user logs completion explicitly. */
export const finishFocus = (ctx: AppContext) => transition(ctx, finishState);

export async function discardFocus(ctx: AppContext): Promise<void> {
  await write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    await tx.run("DELETE FROM focus_sessions WHERE profile_id = ? AND status IN ('running','paused')", [p.id]);
  });
}
