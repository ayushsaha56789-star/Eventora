import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EventCategory } from '../../core/api/api.models';
import { CategoryVisual } from './category-visual';

/** An event type tile. Opens the vendor directory filtered to that event type. */
@Component({
  selector: 'ev-event-card',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, CategoryVisual],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let c = category();
    <a
      [routerLink]="['/vendors']"
      [queryParams]="{ eventType: c.code }"
      class="group flex h-full flex-col overflow-hidden rounded-3xl border-2 border-ink bg-white shadow-pop-sm transition-all duration-200 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-pop"
    >
      <div class="relative aspect-[4/3] overflow-hidden border-b-2 border-ink">
        <ev-category-visual
          [imageUrl]="c.imageUrl"
          [icon]="c.icon"
          [seed]="c.code"
          [alt]="''"
          [compact]="compact()"
        />
        @if (c.trending && showTrending()) {
          <span class="badge absolute top-3 left-3 border border-ink bg-white text-ink">
            <svg lucideIcon="flame" [size]="13" class="text-danger"></svg>
            {{ 'home.events.trending' | translate }}
          </span>
        }
      </div>
      <div class="flex flex-1 flex-col gap-1 p-4">
        <span class="text-xs font-bold tracking-wide text-brand-700 uppercase">
          {{ 'groups.' + c.group | translate }}
        </span>
        <h3 class="text-lg leading-snug font-bold text-ink">
          {{ 'cat.event.' + c.code | translate: { fallback: c.name } }}
        </h3>
        @if (!compact()) {
          <p class="line-clamp-2 text-sm text-ink-soft">
            {{ 'cat.eventDesc.' + c.code | translate: { fallback: c.description } }}
          </p>
        }
        <span
          class="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-bold text-brand-700 group-hover:gap-2"
        >
          {{ 'home.events.findVendors' | translate }}
          <svg lucideIcon="arrow-right" [size]="15"></svg>
        </span>
      </div>
    </a>
  `,
})
export class EventCard {
  readonly category = input.required<EventCategory>();
  readonly compact = input(false);
  readonly showTrending = input(true);
}
