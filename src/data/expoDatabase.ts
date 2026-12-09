import * as SQLite from 'expo-sqlite';
import { Mutex, type Database, type SqlExecutor, type SqlValue } from './db';

function executor(db: SQLite.SQLiteDatabase): SqlExecutor {
  return {
    async run(sql, params = []) {
      const r = await db.runAsync(sql, params as SqlValue[]);
      return { changes: r.changes };
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      return db.getAllAsync<T>(sql, params as SqlValue[]);
    },
    async first<T>(sql: string, params: readonly SqlValue[] = []) {
      return (await db.getFirstAsync<T>(sql, params as SqlValue[])) ?? null;
    },
    async exec(sql) {
      await db.execAsync(sql);
    },
  };
}

/**
 * expo-sqlite adapter. Uses withTransactionAsync (same connection, so PRAGMA foreign_keys applies)
 * and serializes ALL access through a mutex, so nothing can join a transaction by accident.
 */
export async function openExpoDatabase(name: string): Promise<Database> {
  const raw = await SQLite.openDatabaseAsync(name);
  await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const mutex = new Mutex();
  const direct = executor(raw);
  return {
    name,
    run: (sql, params) => mutex.run(() => direct.run(sql, params)),
    all: (sql, params) => mutex.run(() => direct.all(sql, params)),
    first: (sql, params) => mutex.run(() => direct.first(sql, params)),
    exec: (sql) => mutex.run(() => direct.exec(sql)),
    transaction: (fn) =>
      mutex.run(async () => {
        let result: Awaited<ReturnType<typeof fn>> | undefined;
        await raw.withTransactionAsync(async () => {
          result = await fn(direct);
        });
        return result as Awaited<ReturnType<typeof fn>>;
      }),
    close: () => mutex.run(() => raw.closeAsync()),
  };
}

export async function deleteExpoDatabase(name: string): Promise<void> {
  try {
    await SQLite.deleteDatabaseAsync(name);
  } catch {
    // Missing file is fine.
  }
}
