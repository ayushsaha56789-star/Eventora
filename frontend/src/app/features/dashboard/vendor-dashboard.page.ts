import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VerificationStatus } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BookingApi, VendorApi } from '../../core/api/eventora-api';
import { catchError, map, of } from 'rxjs';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { ErrorState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from './dashboard-heading';

export const STATUS_STYLE: Record<VerificationStatus, { icon: string; classes: string }> = {
  PENDING: { icon: 'hourglass', classes: 'border-warning/40 bg-warning-soft text-warning' },
  APPROVED: { icon: 'badge-check', classes: 'border-success/40 bg-success-soft text-success' },
  REJECTED: { icon: 'circle-x', classes: 'border-danger/40 bg-danger-soft text-danger' },
  SUSPENDED: { icon: 'shield', classes: 'border-danger/40 bg-danger-soft text-danger' },
};

/** Vendor tools, in the order a new vendor needs them. */
const NEXT_STEPS: readonly { key: string; icon: string; link?: string }[] = [
  { key: 'requests', icon: 'inbox', link: '/vendor/bookings' },
  { key: 'messages', icon: 'messages-square', link: '/vendor/messages' },
  { key: 'profile', icon: 'store', link: '/vendor/profile' },
  { key: 'photos', icon: 'images', link: '/vendor/photos' },
  { key: 'services', icon: 'package', link: '/vendor/services' },
  { key: 'availability', icon: 'calendar-days', link: '/vendor/calendar' },
  { key: 'earnings', icon: 'trending-up', link: '/vendor/earnings' },
  { key: 'reviews', icon: 'star', link: '/vendor/reviews' },
];

@Component({
  selector: 'ev-vendor-dashboard-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, PricePipe, CategoryVisual, ErrorState, DashboardHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as err) {
      <ev-dashboard-heading [title]="'dash.vendor.title' | translate" />
      <div class="mt-8"><ev-error-state [error]="err" (retry)="dashboard.reload()" /></div>
    } @else if (dashboard.hasValue()) {
      @let d = dashboard.value();
      @let status = statusStyle();
      <ev-dashboard-heading [title]="d.businessName" [lead]="d.tagline ?? ''" />

      <div class="mt-6 flex items-start gap-3 rounded-3xl border-2 p-5" [class]="status.classes" role="status">
        <svg [lucideIcon]="status.icon" [size]="22" class="mt-0.5 shrink-0"></svg>
        <div>
          <p class="font-bold">{{ 'dash.vendor.status.' + d.verificationStatus + '.title' | translate }}</p>
          <p class="mt-1 text-sm text-ink-soft">{{ 'dash.vendor.status.' + d.verificationStatus + '.body' | translate }}</p>
        </div>
      </div>

      <div class="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section class="overflow-hidden rounded-3xl border-2 border-edge bg-surface shadow-pop-sm" aria-labelledby="vd-profile">
          <div class="relative h-40">
            <ev-category-visual
              [imageUrl]="d.primaryCategory.imageUrl"
              [icon]="d.primaryCategory.icon"
              [seed]="d.slug"
              [compact]="true"
            />
          </div>
          <div class="p-6">
            <h2 id="vd-profile" class="text-lg font-bold text-ink">{{ 'dash.vendor.profileTitle' | translate }}</h2>
            <dl class="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt class="font-semibold text-ink-mute">{{ 'dash.vendor.mainService' | translate }}</dt>
                <dd class="mt-1 font-bold text-ink">
                  {{ 'cat.vendor.' + d.primaryCategory.code | translate: { fallback: d.primaryCategory.name } }}
                </dd>
              </div>
              <div>
                <dt class="font-semibold text-ink-mute">{{ 'dash.vendor.city' | translate }}</dt>
                <dd class="mt-1 font-bold text-ink">{{ d.city }}</dd>
              </div>
              <div>
                <dt class="font-semibold text-ink-mute">{{ 'dash.vendor.startingPrice' | translate }}</dt>
                <dd class="mt-1 font-bold text-ink">
                  @if (d.startingPrice !== null) {
                    {{ d.startingPrice | price: d.startingPriceUnit }}
                    @if (d.demo) {
                      <span class="font-medium text-ink-mute">({{ 'price.sample' | translate }})</span>
                    }
                  } @else {
                    {{ 'dash.vendor.notSet' | translate }}
                  }
                </dd>
              </div>
              <div>
                <dt class="font-semibold text-ink-mute">{{ 'dash.vendor.serviceAreas' | translate }}</dt>
                <dd class="mt-1 font-bold text-ink">
                  {{ d.serviceAreas.length ? d.serviceAreas.join(', ') : ('dash.vendor.notSet' | translate) }}
                </dd>
              </div>
            </dl>
            @if (d.categories.length > 1) {
              <p class="mt-5 text-sm font-semibold text-ink-mute">{{ 'dash.vendor.alsoOffers' | translate }}</p>
              <ul class="mt-2 flex flex-wrap gap-2">
                @for (c of d.categories; track c.code) {
                  @if (c.code !== d.primaryCategory.code) {
                    <li class="badge bg-lavender text-brand-700">
                      {{ 'cat.vendor.' + c.code | translate: { fallback: c.name } }}
                    </li>
                  }
                }
              </ul>
            }
          </div>
        </section>

        <section aria-labelledby="vd-numbers" class="flex flex-col gap-4">
          <h2 id="vd-numbers" class="sr-only">{{ 'dash.vendor.numbersTitle' | translate }}</h2>
          <div class="grid grid-cols-2 gap-4">
            <div class="rounded-3xl border border-line bg-surface p-5">
              <p class="font-display text-4xl font-semibold text-brand-700">{{ d.serviceCount }}</p>
              <p class="mt-1 text-sm font-semibold text-ink-soft">{{ 'dash.vendor.services' | translate }}</p>
            </div>
            <div class="rounded-3xl border border-line bg-surface p-5">
              <p class="font-display text-4xl font-semibold text-brand-700">{{ d.packageCount }}</p>
              <p class="mt-1 text-sm font-semibold text-ink-soft">{{ 'dash.vendor.packages' | translate }}</p>
            </div>
          </div>
          <a
            routerLink="/vendor/bookings"
            [queryParams]="{ status: 'REQUESTED' }"
            class="group flex items-center gap-4 rounded-3xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-pop-sm"
          >
            <span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-white">
              <svg lucideIcon="inbox" [size]="22"></svg>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block font-display text-3xl font-semibold text-brand-700">
                {{ newRequests() ?? '–' }}
              </span>
              <span class="block text-sm font-semibold text-ink-soft">{{ 'dash.vendor.newRequests' | translate }}</span>
            </span>
            <svg lucideIcon="arrow-right" [size]="18" class="text-brand-700 transition group-hover:translate-x-0.5"></svg>
          </a>
          <div class="rounded-3xl border border-line bg-surface p-5">
            <p class="font-bold text-ink">{{ 'dash.vendor.nextTitle' | translate }}</p>
            <ul class="mt-3 flex flex-col gap-3">
              @for (step of nextSteps; track step.key) {
                <li>
                  @if (step.link) {
                    <a [routerLink]="step.link" class="group flex items-center gap-3 rounded-xl text-sm">
                      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
                        <svg [lucideIcon]="step.icon" [size]="16"></svg>
                      </span>
                      <span class="min-w-0 flex-1 font-semibold text-ink group-hover:text-brand-700">
                        {{ 'dash.vendor.next.' + step.key | translate }}
                      </span>
                      <svg lucideIcon="arrow-right" [size]="16" class="text-brand-700 transition group-hover:translate-x-0.5"></svg>
                    </a>
                  } @else {
                    <div class="flex items-center gap-3 text-sm">
                      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-lavender text-brand-700">
                        <svg [lucideIcon]="step.icon" [size]="16"></svg>
                      </span>
                      <span class="min-w-0 flex-1 text-ink-soft">{{ 'dash.vendor.next.' + step.key | translate }}</span>
                      <span class="badge bg-lavender text-brand-700">{{ 'common.soon' | translate }}</span>
                    </div>
                  }
                </li>
              }
            </ul>
          </div>
        </section>
      </div>
    } @else {
      <div class="skeleton h-10 w-72"></div>
      <div class="skeleton mt-6 h-24"></div>
      <div class="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div class="skeleton h-96"></div>
        <div class="skeleton h-96"></div>
      </div>
    }
  `,
})
export class VendorDashboardPage {
  private readonly vendors = inject(VendorApi);
  private readonly bookings = inject(BookingApi);

  protected readonly nextSteps = NEXT_STEPS;
  protected readonly dashboard = rxResource({ stream: () => this.vendors.myDashboard() });
  protected readonly error = computed<ApiError | null>(() => {
    const err = this.dashboard.error();
    return err ? toApiError(err) : null;
  });
  /** Booking requests waiting for this vendor's reply; null while loading or if the count can't be fetched. */
  private readonly requested = rxResource({
    stream: () =>
      this.bookings.list({ status: 'REQUESTED', size: 1 }).pipe(
        map((page): number | null => page.totalItems),
        catchError(() => of(null)),
      ),
  });
  protected readonly newRequests = computed(() => (this.requested.hasValue() ? this.requested.value() : null));
  protected readonly statusStyle = computed(() =>
    this.dashboard.hasValue() ? STATUS_STYLE[this.dashboard.value().verificationStatus] : STATUS_STYLE.PENDING,
  );
}
