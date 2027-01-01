import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { ADMIN_PAGE_SIZE } from '../../core/api/admin.models';
import { PAYMENT_METHODS, PaymentRecordStatus } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import { AdminFilter, AdminLoadError, AdminPager, PAYMENT_RECORD_TONES, parseChoiceParam } from './admin-ui';

/** Payment record statuses in the order the filter shows them. */
export const ADMIN_PAYMENT_STATUSES: readonly PaymentRecordStatus[] = ['RECORDED', 'CONFIRMED', 'FAILED'];

/**
 * Payment records across the platform (`/admin/payments`), read-only, filtered by status
 * (`?status=`) and method (`?method=`), with totals for the whole filter. Eventora moves no money:
 * these are records of payments made outside the app, and simulated ones are labelled as such.
 */
@Component({
  selector: 'ev-admin-payments-page',
  imports: [
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    MoneyPipe,
    DemoBadge,
    EmptyState,
    DashboardHeading,
    AdminFilter,
    AdminLoadError,
    AdminPager,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.payments.title' | translate" [lead]="'admin.payments.lead' | translate" />

    <div role="note" class="mt-6 flex items-start gap-3 rounded-control border border-line bg-raised px-4 py-3 text-sm text-ink">
      <svg lucideIcon="info" [size]="18" class="mt-0.5 shrink-0 text-brand-700"></svg>
      <p>{{ 'admin.payments.noMoneyMoved' | translate }}</p>
    </div>

    <div class="mt-6 flex flex-col gap-3">
      <ev-admin-filter
        param="status"
        [options]="statuses"
        [value]="status()"
        keyPrefix="bookings.payments.status."
        labelKey="admin.payments.statusFilter"
      />
      <ev-admin-filter
        param="method"
        [options]="methods"
        [value]="method()"
        keyPrefix="bookings.payments.method."
        labelKey="admin.payments.methodFilter"
      />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="payments.reload()" /></div>
    } @else if (payments.hasValue()) {
      @let page = payments.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state
            icon="wallet"
            [heading]="(filtered() ? 'admin.payments.noMatches' : 'admin.payments.empty') | translate"
            [body]="(filtered() ? 'admin.payments.noMatchesBody' : 'admin.payments.emptyBody') | translate"
          />
        </div>
      } @else {
        <section class="mt-6 rounded-card border border-line bg-surface p-5" aria-labelledby="admin-payment-totals">
          <h2 id="admin-payment-totals" class="font-display text-lg font-medium text-ink">
            {{ 'admin.payments.totals.title' | translate }}
          </h2>
          <p class="mt-1 text-xs text-ink-mute">{{ 'admin.payments.totals.note' | translate }}</p>
          <dl class="mt-4 grid gap-4 sm:grid-cols-3">
            <div class="rounded-control bg-success-soft px-4 py-3">
              <dt class="text-xs font-medium text-success">{{ 'admin.payments.totals.confirmed' | translate }}</dt>
              <dd class="mt-1 font-display text-2xl font-semibold text-ink">{{ page.totals.confirmed | money }}</dd>
            </div>
            <div class="rounded-control bg-warning-soft px-4 py-3">
              <dt class="text-xs font-medium text-warning">{{ 'admin.payments.totals.awaiting' | translate }}</dt>
              <dd class="mt-1 font-display text-2xl font-semibold text-ink">{{ page.totals.awaitingConfirmation | money }}</dd>
            </div>
            <div class="rounded-control bg-cream px-4 py-3 ring-1 ring-line">
              <dt class="text-xs font-medium text-ink-soft">{{ 'admin.payments.totals.refunded' | translate }}</dt>
              <dd class="mt-1 font-display text-2xl font-semibold text-ink">{{ page.totals.refunded | money }}</dd>
            </div>
          </dl>
        </section>

        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.payments.count' | evCountKey: page.totalItems | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-3">
          @for (p of page.items; track p.id) {
            @let isRefund = p.kind === 'REFUND';
            <li class="rounded-card border border-line bg-surface p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="font-medium text-ink">
                    {{ 'bookings.payments.kind.' + p.kind | translate }}
                    <span class="font-normal text-ink-soft">· {{ 'bookings.payments.method.' + p.method | translate }}</span>
                  </p>
                  <p class="mt-1 text-sm text-ink-soft">
                    <span class="font-mono font-medium text-ink">{{ p.bookingRef }}</span>
                    · {{ 'admin.payments.parties' | translate: { customer: p.customerName, vendor: p.vendorName } }}
                  </p>
                  <p class="mt-1 text-xs text-ink-mute">
                    @if (p.paidAt) {
                      {{ 'admin.payments.paidAt' | translate: { when: (p.paidAt | evDateTime) } }}
                    } @else {
                      {{ 'admin.payments.recordedAt' | translate: { when: (p.createdAt | evDateTime) } }}
                    }
                    @if (p.reference) {
                      · {{ 'bookings.payments.reference' | translate }}: <span class="break-all">{{ p.reference }}</span>
                    }
                  </p>
                </div>
                <div class="flex flex-col items-end gap-1.5">
                  <p class="font-display text-xl font-semibold" [class]="isRefund ? 'text-danger' : 'text-ink'">
                    {{ isRefund ? '−' : '' }}{{ p.amount | money }}
                  </p>
                  <div class="flex flex-wrap justify-end gap-1.5">
                    <span class="badge" [class]="tones[p.status]">{{ 'bookings.payments.status.' + p.status | translate }}</span>
                    @if (p.method === 'SIMULATED') {
                      <span class="badge bg-cream text-ink-soft ring-1 ring-line" [attr.title]="'bookings.payments.simulatedHint' | translate">
                        {{ 'admin.payments.simulated' | translate }}
                      </span>
                    }
                    @if (p.demo) {
                      <ev-demo-badge />
                    }
                  </div>
                </div>
              </div>
            </li>
          }
        </ul>
        <ev-admin-pager [page]="pageNumber()" [totalPages]="page.totalPages" />
      }
    } @else {
      <div class="mt-6 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.loading' | translate">
        <div class="skeleton h-28"></div>
        <div class="skeleton h-24"></div>
        <div class="skeleton h-24"></div>
      </div>
    }
  `,
})
export class AdminPaymentsPage {
  private readonly api = inject(AdminToolsApi);

  /** Query parameters. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly methodParam = input<string | undefined>(undefined, { alias: 'method' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly statuses = ADMIN_PAYMENT_STATUSES;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly tones = PAYMENT_RECORD_TONES;

  protected readonly status = computed(() => parseChoiceParam(this.statusParam(), ADMIN_PAYMENT_STATUSES));
  protected readonly method = computed(() => parseChoiceParam(this.methodParam(), PAYMENT_METHODS));
  protected readonly filtered = computed(() => this.status() !== undefined || this.method() !== undefined);
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);

  protected readonly payments = rxResource({
    params: () => ({ status: this.status(), method: this.method(), page: this.pageNumber() - 1 }),
    stream: ({ params }) =>
      this.api.payments({ status: params.status, method: params.method, page: params.page, size: ADMIN_PAGE_SIZE }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.payments.error();
    return err ? toApiError(err) : null;
  });
}
