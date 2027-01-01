import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { ADMIN_PAGE_SIZE, AdminReview, REVIEW_STATUSES, ReviewStatus } from '../../core/api/admin.models';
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
  REVIEW_TONES,
  parseChoiceParam,
  parseSearchParam,
} from './admin-ui';

/** The tabs: flagged first (the default), the other statuses, then everything. */
export type ReviewTab = ReviewStatus | 'ALL';
export const REVIEW_TABS: readonly ReviewTab[] = [...REVIEW_STATUSES, 'ALL'];

/**
 * What an admin can do to a review. KEEP and PUBLISH both make it public (and clear any reports);
 * KEEP is the wording for a flagged review that is still showing. HIDE needs a note.
 */
export type ReviewAction = 'KEEP' | 'PUBLISH' | 'HIDE';

export function reviewActions(status: ReviewStatus): ReviewAction[] {
  switch (status) {
    case 'FLAGGED':
      return ['KEEP', 'HIDE'];
    case 'PUBLISHED':
      return ['HIDE'];
    case 'HIDDEN':
      return ['PUBLISH'];
  }
}

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * Review moderation (`/admin/reviews`): reported reviews first, with tabs for the other statuses
 * (`?status=`) and pages (`?page=`). Hiding needs a note for the audit log; publishing a flagged
 * review keeps it up and clears its reports.
 */
@Component({
  selector: 'ev-admin-reviews-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    DemoBadge,
    EmptyState,
    DashboardHeading,
    AdminActionError,
    AdminConfirm,
    AdminDayPipe,
    AdminFilter,
    AdminLoadError,
    AdminPager,
    AdminSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.reviews.title' | translate" [lead]="'admin.reviews.lead' | translate" />

    <div class="mt-6 flex flex-col gap-4">
      <ev-admin-filter
        param="status"
        [options]="tabs"
        [value]="tab()"
        keyPrefix="admin.reviews.tabs."
        labelKey="admin.reviews.filter"
        [allowAll]="false"
      />
      <ev-admin-search fieldId="admin-review-search" labelKey="admin.reviews.search" [value]="query()" />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="reviews.reload()" /></div>
    } @else if (reviews.hasValue()) {
      @let page = reviews.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state
            icon="star"
            [heading]="(query() ? 'admin.reviews.noMatches' : 'admin.reviews.empty.' + tab()) | translate"
            [body]="(query() ? 'admin.reviews.noMatchesBody' : '') | translate"
          />
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.reviews.count' | evCountKey: page.totalItems | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-4">
          @for (r of page.items; track r.id) {
            <li class="rounded-card border border-line bg-surface p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span
                      class="inline-flex items-center gap-0.5"
                      role="img"
                      [attr.aria-label]="'admin.reviews.rating' | translate: { rating: r.rating }"
                    >
                      @for (s of stars; track s) {
                        <svg lucideIcon="star" [size]="16" [class]="s <= r.rating ? 'fill-current text-warning' : 'text-ink-mute'"></svg>
                      }
                    </span>
                    <span class="badge" [class]="tones[r.status]">{{ 'admin.reviews.status.' + r.status | translate }}</span>
                    @if (r.verified) {
                      <span class="badge bg-success-soft text-success">
                        <svg lucideIcon="badge-check" [size]="16"></svg>
                        {{ 'admin.reviews.verified' | translate }}
                      </span>
                    }
                    @if (r.demo) {
                      <ev-demo-badge />
                    }
                  </div>
                  @if (r.title) {
                    <p class="mt-2 text-lg font-medium text-ink">{{ r.title }}</p>
                  }
                  <p class="mt-1 whitespace-pre-line break-words text-sm text-ink">{{ r.body }}</p>
                  <p class="mt-2 text-sm text-ink-soft">
                    {{ 'admin.reviews.by' | translate: { customer: r.customerName } }} ·
                    <a [routerLink]="['/vendors', r.vendorSlug]" class="font-medium text-ink hover:text-brand-700 hover:underline">{{
                      r.vendorName
                    }}</a>
                    @if (r.bookingRef) {
                      · <span class="font-mono">{{ r.bookingRef }}</span>
                    }
                    · {{ r.createdAt | adminDay }}
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  @for (a of actionsFor(r); track a) {
                    <button
                      type="button"
                      class="btn btn-sm"
                      [class]="a === 'HIDE' ? 'btn-secondary' : 'btn-primary'"
                      [attr.aria-expanded]="isOpen(r, a)"
                      [disabled]="runner.busy() !== null"
                      (click)="open(r, a)"
                    >
                      {{ 'admin.reviews.actions.' + a | translate }}
                    </button>
                  }
                </div>
              </div>

              @if (r.reportCount > 0) {
                <div class="mt-4 flex items-start gap-2 rounded-control bg-warning-soft px-4 py-3 text-sm text-warning">
                  <svg lucideIcon="circle-exclamation-point" [size]="18" class="mt-0.5 shrink-0"></svg>
                  <div class="min-w-0">
                    <p class="font-medium">{{ 'admin.reviews.reports' | translate: { count: r.reportCount } }}</p>
                    @if (r.lastReportReason) {
                      <p class="mt-0.5 break-words text-ink">{{ 'admin.reviews.lastReason' | translate: { reason: r.lastReportReason } }}</p>
                    }
                  </div>
                </div>
              }

              @if (r.vendorReply) {
                <div class="mt-4 rounded-control bg-cream px-4 py-3 text-sm">
                  <p class="text-xs font-medium text-ink-soft">{{ 'admin.reviews.vendorReply' | translate }}</p>
                  <p class="mt-1 whitespace-pre-line break-words text-ink">{{ r.vendorReply }}</p>
                </div>
              }

              @if (openRow()?.id === r.id) {
                @let a = openRow()!.action;
                <div class="mt-4">
                  <ev-admin-confirm
                    [fieldId]="'review-note-' + r.id"
                    [messageKey]="'admin.reviews.confirm.' + a"
                    [params]="{ vendor: r.vendorName }"
                    [confirmKey]="'admin.reviews.actions.' + a"
                    [needsReason]="a === 'HIDE'"
                    reasonLabelKey="admin.reviews.noteLabel"
                    [danger]="a === 'HIDE'"
                    [busy]="runner.busy() !== null"
                    (confirmed)="decide(r, a, $event)"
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
        <div class="skeleton h-36"></div>
        <div class="skeleton h-36"></div>
      </div>
    }
  `,
})
export class AdminReviewsPage {
  private readonly api = inject(AdminToolsApi);
  private readonly notices = inject(NoticeService);

  /** Query parameters. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });
  readonly qParam = input<string | undefined>(undefined, { alias: 'q' });

  protected readonly tabs = REVIEW_TABS;
  protected readonly tones = REVIEW_TONES;
  protected readonly stars = STARS;
  protected readonly runner = new ActionRunner();

  protected readonly tab = computed<ReviewTab>(() => parseChoiceParam(this.statusParam(), REVIEW_TABS) ?? 'FLAGGED');
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);
  protected readonly query = computed(() => parseSearchParam(this.qParam()));

  protected readonly reviews = rxResource({
    params: () => ({ tab: this.tab(), q: this.query(), page: this.pageNumber() - 1 }),
    stream: ({ params }) =>
      this.api.reviews({
        status: params.tab === 'ALL' ? undefined : params.tab,
        q: params.q,
        page: params.page,
        size: ADMIN_PAGE_SIZE,
      }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.reviews.error();
    return err ? toApiError(err) : null;
  });

  protected readonly openRow = signal<{ id: number; action: ReviewAction } | null>(null);

  protected actionsFor(r: AdminReview): ReviewAction[] {
    return reviewActions(r.status);
  }

  protected isOpen(r: AdminReview, action: ReviewAction): boolean {
    const row = this.openRow();
    return row?.id === r.id && row.action === action;
  }

  protected open(r: AdminReview, action: ReviewAction): void {
    this.runner.clear();
    this.openRow.set(this.isOpen(r, action) ? null : { id: r.id, action });
  }

  protected close(): void {
    this.runner.clear();
    this.openRow.set(null);
  }

  protected refresh(): void {
    this.close();
    this.reviews.reload();
  }

  protected decide(r: AdminReview, action: ReviewAction, note: string | null): void {
    const request =
      action === 'HIDE' ? { status: 'HIDDEN' as const, note } : { status: 'PUBLISHED' as const, note: null };
    this.runner.run(action, this.api.setReviewStatus(r.id, request), () => {
      this.notices.show({ tone: 'success', key: `admin.reviews.done.${action}`, params: { vendor: r.vendorName } });
      this.openRow.set(null);
      this.reviews.reload();
    });
  }
}
