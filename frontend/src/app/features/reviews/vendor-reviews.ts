import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { ReviewApi } from '../../core/api/studio-api';
import { Review, ReviewPage } from '../../core/api/studio.models';
import { localeOf } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';
import { ActionRunner } from '../bookings/booking-action';
import { RatingStars, formatRating } from './rating-stars';
import { ReviewCard } from './review-card';
import { ReviewSummaryBlock } from './review-summary';

export const VENDOR_REVIEWS_PAGE_SIZE = 5;

interface LoadedReviews {
  items: Review[];
  /** The last page loaded (0-based). */
  page: number;
  totalPages: number;
}

/**
 * The Reviews section of a public vendor profile: the server's summary and the newest verified
 * reviews, five at a time ("Show more"). While the reviews endpoint isn't live it renders nothing;
 * the rating already shown at the top of the profile stays the only summary.
 */
@Component({
  selector: 'ev-vendor-reviews',
  imports: [LucideDynamicIcon, TranslatePipe, RatingStars, ReviewCard, ReviewSummaryBlock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (!pending()) {
      <section id="reviews" class="scroll-mt-24 border-t-2 border-edge" aria-labelledby="reviews-title">
        <div class="container-page grid gap-10 py-12 lg:grid-cols-[20rem_1fr] lg:items-start">
          <div class="lg:sticky lg:top-24">
            <h2 id="reviews-title" class="section-title">{{ 'reviews.vendor.title' | translate }}</h2>
            <p class="section-lead">{{ 'reviews.vendor.lead' | translate }}</p>
            <div class="mt-6 rounded-3xl border border-line bg-surface p-5 shadow-card">
              @if (reviews.hasValue()) {
                <ev-review-summary [summary]="reviews.value().summary" />
              } @else {
                <!-- The profile's own figures until the summary arrives. -->
                <p class="font-display text-5xl leading-none font-semibold text-ink">
                  {{ average() === null ? '–' : averageText() }}
                  <span class="text-lg font-semibold text-ink-mute">/ 5</span>
                </p>
                <ev-rating-stars class="mt-2" [value]="average()" [size]="20" />
                <p class="mt-1 text-sm font-semibold text-ink-soft">{{ 'reviews.summary.count' | translate: { count: count() } }}</p>
              }
              <p class="mt-5 flex items-start gap-2 border-t border-line pt-4 text-xs text-ink-mute">
                <svg lucideIcon="badge-check" [size]="14" class="mt-0.5 shrink-0 text-success"></svg>
                {{ 'reviews.vendor.verifiedNote' | translate }}
              </p>
            </div>
          </div>

          <div class="min-w-0">
            @if (loadError(); as err) {
              <div role="alert" class="flex flex-wrap items-center gap-3 rounded-3xl border-2 border-dashed border-danger/40 bg-danger-soft/60 px-5 py-4 text-sm">
                <svg lucideIcon="circle-x" [size]="20" class="shrink-0 text-danger"></svg>
                <p class="min-w-0 flex-1 font-semibold text-ink">{{ 'reviews.vendor.loadError' | translate }}</p>
                <button type="button" class="btn btn-secondary btn-sm" (click)="reviews.reload()">
                  <svg lucideIcon="refresh-cw" [size]="16"></svg>
                  {{ 'common.retry' | translate }}
                </button>
              </div>
            } @else if (reviews.hasValue()) {
              @let list = loaded();
              @if (list.items.length === 0) {
                <p class="rounded-3xl border-2 border-dashed border-line bg-surface/70 px-6 py-10 text-center text-ink-soft">
                  {{ 'reviews.vendor.empty' | translate }}
                </p>
              } @else {
                <ul class="flex flex-col gap-4">
                  @for (r of list.items; track r.id; let i = $index) {
                    <li class="review-item animate-pop-in outline-none" [attr.data-index]="i" tabindex="-1">
                      <ev-review-card [review]="r" [vendorName]="vendorName()" />
                    </li>
                  }
                </ul>
                <div class="mt-5 flex flex-wrap items-center gap-3">
                  <p class="text-sm text-ink-mute" aria-live="polite">
                    {{ 'reviews.vendor.showing' | translate: { shown: list.items.length, total: reviews.value().reviews.totalItems } }}
                  </p>
                  @if (list.page + 1 < list.totalPages) {
                    <button type="button" class="btn btn-secondary btn-sm" [disabled]="more.busy() !== null" (click)="showMore()">
                      @if (more.busy()) {
                        <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                        {{ 'reviews.vendor.loadingMore' | translate }}
                      } @else {
                        <svg lucideIcon="chevron-down" [size]="16"></svg>
                        {{ 'reviews.vendor.showMore' | translate }}
                      }
                    </button>
                  }
                </div>
                @if (more.error(); as moreErr) {
                  <p role="alert" class="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-danger">
                    <svg lucideIcon="circle-exclamation-point" [size]="16"></svg>
                    {{ (isPending(moreErr) ? 'pending.body' : 'reviews.vendor.moreError') | translate }}
                  </p>
                }
              }
            } @else {
              <div class="flex flex-col gap-4" role="status" [attr.aria-label]="'reviews.vendor.loading' | translate">
                <div class="skeleton h-40"></div>
                <div class="skeleton h-40"></div>
              </div>
            }
          </div>
        </div>
      </section>
    }
  `,
})
export class VendorReviews {
  private readonly api = inject(ReviewApi);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly slug = input.required<string>();
  /** The profile's own rating figures, shown until the reviews arrive. */
  readonly average = input<number | null>(null);
  readonly count = input(0);
  /** For "Reply from …" under each review. */
  readonly vendorName = input<string | null>(null);

  protected readonly reviews = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.api.forVendor(params, 0, VENDOR_REVIEWS_PAGE_SIZE),
  });
  private readonly error = computed<ApiError | null>(() => {
    const err = this.reviews.error();
    return err ? toApiError(err) : null;
  });
  /** The endpoint isn't live yet: the section stays out of the page. */
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  /** The first page from the resource, plus any pages "Show more" added. */
  protected readonly loaded = linkedSignal<ReviewPage | undefined, LoadedReviews>({
    source: () => (this.reviews.hasValue() ? this.reviews.value() : undefined),
    computation: (page) =>
      page ? { items: page.reviews.items, page: 0, totalPages: page.reviews.totalPages } : { items: [], page: 0, totalPages: 0 },
  });
  protected readonly more = new ActionRunner();

  protected readonly averageText = computed(() => {
    const avg = this.average();
    return avg === null ? '' : formatRating(avg, localeOf(this.language.current()));
  });

  protected isPending(error: ApiError): boolean {
    return isEndpointPending(error);
  }

  protected showMore(): void {
    const current = this.loaded();
    const firstNew = current.items.length;
    this.more.run(
      'more',
      this.api.forVendor(this.slug(), current.page + 1, VENDOR_REVIEWS_PAGE_SIZE),
      (next) => {
        // A review posted meanwhile shifts the pages; skip any we already show.
        const known = new Set(current.items.map((r) => r.id));
        this.loaded.set({
          items: [...current.items, ...next.reviews.items.filter((r) => !known.has(r.id))],
          page: next.reviews.page,
          totalPages: next.reviews.totalPages,
        });
        afterNextRender(
          () => this.host.nativeElement.querySelector<HTMLElement>(`.review-item[data-index="${firstNew}"]`)?.focus(),
          { injector: this.injector },
        );
      },
    );
  }
}
