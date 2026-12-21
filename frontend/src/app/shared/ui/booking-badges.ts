import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BookingStatus, PaymentStatus } from '../../core/api/api.models';

const STATUS_TONES: Record<BookingStatus, string> = {
  REQUESTED: 'bg-warning-soft text-warning',
  QUOTATION_SENT: 'bg-lavender text-brand-700',
  ACCEPTED: 'bg-brand-100 text-brand-800',
  CONFIRMED: 'bg-success-soft text-success',
  COMPLETED: 'bg-success-strong text-white',
  CANCELLED: 'bg-danger-soft text-danger',
  REJECTED: 'bg-danger-soft text-danger',
};

const PAYMENT_TONES: Record<PaymentStatus, string> = {
  NOT_REQUIRED: 'bg-cream text-ink-mute ring-1 ring-line',
  PENDING: 'bg-warning-soft text-warning',
  ADVANCE_PAID: 'bg-lavender text-brand-700',
  PARTIALLY_PAID: 'bg-lavender text-brand-700',
  FULLY_PAID: 'bg-success-soft text-success',
  REFUNDED: 'bg-blush text-ink',
};

/** A booking's status as a coloured label. */
@Component({
  selector: 'ev-booking-status',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="tone()">{{ 'bookings.status.' + status() | translate }}</span>`,
})
export class BookingStatusBadge {
  readonly status = input.required<BookingStatus>();
  protected readonly tone = computed(() => STATUS_TONES[this.status()] ?? 'bg-cream text-ink');
}

/** Where payments stand, worked out by the backend from confirmed payment records. */
@Component({
  selector: 'ev-payment-status',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="tone()">{{ 'bookings.paymentStatus.' + status() | translate }}</span>`,
})
export class PaymentStatusBadge {
  readonly status = input.required<PaymentStatus>();
  protected readonly tone = computed(() => PAYMENT_TONES[this.status()] ?? 'bg-cream text-ink');
}
