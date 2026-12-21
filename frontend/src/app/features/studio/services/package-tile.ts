import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VendorPackage } from '../../../core/api/api.models';
import { guestsKey } from '../../../core/format/guests';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { inclusionsKey } from './services-helpers';

/**
 * A compact package card: name, its own price and unit (as the server sent them), guests,
 * duration and how many things are included. Buttons go in with `tileActions`.
 */
@Component({
  selector: 'ev-package-tile',
  imports: [LucideDynamicIcon, TranslatePipe, PricePipe, DemoBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = pkg();
    <article
      class="flex h-full flex-col gap-4 rounded-3xl border-2 bg-surface p-4 transition-shadow duration-300 hover:shadow-pop-sm motion-reduce:transition-none"
      [class]="paused() ? 'border-dashed border-line' : 'border-edge'"
      [attr.aria-labelledby]="headingId()"
    >
      <div class="flex items-start gap-3">
        <span
          class="grid size-10 shrink-0 place-items-center rounded-2xl"
          [class]="paused() ? 'bg-lavender text-ink-mute' : 'bg-linear-135 from-brand-600 to-accent-600 text-white shadow-glow'"
          aria-hidden="true"
        >
          <svg lucideIcon="package" [size]="18"></svg>
        </span>
        <div class="min-w-0 flex-1">
          <h4 [id]="headingId()" tabindex="-1" class="font-bold leading-snug text-ink break-words outline-none">{{ p.name }}</h4>
          <div class="mt-1 flex flex-wrap items-center gap-1.5">
            @if (paused()) {
              <span class="badge bg-warning-soft text-warning">
                <svg lucideIcon="circle-pause" [size]="12"></svg>
                {{ 'studioServices.status.paused' | translate }}
              </span>
            }
            @if (p.demo) {
              <ev-demo-badge />
            }
          </div>
        </div>
      </div>

      <div class="rounded-2xl px-4 py-3" [class]="paused() ? 'bg-cream/60' : 'bg-cream'">
        <p class="text-xs font-semibold tracking-wide text-ink-mute uppercase">
          {{ (p.demo ? 'price.samplePrice' : 'price.price') | translate }}
        </p>
        <p class="mt-0.5 font-display text-2xl leading-tight font-semibold" [class]="paused() ? 'text-ink-soft' : 'text-brand-700'">
          {{ p.price | price: p.priceUnit }}
        </p>
      </div>

      @if (p.description && showDescription()) {
        <p class="line-clamp-2 text-sm text-ink-soft">{{ p.description }}</p>
      }

      @if (guests() || p.durationHours !== null || inclusions()) {
        <ul class="flex flex-col gap-1.5 text-sm text-ink-soft">
          @if (guests(); as key) {
            <li class="flex items-center gap-2">
              <svg lucideIcon="users-round" [size]="16" class="shrink-0 text-brand-600" aria-hidden="true"></svg>
              {{ key | translate: { min: p.minGuests, max: p.maxGuests } }}
            </li>
          }
          @if (p.durationHours !== null) {
            <li class="flex items-center gap-2">
              <svg lucideIcon="clock" [size]="16" class="shrink-0 text-brand-600" aria-hidden="true"></svg>
              {{ 'package.duration' | translate: { hours: p.durationHours } }}
            </li>
          }
          @if (inclusions(); as key) {
            <li class="flex items-center gap-2">
              <svg lucideIcon="list-checks" [size]="16" class="shrink-0 text-brand-600" aria-hidden="true"></svg>
              {{ key | translate: { count: p.inclusions.length } }}
            </li>
          }
        </ul>
      }

      <div class="mt-auto empty:hidden">
        <ng-content select="[tileActions]" />
      </div>
    </article>
  `,
})
export class PackageTile {
  readonly pkg = input.required<VendorPackage>();
  readonly paused = input(false);
  readonly headingId = input.required<string>();
  readonly showDescription = input(true);

  protected readonly guests = computed(() => guestsKey(this.pkg().minGuests, this.pkg().maxGuests));
  protected readonly inclusions = computed(() => inclusionsKey(this.pkg().inclusions.length));
}
