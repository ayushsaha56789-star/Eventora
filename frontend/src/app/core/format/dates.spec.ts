import {
  INDIA_TIME_ZONE,
  addDays,
  addMonths,
  addYears,
  daysBetween,
  firstDayOf,
  formatDate,
  formatDateTime,
  formatMonth,
  formatRelative,
  formatTime,
  indiaToday,
  isIsoDate,
  lastDayOf,
  localeOf,
  minutesOf,
  monthGrid,
  monthOf,
  toHm,
} from './dates';

describe('indiaToday', () => {
  it('uses the date in India, whatever the browser time zone', () => {
    expect(INDIA_TIME_ZONE).toBe('Asia/Kolkata');
    // 23:59:59 and 00:00 in India (UTC+5:30).
    expect(indiaToday(new Date('2026-12-21T18:29:59Z'))).toBe('2026-12-21');
    expect(indiaToday(new Date('2026-12-21T18:30:00Z'))).toBe('2026-12-22');
    expect(indiaToday(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01');
  });

  it('defaults to now', () => {
    expect(isIsoDate(indiaToday())).toBe(true);
  });
});

describe('isIsoDate', () => {
  it('accepts real calendar dates written as YYYY-MM-DD', () => {
    expect(isIsoDate('2027-01-09')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-12-31')).toBe(true);
  });

  it('rejects impossible dates', () => {
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(isIsoDate('2027-04-31')).toBe(false);
    expect(isIsoDate('2027-13-01')).toBe(false);
    expect(isIsoDate('2027-00-10')).toBe(false);
    expect(isIsoDate('2027-01-00')).toBe(false);
  });

  it('rejects other shapes and missing values', () => {
    for (const value of ['2027-1-9', '09-01-2027', '2027-01-09T00:00:00Z', ' 2027-01-09', 'soon', '', null, undefined]) {
      expect(isIsoDate(value)).toBe(false);
    }
  });
});

describe('addDays', () => {
  it('moves across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2026-12-21', 365)).toBe('2027-12-21');
    expect(addDays('2026-12-21', 0)).toBe('2026-12-21');
  });

  it('is not shifted by daylight saving or the local time zone', () => {
    // Late March and late October are when European clocks change.
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-31', 1)).toBe('2027-11-01');
  });

  it('refuses something that is not a date', () => {
    expect(() => addDays('tomorrow', 1)).toThrow('Not a date: tomorrow');
  });
});

describe('addYears', () => {
  it('keeps the day of the month', () => {
    expect(addYears('2026-12-21', 3)).toBe('2029-12-21');
    expect(addYears('2026-12-21', -1)).toBe('2025-12-21');
  });

  it('turns 29 February into 28 February in a non-leap year', () => {
    expect(addYears('2028-02-29', 1)).toBe('2029-02-28');
    expect(addYears('2028-02-29', 4)).toBe('2032-02-29');
  });
});

describe('daysBetween', () => {
  it('counts whole days, negative when the second date is earlier', () => {
    expect(daysBetween('2026-12-21', '2027-01-01')).toBe(11);
    expect(daysBetween('2027-01-01', '2026-12-21')).toBe(-11);
    expect(daysBetween('2026-12-21', '2026-12-21')).toBe(0);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
  });
});

describe('months', () => {
  it('reads the month of a date', () => {
    expect(monthOf('2026-12-21')).toBe('2026-12');
  });

  it('adds and subtracts months across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-12', 36)).toBe('2029-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(addMonths('2026-03', 0)).toBe('2026-03');
  });

  it('finds the first and last day of a month', () => {
    expect(firstDayOf('2027-02')).toBe('2027-02-01');
    expect(lastDayOf('2027-02')).toBe('2027-02-28');
    expect(lastDayOf('2028-02')).toBe('2028-02-29');
    expect(lastDayOf('2026-12')).toBe('2026-12-31');
    expect(lastDayOf('2027-04')).toBe('2027-04-30');
  });
});

describe('monthGrid', () => {
  function dates(weeks: ReturnType<typeof monthGrid>): string[][] {
    return weeks.map((w) => w.map((c) => c.date));
  }

  it('starts weeks on Monday and pads with the days of the months either side', () => {
    // 1 December 2026 is a Tuesday.
    const weeks = monthGrid('2026-12');
    expect(weeks).toHaveLength(5);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0]).toEqual({ date: '2026-11-30', day: 30, inMonth: false });
    expect(weeks[0][1]).toEqual({ date: '2026-12-01', day: 1, inMonth: true });
    expect(weeks[4].map((c) => c.day)).toEqual([28, 29, 30, 31, 1, 2, 3]);
    expect(weeks[4].map((c) => c.inMonth)).toEqual([true, true, true, true, false, false, false]);
    expect(weeks.flat().filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('needs no padding for a 28-day month that starts on a Monday', () => {
    const weeks = monthGrid('2027-02');
    expect(dates(weeks).map((w) => [w[0], w[6]])).toEqual([
      ['2027-02-01', '2027-02-07'],
      ['2027-02-08', '2027-02-14'],
      ['2027-02-15', '2027-02-21'],
      ['2027-02-22', '2027-02-28'],
    ]);
    expect(weeks.flat().every((c) => c.inMonth)).toBe(true);
  });

  it('uses six weeks when a month starts on a Sunday and runs into a seventh row', () => {
    // 1 November 2026 is a Sunday; 30 November is a Monday.
    const weeks = monthGrid('2026-11');
    expect(weeks).toHaveLength(6);
    expect(weeks[0][0].date).toBe('2026-10-26');
    expect(weeks[0][6]).toEqual({ date: '2026-11-01', day: 1, inMonth: true });
    expect(weeks[5][0]).toEqual({ date: '2026-11-30', day: 30, inMonth: true });
    expect(weeks[5][6]).toEqual({ date: '2026-12-06', day: 6, inMonth: false });
  });
});

describe('toHm and minutesOf', () => {
  it('reads HH:mm and HH:mm:ss', () => {
    expect(toHm('17:00:00')).toBe('17:00');
    expect(toHm('09:30')).toBe('09:30');
    expect(minutesOf('00:00')).toBe(0);
    expect(minutesOf('17:30:45')).toBe(1050);
    expect(minutesOf('23:59')).toBe(1439);
  });

  it('gives null for anything that is not a time of day', () => {
    for (const value of ['9:30', '24:00', '23:60', '12:00:60', '17:00:00.000', '5 pm', '', null, undefined]) {
      expect(toHm(value)).toBeNull();
      expect(minutesOf(value)).toBeNull();
    }
  });
});

describe('localeOf', () => {
  it('uses the Indian variant of each language', () => {
    expect(localeOf('en')).toBe('en-IN');
    expect(localeOf('hi')).toBe('hi-IN');
  });
});

describe('formatDate', () => {
  it('formats a calendar date in each style', () => {
    expect(formatDate('2027-01-09', 'en')).toBe('9 Jan 2027');
    expect(formatDate('2027-01-09', 'en', 'medium')).toBe('9 Jan 2027');
    expect(formatDate('2027-01-09', 'en', 'long')).toBe('Saturday, 9 January 2027');
    expect(formatDate('2027-01-09', 'en', 'short')).toBe('9 Jan');
    expect(formatDate('2027-01-09', 'en', 'month')).toBe('January 2027');
    expect(formatDate('2027-01-09', 'en', 'weekday')).toBe('Sat');
  });

  it('never moves the first or last day of a month to its neighbour', () => {
    expect(formatDate('2027-01-01', 'en')).toBe('1 Jan 2027');
    expect(formatDate('2026-12-31', 'en')).toBe('31 Dec 2026');
  });

  it('follows the language', () => {
    expect(formatDate('2027-01-09', 'hi')).toBe('9 जन॰ 2027');
    expect(formatDate('2027-01-09', 'hi', 'month')).toBe('जनवरी 2027');
  });

  it('is empty for a missing or invalid date', () => {
    for (const value of [null, undefined, '', '2027-02-30', '2027-01-09T10:00:00Z']) {
      expect(formatDate(value, 'en')).toBe('');
    }
  });
});

describe('formatMonth', () => {
  it('names the month and year', () => {
    expect(formatMonth('2027-01', 'en')).toBe('January 2027');
    expect(formatMonth('2026-12', 'en')).toBe('December 2026');
    expect(formatMonth('2027-01', 'hi')).toBe('जनवरी 2027');
  });
});

describe('formatTime', () => {
  it('shows a 12-hour time', () => {
    expect(formatTime('17:00:00', 'en')).toBe('5:00 pm');
    expect(formatTime('00:05', 'en')).toBe('12:05 am');
    expect(formatTime('12:00', 'en')).toBe('12:00 pm');
    expect(formatTime('09:30', 'en')).toBe('9:30 am');
  });

  it('is empty for something that is not a time', () => {
    expect(formatTime(null, 'en')).toBe('');
    expect(formatTime(undefined, 'en')).toBe('');
    expect(formatTime('25:00', 'en')).toBe('');
  });
});

describe('formatDateTime', () => {
  it('shows an instant in India time', () => {
    expect(formatDateTime('2026-12-19T11:34:00Z', 'en')).toBe('19 Dec 2026, 5:04 pm');
    // 19:00 UTC on New Year's Eve is already 12:30 am on 1 January in India.
    expect(formatDateTime('2026-12-31T19:00:00Z', 'en')).toBe('1 Jan 2027, 12:30 am');
    expect(formatDateTime('2026-12-19T17:04:00+05:30', 'en')).toBe('19 Dec 2026, 5:04 pm');
  });

  it('follows the language', () => {
    expect(formatDateTime('2026-12-19T11:34:00Z', 'hi')).toContain('दिस॰ 2026');
  });

  it('is empty for a missing or unreadable instant', () => {
    expect(formatDateTime(null, 'en')).toBe('');
    expect(formatDateTime(undefined, 'en')).toBe('');
    expect(formatDateTime('', 'en')).toBe('');
    expect(formatDateTime('not a date', 'en')).toBe('');
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();

  it('says "now" for the last minute', () => {
    expect(formatRelative(ago(0), 'en', now)).toBe('now');
    expect(formatRelative(ago(59), 'en', now)).toBe('now');
    expect(formatRelative(ago(-30), 'en', now)).toBe('now');
  });

  it('uses minutes, hours and days within a week', () => {
    expect(formatRelative(ago(60), 'en', now)).toBe('1 minute ago');
    expect(formatRelative(ago(5 * 60), 'en', now)).toBe('5 minutes ago');
    expect(formatRelative(ago(2 * 3600), 'en', now)).toBe('2 hours ago');
    expect(formatRelative(ago(86_400), 'en', now)).toBe('yesterday');
    expect(formatRelative(ago(6 * 86_400), 'en', now)).toBe('6 days ago');
    expect(formatRelative(ago(-3 * 86_400), 'en', now)).toBe('in 3 days');
  });

  it('never rounds up into the next unit', () => {
    expect(formatRelative(ago(59 * 60 + 40), 'en', now)).toBe('59 minutes ago');
    expect(formatRelative(ago(23 * 3600 + 50 * 60), 'en', now)).toBe('23 hours ago');
    expect(formatRelative(ago(5 * 60 + 50), 'en', now)).toBe('5 minutes ago');
  });

  it('shows the date and time from a week on', () => {
    expect(formatRelative(ago(7 * 86_400), 'en', now)).toBe('14 Dec 2026, 5:30 pm');
    expect(formatRelative(ago(-7 * 86_400), 'en', now)).toBe('28 Dec 2026, 5:30 pm');
  });

  it('follows the language', () => {
    expect(formatRelative(ago(86_400), 'hi', now)).toBe('कल');
  });

  it('is empty for a missing or unreadable instant', () => {
    expect(formatRelative(null, 'en', now)).toBe('');
    expect(formatRelative('yesterday', 'en', now)).toBe('');
  });
});
