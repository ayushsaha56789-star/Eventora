import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, isEndpointPending, toApiError } from '../../../core/api/api-error';
import { StudioApi } from '../../../core/api/studio-api';
import { VendorStats } from '../../../core/api/studio.models';
import { indiaToday, localeOf } from '../../../core/format/dates';
import { LanguageService } from '../../../core/i18n/language.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { PendingFeature } from '../../../shared/ui/pending-feature';
import { ErrorState } from '../../../shared/ui/status-blocks';
import { DashboardHeading } from '../../dashboard/dashboard-heading';
import { RatingStars, formatRating } from '../../reviews/rating-stars';
import { parseWholeParam } from '../../vendors/vendor-filters';
import { EarningsChart } from './earnings-chart';
import { EarningsPipeline } from './earnings-pipeline';

/** This year and the four before it. */
export const EARNINGS_YEARS = 5;

type MoneyTileKey = 'received' | 'outstanding' | 'refunded' | 'average';

/**
 * The vendor's numbers for a year (`/vendor/earnings?year=2025`): money tiles, booked value and
 * money received month by month, and where the year's requests stand. Every figure is the
 * server's; the page only formats them.
 */
@Component({
  selector: 'ev-studio-earnings-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    MoneyPipe,
    DemoBadge,
    PendingFeature,
    ErrorState,
    DashboardHeading,
    RatingStars,
    EarningsChart,
    EarningsPipeline,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'titles.studioEarnings' | translate" [lead]="'studioEarnings.lead' | translate" />

    <p class="mt-5 flex items-start gap-2.5 rounded-2xl border border-line bg-surface/80 px-4 py-3 text-sm text-ink-soft">
      <svg lucideIcon="shield-check" [size]="18" class="mt-0.5 shrink-0 text-success"></svg>
      <span>{{ 'studioEarnings.recordsNote' | translate }}</span>
    </p>

    @if (pending()) {
      <div class="mt-6">
        <ev-pending-feature icon="trending-up" [heading]="'studioEarnings.pendingTitle' | translate">
          <p class="max-w-md text-sm text-ink-soft">{{ 'studioEarnings.pendingBody' | translate }}</p>
          <a routerLink="/vendor/bookings" class="btn btn-secondary btn-sm mt-1">
            <svg lucideIcon="badge-indian-rupee" [size]="16"></svg>
            {{ 'studioEarnings.pendingLink' | translate }}
          </a>
        </ev-pending-feature>
      </div>
    } @else {
      <nav class="mt-6 -mx-1 overflow-x-auto px-1 pb-1" [attr.aria-label]="'studioEarnings.years' | translate">
        <ul class="flex gap-2">
          @for (y of years(); track y) {
            <li>
              <a
                routerLink="."
                [queryParams]="{ year: y === currentYear() ? null : y }"
                class="chip whitespace-nowrap tabular-nums"
                [attr.aria-current]="y === year() ? 'page' : null"
              >
                {{ y }}
              </a>
            </li>
          }
        </ul>
      </nav>
      <p class="sr-only" aria-live="polite">
        {{ (stats.isLoading() ? 'studioEarnings.loadingYear' : 'studioEarnings.showingYear') | translate: { year: year() } }}
      </p>

      @if (loadError(); as err) {
        <div class="mt-6"><ev-error-state [error]="err" (retry)="stats.reload()" /></div>
      } @else if (shown(); as s) {
        <div class="mt-6 flex flex-col gap-6 transition-opacity" [class.opacity-60]="stats.isLoading()" [attr.aria-busy]="stats.isLoading()">
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="font-display text-2xl font-semibold text-ink">
              {{ 'studioEarnings.yearTitle' | translate: { year: s.year } }}
            </h2>
            @if (s.demo) {
              <ev-demo-badge />
            }
          </div>

          <section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" [attr.aria-label]="'studioEarnings.kpiLabel' | translate">
            <div
              class="kpi relative overflow-hidden rounded-3xl bg-brand-600 bg-linear-to-br from-brand-600 to-accent-600 p-5 text-white shadow-pop-sm sm:col-span-2 xl:row-span-2"
            >
              <span
                class="pointer-events-none absolute -right-10 -bottom-12 size-44 rounded-full bg-white/10"
                aria-hidden="true"
              ></span>
              <span class="pointer-events-none absolute -top-8 right-16 size-20 rounded-full bg-white/10" aria-hidden="true"></span>
              <p class="relative flex items-center gap-2 text-sm font-bold">
                <svg lucideIcon="badge-indian-rupee" [size]="18"></svg>
                {{ 'studioEarnings.kpi.booked' | translate }}
              </p>
              <p class="relative mt-3 font-display text-4xl font-semibold tracking-tight break-words sm:text-5xl">
                {{ s.totals.bookedValue | money }}
              </p>
              <p class="relative mt-2 max-w-sm text-sm font-medium">{{ 'studioEarnings.kpi.bookedHint' | translate: { year: s.year } }}</p>
            </div>

            @for (tile of moneyTiles(); track tile.key) {
              <div class="kpi rounded-3xl border border-line bg-surface p-5 shadow-card">
                <p class="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                  <span class="grid size-8 place-items-center rounded-xl bg-lavender text-brand-700" aria-hidden="true">
                    <svg [lucideIcon]="tile.icon" [size]="16"></svg>
                  </span>
                  {{ 'studioEarnings.kpi.' + tile.key | translate }}
                </p>
                <p class="mt-3 font-display text-3xl font-semibold text-ink tabular-nums">
                  {{ tile.value === null ? '–' : (tile.value | money) }}
                </p>
                <p class="mt-1 text-xs text-ink-mute">
                  {{ (tile.value === null ? 'studioEarnings.kpi.notYet' : 'studioEarnings.kpi.' + tile.key + 'Hint') | translate }}
                </p>
              </div>
            }

            <div class="kpi rounded-3xl border border-line bg-surface p-5 shadow-card">
              <p class="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <span class="grid size-8 place-items-center rounded-xl bg-lavender text-brand-700" aria-hidden="true">
                  <svg lucideIcon="percent" [size]="16"></svg>
                </span>
                {{ 'studioEarnings.kpi.conversion' | translate }}
              </p>
              <p class="mt-3 font-display text-3xl font-semibold text-ink tabular-nums">{{ conversion() ?? '–' }}</p>
              <p class="mt-1 text-xs text-ink-mute">
                {{ (conversion() === null ? 'studioEarnings.kpi.conversionNone' : 'studioEarnings.kpi.conversionHint') | translate }}
              </p>
            </div>

            <a
              routerLink="/vendor/reviews"
              class="kpi group rounded-3xl border border-line bg-surface p-5 shadow-card transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-pop-sm"
            >
              <span class="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <span class="grid size-8 place-items-center rounded-xl bg-lavender text-brand-700" aria-hidden="true">
                  <svg lucideIcon="star" [size]="16"></svg>
                </span>
                {{ 'studioEarnings.kpi.rating' | translate }}
                <svg lucideIcon="arrow-right" [size]="16" class="ml-auto text-brand-700 transition group-hover:translate-x-0.5"></svg>
              </span>
              @if (s.rating.average !== null) {
                <span class="mt-3 flex flex-wrap items-baseline gap-x-2">
                  <span class="font-display text-3xl font-semibold text-ink tabular-nums">{{ rating() }}</span>
                  <ev-rating-stars [value]="s.rating.average" [size]="16" />
                </span>
                <span class="mt-1 block text-xs text-ink-mute">{{ 'studioEarnings.kpi.ratingHint' | translate: { count: s.rating.count } }}</span>
              } @else {
                <span class="mt-3 block font-display text-3xl font-semibold text-ink">–</span>
                <span class="mt-1 block text-xs text-ink-mute">{{ 'studioEarnings.kpi.ratingNone' | translate }}</span>
              }
            </a>
          </section>

          <div class="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <ev-earnings-chart class="min-w-0" [months]="s.months" [totals]="s.totals" [year]="s.year" />
            <ev-earnings-pipeline [pipeline]="s.pipeline" [year]="s.year" />
          </div>
        </div>
      } @else {
        <div class="mt-6 flex flex-col gap-6" role="status" [attr.aria-label]="'studioEarnings.loading' | translate">
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div class="skeleton h-40 sm:col-span-2 xl:row-span-2 xl:h-auto"></div>
            <div class="skeleton h-36"></div>
            <div class="skeleton h-36"></div>
            <div class="skeleton h-36"></div>
            <div class="skeleton h-36"></div>
          </div>
          <div class="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <div class="skeleton h-96"></div>
            <div class="skeleton h-96"></div>
          </div>
        </div>
      }
    }
  `,
})
export class StudioEarningsPage {
  private readonly api = inject(StudioApi);
  private readonly language = inject(LanguageService);

  /** Query parameter. */
  readonly yearParam = input<string | undefined>(undefined, { alias: 'year' });

  protected readonly currentYear = computed(() => Number(indiaToday().slice(0, 4)));
  /** This year first, then the four before it; never a future year. */
  protected readonly years = computed(() => Array.from({ length: EARNINGS_YEARS }, (_, i) => this.currentYear() - i));
  protected readonly year = computed(
    () => parseWholeParam(this.yearParam(), this.currentYear() - EARNINGS_YEARS + 1, this.currentYear()) ?? this.currentYear(),
  );

  protected readonly stats = rxResource({
    params: () => this.year(),
    stream: ({ params }) => this.api.stats(params),
  });
  private readonly error = computed<ApiError | null>(() => {
    const err = this.stats.error();
    return err ? toApiError(err) : null;
  });
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  /** The last year loaded stays on screen (dimmed) while the next one loads: no skeleton flash. */
  protected readonly shown = linkedSignal<VendorStats | undefined, VendorStats | undefined>({
    source: () => (this.stats.hasValue() ? this.stats.value() : undefined),
    computation: (stats, previous) => stats ?? previous?.value,
  });

  protected readonly moneyTiles = computed<{ key: MoneyTileKey; icon: string; value: number | null }[]>(() => {
    const s = this.shown();
    if (!s) {
      return [];
    }
    return [
      { key: 'received', icon: 'wallet', value: s.totals.received },
      { key: 'outstanding', icon: 'hourglass', value: s.totals.outstanding },
      { key: 'refunded', icon: 'undo-2', value: s.totals.refunded },
      { key: 'average', icon: 'receipt', value: s.averageBookingValue },
    ];
  });

  private readonly locale = computed(() => localeOf(this.language.current()));
  protected readonly conversion = computed(() => {
    const rate = this.shown()?.conversionRate;
    return rate === null || rate === undefined
      ? null
      : new Intl.NumberFormat(this.locale(), { style: 'percent', maximumFractionDigits: 0 }).format(rate);
  });
  protected readonly rating = computed(() => {
    const avg = this.shown()?.rating.average;
    return avg === null || avg === undefined ? '' : formatRating(avg, this.locale());
  });
}
