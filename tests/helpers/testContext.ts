import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { join } from 'node:path';
import type { AppContext } from '@/application/context';
import { getCatalog } from '@/content/catalog';
import type { Database, SqlExecutor } from '@/data/db';
import { migrate } from '@/data/migrations';
import { createSqlJsDatabase } from '@/data/sqljsDatabase';
import { parseLocalDate, utcOffsetMinutes } from '@/domain/dates';
import type { Clock, IdGenerator } from '@/domain/types';

let SQL: SqlJsStatic | null = null;

export async function sqlJs(): Promise<SqlJsStatic> {
  if (!SQL) SQL = await initSqlJs({ locateFile: (f: string) => join(__dirname, '../../node_modules/sql.js/dist', f) });
  return SQL;
}

export class TestClock implements Clock {
  constructor(public ms: number) {}
  now() {
    return this.ms;
  }
  /** Set to a local wall-clock time in a time zone. */
  setLocal(date: string, hour: number, tz = 'Europe/Paris') {
    const { y, m, day } = parseLocalDate(date);
    const guess = Date.UTC(y, m - 1, day, hour);
    this.ms = guess - utcOffsetMinutes(guess, tz) * 60_000;
  }
  advanceMinutes(n: number) {
    this.ms += n * 60_000;
  }
}

export class SeqIds implements IdGenerator {
  private n = 0;
  constructor(private prefix = 'id') {}
  next() {
    this.n += 1;
    return `${this.prefix}-${String(this.n).padStart(6, '0')}`;
  }
}

export interface TestEnv {
  ctx: AppContext;
  clock: TestClock;
  db: Database;
}

export async function makeEnv(opts: { date?: string; hour?: number; tz?: string; migrateTo?: number } = {}): Promise<TestEnv> {
  const db = createSqlJsDatabase(await sqlJs());
  await migrate(db, opts.migrateTo);
  const clock = new TestClock(0);
  clock.setLocal(opts.date ?? '2026-12-07', opts.hour ?? 9, opts.tz ?? 'Europe/Paris');
  return { db, clock, ctx: { db, clock, ids: new SeqIds(), catalog: getCatalog() } };
}

/** Wraps a database so that a statement matching `pattern` throws (fault injection for rollback tests). */
export function faulty(db: Database, pattern: RegExp): Database {
  const wrapTx = (tx: SqlExecutor): SqlExecutor => ({
    ...tx,
    run: async (sql, params) => {
      if (pattern.test(sql)) throw new Error('Injected failure');
      return tx.run(sql, params);
    },
  });
  return { ...db, transaction: (fn) => db.transaction((tx) => fn(wrapTx(tx))) };
}

export async function count(db: SqlExecutor, table: string, where = '1=1', params: (string | number)[] = []): Promise<number> {
  return (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, params))?.n ?? 0;
}
