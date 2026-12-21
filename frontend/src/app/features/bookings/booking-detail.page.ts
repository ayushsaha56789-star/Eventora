import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, throwError } from 'rxjs';
import { BookingAction, BookingDetail, Party } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BookingApi } from '../../core/api/eventora-api';
import { formatMoney } from '../../core/format/money';
import { TranslatedTitleStrategy } from '../../core/i18n/translated-title.strategy';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDatePipe, EvDateTimePipe, EvTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { BookingStatusBadge, PaymentStatusBadge } from '../../shared/ui/booking-badges';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { ReviewForm } from '../reviews/review-form';
import { ActionErrorAlert, ActionRunner, ReasonForm } from './booking-action';
import { BookingMessages } from './booking-messages';
import { BookingPayments } from './booking-payments';
import { BookingQuotations } from './booking-quotations';
import { BookingTimeline } from './booking-timeline';

/** Actions shown in the action bar (quotations, payments and messages have their own panels). */
const STATUS_ACTIONS: readonly BookingAction[] = ['ACCEPT', 'CONFIRM', 'COMPLETE', 'REJECT', 'CANCEL'];

type ReasonAction = 'REJECT' | 'CANCEL';

/**
 * One booking, for the customer (`/app/bookings/:id`) or the vendor (`/vendor/bookings/:id`):
 * where it stands and what happens next, the buttons the API allows right now, quotations,
 * payment records, messages and the history. Every change comes back from the API as the whole
 * booking, which replaces what is shown.
 */
@Component({
  selector: 'ev-booking-detail-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvTimePipe,
    EvDateTimePipe,
    MoneyPipe,
    PricePipe,
    BookingStatusBadge,
    PaymentStatusBadge,
    DemoBadge,
    EmptyState,
    ErrorState,
    DashboardHeading,
    ActionErrorAlert,
    ReasonForm,
    BookingQuotations,
    BookingPayments,
    BookingMessages,
    BookingTimeline,
    ReviewForm,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './booking-detail.page.html',
})
export class BookingDetailPage {
  private readonly api = inject(BookingApi);
  private readonly titles = inject(TranslatedTitleStrategy);
  private readonly notices = inject(NoticeService);

  /** Route parameter. */
  readonly id = input.required<string>();
  /** From the route's data. */
  readonly viewer = input<Party>('CUSTOMER');

  protected readonly bookingId = computed(() => {
    const n = Number(this.id());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  });

  protected readonly detail = rxResource({
    params: () => ({ id: this.bookingId() }),
    stream: ({ params }) =>
      params.id === null
        ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Booking not found.'))
        : this.api.get(params.id),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.detail.error();
    return err ? toApiError(err) : null;
  });
  private readonly current = computed<BookingDetail | undefined>(() =>
    this.detail.hasValue() ? this.detail.value() : undefined,
  );

  protected readonly isVendor = computed(() => this.viewer() === 'VENDOR');
  protected readonly listLink = computed(() => (this.isVendor() ? '/vendor/bookings' : '/app/bookings'));

  protected readonly runner = new ActionRunner();
  /** The reject or cancel form that is open; closes when the booking changes. */
  protected readonly pending = linkedSignal<BookingDetail | undefined, ReasonAction | null>({
    source: this.current,
    computation: () => null,
  });

  protected readonly hasStatusActions = computed(() => {
    const actions = this.current()?.booking.actions ?? [];
    return STATUS_ACTIONS.some((a) => actions.includes(a));
  });
  protected readonly showQuotations = computed(() => {
    const d = this.current();
    if (!d) {
      return false;
    }
    const b = d.booking;
    return (
      d.quotations.length > 0 ||
      b.actions.includes('SEND_QUOTATION') ||
      b.status === 'REQUESTED' ||
      b.status === 'QUOTATION_SENT'
    );
  });
  protected readonly showPayments = computed(() => {
    const d = this.current();
    return !!d && (d.booking.agreedAmount !== null || d.payments.length > 0);
  });

  constructor() {
    effect(() => {
      this.titles.setPageTitle(this.current()?.booking.bookingRef ?? null);
    });
  }

  protected can(action: BookingAction): boolean {
    return this.current()?.booking.actions.includes(action) ?? false;
  }

  protected updated(detail: BookingDetail): void {
    this.runner.clear();
    this.detail.set(detail);
  }

  protected reload(): void {
    this.runner.clear();
    this.detail.reload();
  }

  protected openReason(action: ReasonAction): void {
    this.runner.clear();
    this.pending.set(action);
  }

  protected accept(): void {
    const estimate = this.current()?.booking.estimatedAmount ?? null;
    this.act('accept', (id) => this.api.accept(id), 'bookings.actions.acceptedNotice', { amount: formatMoney(estimate) });
  }

  protected confirm(): void {
    this.act('confirm', (id) => this.api.confirm(id), 'bookings.actions.confirmedNotice');
  }

  protected complete(): void {
    this.act('complete', (id) => this.api.complete(id), 'bookings.actions.completedNotice');
  }

  protected submitReason(action: ReasonAction, reason: string): void {
    if (action === 'REJECT') {
      this.act('reject', (id) => this.api.reject(id, reason), 'bookings.actions.rejectedNotice');
    } else {
      this.act('cancel', (id) => this.api.cancel(id, reason), 'bookings.actions.cancelledNotice');
    }
  }

  private act(
    key: string,
    call: (id: number) => Observable<BookingDetail>,
    noticeKey: string,
    params?: Record<string, unknown>,
  ): void {
    const id = this.bookingId();
    if (id === null) {
      return;
    }
    this.runner.run(key, call(id), (detail) => {
      this.notices.show({ tone: 'success', key: noticeKey, params: { ref: detail.booking.bookingRef, ...params } });
      this.detail.set(detail);
    });
  }
}
