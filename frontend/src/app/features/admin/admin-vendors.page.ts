import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import {
  ADMIN_PAGE_SIZE,
  AdminVendorRow,
  VENDOR_ACTIONS_NEEDING_REASON,
  VERIFICATION_STATUSES,
  VendorAction,
} from '../../core/api/admin.models';
import { VerificationStatus } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState } from '../../shared/ui/status-blocks';
import { ActionRunner } from '../bookings/booking-action';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import {
  AdminActionError,
  AdminConfirm,
  AdminDayPipe,
  AdminFilter,
  AdminLoadError,
  AdminPager,
  AdminSearch,
  VERIFICATION_TONES,
  parseChoiceParam,
  parseSearchParam,
} from './admin-ui';

/** The queue tabs: the four statuses, then everything. PENDING is the default. */
export type VendorTab = VerificationStatus | 'ALL';
export const VENDOR_TABS: readonly VendorTab[] = [...VERIFICATION_STATUSES, 'ALL'];

/** Danger styling for the actions that take a vendor out of the marketplace. */
export const DANGEROUS_VENDOR_ACTIONS: ReadonlySet<VendorAction> = new Set(['REJECT', 'SUSPEND']);

/**
 * Vendor verification queue (`/admin/vendors`): pending vendors first, with tabs for the other
 * statuses (`?status=`), a search (`?q=`) and pages (`?page=`). Approve, reject, suspend and
 * reinstate follow each row's `actions` from the server; reject and suspend need a reason.
 */
@Component({
  selector: 'ev-admin-vendors-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    AdminDayPipe,
    DemoBadge,
    EmptyState,
    DashboardHeading,
    AdminActionError,
    AdminConfirm,
    AdminFilter,
    AdminLoadError,
    AdminPager,
    AdminSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.vendors.title' | translate" [lead]="'admin.vendors.lead' | translate" />

    <div class="mt-6 flex flex-col gap-4">
      <ev-admin-filter
        param="status"
        [options]="tabs"
        [value]="tab()"
        keyPrefix="admin.vendors.tabs."
        labelKey="admin.vendors.filter"
        [allowAll]="false"
      />
      <ev-admin-search fieldId="admin-vendor-search" labelKey="admin.vendors.search" [value]="query()" />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="vendors.reload()" /></div>
    } @else if (vendors.hasValue()) {
      @let page = vendors.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state
            icon="shield-check"
            [heading]="(query() ? 'admin.vendors.noMatches' : 'admin.vendors.empty.' + tab()) | translate"
            [body]="(query() ? 'admin.vendors.noMatchesBody' : '') | translate"
          />
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.vendors.count' | evCountKey: page.totalItems | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-4">
          @for (v of page.items; track v.id) {
            <li class="rounded-card border border-line bg-surface p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="flex flex-wrap items-center gap-2">
                    <a [routerLink]="['/admin/vendors', v.id]" class="text-lg font-medium text-ink hover:text-brand-700 hover:underline">
                      {{ v.businessName }}
                    </a>
                    <span class="badge" [class]="tones[v.verificationStatus]">{{ 'status.' + v.verificationStatus | translate }}</span>
                    @if (v.accountStatus === 'SUSPENDED') {
                      <span class="badge bg-danger-soft text-danger">{{ 'admin.vendors.accountSuspended' | translate }}</span>
                    }
                    @if (v.demo) {
                      <ev-demo-badge />
                    }
                  </p>
                  <p class="mt-1 text-sm text-ink-soft">{{ v.ownerName }} · {{ v.email }}@if (v.phone) { · {{ v.phone }} }</p>
                  <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                    <span class="inline-flex items-center gap-1.5"><svg lucideIcon="map-pin" [size]="16"></svg>{{ v.city }}</span>
                    @if (v.primaryCategory; as c) {
                      <span class="inline-flex items-center gap-1.5">
                        <svg [lucideIcon]="c.icon" [size]="16"></svg>
                        {{ 'cat.vendor.' + c.code | translate: { fallback: c.name } }}
                      </span>
                    }
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="package" [size]="16"></svg>
                      {{ 'admin.vendors.offer' | translate: { services: v.serviceCount, packages: v.packageCount } }}
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="calendar-days" [size]="16"></svg>
                      {{ 'admin.vendors.joined' | translate: { date: (v.createdAt | adminDay) } }}
                    </span>
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <a [routerLink]="['/admin/vendors', v.id]" class="btn btn-ghost btn-sm">
                    <svg lucideIcon="eye" [size]="16"></svg>
                    {{ 'admin.vendors.review' | translate }}
                  </a>
                  @for (a of v.actions; track a) {
                    <button
                      type="button"
                      class="btn btn-sm"
                      [class]="a === 'APPROVE' || a === 'REINSTATE' ? 'btn-primary' : 'btn-secondary'"
                      [attr.aria-expanded]="isOpen(v, a)"
                      [disabled]="runner.busy() !== null"
                      (click)="open(v, a)"
                    >
                      {{ 'admin.vendors.actions.' + a | translate }}
                    </button>
                  }
                </div>
              </div>
              @if (openRow()?.id === v.id) {
                @let a = openRow()!.action;
                <div class="mt-4">
                  <ev-admin-confirm
                    [fieldId]="'vendor-reason-' + v.id"
                    [messageKey]="'admin.vendors.confirm.' + a"
                    [params]="{ name: v.businessName }"
                    [confirmKey]="'admin.vendors.actions.' + a"
                    [needsReason]="needsReason(a)"
                    reasonLabelKey="admin.vendors.reasonLabel"
                    reasonHintKey="admin.vendors.reasonHint"
                    [danger]="dangerous(a)"
                    [busy]="runner.busy() !== null"
                    (confirmed)="decide(v, a, $event)"
                    (cancelled)="close()"
                  />
                </div>
                @if (runner.error(); as err) {
                  <div class="mt-3"><ev-admin-action-error [error]="err" (refresh)="refresh()" /></div>
                }
              }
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
export class AdminVendorsPage {
  private readonly api = inject(AdminToolsApi);
  private readonly notices = inject(NoticeService);

  /** Query parameters. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly qParam = input<string | undefined>(undefined, { alias: 'q' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly tabs = VENDOR_TABS;
  protected readonly tones = VERIFICATION_TONES;
  protected readonly runner = new ActionRunner();

  protected readonly tab = computed<VendorTab>(() => parseChoiceParam(this.statusParam(), VENDOR_TABS) ?? 'PENDING');
  protected readonly query = computed(() => parseSearchParam(this.qParam()));
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);

  protected readonly vendors = rxResource({
    params: () => ({ tab: this.tab(), q: this.query(), page: this.pageNumber() - 1 }),
    stream: ({ params }) =>
      this.api.vendors({
        status: params.tab === 'ALL' ? undefined : params.tab,
        q: params.q,
        page: params.page,
        size: ADMIN_PAGE_SIZE,
      }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.vendors.error();
    return err ? toApiError(err) : null;
  });

  protected readonly openRow = signal<{ id: number; action: VendorAction } | null>(null);

  protected isOpen(v: AdminVendorRow, action: VendorAction): boolean {
    const row = this.openRow();
    return row?.id === v.id && row.action === action;
  }

  protected needsReason(action: VendorAction): boolean {
    return VENDOR_ACTIONS_NEEDING_REASON.has(action);
  }

  protected dangerous(action: VendorAction): boolean {
    return DANGEROUS_VENDOR_ACTIONS.has(action);
  }

  protected open(v: AdminVendorRow, action: VendorAction): void {
    this.runner.clear();
    this.openRow.set(this.isOpen(v, action) ? null : { id: v.id, action });
  }

  protected close(): void {
    this.runner.clear();
    this.openRow.set(null);
  }

  protected refresh(): void {
    this.close();
    this.vendors.reload();
  }

  protected decide(v: AdminVendorRow, action: VendorAction, reason: string | null): void {
    this.runner.run(action, this.api.decideVendor(v.id, action, { reason }), () => {
      this.notices.show({ tone: 'success', key: `admin.vendors.done.${action}`, params: { name: v.businessName } });
      this.openRow.set(null);
      this.vendors.reload();
    });
  }
}
