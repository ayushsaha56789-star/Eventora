import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { of } from 'rxjs';
import { PlannedEvent } from '../../core/api/api.models';
import { EventApi } from '../../core/api/eventora-api';
import { DemoBadge } from '../../shared/ui/demo-badge';

/** A route `:id` as a positive whole number, or null (the page then shows "not found"). */
export function parseEventId(id: string | undefined): number | null {
  const n = Number(id);
  return id !== undefined && /^\d+$/.test(id) && Number.isSafeInteger(n) && n > 0 ? n : null;
}

export type PlanningTab = 'budget' | 'checklist' | 'guests' | 'invitation' | 'team';

interface TabLink {
  tab: PlanningTab;
  icon: string;
}

export const PLANNING_TABS: readonly TabLink[] = [
  { tab: 'budget', icon: 'wallet' },
  { tab: 'checklist', icon: 'list-checks' },
  { tab: 'guests', icon: 'users' },
  { tab: 'invitation', icon: 'mail' },
  { tab: 'team', icon: 'handshake' },
];

/**
 * The top of every planning page: a link back to the event, the event's name, the page title and
 * tabs between the planning tools. The event is loaded here only for its name and demo flag; each
 * page loads its own data (which says whether the member can change it).
 */
@Component({
  selector: 'ev-planning-header',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, DemoBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      [routerLink]="eventId() ? ['/app/events', eventId()] : '/app/events'"
      class="inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:underline"
    >
      <svg lucideIcon="arrow-left" [size]="16"></svg>
      {{ (eventId() ? 'planning.backToEvent' : 'planning.allEvents') | translate }}
    </a>

    <div class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div class="min-w-0">
        @if (event.hasValue() && event.value(); as e) {
          <p class="eyebrow flex flex-wrap items-center gap-2">
            <span class="truncate">{{ e.title }}</span>
            @if (e.demo) {
              <ev-demo-badge />
            }
          </p>
        }
        <h1 class="mt-1 font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
          {{ 'planning.' + tab() + '.title' | translate }}
        </h1>
        <p class="mt-2 max-w-2xl text-ink-soft">{{ 'planning.' + tab() + '.lead' | translate }}</p>
      </div>
      <div class="flex flex-wrap gap-2 self-start sm:self-auto">
        <ng-content />
      </div>
    </div>

    @if (eventId(); as id) {
      <nav class="mt-6 -mx-1 overflow-x-auto px-1 pb-1" [attr.aria-label]="'planning.tabsLabel' | translate">
        <ul class="flex gap-2">
          @for (t of tabs; track t.tab) {
            <li>
              <a
                class="chip whitespace-nowrap"
                [routerLink]="['/app/events', id, t.tab]"
                [attr.aria-current]="t.tab === tab() ? 'page' : null"
              >
                <svg [lucideIcon]="t.icon" [size]="16"></svg>
                {{ 'planning.' + t.tab + '.tab' | translate }}
              </a>
            </li>
          }
        </ul>
      </nav>
    }
  `,
})
export class PlanningHeader {
  private readonly events = inject(EventApi);

  readonly eventId = input.required<number | null>();
  readonly tab = input.required<PlanningTab>();
  /** The event once loaded, for pages that need its date or name (for example in a message). */
  readonly loaded = output<PlannedEvent>();

  protected readonly tabs = PLANNING_TABS;

  /** Only for the name; a failure here is shown by the page's own request, so it is ignored. */
  protected readonly event = rxResource({
    params: () => this.eventId(),
    stream: ({ params: id }) => (id === null ? of(null) : this.events.get(id)),
  });

  constructor() {
    effect(() => {
      const e = this.event.hasValue() ? this.event.value() : null;
      if (e) {
        this.loaded.emit(e);
      }
    });
  }
}
