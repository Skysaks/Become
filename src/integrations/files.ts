import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const PREFIX = 'become-';

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/** Writes the export to the cache directory and opens the system share sheet. */
export async function shareExport(json: string): Promise<'shared' | 'copied' | 'unavailable'> {
  if (Platform.OS === 'web') {
    // Downloads are refused in sandboxed frames: copy first, download as a fallback.
    try {
      await navigator.clipboard.writeText(json);
      return 'copied';
    } catch {
      downloadOnWeb(json, `${PREFIX}export-${stamp()}.json`);
      return 'shared';
    }
  }
  const file = new File(Paths.cache, `${PREFIX}export-${stamp()}.json`);
  file.create({ overwrite: true });
  await file.write(json);
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'BECOME export', UTI: 'public.json' });
  return 'shared';
}

/** Saves a pre-import backup in the app's private documents directory. */
export async function saveBackup(json: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const file = new File(Paths.document, `${PREFIX}backup-${stamp()}.json`);
  file.create({ overwrite: true });
  await file.write(json);
}

export async function pickImportText(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (Platform.OS === 'web') {
    const f = (asset as unknown as { file?: Blob }).file;
    return f ? await f.text() : null;
  }
  return new File(asset.uri).text();
}

/** Removes every file BECOME created (exports, backups, picked copies). */
export function deleteAppFiles(): void {
  if (Platform.OS === 'web') return;
  for (const dir of [Paths.cache, Paths.document] as Directory[]) {
    try {
      for (const item of dir.list()) {
        if (item instanceof File && (item.name.startsWith(PREFIX) || dir === Paths.cache && item.name.endsWith('.json'))) item.delete();
      }
    } catch {
      // Directory may not exist yet.
    }
  }
}

function downloadOnWeb(text: string, name: string): void {
  const g = globalThis as unknown as { document?: { createElement(t: string): { href: string; download: string; click(): void } }; URL?: { createObjectURL(b: Blob): string } };
  if (!g.document || !g.URL) return;
  const a = g.document.createElement('a');
  a.href = g.URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
}
