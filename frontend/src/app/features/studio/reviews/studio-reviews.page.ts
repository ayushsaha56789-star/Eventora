import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, isEndpointPending, toApiError } from '../../../core/api/api-error';
import { StudioApi } from '../../../core/api/studio-api';
import { Review, ReviewPage } from '../../../core/api/studio.models';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { PendingFeature } from '../../../shared/ui/pending-feature';
import { EmptyState, ErrorState } from '../../../shared/ui/status-blocks';
import { DashboardHeading } from '../../dashboard/dashboard-heading';
import { ReviewCard } from '../../reviews/review-card';
import { ReviewSummaryBlock } from '../../reviews/review-summary';
import { parseWholeParam } from '../../vendors/vendor-filters';
import { ReviewReply } from './review-reply';

export const STUDIO_REVIEWS_PAGE_SIZE = 10;

const TIPS: readonly { key: string; icon: string }[] = [
  { key: 'thank', icon: 'heart' },
  { key: 'specific', icon: 'message-square-text' },
  { key: 'private', icon: 'lock' },
];

/**
 * The vendor's verified reviews (`/vendor/reviews?page=2`): the summary, every review with a
 * public reply form, and tips for replying well.
 */
@Component({
  selector: 'ev-studio-reviews-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    DemoBadge,
    PendingFeature,
    EmptyState,
    ErrorState,
    DashboardHeading,
    ReviewCard,
    ReviewSummaryBlock,
    ReviewReply,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'titles.studioReviews' | translate" [lead]="'reviews.studio.lead' | translate" />

    <ng-template #tipsBlock>
      <section class="rounded-3xl border border-line bg-surface p-5 shadow-card" aria-labelledby="ev-review-tips">
        <h2 id="ev-review-tips" class="flex items-center gap-2 text-lg font-bold text-ink">
          <svg lucideIcon="sparkles" [size]="20" class="text-brand-700"></svg>
          {{ 'reviews.studio.tipsTitle' | translate }}
        </h2>
        <ul class="mt-4 flex flex-col gap-4">
          @for (tip of tips; track tip.key) {
            <li class="flex items-start gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-lavender text-brand-700">
                <svg [lucideIcon]="tip.icon" [size]="18"></svg>
              </span>
              <span class="text-sm">
                <span class="block font-bold text-ink">{{ 'reviews.studio.tips.' + tip.key + '.title' | translate }}</span>
                <span class="mt-0.5 block text-ink-soft">{{ 'reviews.studio.tips.' + tip.key + '.body' | translate }}</span>
              </span>
            </li>
          }
        </ul>
      </section>
    </ng-template>

    @if (pending()) {
      <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <ev-pending-feature icon="star" [heading]="'reviews.studio.pendingTitle' | translate">
          <a routerLink="/vendor/bookings" [queryParams]="{ status: 'COMPLETED' }" class="btn btn-secondary btn-sm mt-1">
            <svg lucideIcon="calendar-check" [size]="16"></svg>
            {{ 'reviews.studio.completedLink' | translate }}
          </a>
        </ev-pending-feature>
        <ng-container [ngTemplateOutlet]="tipsBlock" />
      </div>
    } @else if (loadError(); as err) {
      <div class="mt-6"><ev-error-state [error]="err" (retry)="reviews.reload()" /></div>
    } @else if (shown(); as data) {
      <div
        class="mt-6 grid gap-6 transition-opacity lg:grid-cols-[1fr_20rem] lg:items-start"
        [class.opacity-60]="reviews.isLoading()"
        [attr.aria-busy]="reviews.isLoading()"
      >
        <div class="flex min-w-0 flex-col gap-4">
          @if (data.reviews.items.length === 0) {
            <ev-empty-state
              icon="star"
              [heading]="(pageNumber() > 1 ? 'reviews.studio.pageEmptyTitle' : 'reviews.studio.emptyTitle') | translate"
              [body]="'reviews.studio.emptyBody' | translate"
            >
              @if (pageNumber() > 1) {
                <a routerLink="." [queryParams]="{ page: null }" class="btn btn-secondary mt-2">{{ 'reviews.studio.firstPage' | translate }}</a>
              } @else {
                <a routerLink="/vendor/bookings" [queryParams]="{ status: 'COMPLETED' }" class="btn btn-secondary mt-2">
                  <svg lucideIcon="calendar-check" [size]="18"></svg>
                  {{ 'reviews.studio.completedLink' | translate }}
                </a>
              }
            </ev-empty-state>
          } @else {
            <p class="flex flex-wrap items-center gap-2 text-sm text-ink-soft" aria-live="polite">
              {{ 'reviews.summary.count' | translate: { count: data.reviews.totalItems } }}
              @if (hasDemo()) {
                <ev-demo-badge />
              }
            </p>
            <ul class="flex flex-col gap-4">
              @for (r of data.reviews.items; track r.id) {
                <li>
                  <ev-review-card [review]="r" [ownReply]="true">
                    <ev-review-reply [review]="r" (saved)="replaced($event)" />
                  </ev-review-card>
                </li>
              }
            </ul>
            @if (data.reviews.totalPages > 1) {
              <nav class="mt-2 flex items-center justify-center gap-3" [attr.aria-label]="'reviews.studio.pages' | translate">
                @if (pageNumber() > 1) {
                  <a routerLink="." [queryParams]="{ page: pageNumber() > 2 ? pageNumber() - 1 : null }" queryParamsHandling="merge" class="btn btn-secondary btn-sm">
                    <svg lucideIcon="chevron-left" [size]="16"></svg>
                    {{ 'common.previous' | translate }}
                  </a>
                }
                <span class="text-sm font-bold text-ink">
                  {{ 'reviews.studio.pageOf' | translate: { page: pageNumber(), total: data.reviews.totalPages } }}
                </span>
                @if (pageNumber() < data.reviews.totalPages) {
                  <a routerLink="." [queryParams]="{ page: pageNumber() + 1 }" queryParamsHandling="merge" class="btn btn-secondary btn-sm">
                    {{ 'common.next' | translate }}
                    <svg lucideIcon="chevron-right" [size]="16"></svg>
                  </a>
                }
              </nav>
            }
          }
        </div>

        <aside class="flex flex-col gap-6 lg:sticky lg:top-24">
          <section class="ring-gradient rounded-3xl p-5 shadow-card" aria-labelledby="ev-review-summary">
            <h2 id="ev-review-summary" class="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
              <svg lucideIcon="star" [size]="20" class="fill-current text-warning"></svg>
              {{ 'reviews.studio.summaryTitle' | translate }}
            </h2>
            <ev-review-summary [summary]="data.summary" />
          </section>
          <ng-container [ngTemplateOutlet]="tipsBlock" />
        </aside>
      </div>
    } @else {
      <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]" role="status" [attr.aria-label]="'reviews.studio.loading' | translate">
        <div class="flex flex-col gap-4">
          <div class="skeleton h-48"></div>
          <div class="skeleton h-48"></div>
        </div>
        <div class="skeleton h-64"></div>
      </div>
    }
  `,
})
export class StudioReviewsPage {
  private readonly api = inject(StudioApi);

  /** Query parameter. */
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly tips = TIPS;
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);

  protected readonly reviews = rxResource({
    params: () => this.pageNumber() - 1,
    stream: ({ params }) => this.api.reviews(params, STUDIO_REVIEWS_PAGE_SIZE),
  });
  private readonly error = computed<ApiError | null>(() => {
    const err = this.reviews.error();
    return err ? toApiError(err) : null;
  });
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  /** The last page loaded stays on screen (dimmed) while the next one loads. */
  protected readonly shown = linkedSignal<ReviewPage | undefined, ReviewPage | undefined>({
    source: () => (this.reviews.hasValue() ? this.reviews.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });
  protected readonly hasDemo = computed(() => this.shown()?.reviews.items.some((r) => r.demo) ?? false);

  /** Puts the server's updated review (with its new reply) in place. */
  protected replaced(review: Review): void {
    const page = this.shown();
    if (!page) {
      return;
    }
    const next: ReviewPage = {
      ...page,
      reviews: { ...page.reviews, items: page.reviews.items.map((r) => (r.id === review.id ? review : r)) },
    };
    if (this.reviews.hasValue()) {
      this.reviews.set(next);
    } else {
      this.shown.set(next);
    }
  }
}
