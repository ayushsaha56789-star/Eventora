import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { CatalogApi, UserApi } from '../../core/api/eventora-api';
import { AuthService } from '../../core/auth/auth.service';
import { EventCard } from '../../shared/ui/event-card';
import { DashboardHeading, firstName } from './dashboard-heading';

const PLANNING_TOOLS = [
  { key: 'myEvents', icon: 'calendar-heart' },
  { key: 'bookings', icon: 'ticket' },
  { key: 'budget', icon: 'wallet' },
  { key: 'guests', icon: 'users-round' },
  { key: 'assistant', icon: 'bot' },
  { key: 'checklist', icon: 'list-checks' },
];

@Component({
  selector: 'ev-customer-dashboard-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, EventCard, DashboardHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading
      [title]="'dash.customer.greeting' | translate: { name: name() }"
      [lead]="'dash.customer.lead' | translate"
    />

    <section class="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" [attr.aria-label]="'dash.quickActions' | translate">
      <a routerLink="/vendors" class="action-card group bg-brand-600 text-white">
        <svg lucideIcon="search" [size]="24"></svg>
        <span class="mt-4 block text-lg font-bold">{{ 'dash.customer.findVendors' | translate }}</span>
        <span class="block text-sm text-white/80">{{ 'dash.customer.findVendorsBody' | translate }}</span>
      </a>
      @if (city(); as c) {
        <a routerLink="/vendors" [queryParams]="{ city: c }" class="action-card group bg-peach text-ink">
          <svg lucideIcon="map-pin" [size]="24"></svg>
          <span class="mt-4 block text-lg font-bold">{{ 'dash.customer.nearYou' | translate: { city: c } }}</span>
          <span class="block text-sm text-ink-soft">{{ 'dash.customer.nearYouBody' | translate }}</span>
        </a>
      } @else {
        <a routerLink="/account" class="action-card group bg-peach text-ink">
          <svg lucideIcon="map-pin" [size]="24"></svg>
          <span class="mt-4 block text-lg font-bold">{{ 'dash.customer.addCity' | translate }}</span>
          <span class="block text-sm text-ink-soft">{{ 'dash.customer.addCityBody' | translate }}</span>
        </a>
      }
      <a routerLink="/" fragment="budget" class="action-card group bg-blush text-ink">
        <svg lucideIcon="calculator" [size]="24"></svg>
        <span class="mt-4 block text-lg font-bold">{{ 'dash.customer.estimate' | translate }}</span>
        <span class="block text-sm text-ink-soft">{{ 'dash.customer.estimateBody' | translate }}</span>
      </a>
    </section>

    <section class="mt-12" aria-labelledby="dash-tools-title">
      <h2 id="dash-tools-title" class="font-display text-2xl font-semibold text-ink">
        {{ 'dash.customer.toolsTitle' | translate }}
      </h2>
      <p class="mt-1 text-sm text-ink-soft">{{ 'dash.customer.toolsLead' | translate }}</p>
      <ul class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (tool of tools; track tool.key) {
          <li class="flex items-start gap-4 rounded-3xl border border-line bg-white p-5">
            <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-lavender text-brand-700">
              <svg [lucideIcon]="tool.icon" [size]="20"></svg>
            </span>
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-2 font-bold text-ink">
                {{ 'dash.nav.' + tool.key | translate }}
                <span class="badge bg-lavender text-brand-700">{{ 'common.comingSoon' | translate }}</span>
              </p>
              <p class="mt-1 text-sm text-ink-soft">{{ 'dash.customer.tools.' + tool.key | translate }}</p>
            </div>
          </li>
        }
      </ul>
    </section>

    @if (feed.hasValue() && feed.value().trendingEvents.length) {
      <section class="mt-12" aria-labelledby="dash-ideas-title">
        <h2 id="dash-ideas-title" class="font-display text-2xl font-semibold text-ink">
          {{ 'dash.customer.ideasTitle' | translate }}
        </h2>
        <div class="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
          @for (c of feed.value().trendingEvents.slice(0, 6); track c.code) {
            <ev-event-card [category]="c" [compact]="true" />
          }
        </div>
      </section>
    }
  `,
  styles: `
    .action-card {
      display: block;
      border: 2px solid var(--color-ink);
      border-radius: var(--radius-3xl);
      padding: 1.5rem;
      box-shadow: var(--shadow-pop-sm);
      transition:
        transform 0.15s ease,
        box-shadow 0.15s ease;
      &:hover {
        transform: translate(-2px, -2px);
        box-shadow: var(--shadow-pop);
      }
    }
  `,
})
export class CustomerDashboardPage {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserApi);
  private readonly catalog = inject(CatalogApi);

  protected readonly tools = PLANNING_TOOLS;
  protected readonly name = computed(() => firstName(this.auth.user()?.fullName));

  private readonly profile = rxResource({ stream: () => this.users.profile() });
  protected readonly city = computed(() =>
    this.profile.hasValue() ? (this.profile.value().customer?.city ?? null) : null,
  );
  protected readonly feed = rxResource({ stream: () => this.catalog.home() });
}
