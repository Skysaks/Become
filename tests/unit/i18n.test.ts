import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { formatLocalDate, placeholdersOf, translate } from '@/i18n';
import { en, fr, type StringKey } from '@/i18n/strings';
import { ACHIEVEMENTS } from '@/domain/achievements';
import { DIMENSIONS, EFFORTS } from '@/domain/types';
import { TITLES } from '@/domain/titles';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe('EN/FR completeness (A03, A38)', () => {
  it('every key has a non-empty French translation with the same placeholders', () => {
    for (const key of Object.keys(en) as StringKey[]) {
      if (key === 'outcome.trend.n/a') continue;
      expect(fr[key]).toBeTruthy();
      expect(placeholdersOf(fr[key])).toEqual(placeholdersOf(en[key]));
    }
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  });

  it('covers every dimension, effort, title and achievement', () => {
    for (const d of DIMENSIONS) expect(en[`dim.${d}` as StringKey]).toBeTruthy();
    for (const e of EFFORTS) expect(en[`effort.${e}` as StringKey]).toBeTruthy();
    for (const t of TITLES) expect(en[`title.${t}` as StringKey]).toBeTruthy();
    for (const a of ACHIEVEMENTS) {
      expect(en[`ach.${a.id}` as StringKey]).toBeTruthy();
      expect(en[`ach.${a.id}.desc` as StringKey]).toBeTruthy();
    }
  });

  it('every literal t("…") key used in the app exists', () => {
    const root = join(__dirname, '../..');
    const files = [...walk(join(root, 'app')), ...walk(join(root, 'src'))];
    const missing: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_./-]+)'/g)) if (!(m[1]! in en)) missing.push(`${f}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });

  it('interpolates and formats calendar dates without time-zone shifts', () => {
    expect(translate('fr', 'today.campaignDay', { day: 3, total: 30 })).toBe('Jour 3 sur 30');
    expect(formatLocalDate('en', '2026-12-31')).toMatch(/31/);
    expect(formatLocalDate('fr', '2026-01-01', 'long')).toMatch(/1/);
  });
});
