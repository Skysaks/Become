import { LATEST_SCHEMA_VERSION } from '@/data/migrations';
import { placeholders, type SqlExecutor, type SqlValue } from '@/data/db';
import { getProfile } from '@/data/repo';
import { USER_TABLES, type UserTable } from '@/data/rows';
import { AppError, write, nowIso, type AppContext } from './context';

export const EXPORT_FORMAT = 'become-export';
export const EXPORT_VERSION = 1;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: number;
  schema_version: number;
  exported_at: string;
  app_version: string;
  notice: string;
  tables: Record<UserTable, Record<string, SqlValue>[]>;
}

const PRIMARY_KEYS: Record<UserTable, string[]> = {
  profiles: ['id'],
  preferences: ['profile_id'],
  campaigns: ['id'],
  campaign_pauses: ['id'],
  campaign_days: ['id'],
  quests: ['id'],
  completions: ['id'],
  xp_events: ['id'],
  focus_sessions: ['id'],
  metric_definitions: ['id'],
  observations: ['id'],
  achievements: ['profile_id', 'achievement_id'],
  reviews: ['id'],
  comeback_prompts: ['id'],
};

async function snapshot(tx: SqlExecutor, appVersion: string, exportedAt: string): Promise<ExportFile> {
  const tables = {} as ExportFile['tables'];
  for (const t of USER_TABLES) tables[t] = await tx.all<Record<string, SqlValue>>(`SELECT * FROM ${t} ORDER BY rowid`);
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    schema_version: LATEST_SCHEMA_VERSION,
    exported_at: exportedAt,
    app_version: appVersion,
    notice: 'Unencrypted personal data from BECOME. Share only with people you trust.',
    tables,
  };
}

/** Human-readable JSON export of all user data. Contains no secrets, operation logs or app internals. */
export async function exportProfile(ctx: AppContext, appVersion: string): Promise<string> {
  const data = await ctx.db.transaction((tx) => snapshot(tx, appVersion, nowIso(ctx)));
  return JSON.stringify(data, null, 2);
}

async function columnsOf(tx: SqlExecutor, table: string): Promise<Set<string>> {
  const rows = await tx.all<{ name: string }>(`PRAGMA table_info(${table})`);
  return new Set(rows.map((r) => r.name));
}

function invalid(message: string): never {
  throw new AppError('import_invalid', message);
}

/** Structural validation before touching the database. */
function parseExport(text: string): ExportFile {
  if (text.length > MAX_IMPORT_BYTES) throw new AppError('import_too_large', `Import is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    invalid('File is not valid JSON.');
  }
  const f = parsed as Partial<ExportFile>;
  if (!f || typeof f !== 'object' || f.format !== EXPORT_FORMAT) invalid('Not a BECOME export file.');
  if (f.version !== EXPORT_VERSION || typeof f.schema_version !== 'number' || f.schema_version < 1 || f.schema_version > LATEST_SCHEMA_VERSION)
    throw new AppError('import_version_unsupported', `Unsupported export version ${String(f.version)}/${String(f.schema_version)}.`);
  if (!f.tables || typeof f.tables !== 'object') invalid('Missing tables.');
  const tables = f.tables as Record<string, unknown>;
  for (const key of Object.keys(tables)) if (!(USER_TABLES as readonly string[]).includes(key)) invalid(`Unknown table ${key}.`);
  for (const t of USER_TABLES) {
    const rows = tables[t] ?? [];
    if (!Array.isArray(rows)) invalid(`Table ${t} must be an array.`);
    for (const r of rows) if (!r || typeof r !== 'object' || Array.isArray(r)) invalid(`Invalid row in ${t}.`);
    const seen = new Set<string>();
    for (const r of rows as Record<string, unknown>[]) {
      const key = PRIMARY_KEYS[t].map((k) => String(r[k])).join('|');
      if (seen.has(key)) invalid(`Duplicate id ${key} in ${t}.`);
      seen.add(key);
    }
    tables[t] = rows;
  }
  const profiles = tables.profiles as Record<string, unknown>[];
  if (profiles.length !== 1) invalid('Export must contain exactly one profile.');
  return f as ExportFile;
}

/** Ledger and state invariants, checked inside the import transaction (any failure rolls everything back). */
async function verifyLedger(tx: SqlExecutor): Promise<void> {
  const fk = await tx.all<{ table: string }>('PRAGMA foreign_key_check');
  if (fk.length > 0) invalid(`Broken reference in ${fk[0]!.table}.`);
  const checks: [string, string][] = [
    ['completion without exactly one positive event', `SELECT c.id FROM completions c WHERE (SELECT COUNT(*) FROM xp_events e WHERE e.completion_id = c.id AND e.reason = 'completion') != 1`],
    ['event amount differs from completion', `SELECT e.id FROM xp_events e JOIN completions c ON c.id = e.completion_id WHERE e.reason = 'completion' AND e.delta != c.amount`],
    ['reversal without matching event', `SELECT r.id FROM xp_events r LEFT JOIN xp_events t ON t.id = r.reverses_event_id WHERE r.reason = 'reversal' AND (t.id IS NULL OR t.reason != 'completion' OR r.delta != -t.delta OR t.completion_id != r.completion_id)`],
    ['reversed completion without reversal event', `SELECT c.id FROM completions c WHERE c.reversed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM xp_events e WHERE e.completion_id = c.id AND e.reason = 'reversal')`],
    ['active completion with reversal event', `SELECT c.id FROM completions c WHERE c.reversed_at IS NULL AND EXISTS (SELECT 1 FROM xp_events e WHERE e.completion_id = c.id AND e.reason = 'reversal')`],
    ['quest status inconsistent with completion', `SELECT q.id FROM quests q LEFT JOIN completions c ON c.quest_id = q.id AND c.reversed_at IS NULL
        WHERE (q.status IN ('completed','partial') AND (c.id IS NULL OR (q.status = 'completed') != (c.quality = 'full'))) OR (q.status NOT IN ('completed','partial') AND c.id IS NOT NULL)`],
    ['negative lifetime XP', `SELECT profile_id FROM xp_events GROUP BY profile_id HAVING SUM(delta) < 0`],
    ['daily cap exceeded', `SELECT profile_id FROM xp_events GROUP BY profile_id, original_local_date HAVING SUM(delta) > 150`],
    ['XP event for foreign profile', `SELECT e.id FROM xp_events e WHERE e.profile_id NOT IN (SELECT id FROM profiles)`],
  ];
  for (const [label, sql] of checks) {
    const bad = await tx.first<Record<string, unknown>>(`${sql} LIMIT 1`);
    if (bad) invalid(`Ledger check failed: ${label}.`);
  }
}

async function wipe(tx: SqlExecutor): Promise<void> {
  for (const t of [...USER_TABLES].reverse()) await tx.run(`DELETE FROM ${t}`);
  await tx.run('DELETE FROM operations');
}

/**
 * Import into an empty installation, or explicit full replace (caller must have saved a backup).
 * No merge in G1. Atomic: any validation failure rolls back and previous data stays intact.
 */
export async function importProfile(
  ctx: AppContext,
  text: string,
  options: { replace: boolean; appVersion: string; backup?: (json: string) => Promise<void> },
): Promise<{ profileId: string; rows: number }> {
  const file = parseExport(text);
  const existing = await getProfile(ctx.db);
  if (existing && !options.replace) throw new AppError('import_not_empty', 'This device already has a profile. Use full replace.');
  if (existing && options.replace) {
    if (!options.backup) throw new AppError('invalid_input', 'A pre-import backup is required for full replace.');
    await options.backup(await exportProfile(ctx, options.appVersion));
  }
  return write(ctx, async (tx) => {
    await wipe(tx);
    // References (e.g. rescheduled_from, reverses_event_id) are checked once at the end via foreign_key_check.
    await tx.exec('PRAGMA defer_foreign_keys = ON');
    let rows = 0;
    for (const t of USER_TABLES) {
      const allowed = await columnsOf(tx, t);
      for (const row of file.tables[t] ?? []) {
        const cols = Object.keys(row);
        if (cols.length === 0 || cols.some((c) => !allowed.has(c))) invalid(`Unknown column in ${t}.`);
        const values = cols.map((c) => {
          const v = row[c];
          if (v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) return v;
          invalid(`Invalid value type in ${t}.${c}.`);
        });
        try {
          await tx.run(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${placeholders(cols.length)})`, values);
        } catch (e) {
          invalid(`Row rejected in ${t}: ${e instanceof Error ? e.message : String(e)}`);
        }
        rows++;
      }
    }
    await verifyLedger(tx);
    const profile = await getProfile(tx);
    if (!profile) invalid('Missing profile.');
    return { profileId: profile.id, rows };
  });
}

/** Clears every user table and operation log. Caller also deletes files, caches and the demo database. */
export async function resetProfile(ctx: AppContext): Promise<void> {
  await write(ctx, async (tx) => {
    await wipe(tx);
    await tx.run("DELETE FROM app_meta WHERE key != 'schema_note'");
  });
}

export async function isEmpty(ctx: AppContext): Promise<boolean> {
  const counts = await Promise.all(USER_TABLES.map((t) => ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`)));
  return counts.every((c) => (c?.n ?? 0) === 0);
}
