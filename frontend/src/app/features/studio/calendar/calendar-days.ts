import { Booking, BusySlot } from '../../../core/api/api.models';
import { MyBusyDay } from '../../../core/api/studio.models';
import { addDays, addMonths, firstDayOf, lastDayOf, monthOf } from '../../../core/format/dates';

/** How far ahead the vendor can look and block: events are planned up to three years ahead. */
export const CALENDAR_MONTHS_AHEAD = 36;

/** What a day means for the vendor. A blocked day can also have confirmed bookings. */
export type DayState = 'past' | 'blocked' | 'booked' | 'free';

/** Past first (never editable), then blocked, then booked, then free. */
export function dayStateOf(date: string, today: string, day: MyBusyDay | undefined): DayState {
  if (date < today) {
    return 'past';
  }
  if (day?.blocked) {
    return 'blocked';
  }
  return day && day.booked.length > 0 ? 'booked' : 'free';
}

/** The day after the vendor blocked it or changed its note (the server's answer wins). */
export function withDay(days: readonly MyBusyDay[], changed: MyBusyDay): MyBusyDay[] {
  const rest = days.filter((d) => d.date !== changed.date);
  return [...rest, changed].sort((a, b) => a.date.localeCompare(b.date));
}

/** The day after unblocking: its confirmed bookings stay, the block and the note go. */
export function withoutBlock(days: readonly MyBusyDay[], date: string): MyBusyDay[] {
  return days.flatMap((d) => {
    if (d.date !== date) {
      return [d];
    }
    return d.booked.length > 0 ? [{ ...d, blocked: false, note: null }] : [];
  });
}

/**
 * Where a key press in the month grid moves to, or null when the key isn't a grid key.
 * Arrows move by a day or a week, Home and End go to the start or end of the week (Monday to
 * Sunday), and Page Up / Page Down go a month back or ahead.
 */
export function moveDate(date: string, key: string): string | null {
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1);
    case 'ArrowRight':
      return addDays(date, 1);
    case 'ArrowUp':
      return addDays(date, -7);
    case 'ArrowDown':
      return addDays(date, 7);
    case 'Home':
      return addDays(date, -weekdayIndex(date));
    case 'End':
      return addDays(date, 6 - weekdayIndex(date));
    case 'PageUp':
      return sameDayIn(date, -1);
    case 'PageDown':
      return sameDayIn(date, 1);
    default:
      return null;
  }
}

/** Monday = 0 … Sunday = 6. */
export function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** The same day of the month `months` away, or that month's last day (31 Jan → 28 Feb). */
function sameDayIn(date: string, months: number): string {
  const month = addMonths(monthOf(date), months);
  const candidate = `${month}-${date.slice(8, 10)}`;
  const last = lastDayOf(month);
  return candidate > last ? last : candidate;
}

/** Keeps a date inside the months the calendar shows. */
export function clampDate(date: string, firstMonth: string, lastMonth: string): string {
  const min = firstDayOf(firstMonth);
  const max = lastDayOf(lastMonth);
  return date < min ? min : date > max ? max : date;
}

/** Confirmed bookings on or after `today` in `month`, soonest first. */
export function upcomingInMonth(bookings: readonly Booking[], month: string, today: string): Booking[] {
  return bookings
    .filter((b) => b.status === 'CONFIRMED' && monthOf(b.date) === month && b.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
}

/** All-day slots first, then by start time. */
export function sortSlots(slots: readonly BusySlot[]): BusySlot[] {
  return [...slots].sort((a, b) => {
    const aAll = a.allDay || !a.startTime;
    const bAll = b.allDay || !b.startTime;
    if (aAll !== bAll) {
      return aAll ? -1 : 1;
    }
    return (a.startTime ?? '').localeCompare(b.startTime ?? '');
  });
}
