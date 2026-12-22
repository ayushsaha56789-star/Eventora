import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { ADMIN_PAGE_SIZE, AdminActivity } from '../../core/api/admin.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { EmptyState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import { AdminFilter, AdminLoadError, AdminPager, parseChoiceParam } from './admin-ui';

/** Audit-log action codes the page has labels for (`admin.activity.actions.<CODE>`); others show the raw code. */
export const ACTIVITY_ACTIONS = [
  'VENDOR_APPROVED',
  'VENDOR_REJECTED',
  'VENDOR_SUSPENDED',
  'VENDOR_REINSTATED',
  'USER_SUSPENDED',
  'USER_REACTIVATED',
  'CATEGORY_CREATED',
  'CATEGORY_UPDATED',
  'CATEGORY_DELETED',
  'REVIEW_HIDDEN',
  'REVIEW_PUBLISHED',
  'COMPLAINT_TAKEN',
  'COMPLAINT_RESOLVED',
  'COMPLAINT_CLOSED',
  'COMPLAINT_REOPENED',
  'SETTINGS_UPDATED',
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/** Target types (`admin.activity.targets.<TYPE>`), as sent in `?targetType=`. */
export const ACTIVITY_TARGETS = ['VENDOR', 'USER', 'CATEGORY', 'REVIEW', 'COMPLAINT', 'SETTING'] as const;
export type ActivityTarget = (typeof ACTIVITY_TARGETS)[number];

/** A detail value as text: strings as they are, lists joined, anything else as JSON. */
export function detailText(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value) && value.every((v) => typeof v === 'string' || typeof v === 'number')) {
    return value.join(', ');
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * The audit log (`/admin/activity`): every admin action, newest first, read-only. Filter by
 * action (`?action=`) and by what it was done to (`?target=`); pages with `?page=`.
 */
@Component({
  selector: 'ev-admin-activity-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDateTimePipe,
    EmptyState,
    DashboardHeading,
    AdminFilter,
    AdminLoadError,
    AdminPager,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.activity.title' | translate" [lead]="'admin.activity.lead' | translate" />

    <div class="mt-6 flex flex-col gap-4">
      <div class="max-w-xs">
        <label for="activity-action" class="field-label">{{ 'admin.activity.actionFilter' | translate }}</label>
        <select id="activity-action" class="input" [value]="action() ?? ''" (change)="setAction($any($event.target).value)">
          <option value="">{{ 'admin.activity.allActions' | translate }}</option>
          @for (code of actions; track code) {
            <option [value]="code" [selected]="code === action()">{{ 'admin.activity.actions.' + code | translate: { fallback: code } }}</option>
          }
        </select>
      </div>
      <ev-admin-filter
        param="target"
        [options]="targets"
        [value]="target()"
        keyPrefix="admin.activity.targets."
        labelKey="admin.activity.targetFilter"
      />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="log.reload()" /></div>
    } @else if (log.hasValue()) {
      @let page = log.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          @if (filtered()) {
            <ev-empty-state icon="funnel" [heading]="'admin.activity.noMatches' | translate" [body]="'admin.activity.noMatchesBody' | translate">
              <a routerLink="." [queryParams]="{ action: null, target: null, page: null }" queryParamsHandling="merge" class="btn btn-secondary btn-sm">
                {{ 'admin.activity.clearFilters' | translate }}
              </a>
            </ev-empty-state>
          } @else {
            <ev-empty-state icon="history" [heading]="'admin.activity.empty' | translate" [body]="'admin.activity.emptyBody' | translate" />
          }
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.activity.count' | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-3" [class.opacity-60]="log.isLoading()">
          @for (a of page.items; track a.id) {
            <li class="rounded-3xl border border-line bg-surface p-5" [attr.data-activity]="a.id">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="flex flex-wrap items-center gap-2">
                    <span class="font-bold text-ink" data-action>{{ 'admin.activity.actions.' + a.action | translate: { fallback: a.action } }}</span>
                    <span class="badge bg-lavender text-brand-700">
                      {{ 'admin.activity.targets.' + a.targetType | translate: { fallback: a.targetType } }}
                    </span>
                  </p>
                  <p class="mt-1 text-sm break-words text-ink" data-target>
                    @let label = targetText(a);
                    @if (a.targetType === 'VENDOR' && a.targetId !== null) {
                      <a [routerLink]="['/admin/vendors', a.targetId]" class="font-semibold text-brand-700 hover:underline">{{ label ?? '#' + a.targetId }}</a>
                    } @else if (label) {
                      <span class="font-semibold">{{ label }}</span>
                    } @else {
                      <span class="text-ink-mute">{{ 'admin.activity.unknownTarget' | translate }}</span>
                    }
                  </p>
                  <p class="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
                    <svg lucideIcon="user-round" [size]="14" class="shrink-0"></svg>
                    @if (a.admin; as admin) {
                      {{ 'admin.activity.by' | translate: { name: admin.fullName } }}
                    } @else {
                      {{ 'admin.activity.byUnknown' | translate }}
                    }
                  </p>
                </div>
                <p class="text-sm sm:text-right">
                  <time class="font-semibold text-ink" [attr.datetime]="a.createdAt">{{ a.createdAt | evDateTime: 'relative' }}</time>
                  <span class="block text-xs text-ink-mute">{{ a.createdAt | evDateTime }}</span>
                </p>
              </div>
              @if (detailsOf(a); as details) {
                <dl class="mt-3 grid gap-x-4 gap-y-1 rounded-2xl bg-cream px-4 py-3 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                  @for (d of details; track d.key) {
                    <dt class="font-semibold text-ink-soft">{{ 'admin.activity.details.' + d.key | translate: { fallback: d.key } }}</dt>
                    <dd class="break-words text-ink">{{ d.text }}</dd>
                  }
                </dl>
              }
              @if (a.ipAddress) {
                <p class="mt-3 font-mono text-xs text-ink-mute">{{ 'admin.activity.ip' | translate: { ip: a.ipAddress } }}</p>
              }
            </li>
          }
        </ul>
        <ev-admin-pager [page]="pageNumber()" [totalPages]="page.totalPages" />
      }
    } @else {
      <div class="mt-6 flex flex-col gap-3" role="status" [attr.aria-label]="'admin.loading' | translate">
        <div class="skeleton h-24"></div>
        <div class="skeleton h-24"></div>
        <div class="skeleton h-24"></div>
      </div>
    }
  `,
})
export class AdminActivityPage {
  private readonly api = inject(AdminToolsApi);
  private readonly router = inject(Router);

  /** Query parameters. */
  readonly actionParam = input<string | undefined>(undefined, { alias: 'action' });
  readonly targetParam = input<string | undefined>(undefined, { alias: 'target' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly actions = ACTIVITY_ACTIONS;
  protected readonly targets = ACTIVITY_TARGETS;

  protected readonly action = computed(() => parseChoiceParam(this.actionParam(), ACTIVITY_ACTIONS));
  protected readonly target = computed(() => parseChoiceParam(this.targetParam(), ACTIVITY_TARGETS));
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);
  protected readonly filtered = computed(() => this.action() !== undefined || this.target() !== undefined);

  protected readonly log = rxResource({
    params: () => ({ action: this.action(), target: this.target(), page: this.pageNumber() - 1 }),
    stream: ({ params }) =>
      this.api.activity({ action: params.action, targetType: params.target, page: params.page, size: ADMIN_PAGE_SIZE }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.log.error();
    return err ? toApiError(err) : null;
  });

  protected targetText(a: AdminActivity): string | null {
    if (a.targetLabel) {
      return a.targetLabel;
    }
    return a.targetId !== null ? `#${a.targetId}` : null;
  }

  protected detailsOf(a: AdminActivity): { key: string; text: string }[] | null {
    const entries = Object.entries(a.details ?? {});
    return entries.length ? entries.map(([key, value]) => ({ key, text: detailText(value) })) : null;
  }

  protected setAction(value: string): void {
    void this.router.navigate([], { queryParams: { action: value || null, page: null }, queryParamsHandling: 'merge' });
  }
}
