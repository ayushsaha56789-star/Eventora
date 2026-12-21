import { InjectionToken } from '@angular/core';
import { Booking, Party } from '../../core/api/api.models';

/** How many bookings the inbox loads (the API's largest page). */
export const INBOX_SIZE = 50;

/**
 * How long after opening a conversation the inbox reloads, so the badge of the conversation the
 * thread just marked as read clears. Opening the thread is what marks it read on the server, and
 * the thread component has no "loaded" signal, so the reload waits a moment. Tests use 0.
 */
export const INBOX_REFRESH_DELAY_MS = new InjectionToken<number>('INBOX_REFRESH_DELAY_MS', {
  providedIn: 'root',
  factory: () => 1500,
});

/** The person on the other side of the booking: the customer for vendors, the vendor for customers. */
export function otherPartyName(booking: Booking, viewer: Party): string {
  return viewer === 'VENDOR' ? booking.customer.name : booking.vendor.businessName;
}

/** Unread conversations first, then the most recently updated. */
export function sortConversations(items: readonly Booking[]): Booking[] {
  return [...items].sort((a, b) => {
    const unreadA = a.unreadMessages > 0 ? 1 : 0;
    const unreadB = b.unreadMessages > 0 ? 1 : 0;
    if (unreadA !== unreadB) {
      return unreadB - unreadA;
    }
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || b.id - a.id;
  });
}

/** Lower case, trimmed, with accents and runs of spaces flattened, for a forgiving search. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Matches the other party's name, the event title or the booking reference. */
export function matchesSearch(booking: Booking, viewer: Party, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) {
    return true;
  }
  return [otherPartyName(booking, viewer), booking.event.title, booking.bookingRef].some((field) =>
    normalizeSearch(field ?? '').includes(q),
  );
}

/** "Asha Verma" → "AV"; "Beat Bazaar DJs" → "BB". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w.length > 0);
  return words
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? '')
    .join('')
    .toUpperCase();
}

const AVATAR_TONES = [
  'from-brand-500 to-accent-500',
  'from-accent-500 to-pop-400',
  'from-brand-600 to-brand-400',
  'from-pop-400 to-accent-600',
  'from-brand-400 to-accent-400',
] as const;

/** A steady gradient per booking, so each conversation is easy to spot again. */
export function avatarTone(id: number): string {
  return AVATAR_TONES[Math.abs(id) % AVATAR_TONES.length];
}
