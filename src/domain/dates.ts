import type { LocalDate } from './types';

// Calendar arithmetic is done on civil day numbers, never on 24h durations,
// so DST transitions can never create duplicate or missing local dates.

const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseLocalDate(d: LocalDate): { y: number; m: number; day: number } {
  const match = LOCAL_DATE_RE.exec(d);
  if (!match) throw new Error(`Invalid local date: ${d}`);
  return { y: Number(match[1]), m: Number(match[2]), day: Number(match[3]) };
}

export function isValidLocalDate(d: unknown): d is LocalDate {
  if (typeof d !== 'string' || !LOCAL_DATE_RE.test(d)) return false;
  const { y, m, day } = parseLocalDate(d);
  if (m < 1 || m > 12 || day < 1) return false;
  return day <= daysInMonth(y, m);
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
}

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
export function toEpochDay(d: LocalDate): number {
  const { y: y0, m, day } = parseLocalDate(d);
  const y = m <= 2 ? y0 - 1 : y0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromEpochDay(n: number): LocalDate {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const year = m <= 2 ? y + 1 : y;
  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addDays(d: LocalDate, n: number): LocalDate {
  return fromEpochDay(toEpochDay(d) + n);
}

/** Calendar days from a to b (b - a). */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return toEpochDay(b) - toEpochDay(a);
}

export function compareLocalDate(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(d: LocalDate): number {
  return (((toEpochDay(d) + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}

/** Monday of the ISO week containing d. */
export function startOfIsoWeek(d: LocalDate): LocalDate {
  const wd = weekdayOf(d);
  const offset = wd === 0 ? 6 : wd - 1;
  return addDays(d, -offset);
}

/** Inclusive date range. */
export function dateRange(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  const a = toEpochDay(from);
  const b = toEpochDay(to);
  for (let i = a; i <= b; i++) out.push(fromEpochDay(i));
  return out;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(0);
    return true;
  } catch {
    return false;
  }
}

function partsOf(instantMs: number, timeZone: string) {
  if (!isValidTimeZone(timeZone)) {
    // Runtime without IANA time-zone support (or unknown zone): fall back to the device's own zone,
    // which is the zone the campaign was created in for virtually every user.
    const d = new Date(instantMs);
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds() };
  }
  const parts = formatterFor(timeZone).formatToParts(new Date(instantMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? NaN);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute'), s: get('second') };
}

/** The calendar date of an instant in an IANA time zone. */
export function localDateOf(instantMs: number, timeZone: string): LocalDate {
  const p = partsOf(instantMs, timeZone);
  return `${String(p.y).padStart(4, '0')}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** UTC offset in minutes at an instant (e.g. +60 for Paris in winter). Stored as a snapshot with events. */
export function utcOffsetMinutes(instantMs: number, timeZone: string): number {
  const p = partsOf(instantMs, timeZone);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  const truncated = Math.floor(instantMs / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

/** Calendar date as a UTC-midnight Date, for display with timeZone: 'UTC' only. */
export function localDateToDisplayDate(d: LocalDate): Date {
  const { y, m, day } = parseLocalDate(d);
  return new Date(Date.UTC(y, m - 1, day));
}
