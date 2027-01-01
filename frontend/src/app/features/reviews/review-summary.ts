import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ReviewSummary } from '../../core/api/studio.models';
import { localeOf } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';
import { RatingStars, formatRating } from './rating-stars';

/**
 * The server's review summary: the average, how many reviews, and how many gave each number of
 * stars (5 first). Each bar is labelled with its count, so the bars are only a picture of numbers
 * that are also written out.
 */
@Component({
  selector: 'ev-review-summary',
  imports: [TranslatePipe, RatingStars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let s = summary();
    <div class="flex flex-col gap-5" [class]="wide() ? 'sm:flex-row sm:items-center sm:gap-8' : ''">
      <div class="flex flex-col gap-1">
        <p class="font-display text-5xl leading-none font-semibold text-ink tabular-nums">
          {{ s.average === null ? '–' : average() }}
          <span class="text-lg font-medium text-ink-mute">/ 5</span>
        </p>
        <ev-rating-stars class="mt-1" [value]="s.average" [size]="20" />
        <p class="text-sm font-medium text-ink-soft">{{ 'reviews.summary.count' | translate: { count: s.count } }}</p>
      </div>
      <ul class="flex min-w-0 flex-1 flex-col gap-1.5" [attr.aria-label]="'reviews.summary.breakdown' | translate">
        @for (row of rows(); track row.stars) {
          <li class="grid grid-cols-[3.25rem_1fr_2.5rem] items-center gap-2 text-sm">
            <span class="font-medium text-ink-soft">{{ 'reviews.summary.starsShort' | translate: { n: row.stars } }}</span>
            <span class="h-2.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span class="block h-full rounded-full bg-warning" [style.width.%]="row.percent"></span>
            </span>
            <span class="text-right font-medium text-ink tabular-nums">
              <span class="sr-only">{{ 'reviews.summary.rowLabel' | translate: { n: row.stars, count: row.count } }}</span>
              <span aria-hidden="true">{{ row.count }}</span>
            </span>
          </li>
        }
      </ul>
    </div>
  `,
})
export class ReviewSummaryBlock {
  private readonly language = inject(LanguageService);

  readonly summary = input.required<ReviewSummary>();
  /** Side by side from the small breakpoint up (otherwise stacked, for narrow columns). */
  readonly wide = input(false);

  protected readonly average = computed(() => {
    const avg = this.summary().average;
    return avg === null ? '' : formatRating(avg, localeOf(this.language.current()));
  });
  /** Always five rows, 5 stars first, whatever order the server sent. */
  protected readonly rows = computed(() => {
    const s = this.summary();
    return [5, 4, 3, 2, 1].map((stars) => {
      const count = s.distribution.find((d) => d.stars === stars)?.count ?? 0;
      return { stars, count, percent: s.count > 0 ? (count / s.count) * 100 : 0 };
    });
  });
}
