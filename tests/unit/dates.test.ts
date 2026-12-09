import {
  addDays,
  dateRange,
  diffDays,
  fromEpochDay,
  isValidLocalDate,
  isValidTimeZone,
  localDateOf,
  startOfIsoWeek,
  toEpochDay,
  utcOffsetMinutes,
  weekdayOf,
} from '@/domain/dates';

describe('local date arithmetic (A07)', () => {
  it('round-trips epoch days across centuries, leap years and month ends', () => {
    for (let n = toEpochDay('1999-12-25'); n <= toEpochDay('2101-01-05'); n += 1) {
      expect(toEpochDay(fromEpochDay(n))).toBe(n);
    }
    expect(toEpochDay('1970-01-01')).toBe(0);
  });

  it('handles leap day without duplicates or gaps', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2100-02-28', 1)).toBe('2100-03-01'); // 2100 is not a leap year
    expect(isValidLocalDate('2028-02-29')).toBe(true);
    expect(isValidLocalDate('2027-02-29')).toBe(false);
    const range = dateRange('2028-02-27', '2028-03-02');
    expect(range).toEqual(['2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02']);
    expect(new Set(range).size).toBe(range.length);
  });

  it('computes weekdays and ISO week starts', () => {
    expect(weekdayOf('2026-12-09')).toBe(3); // Wednesday
    expect(weekdayOf('1970-01-01')).toBe(4); // Thursday
    expect(startOfIsoWeek('2026-12-09')).toBe('2026-12-07');
    expect(startOfIsoWeek('2026-12-13')).toBe('2026-12-07'); // Sunday belongs to the week starting Monday
    expect(startOfIsoWeek('2026-12-07')).toBe('2026-12-07');
    expect(diffDays('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('time zone attribution (A07)', () => {
  it('maps instants around the Paris spring-forward and fall-back transitions to one local date each', () => {
    // 2026-03-29 02:00 local jumps to 03:00 (UTC 01:00). Every hour of that UTC day stays on its own local date.
    const dates = new Set<string>();
    const start = Date.UTC(2026, 2, 28, 23, 30); // 00:30 local on 03-29 (UTC+1)
    for (let h = 0; h < 24; h++) dates.add(localDateOf(start + h * 3600_000, 'Europe/Paris'));
    expect([...dates]).toEqual(['2026-03-29', '2026-03-30']);
    expect(utcOffsetMinutes(Date.UTC(2026, 2, 29, 0, 30), 'Europe/Paris')).toBe(60);
    expect(utcOffsetMinutes(Date.UTC(2026, 2, 29, 1, 30), 'Europe/Paris')).toBe(120);
    // Fall back 2026-10-25: 03:00 local -> 02:00 (UTC 01:00). 25-hour local day is still one date.
    const fall = new Set<string>();
    const fStart = Date.UTC(2026, 9, 24, 22, 0); // 00:00 local 10-25 (UTC+2)
    for (let m = 0; m < 25 * 60; m += 30) fall.add(localDateOf(fStart + m * 60_000, 'Europe/Paris'));
    expect([...fall]).toEqual(['2026-10-25']);
  });

  it('attributes the same instant to different dates in different zones', () => {
    const instant = Date.UTC(2026, 11, 9, 23, 30);
    expect(localDateOf(instant, 'UTC')).toBe('2026-12-09');
    expect(localDateOf(instant, 'Europe/Paris')).toBe('2026-12-10');
    expect(localDateOf(instant, 'America/New_York')).toBe('2026-12-09');
    expect(localDateOf(instant, 'Pacific/Kiritimati')).toBe('2026-12-10');
  });

  it('validates time zones and falls back to the device zone for invalid ones', () => {
    expect(isValidTimeZone('Europe/Paris')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    const noon = Date.UTC(2026, 0, 1, 12);
    const d = new Date(noon);
    const device = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(localDateOf(noon, 'Mars/Olympus')).toBe(device);
  });
});
