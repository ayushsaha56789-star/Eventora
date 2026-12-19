import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { PackageCard as PackageCardModel } from '../../core/api/api.models';
import { PricePipe } from '../pipes/price.pipe';
import { DemoBadge } from './demo-badge';

/** A vendor package with its price, guest range and inclusions. */
@Component({
  selector: 'ev-package-card',
  imports: [TranslatePipe, LucideDynamicIcon, PricePipe, DemoBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = pkg();
    <article
      class="flex h-full flex-col gap-4 rounded-3xl border-2 border-ink bg-white p-5 shadow-pop-sm"
      [attr.aria-label]="p.name"
    >
      <div class="flex items-start justify-between gap-3">
        <span
          class="grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-ink bg-lavender text-brand-700"
        >
          <svg [lucideIcon]="p.vendor.category.icon" [size]="20"></svg>
        </span>
        @if (p.demo) {
          <ev-demo-badge />
        }
      </div>

      <div>
        <h3 class="text-lg leading-snug font-bold text-ink">{{ p.name }}</h3>
        <p class="mt-1 text-sm text-ink-soft">
          {{ p.vendor.businessName }} · {{ p.vendor.city }}
        </p>
      </div>

      <div class="rounded-2xl bg-cream px-4 py-3">
        <p class="text-xs font-semibold text-ink-mute">
          {{ (p.demo ? 'price.samplePrice' : 'price.price') | translate }}
        </p>
        <p class="text-2xl font-extrabold tracking-tight text-ink">{{ p.price | price: p.priceUnit }}</p>
        @if (guestKey(); as key) {
          <p class="mt-0.5 flex items-center gap-1 text-xs font-semibold text-ink-soft">
            <svg lucideIcon="users-round" [size]="13"></svg>
            {{ key | translate: { min: p.minGuests, max: p.maxGuests } }}
          </p>
        }
      </div>

      @if (p.inclusions.length) {
        <ul class="flex flex-col gap-1.5 text-sm text-ink-soft">
          @for (item of p.inclusions; track $index) {
            <li class="flex items-start gap-2">
              <svg lucideIcon="check" [size]="16" class="mt-0.5 shrink-0 text-success"></svg>
              <span>{{ item }}</span>
            </li>
          }
        </ul>
      }
    </article>
  `,
})
export class PackageCard {
  readonly pkg = input.required<PackageCardModel>();

  protected readonly guestKey = computed(() => {
    const { minGuests, maxGuests } = this.pkg();
    if (minGuests !== null && maxGuests !== null) {
      return 'package.guestsRange';
    }
    if (maxGuests !== null) {
      return 'package.guestsUpTo';
    }
    if (minGuests !== null) {
      return 'package.guestsFrom';
    }
    return null;
  });
}
