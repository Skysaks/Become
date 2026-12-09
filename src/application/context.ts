import type { Catalog } from '@/domain/catalog';
import { localDateOf, utcOffsetMinutes } from '@/domain/dates';
import type { Clock, IdGenerator, LocalDate } from '@/domain/types';
import type { Database, SqlExecutor } from '@/data/db';

export interface AppContext {
  db: Database;
  clock: Clock;
  ids: IdGenerator;
  catalog: Catalog;
  /** Optional hook fired after every successful write transaction (UI query invalidation). */
  onChange?: () => void;
}

export type AppErrorCode =
  | 'no_profile'
  | 'profile_exists'
  | 'no_campaign'
  | 'campaign_already_active'
  | 'campaign_not_elapsed'
  | 'campaign_not_active'
  | 'campaign_not_paused'
  | 'unknown_campaign_template'
  | 'not_found'
  | 'invalid_input'
  | 'operation_conflict'
  | 'already_completed'
  | 'future_completion'
  | 'backfill_window_exceeded'
  | 'illegal_transition'
  | 'undo_window_exceeded'
  | 'reschedule_not_future'
  | 'reschedule_target_invalid'
  | 'target_not_eligible'
  | 'day_paused'
  | 'day_has_activity'
  | 'focus_already_open'
  | 'focus_not_open'
  | 'already_reviewed'
  | 'import_invalid'
  | 'import_too_large'
  | 'import_version_unsupported'
  | 'import_not_empty';

export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = 'AppError';
  }
}

export type UseCaseResult<T> = { ok: true; value: T } | { ok: false; error: AppErrorCode; message: string; details?: Record<string, unknown> };

/** Converts thrown AppErrors into structured results. Raw SQLite errors never reach the UI as-is. */
export async function runUseCase<T>(fn: () => Promise<T>): Promise<UseCaseResult<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.code, message: e.message, details: e.details };
    const message = e instanceof Error ? e.message : String(e);
    if (/UNIQUE constraint failed: completions/.test(message)) return { ok: false, error: 'already_completed', message };
    return { ok: false, error: 'invalid_input', message: `Unexpected storage error: ${message}` };
  }
}

/** Write transaction + change notification. */
export async function write<T>(ctx: AppContext, fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
  const r = await ctx.db.transaction(fn);
  ctx.onChange?.();
  return r;
}

export function nowIso(ctx: AppContext): string {
  return new Date(ctx.clock.now()).toISOString();
}

export function todayIn(ctx: AppContext, timeZone: string): LocalDate {
  return localDateOf(ctx.clock.now(), timeZone);
}

export function offsetNow(ctx: AppContext, timeZone: string): number {
  return utcOffsetMinutes(ctx.clock.now(), timeZone);
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** Stable JSON (sorted keys) for operation payload hashing. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

/** cyrb53 — fast non-cryptographic 53-bit hash, enough to detect reused operation ids with different payloads. */
export function hashPayload(value: unknown): string {
  const str = stableStringify(value);
  let h1 = 0xdeadbeef ^ 0;
  let h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
