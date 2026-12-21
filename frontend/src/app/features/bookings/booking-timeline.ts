import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BookingHistoryEntry, BookingStatus, Party } from '../../core/api/api.models';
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

/** Every status change on a booking, oldest first, with who made it and their note. */
@Component({
  selector: 'ev-booking-timeline',
  imports: [LucideDynamicIcon, TranslatePipe, EvDateTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-3xl border border-line bg-surface p-6" aria-labelledby="ev-timeline-title">
      <h2 id="ev-timeline-title" class="flex items-center gap-2 font-bold text-ink">
        <svg lucideIcon="history" [size]="18" class="text-brand-700"></svg>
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
              <span class="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-lavender text-brand-700" aria-hidden="true">
                <svg [lucideIcon]="icon(h.toStatus)" [size]="16"></svg>
              </span>
              <div class="min-w-0 pt-1 text-sm">
                <p class="font-bold text-ink">
                  @if (h.fromStatus === null) {
                    {{ 'bookings.timeline.created' | translate }}
                  } @else {
                    {{ 'bookings.timeline.changed' | translate: { status: ('bookings.status.' + h.toStatus | translate) } }}
                  }
                </p>
                <p class="text-xs text-ink-mute">
                  {{ 'bookings.timeline.by.' + by(h) | translate }} · {{ h.createdAt | evDateTime }}
                </p>
                @if (h.note) {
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
