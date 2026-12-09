import { localDateToDisplayDate } from '@/domain/dates';
import type { LocalDate, Locale, LocalizedText } from '@/domain/types';
import { en, fr, type StringKey } from './strings';

export type { StringKey } from './strings';

const DICTS: Record<Locale, Record<StringKey, string>> = { en, fr };

export type Params = Record<string, string | number>;

export function translate(locale: Locale, key: StringKey, params?: Params): string {
  const template = DICTS[locale][key] ?? en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (params[name] !== undefined ? String(params[name]) : m));
}

export type Translate = (key: StringKey, params?: Params) => string;

export function makeT(locale: Locale): Translate {
  return (key, params) => translate(locale, key, params);
}

export function pick(text: LocalizedText | null | undefined, locale: Locale): string {
  if (!text) return '';
  return text[locale] || text.en || text.fr || '';
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/** Formats a calendar date without ever shifting it through a time zone. */
export function formatLocalDate(locale: Locale, d: LocalDate, style: 'short' | 'long' | 'weekday' = 'short'): string {
  const key = `${locale}|${style}`;
  let f = dateFormatters.get(key);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions =
      style === 'long'
        ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }
        : style === 'weekday'
          ? { weekday: 'short', day: 'numeric', timeZone: 'UTC' }
          : { day: 'numeric', month: 'short', timeZone: 'UTC' };
    f = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', opts);
    dateFormatters.set(key, f);
  }
  return f.format(localDateToDisplayDate(d));
}

export function formatNumber(locale: Locale, n: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: maxFractionDigits }).format(n);
}

/** Positions of {placeholders}, used by the completeness test. */
export function placeholdersOf(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
}
