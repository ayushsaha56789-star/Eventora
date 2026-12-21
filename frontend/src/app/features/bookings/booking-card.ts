import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking, Party } from '../../core/api/api.models';
import { EvDatePipe, EvTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BookingStatusBadge, PaymentStatusBadge } from '../../shared/ui/booking-badges';
import { DemoBadge } from '../../shared/ui/demo-badge';

/** Where each party opens a booking. */
export function bookingLink(viewer: Party, id: number): string {
  return `${viewer === 'VENDOR' ? '/vendor' : '/app'}/bookings/${id}`;
}

/**
 * One booking in a list. The customer sees the vendor; the vendor sees the customer and their
 * event. The amount is the agreed one, or else the estimate (labelled as such).
 */
@Component({
  selector: 'ev-booking-card',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvTimePipe,
    MoneyPipe,
    BookingStatusBadge,
    PaymentStatusBadge,
    DemoBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let b = booking();
    <a
      [routerLink]="link()"
      class="card flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5 focus-visible:-translate-y-0.5"
    >
      <div class="flex items-start gap-3">
        <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-lavender text-brand-700">
          <svg [lucideIcon]="viewer() === 'VENDOR' ? 'calendar-heart' : b.vendor.primaryCategory.icon || 'store'" [size]="20"></svg>
        </span>
        <div class="min-w-0 flex-1">
          <h3 class="font-bold text-ink">
            {{ viewer() === 'VENDOR' ? b.customer.name : b.vendor.businessName }}
          </h3>
          <p class="text-sm text-ink-soft">
            @if (viewer() === 'VENDOR' || showEvent()) {
              {{ b.event.title }} ·
            }
            {{ b.servicePackage ? b.servicePackage.name : ('bookings.card.quoteRequest' | translate) }}
          </p>
        </div>
        <span class="text-xs font-bold text-ink-mute">{{ b.bookingRef }}</span>
      </div>

      <div class="flex flex-wrap gap-2">
        <ev-booking-status [status]="b.status" />
        @if (b.paymentStatus !== 'NOT_REQUIRED') {
          <ev-payment-status [status]="b.paymentStatus" />
        }
        @if (b.unreadMessages > 0) {
          <span class="badge bg-brand-600 text-white">
            <svg lucideIcon="message-square" [size]="13"></svg>
            {{ 'bookings.card.unread' | translate: { count: b.unreadMessages } }}
          </span>
        }
        @if (b.demo) {
          <ev-demo-badge />
        }
      </div>

      <dl class="mt-auto grid gap-1.5 text-sm text-ink-soft">
        <div class="flex items-center gap-2">
          <dt class="sr-only">{{ 'bookings.fields.when' | translate }}</dt>
          <svg lucideIcon="calendar" [size]="15" aria-hidden="true"></svg>
          <dd>
            {{ b.date | evDate: 'long' }} ·
            @if (b.allDay || !b.startTime) {
              {{ 'bookings.allDay' | translate }}
            } @else {
              {{ b.startTime | evTime }} – {{ b.endTime ? (b.endTime | evTime) : ('calendar.midnight' | translate) }}
            }
          </dd>
        </div>
        @if (amount(); as a) {
          <div class="flex items-center gap-2">
            <dt class="sr-only">{{ a.labelKey | translate }}</dt>
            <svg lucideIcon="indian-rupee" [size]="15" aria-hidden="true"></svg>
            <dd>
              <span class="font-bold text-ink">{{ a.value | money }}</span>
              <span class="text-ink-mute"> · {{ a.labelKey | translate }}</span>
            </dd>
          </div>
        }
      </dl>
    </a>
  `,
})
export class BookingCard {
  readonly booking = input.required<Booking>();
  /** Who is looking: decides the link and which party is named. */
  readonly viewer = input<Party>('CUSTOMER');
  /** Customers' lists across events name the event too. */
  readonly showEvent = input(false);

  protected readonly link = computed(() => bookingLink(this.viewer(), this.booking().id));
  protected readonly amount = computed(() => {
    const b = this.booking();
    if (b.agreedAmount !== null) {
      return { value: b.agreedAmount, labelKey: 'bookings.card.agreed' };
    }
    if (b.estimatedAmount !== null) {
      return { value: b.estimatedAmount, labelKey: 'bookings.card.estimate' };
    }
    return null;
  });
}
