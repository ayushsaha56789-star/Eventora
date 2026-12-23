import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { ADMIN_PAGE_SIZE } from '../../core/api/admin.models';
import { BOOKING_STATUSES } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BookingStatusBadge, PaymentStatusBadge } from '../../shared/ui/booking-badges';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import {
  AdminDayPipe,
  AdminFilter,
  AdminLoadError,
  AdminPager,
  AdminSearch,
  parseChoiceParam,
  parseSearchParam,
} from './admin-ui';

/**
 * Every booking on the platform (`/admin/bookings`), read-only: a status filter (`?status=`),
 * a search by reference, customer or vendor (`?q=`) and pages (`?page=`). Customers and vendors
 * run their own bookings; admins only look.
 */
@Component({
  selector: 'ev-admin-bookings-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    MoneyPipe,
    BookingStatusBadge,
    PaymentStatusBadge,
    DemoBadge,
    EmptyState,
    DashboardHeading,
    AdminDayPipe,
    AdminFilter,
    AdminLoadError,
    AdminPager,
    AdminSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.bookings.title' | translate" [lead]="'admin.bookings.lead' | translate" />

    <div class="mt-6 flex flex-col gap-4">
      <ev-admin-filter
        param="status"
        [options]="statuses"
        [value]="status()"
        keyPrefix="bookings.status."
        labelKey="admin.bookings.filter"
      />
      <ev-admin-search
        fieldId="admin-booking-search"
        labelKey="admin.bookings.search"
        hintKey="admin.bookings.searchHint"
        [value]="query()"
      />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="bookings.reload()" /></div>
    } @else if (bookings.hasValue()) {
      @let page = bookings.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state
            icon="ticket"
            [heading]="(query() ? 'admin.bookings.noMatches' : status() ? 'admin.bookings.emptyStatus' : 'admin.bookings.empty') | translate"
            [body]="(query() ? 'admin.bookings.noMatchesBody' : '') | translate"
          />
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.bookings.count' | evCountKey: page.totalItems | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-4">
          @for (b of page.items; track b.id) {
            <li class="rounded-3xl border border-line bg-surface p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-sm font-bold text-ink">{{ b.bookingRef }}</span>
                    <ev-booking-status [status]="b.status" />
                    <ev-payment-status [status]="b.paymentStatus" />
                    @if (b.demo) {
                      <ev-demo-badge />
                    }
                  </p>
                  <p class="mt-2 text-lg font-bold text-ink">
                    {{ b.eventTitle }}
                    @if (b.packageName) {
                      <span class="font-normal text-ink-soft">· {{ b.packageName }}</span>
                    }
                  </p>
                  <p class="mt-1 text-sm text-ink-soft">
                    {{ 'admin.bookings.customer' | translate }}: {{ b.customerName }} · {{ b.customerEmail }}
                  </p>
                  <p class="mt-0.5 text-sm text-ink-soft">
                    {{ 'admin.bookings.vendor' | translate }}:
                    <a [routerLink]="['/vendors', b.vendorSlug]" class="font-semibold text-ink hover:text-brand-700 hover:underline">{{
                      b.vendorName
                    }}</a>
                  </p>
                  <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="calendar-days" [size]="15"></svg>
                      @if (b.allDay) {
                        {{ b.startAt | adminDay }} · {{ 'bookings.allDay' | translate }}
                      } @else {
                        {{ b.startAt | evDateTime }}
                      }
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="clock" [size]="15"></svg>
                      {{ 'admin.bookings.requested' | translate: { date: (b.createdAt | adminDay) } }}
                    </span>
                  </p>
                </div>
                <dl class="grid shrink-0 grid-cols-3 gap-4 text-right text-sm">
                  <div>
                    <dt class="text-xs text-ink-mute">{{ 'bookings.fields.estimate' | translate }}</dt>
                    <dd class="font-semibold text-ink">{{ b.estimatedAmount === null ? '—' : (b.estimatedAmount | money) }}</dd>
                  </div>
                  <div>
                    <dt class="text-xs text-ink-mute">{{ 'bookings.fields.agreed' | translate }}</dt>
                    <dd class="font-semibold text-ink">{{ b.agreedAmount === null ? '—' : (b.agreedAmount | money) }}</dd>
                  </div>
                  <div>
                    <dt class="text-xs text-ink-mute">{{ 'bookings.fields.paid' | translate }}</dt>
                    <dd class="font-semibold text-ink">{{ b.amountPaid | money }}</dd>
                  </div>
                </dl>
              </div>
            </li>
          }
        </ul>
        <ev-admin-pager [page]="pageNumber()" [totalPages]="page.totalPages" />
      }
    } @else {
      <div class="mt-6 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.loading' | translate">
        <div class="skeleton h-32"></div>
        <div class="skeleton h-32"></div>
        <div class="skeleton h-32"></div>
      </div>
    }
  `,
})
export class AdminBookingsPage {
  private readonly api = inject(AdminToolsApi);

  /** Query parameters. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly qParam = input<string | undefined>(undefined, { alias: 'q' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly statuses = BOOKING_STATUSES;

  protected readonly status = computed(() => parseChoiceParam(this.statusParam(), BOOKING_STATUSES));
  protected readonly query = computed(() => parseSearchParam(this.qParam()));
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);

  protected readonly bookings = rxResource({
    params: () => ({ status: this.status(), q: this.query(), page: this.pageNumber() - 1 }),
    stream: ({ params }) =>
      this.api.bookings({ status: params.status, q: params.q, page: params.page, size: ADMIN_PAGE_SIZE }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.bookings.error();
    return err ? toApiError(err) : null;
  });
}
