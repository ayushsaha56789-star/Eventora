import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BOOKING_STATUSES, BookingStatus, Party } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BookingApi } from '../../core/api/eventora-api';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import { BookingCard } from './booking-card';

export const BOOKINGS_PAGE_SIZE = 12;

/** A known status from the address bar, or undefined for "all". */
export function parseStatusParam(value: string | null | undefined): BookingStatus | undefined {
  return value && (BOOKING_STATUSES as readonly string[]).includes(value) ? (value as BookingStatus) : undefined;
}

/**
 * The signed-in party's bookings, newest first, with a status filter (`?status=REQUESTED`) and
 * pages (`?page=2`). Customers see their requests to vendors; vendors see their inbox.
 */
@Component({
  selector: 'ev-bookings-page',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, EmptyState, ErrorState, DashboardHeading, BookingCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let vendor = viewer() === 'VENDOR';
    <ev-dashboard-heading
      [title]="(vendor ? 'bookings.list.vendorTitle' : 'bookings.list.title') | translate"
      [lead]="(vendor ? 'bookings.list.vendorLead' : 'bookings.list.lead') | translate"
    >
      @if (!vendor) {
        <a routerLink="/vendors" class="btn btn-primary self-start sm:self-auto">
          <svg lucideIcon="search" [size]="18"></svg>
          {{ 'bookings.list.findVendors' | translate }}
        </a>
      }
    </ev-dashboard-heading>

    <nav class="mt-6 -mx-1 overflow-x-auto px-1 pb-1" [attr.aria-label]="'bookings.list.filter' | translate">
      <ul class="flex gap-2">
        @for (tab of tabs; track tab.key) {
          <li>
            <a
              routerLink="."
              [queryParams]="{ status: tab.status ?? null, page: null }"
              class="chip whitespace-nowrap"
              [attr.aria-current]="tab.status === status() ? 'page' : null"
            >
              {{ (tab.status ? 'bookings.status.' + tab.status : 'bookings.list.all') | translate }}
            </a>
          </li>
        }
      </ul>
    </nav>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-error-state [error]="err" (retry)="bookings.reload()" /></div>
    } @else if (bookings.hasValue()) {
      @let page = bookings.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state
            [icon]="vendor ? 'inbox' : 'ticket'"
            [heading]="(status() ? 'bookings.list.noneWithStatus' : (vendor ? 'bookings.list.vendorEmptyTitle' : 'bookings.list.emptyTitle')) | translate: { status: (status() ? ('bookings.status.' + status() | translate) : '') }"
            [body]="(status() ? 'bookings.list.noneWithStatusBody' : (vendor ? 'bookings.list.vendorEmptyBody' : 'bookings.list.emptyBody')) | translate"
          >
            @if (status()) {
              <a routerLink="." [queryParams]="{ status: null, page: null }" class="btn btn-secondary mt-2">
                {{ 'bookings.list.showAll' | translate }}
              </a>
            } @else if (!vendor) {
              <a routerLink="/vendors" class="btn btn-primary mt-2">
                <svg lucideIcon="search" [size]="18"></svg>
                {{ 'bookings.list.findVendors' | translate }}
              </a>
            }
          </ev-empty-state>
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'bookings.list.count' | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          @for (b of page.items; track b.id) {
            <li><ev-booking-card [booking]="b" [viewer]="viewer()" [showEvent]="!vendor" /></li>
          }
        </ul>
        @if (page.totalPages > 1) {
          <nav class="mt-6 flex items-center justify-center gap-3" [attr.aria-label]="'bookings.list.pages' | translate">
            @if (pageNumber() > 1) {
              <a routerLink="." [queryParams]="{ page: pageNumber() > 2 ? pageNumber() - 1 : null }" queryParamsHandling="merge" class="btn btn-secondary btn-sm">
                <svg lucideIcon="chevron-left" [size]="16"></svg>
                {{ 'common.previous' | translate }}
              </a>
            }
            <span class="text-sm font-medium text-ink">
              {{ 'bookings.list.pageOf' | translate: { page: pageNumber(), total: page.totalPages } }}
            </span>
            @if (pageNumber() < page.totalPages) {
              <a routerLink="." [queryParams]="{ page: pageNumber() + 1 }" queryParamsHandling="merge" class="btn btn-secondary btn-sm">
                {{ 'common.next' | translate }}
                <svg lucideIcon="chevron-right" [size]="16"></svg>
              </a>
            }
          </nav>
        }
      }
    } @else {
      <div class="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="status" [attr.aria-label]="'bookings.list.loading' | translate">
        <div class="skeleton h-44"></div>
        <div class="skeleton h-44"></div>
        <div class="skeleton h-44"></div>
      </div>
    }
  `,
})
export class BookingsPage {
  private readonly api = inject(BookingApi);

  /** From the route's data. */
  readonly viewer = input<Party>('CUSTOMER');
  /** Query parameters. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly tabs: { key: string; status: BookingStatus | undefined }[] = [
    { key: 'ALL', status: undefined },
    ...BOOKING_STATUSES.map((status) => ({ key: status, status })),
  ];

  protected readonly status = computed(() => parseStatusParam(this.statusParam()));
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);

  protected readonly bookings = rxResource({
    params: () => ({ status: this.status(), page: this.pageNumber() - 1 }),
    stream: ({ params }) => this.api.list({ status: params.status, page: params.page, size: BOOKINGS_PAGE_SIZE }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.bookings.error();
    return err ? toApiError(err) : null;
  });
}
