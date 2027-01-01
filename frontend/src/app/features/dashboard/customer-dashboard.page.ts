import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { PlannedEvent } from '../../core/api/api.models';
import { CatalogApi, EventApi, UserApi } from '../../core/api/eventora-api';
import { daysBetween, indiaToday } from '../../core/format/dates';
import { EvDatePipe } from '../../shared/pipes/date-time.pipes';
import { AuthService } from '../../core/auth/auth.service';
import { DateTile } from '../../shared/ui/date-tile';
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

/** How many upcoming events the dashboard lists: the countdown for the next one, then the rest. */
export const UPCOMING_EVENTS_SHOWN = 3;

/** Shortcuts under the countdown, into the next event's own planning pages. */
const NEXT_TOOLS: readonly { key: string; path: string; icon: string }[] = [
  { key: 'budget', path: 'budget', icon: 'wallet' },
  { key: 'guests', path: 'guests', icon: 'users-round' },
  { key: 'checklist', path: 'checklist', icon: 'list-checks' },
];

@Component({
  selector: 'ev-customer-dashboard-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, EvDatePipe, EventCard, DashboardHeading, DateTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading
      [title]="'dash.customer.greeting' | translate: { name: name() }"
      [lead]="'dash.customer.lead' | translate"
    />

    <section class="mt-8" aria-labelledby="dash-upcoming-title">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="dash-upcoming-title" class="font-display text-2xl font-medium text-ink">
            {{ 'dash.customer.upcomingTitle' | translate }}
          </h2>
          <p class="mt-1 text-sm text-ink-soft">{{ 'dash.customer.upcomingLead' | translate }}</p>
        </div>
        <a routerLink="/app/events/new" class="btn btn-secondary btn-sm">
          <svg lucideIcon="plus" [size]="16"></svg>{{ 'dash.customer.newEvent' | translate }}
        </a>
      </div>
      @if (events.error()) {
        <p class="mt-5 flex flex-wrap items-center gap-3 rounded-card bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          {{ 'dash.customer.upcomingFailed' | translate }}
          <button type="button" class="btn btn-secondary btn-sm" (click)="events.reload()">{{ 'common.retry' | translate }}</button>
        </p>
      } @else if (events.hasValue()) {
        @if (next(); as n) {
          @let days = daysTo(n);
          <article
            class="mt-5 grid gap-6 rounded-card border border-line bg-surface p-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-8 sm:p-8"
            data-next-event
          >
            <p class="flex items-baseline gap-3 sm:min-w-36 sm:flex-col sm:gap-2 sm:border-r sm:border-line sm:pr-8">
              @if (days === 0) {
                <span class="font-display text-5xl leading-none font-semibold text-brand-700">{{ 'dash.customer.next.today' | translate }}</span>
              } @else {
                <span class="font-display text-6xl leading-none font-semibold text-brand-700 tabular-nums sm:text-7xl">{{ days }}</span>
                <span class="text-sm text-ink-soft">{{ (days === 1 ? 'dash.customer.next.day' : 'dash.customer.next.days') | translate }}</span>
              }
            </p>
            <div class="min-w-0">
              <p class="text-sm font-medium text-brand-700">
                {{ 'dash.customer.next.label' | translate }} ·
                {{ n.customCategoryName || ('cat.event.' + n.eventType.code | translate: { fallback: n.eventType.name }) }}
              </p>
              <h3 class="mt-1 font-display text-2xl font-medium text-ink">
                <a [routerLink]="['/app/events', n.id]" class="hover:text-brand-700">{{ n.title }}</a>
              </h3>
              <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                <span class="inline-flex items-center gap-1.5"><svg lucideIcon="calendar-days" [size]="16"></svg>{{ n.eventDate | evDate }}</span>
                <span class="inline-flex items-center gap-1.5"><svg lucideIcon="map-pin" [size]="16"></svg>{{ n.city }}</span>
              </p>
              <div class="mt-5 flex flex-wrap gap-2">
                <a [routerLink]="['/app/events', n.id]" class="btn btn-primary btn-sm">
                  {{ 'dash.customer.next.open' | translate }}
                  <svg lucideIcon="arrow-right" [size]="16"></svg>
                </a>
                @for (tool of nextTools; track tool.path) {
                  <a [routerLink]="['/app/events', n.id, tool.path]" class="btn btn-ghost btn-sm">
                    <svg [lucideIcon]="tool.icon" [size]="16"></svg>{{ 'dash.nav.' + tool.key | translate }}
                  </a>
                }
              </div>
            </div>
          </article>
          @if (later().length) {
            <ul class="mt-4 grid gap-3 sm:grid-cols-2">
              @for (e of later(); track e.id) {
                <li>
                  <a
                    [routerLink]="['/app/events', e.id]"
                    class="group flex h-full items-center gap-4 rounded-card border border-line bg-surface px-5 py-4 transition-colors hover:border-edge hover:bg-cream"
                  >
                    <ev-date-tile [date]="e.eventDate" size="sm" />
                    <span class="min-w-0 flex-1">
                      <span class="block text-sm text-ink-mute">
                        {{ e.customCategoryName || ('cat.event.' + e.eventType.code | translate: { fallback: e.eventType.name }) }}
                      </span>
                      <span class="block truncate text-lg font-medium text-ink group-hover:text-brand-700" data-event-title>{{ e.title }}</span>
                      <span class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
                        <span class="inline-flex items-center gap-1.5"><svg lucideIcon="calendar-days" [size]="16"></svg>{{ e.eventDate | evDate }}</span>
                        <span class="inline-flex items-center gap-1.5"><svg lucideIcon="map-pin" [size]="16"></svg>{{ e.city }}</span>
                      </span>
                    </span>
                    <span class="shrink-0 text-right text-sm text-ink-soft">
                      <span class="block font-display text-2xl leading-none font-semibold text-ink tabular-nums">{{ daysTo(e) }}</span>
                      {{ (daysTo(e) === 1 ? 'dash.customer.next.day' : 'dash.customer.next.days') | translate }}
                    </span>
                  </a>
                </li>
              }
            </ul>
          }
          @if (moreUpcoming() > 0) {
            <a routerLink="/app/events" class="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
              {{ 'dash.customer.moreEvents' | translate: { count: moreUpcoming() } }}
              <svg lucideIcon="arrow-right" [size]="16"></svg>
            </a>
          }
        } @else {
          <div class="mt-5 flex flex-col items-start gap-4 rounded-card border border-dashed border-edge px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
            <p class="max-w-lg text-sm text-ink-soft">{{ 'dash.customer.noUpcoming' | translate }}</p>
            <a routerLink="/app/events/new" class="btn btn-primary btn-sm">
              <svg lucideIcon="plus" [size]="16"></svg>{{ 'dash.customer.newEvent' | translate }}
            </a>
          </div>
        }
      } @else {
        <div class="mt-5 flex flex-col gap-3" role="status" [attr.aria-label]="'dash.customer.upcomingLoading' | translate">
          <div class="skeleton h-44"></div>
          <div class="skeleton h-20"></div>
        </div>
      }
    </section>

    <section class="mt-12 grid gap-3 sm:grid-cols-3" [attr.aria-label]="'dash.quickActions' | translate">
      <a routerLink="/vendors" class="action-card group">
        <span class="action-icon"><svg lucideIcon="search" [size]="18"></svg></span>
        <span class="min-w-0">
          <span class="block font-medium text-ink">{{ 'dash.customer.findVendors' | translate }}</span>
          <span class="mt-0.5 block text-sm text-ink-soft">{{ 'dash.customer.findVendorsBody' | translate }}</span>
        </span>
      </a>
      @if (city(); as c) {
        <a routerLink="/vendors" [queryParams]="{ city: c }" class="action-card group">
          <span class="action-icon"><svg lucideIcon="map-pin" [size]="18"></svg></span>
          <span class="min-w-0">
            <span class="block font-medium text-ink">{{ 'dash.customer.nearYou' | translate: { city: c } }}</span>
            <span class="mt-0.5 block text-sm text-ink-soft">{{ 'dash.customer.nearYouBody' | translate }}</span>
          </span>
        </a>
      } @else {
        <a routerLink="/account" class="action-card group">
          <span class="action-icon"><svg lucideIcon="map-pin" [size]="18"></svg></span>
          <span class="min-w-0">
            <span class="block font-medium text-ink">{{ 'dash.customer.addCity' | translate }}</span>
            <span class="mt-0.5 block text-sm text-ink-soft">{{ 'dash.customer.addCityBody' | translate }}</span>
          </span>
        </a>
      }
      <a routerLink="/" fragment="budget" class="action-card group">
        <span class="action-icon"><svg lucideIcon="calculator" [size]="18"></svg></span>
        <span class="min-w-0">
          <span class="block font-medium text-ink">{{ 'dash.customer.estimate' | translate }}</span>
          <span class="mt-0.5 block text-sm text-ink-soft">{{ 'dash.customer.estimateBody' | translate }}</span>
        </span>
      </a>
    </section>

    <section class="mt-12" aria-labelledby="dash-tools-title">
      <h2 id="dash-tools-title" class="font-display text-2xl font-medium text-ink">
        {{ 'dash.customer.toolsTitle' | translate }}
      </h2>
      <p class="mt-1 text-sm text-ink-soft">{{ 'dash.customer.toolsLead' | translate }}</p>
      <ul class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (tool of tools; track tool.key) {
          <li>
            @if (tool.link) {
              <a
                [routerLink]="tool.link"
                class="group flex h-full items-start gap-4 rounded-card border border-line bg-surface p-5 transition hover:border-edge"
              >
                <span class="grid size-11 shrink-0 place-items-center rounded-control bg-brand-50 text-brand-700">
                  <svg [lucideIcon]="tool.icon" [size]="18"></svg>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-2 font-medium text-ink">
                    {{ 'dash.nav.' + tool.key | translate }}
                    <svg lucideIcon="arrow-right" [size]="16" class="text-ink-mute transition-colors group-hover:text-brand-700"></svg>
                  </span>
                  <span class="mt-1 block text-sm text-ink-soft">{{ 'dash.customer.tools.' + tool.key | translate }}</span>
                </span>
              </a>
            } @else {
              <div class="flex h-full items-start gap-4 rounded-card border border-line bg-surface p-5">
                <span class="grid size-11 shrink-0 place-items-center rounded-control bg-brand-50 text-brand-700">
                  <svg [lucideIcon]="tool.icon" [size]="18"></svg>
                </span>
                <div class="min-w-0">
                  <p class="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {{ 'dash.nav.' + tool.key | translate }}
                    <span class="badge bg-brand-50 text-brand-700">{{ 'common.comingSoon' | translate }}</span>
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
        <h2 id="dash-ideas-title" class="font-display text-2xl font-medium text-ink">
          {{ 'dash.customer.ideasTitle' | translate }}
        </h2>
        <div class="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
          @for (c of feed.value().trendingEvents.slice(0, 6); track c.code) {
            <ev-event-card [category]="c" [compact]="true" [showTrending]="false" />
          }
        </div>
      </section>
    }
  `,
  styles: `
    .action-card {
      display: flex;
      align-items: flex-start;
      gap: 0.875rem;
      border: 1px solid var(--color-line);
      border-radius: var(--radius-card, 1rem);
      background: var(--color-surface);
      padding: 1.125rem 1.25rem;
      transition:
        background-color 0.15s ease,
        border-color 0.15s ease;
      &:hover {
        border-color: var(--color-edge);
        background: var(--color-cream);
      }
    }
    .action-icon {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: var(--radius-control, 0.625rem);
      background: var(--color-brand-50);
      color: var(--color-brand-700);
    }
  `,
})
export class CustomerDashboardPage {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserApi);
  private readonly catalog = inject(CatalogApi);
  private readonly eventsApi = inject(EventApi);

  protected readonly tools = PLANNING_TOOLS;
  protected readonly nextTools = NEXT_TOOLS;
  private readonly today = indiaToday();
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
  /** The soonest event gets the countdown; the others follow as a short list. */
  protected readonly next = computed(() => this.upcoming()[0] ?? null);
  protected readonly later = computed(() => this.upcoming().slice(1));
  protected readonly moreUpcoming = computed(() => Math.max(0, this.ahead().length - UPCOMING_EVENTS_SHOWN));

  protected daysTo(e: PlannedEvent): number {
    return daysBetween(this.today, e.eventDate);
  }
}
