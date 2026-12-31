import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EventCategory } from '../../core/api/api.models';
import { CategoryVisual } from './category-visual';

/** An event type tile. Opens the guide for that event type (services, budget split, checklist). */
@Component({
  selector: 'ev-event-card',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, CategoryVisual],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let c = category();
    <a
      [routerLink]="['/events', c.code]"
      class="group card-hover flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card"
    >
      <div class="relative aspect-[4/3] overflow-hidden">
        <ev-category-visual
          [imageUrl]="c.imageUrl"
          [icon]="c.icon"
          [seed]="c.code"
          [alt]="''"
          [compact]="compact()"
        />
        @if (c.trending && showTrending()) {
          <span class="badge absolute top-3 left-3 border border-line bg-surface/90 text-ink backdrop-blur-sm">
            {{ 'home.events.trending' | translate }}
          </span>
        }
      </div>
      <div class="flex flex-1 flex-col gap-1 p-4">
        <span class="text-sm text-ink-mute">
          {{ 'groups.' + c.group | translate }}
        </span>
        <h3 class="font-display text-xl leading-snug font-medium text-ink">
          {{ 'cat.event.' + c.code | translate: { fallback: c.name } }}
        </h3>
        @if (!compact()) {
          <p class="line-clamp-2 text-sm text-ink-soft">
            {{ 'cat.eventDesc.' + c.code | translate: { fallback: c.description } }}
          </p>
        }
        <span
          class="mt-auto inline-flex items-center gap-1.5 pt-3 text-sm font-medium text-brand-700"
        >
          {{ 'home.events.openGuide' | translate }}
          <svg lucideIcon="arrow-right" [size]="16" class="transition-transform duration-200 ease-out group-hover:translate-x-0.5"></svg>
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
