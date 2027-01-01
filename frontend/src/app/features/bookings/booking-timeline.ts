import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BookingHistoryEntry, BookingStatus, HistoryNoteCode, Party } from '../../core/api/api.models';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';

const STATUS_ICONS: Record<BookingStatus, string> = {
  REQUESTED: 'send',
  QUOTATION_SENT: 'file-text',
  ACCEPTED: 'check',
  CONFIRMED: 'calendar-check',
  COMPLETED: 'circle-check-big',
  CANCELLED: 'ban',
  REJECTED: 'circle-x',
};

/** A note the server wrote itself, read so it can be shown in the reader's language. */
export interface SystemNote {
  key: string;
  version: string;
  /** The customer's reason, when a quotation was declined: their own words, shown as written. */
  reason: string | null;
}

/** The translation key for each note code the server sends. */
const NOTE_KEYS: Record<HistoryNoteCode, string> = {
  QUOTATION_SENT: 'bookings.timeline.note.quotationSent',
  QUOTATION_ACCEPTED: 'bookings.timeline.note.quotationAccepted',
  QUOTATION_DECLINED: 'bookings.timeline.note.quotationDeclined',
};

/** Older servers wrote the note as an English sentence: the status change each came with, and its key. */
const SYSTEM_NOTES: Partial<Record<BookingStatus, { pattern: RegExp; key: string }>> = {
  QUOTATION_SENT: { pattern: /^Quotation v(\d+) sent$/, key: 'bookings.timeline.note.quotationSent' },
  ACCEPTED: { pattern: /^Quotation v(\d+) accepted$/, key: 'bookings.timeline.note.quotationAccepted' },
  REJECTED: { pattern: /^Quotation v(\d+) declined: ([\s\S]+)$/, key: 'bookings.timeline.note.quotationDeclined' },
};

/**
 * What the server noted about a quotation, to show in the reader's language. The server sends a
 * `noteCode` and the quotation's version; `note` is then only the customer's reason, if any.
 * Older servers wrote "Quotation v2 sent", "… accepted" and "… declined: <reason>" in English
 * instead: those, and only on the status change they belong to, are read too. Any other note is
 * someone's own words and is shown as written.
 */
export function systemNote(h: BookingHistoryEntry): SystemNote | null {
  const coded = h.noteCode ? NOTE_KEYS[h.noteCode] : undefined;
  if (coded && h.quotationVersion != null) {
    return { key: coded, version: String(h.quotationVersion), reason: h.note?.trim() ? h.note : null };
  }
  const known = SYSTEM_NOTES[h.toStatus];
  const match = h.note && known ? known.pattern.exec(h.note) : null;
  return match && known ? { key: known.key, version: match[1], reason: match[2] ?? null } : null;
}

/** Every status change on a booking, oldest first, with who made it and their note. */
@Component({
  selector: 'ev-booking-timeline',
  imports: [LucideDynamicIcon, TranslatePipe, EvDateTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-card border border-line bg-surface p-6" aria-labelledby="ev-timeline-title">
      <h2 id="ev-timeline-title" class="flex items-center gap-2 font-medium text-ink">
        <svg lucideIcon="history" [size]="18" class="text-ink-mute"></svg>
        {{ 'bookings.timeline.title' | translate }}
      </h2>
      @if (history().length === 0) {
        <p class="mt-3 text-sm text-ink-soft">{{ 'bookings.timeline.empty' | translate }}</p>
      } @else {
        <ol class="mt-4 flex flex-col">
          @for (h of history(); track $index; let last = $last) {
            <li class="relative flex gap-3 pb-5 last:pb-0">
              @if (!last) {
                <span class="absolute top-8 bottom-0 left-4 w-px bg-line" aria-hidden="true"></span>
              }
              <span class="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700" aria-hidden="true">
                <svg [lucideIcon]="icon(h.toStatus)" [size]="16"></svg>
              </span>
              <div class="min-w-0 pt-1 text-sm">
                <p class="font-medium text-ink">
                  @if (h.fromStatus === null) {
                    {{ 'bookings.timeline.created' | translate }}
                  } @else {
                    {{ 'bookings.timeline.changed' | translate: { status: ('bookings.status.' + h.toStatus | translate) } }}
                  }
                </p>
                <p class="text-xs text-ink-mute">
                  {{ 'bookings.timeline.by.' + by(h) | translate }} · {{ h.createdAt | evDateTime }}
                </p>
                @let sys = systemNote(h);
                @if (sys) {
                  <p class="mt-1 text-ink-soft">{{ sys.key | translate: { version: sys.version } }}</p>
                  @if (sys.reason) {
                    <p class="mt-1 break-words whitespace-pre-line text-ink-soft">“{{ sys.reason }}”</p>
                  }
                } @else if (h.note) {
                  <p class="mt-1 break-words whitespace-pre-line text-ink-soft">“{{ h.note }}”</p>
                }
              </div>
            </li>
          }
        </ol>
      }
    </section>
  `,
})
export class BookingTimeline {
  readonly history = input.required<BookingHistoryEntry[]>();
  readonly viewer = input.required<Party>();
  protected readonly systemNote = systemNote;

  protected icon(status: BookingStatus): string {
    return STATUS_ICONS[status] ?? 'circle-dashed';
  }

  /** "you", "the customer", "the vendor", or "a removed account". */
  protected by(h: BookingHistoryEntry): string {
    if (h.changedBy === null) {
      return 'unknown';
    }
    return h.changedBy === this.viewer() ? 'you' : h.changedBy;
  }
}
