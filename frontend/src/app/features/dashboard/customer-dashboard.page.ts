import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { CatalogApi, EventApi, UserApi } from '../../core/api/eventora-api';
import { indiaToday } from '../../core/format/dates';
import { EvDatePipe } from '../../shared/pipes/date-time.pipes';
import { AuthService } from '../../core/auth/auth.service';
import { EventCard } from '../../shared/ui/event-card';
import { DashboardHeading, firstName } from './dashboard-heading';

/** Planning tools; the ones with a link are live, the rest show "coming soon". */
const PLANNING_TOOLS: readonly { key: string; icon: string; link?: string }[] = [
  { key: 'myEvents', icon: 'calendar-heart', link: '/app/events' },
  { key: 'bookings', icon: 'ticket', link: '/app/bookings' },
  { key: 'budget', icon: 'wallet', link: '/app/events' },
  { key: 'guests', icon: 'users-round', link: '/app/events' },
  { key: 'assistant', icon: 'bot', link: '/app/assistant' },
  { key: 'checklist', icon: 'list-checks', link: '/app/events' },
];

/** How many upcoming events the dashboard lists. */
export const UPCOMING_EVENTS_SHOWN = 3;

@Component({
  selector: 'ev-customer-dashboard-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, EvDatePipe, EventCard, DashboardHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading
      [title]="'dash.customer.greeting' | translate: { name: name() }"
      [lead]="'dash.customer.lead' | translate"
    />

    <section class="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" [attr.aria-label]="'dash.quickActions' | translate">
      <a routerLink="/vendors" class="action-card is-primary group bg-linear-120 from-brand-600 to-accent-600 text-white">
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

    <section class="mt-12" aria-labelledby="dash-upcoming-title">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="dash-upcoming-title" class="font-display text-2xl font-semibold text-ink">
            {{ 'dash.customer.upcomingTitle' | translate }}
          </h2>
          <p class="mt-1 text-sm text-ink-soft">{{ 'dash.customer.upcomingLead' | translate }}</p>
        </div>
        <a routerLink="/app/events/new" class="btn btn-primary btn-sm">
          <svg lucideIcon="plus" [size]="16"></svg>{{ 'dash.customer.newEvent' | translate }}
        </a>
      </div>
      @if (events.error()) {
        <p class="mt-5 flex flex-wrap items-center gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          {{ 'dash.customer.upcomingFailed' | translate }}
          <button type="button" class="btn btn-secondary btn-sm" (click)="events.reload()">{{ 'common.retry' | translate }}</button>
        </p>
      } @else if (events.hasValue()) {
        @if (upcoming().length) {
          <ul class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            @for (e of upcoming(); track e.id) {
              <li>
                <a
                  [routerLink]="['/app/events', e.id]"
                  class="group flex h-full flex-col rounded-3xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-pop-sm"
                >
                  <span class="text-xs font-bold tracking-wider text-brand-700 uppercase">
                    {{ e.customCategoryName || ('cat.event.' + e.eventType.code | translate: { fallback: e.eventType.name }) }}
                  </span>
                  <span class="mt-1 text-lg font-bold text-ink group-hover:text-brand-700">{{ e.title }}</span>
                  <span class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
                    <span class="inline-flex items-center gap-1.5"><svg lucideIcon="calendar-days" [size]="15"></svg>{{ e.eventDate | evDate }}</span>
                    <span class="inline-flex items-center gap-1.5"><svg lucideIcon="map-pin" [size]="15"></svg>{{ e.city }}</span>
                  </span>
                </a>
              </li>
            }
          </ul>
          @if (moreUpcoming() > 0) {
            <a routerLink="/app/events" class="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:underline">
              {{ 'dash.customer.moreEvents' | translate: { count: moreUpcoming() } }}
              <svg lucideIcon="arrow-right" [size]="15"></svg>
            </a>
          }
        } @else {
          <p class="mt-5 rounded-3xl border-2 border-dashed border-line px-6 py-8 text-center text-sm text-ink-soft">
            {{ 'dash.customer.noUpcoming' | translate }}
          </p>
        }
      } @else {
        <div class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" [attr.aria-label]="'dash.customer.upcomingLoading' | translate">
          <div class="skeleton h-32"></div>
          <div class="skeleton h-32"></div>
        </div>
      }
    </section>

    <section class="mt-12" aria-labelledby="dash-tools-title">
      <h2 id="dash-tools-title" class="font-display text-2xl font-semibold text-ink">
        {{ 'dash.customer.toolsTitle' | translate }}
      </h2>
      <p class="mt-1 text-sm text-ink-soft">{{ 'dash.customer.toolsLead' | translate }}</p>
      <ul class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (tool of tools; track tool.key) {
          <li>
            @if (tool.link) {
              <a
                [routerLink]="tool.link"
                class="group flex h-full items-start gap-4 rounded-3xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-pop-sm"
              >
                <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-600 text-white">
                  <svg [lucideIcon]="tool.icon" [size]="20"></svg>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-2 font-bold text-ink">
                    {{ 'dash.nav.' + tool.key | translate }}
                    <svg lucideIcon="arrow-right" [size]="16" class="text-brand-700 transition group-hover:translate-x-0.5"></svg>
                  </span>
                  <span class="mt-1 block text-sm text-ink-soft">{{ 'dash.customer.tools.' + tool.key | translate }}</span>
                </span>
              </a>
            } @else {
              <div class="flex h-full items-start gap-4 rounded-3xl border border-line bg-surface p-5">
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
              </div>
            }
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
      border: 1px solid var(--color-line);
      border-radius: var(--radius-4xl);
      padding: 1.5rem;
      box-shadow: var(--shadow-card);
      transition:
        transform 0.3s var(--ease-spring),
        box-shadow 0.3s ease;
      &.is-primary {
        border-color: transparent;
      }
      &:hover {
        transform: translateY(-4px);
        box-shadow: var(--shadow-pop);
      }
      @media (prefers-reduced-motion: reduce) {
        transition: box-shadow 0.3s ease;
        &:hover {
          transform: none;
        }
      }
    }
  `,
})
export class CustomerDashboardPage {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserApi);
  private readonly catalog = inject(CatalogApi);
  private readonly eventsApi = inject(EventApi);

  protected readonly tools = PLANNING_TOOLS;
  protected readonly name = computed(() => firstName(this.auth.user()?.fullName));

  private readonly profile = rxResource({ stream: () => this.users.profile() });
  protected readonly city = computed(() =>
    this.profile.hasValue() ? (this.profile.value().customer?.city ?? null) : null,
  );
  protected readonly feed = rxResource({ stream: () => this.catalog.home() });

  /** The customer's events that are still ahead and not cancelled, soonest first. */
  protected readonly events = rxResource({ stream: () => this.eventsApi.list() });
  private readonly ahead = computed(() => {
    if (!this.events.hasValue()) {
      return [];
    }
    const today = indiaToday();
    return this.events
      .value()
      .filter((e) => e.status !== 'CANCELLED' && e.status !== 'COMPLETED' && e.eventDate >= today)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  });
  protected readonly upcoming = computed(() => this.ahead().slice(0, UPCOMING_EVENTS_SHOWN));
  protected readonly moreUpcoming = computed(() => Math.max(0, this.ahead().length - UPCOMING_EVENTS_SHOWN));
}
