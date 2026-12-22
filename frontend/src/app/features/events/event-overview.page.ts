import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { throwError } from 'rxjs';
import { BOOKING_STATUSES, BookingStatus, CUSTOM_EVENT_TYPE } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { formatGuestCount } from '../../core/format/guests';
import { BookingApi, EventApi } from '../../core/api/eventora-api';
import { TranslatedTitleStrategy } from '../../core/i18n/translated-title.strategy';
import { EvDatePipe, EvTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BookingStatusBadge } from '../../shared/ui/booking-badges';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { BookingCard } from '../bookings/booking-card';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { EventStatusBadge } from './event-status-badge';

/** Bookings shown on the event page (the API's largest page). */
const EVENT_BOOKINGS_PAGE = 50;

/** The event's planning pages (Phase 4), shown as a strip of links under the heading. */
export const PLAN_TOOLS: readonly { path: 'budget' | 'checklist' | 'guests' | 'invitation' | 'team'; icon: string }[] = [
  { path: 'budget', icon: 'wallet' },
  { path: 'checklist', icon: 'list-checks' },
  { path: 'guests', icon: 'users-round' },
  { path: 'invitation', icon: 'mail' },
  { path: 'team', icon: 'handshake' },
];

/** One event: its details, money so far, its planning pages and the vendors asked for it. */
@Component({
  selector: 'ev-event-overview-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvTimePipe,
    MoneyPipe,
    BookingStatusBadge,
    DemoBadge,
    EmptyState,
    ErrorState,
    BookingCard,
    DashboardHeading,
    EventStatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-overview.page.html',
})
export class EventOverviewPage {
  private readonly events = inject(EventApi);
  private readonly bookingApi = inject(BookingApi);
  private readonly titles = inject(TranslatedTitleStrategy);

  protected readonly formatGuestCount = formatGuestCount;

  /** Route parameter. */
  readonly id = input.required<string>();

  protected readonly planTools = PLAN_TOOLS;

  protected readonly eventId = computed(() => {
    const n = Number(this.id());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  });

  protected readonly overview = rxResource({
    params: () => ({ id: this.eventId() }),
    stream: ({ params }) =>
      params.id === null
        ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.'))
        : this.events.overview(params.id),
  });
  protected readonly bookings = rxResource({
    params: () => ({ id: this.eventId() }),
    stream: ({ params }) =>
      params.id === null
        ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.'))
        : this.bookingApi.list({ eventId: params.id, size: EVENT_BOOKINGS_PAGE }),
  });

  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.overview.error();
    return err ? toApiError(err) : null;
  });
  protected readonly bookingsError = computed<ApiError | null>(() => {
    const err = this.bookings.error();
    return err ? toApiError(err) : null;
  });

  /** Filtered here as well, in case the server ignores the event filter. */
  protected readonly eventBookings = computed(() => {
    const id = this.eventId();
    return this.bookings.hasValue() ? this.bookings.value().items.filter((b) => b.event.id === id) : [];
  });
  protected readonly moreBookings = computed(
    () => this.bookings.hasValue() && this.bookings.value().totalItems > this.bookings.value().items.length,
  );

  protected readonly statusCounts = computed(() => {
    const counts = this.overview.hasValue() ? this.overview.value().bookingsByStatus : {};
    return BOOKING_STATUSES.map((status: BookingStatus) => ({ status, count: counts[status] ?? 0 })).filter(
      (s) => s.count > 0,
    );
  });

  protected readonly canEdit = computed(() => {
    if (!this.overview.hasValue()) {
      return false;
    }
    const e = this.overview.value().event;
    return e.myRole !== 'VIEWER' && e.status === 'PLANNING';
  });

  /** Vendor search for this event: its type, city and guests. */
  protected readonly findVendorsQuery = computed(() => {
    if (!this.overview.hasValue()) {
      return {};
    }
    const e = this.overview.value().event;
    const query: Record<string, string> = { city: e.city };
    if (e.eventType.code !== CUSTOM_EVENT_TYPE) {
      query['eventType'] = e.eventType.code;
    }
    if (e.guestCount) {
      query['guests'] = String(e.guestCount);
    }
    return query;
  });

  constructor() {
    effect(() => {
      this.titles.setPageTitle(this.overview.hasValue() ? this.overview.value().event.title : null);
    });
  }
}
