import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import type { Database } from './db';
import { createSqlJsDatabase } from './sqljsDatabase';

// Web preview only (not an acceptance target): SQLite compiled to WebAssembly (inlined), persisted to localStorage.
// Avoids expo-sqlite's SharedArrayBuffer/COOP requirements so the preview runs from a single offline file.

const KEY = (name: string) => `become-db:${name}`;

function load(name: string): Uint8Array | undefined {
  try {
    const b64 = globalThis.localStorage?.getItem(KEY(name));
    if (!b64) return undefined;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return undefined;
  }
}

function save(name: string, bytes: Uint8Array) {
  try {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    globalThis.localStorage?.setItem(KEY(name), btoa(s));
  } catch {
    // Storage may be unavailable or full: the session keeps working in memory.
  }
}

export async function openAppDatabase(name: string): Promise<Database> {
  const SQL = await initSqlJs();
  return createSqlJsDatabase(SQL, load(name), name, (raw) => {
    save(name, raw.export());
    // sql.js export() re-opens the handle and resets pragmas.
    raw.exec('PRAGMA foreign_keys = ON;');
  });
}

export async function deleteAppDatabase(name: string): Promise<void> {
  try {
    globalThis.localStorage?.removeItem(KEY(name));
  } catch {
    // ignore
  }
}
