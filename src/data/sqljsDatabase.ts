import type { Database as SqlJsDb, SqlJsStatic } from 'sql.js';
import { Mutex, type Database, type SqlExecutor, type SqlValue } from './db';

/**
 * sql.js (SQLite compiled to WASM) adapter with identical semantics to the expo-sqlite adapter.
 * Used by integration tests in Node and by the offline web preview. Not used on device.
 */
export function wrapSqlJs(raw: SqlJsDb, name = 'memory', onCommitRaw?: (raw: SqlJsDb) => void): Database {
  const onCommit = onCommitRaw ? () => onCommitRaw(raw) : undefined;
  raw.exec('PRAGMA foreign_keys = ON;');
  const direct: SqlExecutor = {
    async run(sql, params = []) {
      raw.run(sql, params as SqlValue[]);
      return { changes: raw.getRowsModified() };
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      const stmt = raw.prepare(sql);
      try {
        stmt.bind(params as SqlValue[]);
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
    async first<T>(sql: string, params: readonly SqlValue[] = []) {
      const rows = await direct.all<T>(sql, params);
      return rows[0] ?? null;
    },
    async exec(sql) {
      raw.exec(sql);
    },
  };
  const mutex = new Mutex();
  return {
    name,
    run: (sql, params) => mutex.run(async () => { const r = await direct.run(sql, params); onCommit?.(); return r; }),
    all: (sql, params) => mutex.run(() => direct.all(sql, params)),
    first: (sql, params) => mutex.run(() => direct.first(sql, params)),
    exec: (sql) => mutex.run(async () => { await direct.exec(sql); onCommit?.(); }),
    transaction: (fn) =>
      mutex.run(async () => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(direct);
          raw.exec('COMMIT');
          onCommit?.();
          return result;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      }),
    close: () => mutex.run(async () => raw.close()),
  };
}

export function createSqlJsDatabase(SQL: SqlJsStatic, bytes?: Uint8Array, name?: string, onCommit?: (raw: SqlJsDb) => void): Database {
  return wrapSqlJs(new SQL.Database(bytes), name, onCommit);
}
