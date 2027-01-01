import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminStats, Role, VerificationStatus } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { AdminApi } from '../../core/api/eventora-api';
import { AuthService } from '../../core/auth/auth.service';
import { ErrorState } from '../../shared/ui/status-blocks';
import { DashboardHeading, firstName } from './dashboard-heading';

const ROLES: Role[] = ['CUSTOMER', 'VENDOR', 'ADMIN'];
const STATUSES: VerificationStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];
const STATUS_BAR: Record<VerificationStatus, string> = {
  PENDING: 'bg-warning',
  APPROVED: 'bg-success',
  REJECTED: 'bg-danger',
  SUSPENDED: 'bg-ink-soft',
};

export interface BarRow {
  key: string;
  count: number;
  percent: number;
  barClass: string;
}

export function toBars<K extends string>(
  keys: readonly K[],
  counts: Partial<Record<K, number>>,
  barClass: (key: K) => string,
): BarRow[] {
  const total = keys.reduce((sum, k) => sum + (counts[k] ?? 0), 0);
  return keys.map((key) => {
    const count = counts[key] ?? 0;
    return { key, count, percent: total ? Math.round((count / total) * 100) : 0, barClass: barClass(key) };
  });
}

/** Shortcuts to the admin tools, in sidebar order. */
export const ADMIN_TOOLS: readonly { labelKey: string; icon: string; link: string }[] = [
  { labelKey: 'dash.nav.vendorApprovals', icon: 'shield-check', link: '/admin/vendors' },
  { labelKey: 'dash.nav.users', icon: 'users', link: '/admin/users' },
  { labelKey: 'dash.nav.categories', icon: 'layout-grid', link: '/admin/categories' },
  { labelKey: 'dash.nav.adminBookings', icon: 'ticket', link: '/admin/bookings' },
  { labelKey: 'dash.nav.adminPayments', icon: 'wallet', link: '/admin/payments' },
  { labelKey: 'dash.nav.adminReviews', icon: 'star', link: '/admin/reviews' },
  { labelKey: 'dash.nav.adminComplaints', icon: 'flag', link: '/admin/complaints' },
  { labelKey: 'dash.nav.adminReports', icon: 'chart-column', link: '/admin/reports' },
  { labelKey: 'dash.nav.adminSettings', icon: 'settings', link: '/admin/settings' },
  { labelKey: 'dash.nav.adminActivity', icon: 'history', link: '/admin/activity' },
];

@Component({
  selector: 'ev-admin-dashboard-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, ErrorState, DashboardHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading
      [title]="'dash.admin.greeting' | translate: { name: name() }"
      [lead]="'dash.admin.lead' | translate"
    >
      <button type="button" class="btn btn-secondary btn-sm" [disabled]="stats.isLoading()" (click)="stats.reload()">
        <svg lucideIcon="refresh-cw" [size]="16" [class.animate-spin]="stats.isLoading()"></svg>
        {{ 'common.refresh' | translate }}
      </button>
    </ev-dashboard-heading>

    @if (error(); as err) {
      <div class="mt-8"><ev-error-state [error]="err" (retry)="stats.reload()" /></div>
    } @else if (stats.hasValue()) {
      @let s = stats.value();
      <section class="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4" [attr.aria-label]="'dash.admin.totals' | translate">
        @for (tile of tiles(); track tile.key) {
          <div class="rounded-card border border-line bg-surface p-5">
            <span class="grid size-10 place-items-center rounded-control bg-brand-50 text-brand-700">
              <svg [lucideIcon]="tile.icon" [size]="18"></svg>
            </span>
            <p class="font-display mt-3 text-4xl font-semibold tabular-nums text-ink">{{ tile.value }}</p>
            <p class="mt-1 text-sm font-medium text-ink-soft">{{ 'dash.admin.tiles.' + tile.key | translate }}</p>
          </div>
        }
      </section>

      <div class="mt-6 grid gap-6 lg:grid-cols-2">
        <section class="rounded-card border border-line bg-surface p-6" aria-labelledby="ad-roles">
          <h2 id="ad-roles" class="font-medium text-ink">{{ 'dash.admin.usersByRole' | translate }}</h2>
          <ul class="mt-5 flex flex-col gap-4">
            @for (row of roleBars(); track row.key) {
              <li>
                <div class="flex justify-between text-sm">
                  <span class="font-medium text-ink">{{ 'roles.' + row.key | translate }}</span>
                  <span class="font-medium tabular-nums text-ink">{{ row.count }} <span class="font-medium text-ink-mute">({{ row.percent }}%)</span></span>
                </div>
                <div class="mt-1.5 h-2.5 overflow-hidden rounded-full bg-brand-50" aria-hidden="true">
                  <div class="h-full rounded-full" [class]="row.barClass" [style.width.%]="row.percent"></div>
                </div>
              </li>
            }
          </ul>
        </section>

        <section class="rounded-card border border-line bg-surface p-6" aria-labelledby="ad-status">
          <h2 id="ad-status" class="font-medium text-ink">{{ 'dash.admin.vendorsByStatus' | translate }}</h2>
          <ul class="mt-5 flex flex-col gap-4">
            @for (row of statusBars(); track row.key) {
              <li>
                <div class="flex justify-between text-sm">
                  <span class="font-medium text-ink">{{ 'status.' + row.key | translate }}</span>
                  <span class="font-medium tabular-nums text-ink">{{ row.count }} <span class="font-medium text-ink-mute">({{ row.percent }}%)</span></span>
                </div>
                <div class="mt-1.5 h-2.5 overflow-hidden rounded-full bg-brand-50" aria-hidden="true">
                  <div class="h-full rounded-full" [class]="row.barClass" [style.width.%]="row.percent"></div>
                </div>
              </li>
            }
          </ul>
          @if ((s.vendorsByStatus.PENDING ?? 0) > 0) {
            <p class="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning">
              <svg lucideIcon="hourglass" [size]="16" class="shrink-0"></svg>
              <span>{{ 'dash.admin.pendingCount' | translate: { count: s.vendorsByStatus.PENDING } }}</span>
              <a routerLink="/admin/vendors" class="font-medium underline underline-offset-2 hover:no-underline">
                {{ 'dash.admin.reviewNow' | translate }}
              </a>
            </p>
          }
        </section>
      </div>
      @if (s.demoUsers > 0) {
        <p class="mt-6 flex items-center gap-2 text-sm text-ink-mute">
          <svg lucideIcon="info" [size]="16"></svg>
          {{ 'dash.admin.demoUsers' | translate: { count: s.demoUsers } }}
        </p>
      }
      <section class="mt-8" aria-labelledby="ad-tools">
        <h2 id="ad-tools" class="font-medium text-ink">{{ 'dash.admin.tools' | translate }}</h2>
        <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          @for (tool of tools; track tool.link) {
            <li>
              <a
                [routerLink]="tool.link"
                class="flex h-full items-center gap-3 rounded-card border border-line bg-surface p-4 font-medium text-ink transition hover:border-edge hover:text-brand-700"
              >
                <span class="grid size-9 shrink-0 place-items-center rounded-control bg-brand-50 text-brand-700">
                  <svg [lucideIcon]="tool.icon" [size]="18"></svg>
                </span>
                {{ tool.labelKey | translate }}
              </a>
            </li>
          }
        </ul>
        <p class="mt-3 text-sm text-ink-mute">{{ 'dash.admin.toolsNote' | translate }}</p>
      </section>
    } @else {
      <div class="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="skeleton h-36"></div>
        }
      </div>
      <div class="mt-6 grid gap-6 lg:grid-cols-2">
        <div class="skeleton h-64"></div>
        <div class="skeleton h-64"></div>
      </div>
    }
  `,
})
export class AdminDashboardPage {
  private readonly admin = inject(AdminApi);
  private readonly auth = inject(AuthService);

  protected readonly name = computed(() => firstName(this.auth.user()?.fullName));
  protected readonly tools = ADMIN_TOOLS;
  protected readonly stats = rxResource({ stream: () => this.admin.stats() });
  protected readonly error = computed<ApiError | null>(() => {
    const err = this.stats.error();
    return err ? toApiError(err) : null;
  });

  private readonly value = computed<AdminStats | null>(() => (this.stats.hasValue() ? this.stats.value() : null));

  protected readonly tiles = computed(() => {
    const s = this.value();
    if (!s) {
      return [];
    }
    return [
      { key: 'users', icon: 'users-round', value: s.totalUsers },
      { key: 'vendors', icon: 'store', value: s.usersByRole.VENDOR ?? 0 },
      { key: 'eventCategories', icon: 'party-popper', value: s.eventCategories },
      { key: 'vendorCategories', icon: 'layout-grid', value: s.vendorCategories },
    ];
  });
  protected readonly roleBars = computed(() => toBars(ROLES, this.value()?.usersByRole ?? {}, () => 'bg-brand-600'));
  protected readonly statusBars = computed(() =>
    toBars(STATUSES, this.value()?.vendorsByStatus ?? {}, (k) => STATUS_BAR[k]),
  );
}
