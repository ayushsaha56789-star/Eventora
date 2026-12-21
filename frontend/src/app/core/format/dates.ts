import { Language } from '../api/api.models';

/**
 * Dates and times as Eventora uses them: every date (`YYYY-MM-DD`) and time (`HH:mm[:ss]`) from
 * the API is local to India, so date-only values are handled as plain calendar dates (never
 * shifted by the browser's time zone) and instants are shown in India time.
 */
export const INDIA_TIME_ZONE = 'Asia/Kolkata';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

const todayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: INDIA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date in India as `YYYY-MM-DD`. */
export function indiaToday(now: Date = new Date()): string {
  return todayFormat.format(now);
}

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(value: string | null | undefined): value is string {
  const m = value ? ISO_DATE.exec(value) : null;
  if (!m) {
    return false;
  }
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return date.getUTCFullYear() === +m[1] && date.getUTCMonth() === +m[2] - 1 && date.getUTCDate() === +m[3];
}

function toUtc(iso: string): Date {
  const m = ISO_DATE.exec(iso);
  if (!m) {
    throw new Error(`Not a date: ${iso}`);
  }
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = toUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

/** The same day `years` later; 29 February becomes 28 February in a non-leap year (as on the server). */
export function addYears(iso: string, years: number): string {
  const date = toUtc(iso);
  const target = new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth(), 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return fromUtc(target);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** The month of a date as `YYYY-MM`. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + months, 1));
  return fromUtc(date).slice(0, 7);
}

export function firstDayOf(month: string): string {
  return `${month}-01`;
}

export function lastDayOf(month: string): string {
  return addDays(firstDayOf(addMonths(month, 1)), -1);
}

export interface CalendarCell {
  date: string;
  day: number;
  inMonth: boolean;
}

/**
 * The weeks of a month, Monday first, padded with days of the months either side so every week
 * has seven cells.
 */
export function monthGrid(month: string): CalendarCell[][] {
  const first = firstDayOf(month);
  const last = lastDayOf(month);
  const offset = (toUtc(first).getUTCDay() + 6) % 7; // Monday = 0
  let cursor = addDays(first, -offset);
  const weeks: CalendarCell[][] = [];
  while (cursor <= last) {
    const week: CalendarCell[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: cursor, day: toUtc(cursor).getUTCDate(), inMonth: monthOf(cursor) === month });
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** `17:00:00` → `17:00`; null for anything that isn't a time. */
export function toHm(time: string | null | undefined): string | null {
  const m = time ? TIME.exec(time) : null;
  return m ? `${m[1]}:${m[2]}` : null;
}

/** Minutes after midnight for `HH:mm[:ss]`, or null. */
export function minutesOf(time: string | null | undefined): number | null {
  const m = time ? TIME.exec(time) : null;
  return m ? +m[1] * 60 + +m[2] : null;
}

export type DateStyle = 'medium' | 'long' | 'short' | 'month' | 'weekday';

const DATE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  medium: { day: 'numeric', month: 'short', year: 'numeric' },
  long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  short: { day: 'numeric', month: 'short' },
  month: { month: 'long', year: 'numeric' },
  weekday: { weekday: 'short' },
};

const formats = new Map<string, Intl.DateTimeFormat>();

function format(lang: Language, key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const id = `${lang}|${key}`;
  let f = formats.get(id);
  if (!f) {
    f = new Intl.DateTimeFormat(localeOf(lang), options);
    formats.set(id, f);
  }
  return f;
}

export function localeOf(lang: Language): string {
  return lang === 'hi' ? 'hi-IN' : 'en-IN';
}

/** A calendar date: `2027-01-09` → "9 Jan 2027" (medium), "Saturday, 9 January 2027" (long). */
export function formatDate(iso: string | null | undefined, lang: Language, style: DateStyle = 'medium'): string {
  if (!isIsoDate(iso)) {
    return '';
  }
  return format(lang, `d-${style}`, { ...DATE_OPTIONS[style], timeZone: 'UTC' }).format(toUtc(iso));
}

/** A month: `2027-01` → "January 2027". */
export function formatMonth(month: string, lang: Language): string {
  return formatDate(firstDayOf(month), lang, 'month');
}

/** A time of day: `17:00:00` → "5:00 pm". */
export function formatTime(time: string | null | undefined, lang: Language): string {
  const minutes = minutesOf(time);
  if (minutes === null) {
    return '';
  }
  const date = new Date(Date.UTC(1970, 0, 1, Math.floor(minutes / 60), minutes % 60));
  return format(lang, 't', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }).format(date);
}

/** An instant in India time: "19 Dec 2026, 5:04 pm". */
export function formatDateTime(instant: string | null | undefined, lang: Language): string {
  const ms = instant ? Date.parse(instant) : NaN;
  if (Number.isNaN(ms)) {
    return '';
  }
  return format(lang, 'dt', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: INDIA_TIME_ZONE,
  }).format(new Date(ms));
}

/** "2 hours ago", "yesterday"… for recent instants; the date and time after a week. */
export function formatRelative(instant: string | null | undefined, lang: Language, now: Date = new Date()): string {
  const ms = instant ? Date.parse(instant) : NaN;
  if (Number.isNaN(ms)) {
    return '';
  }
  const seconds = Math.round((ms - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs >= 7 * 86_400) {
    return formatDateTime(instant, lang);
  }
  const rtf = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: 'auto' });
  if (abs < 60) {
    return rtf.format(0, 'second');
  }
  // Whole units only (truncated), so 59m40s reads "59 minutes ago", never "60 minutes ago".
  if (abs < 3600) {
    return rtf.format(Math.trunc(seconds / 60), 'minute');
  }
  if (abs < 86_400) {
    return rtf.format(Math.trunc(seconds / 3600), 'hour');
  }
  return rtf.format(Math.trunc(seconds / 86_400), 'day');
}
