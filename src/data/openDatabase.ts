import type { Database } from './db';
import { deleteExpoDatabase, openExpoDatabase } from './expoDatabase';

/** Native (iOS/Android): expo-sqlite file in the app sandbox. */
export function openAppDatabase(name: string): Promise<Database> {
  return openExpoDatabase(name);
}

export function deleteAppDatabase(name: string): Promise<void> {
  return deleteExpoDatabase(name);
}
