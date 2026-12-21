import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { PlannedEvent } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { EventApi } from '../../core/api/eventora-api';
import { daysBetween, indiaToday } from '../../core/format/dates';
import { EvDatePipe, EvTimePipe } from '../../shared/pipes/date-time.pipes';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { EventStatusBadge } from './event-status-badge';

/** The customer's events, upcoming first, then past ones. */
@Component({
  selector: 'ev-events-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvTimePipe,
    DemoBadge,
    EmptyState,
    ErrorState,
    DashboardHeading,
    EventStatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'events.list.title' | translate" [lead]="'events.list.lead' | translate">
      <a routerLink="/app/events/new" class="btn btn-primary self-start sm:self-auto">
        <svg lucideIcon="calendar-plus" [size]="18"></svg>
        {{ 'events.list.new' | translate }}
      </a>
    </ev-dashboard-heading>

    @if (loadError(); as err) {
      <div class="mt-8"><ev-error-state [error]="err" (retry)="events.reload()" /></div>
    } @else if (events.hasValue()) {
      @if (events.value().length === 0) {
        <div class="mt-8">
          <ev-empty-state
            icon="calendar-heart"
            [heading]="'events.list.emptyTitle' | translate"
            [body]="'events.list.emptyBody' | translate"
          >
            <a routerLink="/app/events/new" class="btn btn-primary mt-2">
              <svg lucideIcon="calendar-plus" [size]="18"></svg>
              {{ 'events.list.new' | translate }}
            </a>
          </ev-empty-state>
        </div>
      } @else {
        @for (group of groups(); track group.key) {
          @if (group.items.length > 0) {
            <section class="mt-8" [attr.aria-labelledby]="'events-' + group.key">
              <h2 [id]="'events-' + group.key" class="text-lg font-bold text-ink">
                {{ group.titleKey | translate }} <span class="text-ink-mute">({{ group.items.length }})</span>
              </h2>
              <ul class="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                @for (e of group.items; track e.id) {
                  <li>
                    <a
                      [routerLink]="['/app/events', e.id]"
                      class="card flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5 focus-visible:-translate-y-0.5"
                    >
                      <div class="flex items-start gap-3">
                        <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-lavender text-brand-700">
                          <svg [lucideIcon]="e.eventType.icon || 'sparkles'" [size]="20"></svg>
                        </span>
                        <div class="min-w-0 flex-1">
                          <h3 class="font-bold text-ink">{{ e.title }}</h3>
                          <p class="text-sm text-ink-soft">
                            {{ e.customCategoryName || ('cat.event.' + e.eventType.code | translate: { fallback: e.eventType.name }) }}
                          </p>
                        </div>
                        <ev-event-status [status]="e.status" />
                      </div>
                      <dl class="grid gap-1.5 text-sm text-ink-soft">
                        <div class="flex items-center gap-2">
                          <dt class="sr-only">{{ 'events.fields.eventDate' | translate }}</dt>
                          <svg lucideIcon="calendar" [size]="15" aria-hidden="true"></svg>
                          <dd>
                            {{ e.eventDate | evDate: 'long' }}
                            @if (e.startTime) {
                              · {{ e.startTime | evTime }}@if (e.endTime) {<span> – {{ e.endTime | evTime }}</span>}
                            }
                          </dd>
                        </div>
                        <div class="flex items-center gap-2">
                          <dt class="sr-only">{{ 'events.fields.city' | translate }}</dt>
                          <svg lucideIcon="map-pin" [size]="15" aria-hidden="true"></svg>
                          <dd>{{ e.city }}</dd>
                        </div>
                        @if (e.guestCount) {
                          <div class="flex items-center gap-2">
                            <dt class="sr-only">{{ 'events.fields.guestCount' | translate }}</dt>
                            <svg lucideIcon="users-round" [size]="15" aria-hidden="true"></svg>
                            <dd>{{ 'events.guests' | translate: { count: e.guestCount } }}</dd>
                          </div>
                        }
                      </dl>
                      <div class="mt-auto flex flex-wrap items-center gap-2 pt-1">
                        @let days = daysTo(e);
                        @if (days > 0) {
                          <span class="badge bg-peach text-ink">{{ 'events.daysToGo' | translate: { count: days } }}</span>
                        } @else if (days === 0) {
                          <span class="badge bg-success-soft text-success">{{ 'events.today' | translate }}</span>
                        }
                        @if (e.myRole !== 'OWNER') {
                          <span class="badge bg-cream text-ink-soft ring-1 ring-line">{{ 'events.role.' + e.myRole | translate }}</span>
                        }
                        @if (e.demo) {
                          <ev-demo-badge />
                        }
                      </div>
                    </a>
                  </li>
                }
              </ul>
            </section>
          }
        }
      }
    } @else {
      <div class="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="status" [attr.aria-label]="'events.list.loading' | translate">
        <div class="skeleton h-48"></div>
        <div class="skeleton h-48"></div>
        <div class="skeleton h-48"></div>
      </div>
    }
  `,
})
export class EventsPage {
  private readonly api = inject(EventApi);
  private readonly today = indiaToday();

  protected readonly events = rxResource({ stream: () => this.api.list() });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.events.error();
    return err ? toApiError(err) : null;
  });

  protected readonly groups = computed(() => {
    const all = this.events.hasValue() ? this.events.value() : [];
    const upcoming = all.filter((e) => e.eventDate >= this.today);
    // Past events, most recent first.
    const past = all.filter((e) => e.eventDate < this.today).reverse();
    return [
      { key: 'upcoming', titleKey: 'events.list.upcoming', items: upcoming },
      { key: 'past', titleKey: 'events.list.past', items: past },
    ];
  });

  protected daysTo(e: PlannedEvent): number {
    return daysBetween(this.today, e.eventDate);
  }
}
