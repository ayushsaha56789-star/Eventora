import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { PackageCard as PackageCardModel } from '../../core/api/api.models';
import { CompareItem } from '../../core/compare/compare.store';
import { guestsKey } from '../../core/format/guests';
import { PricePipe } from '../pipes/price.pipe';
import { CompareToggle } from './compare-toggle';
import { DemoBadge } from './demo-badge';

/**
 * A vendor package with its price, guest range and inclusions. The vendor name links to the
 * vendor's profile; the compare button adds the package to the compare tray.
 */
@Component({
  selector: 'ev-package-card',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, PricePipe, DemoBadge, CompareToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = pkg();
    <article
      class="card-hover flex h-full flex-col gap-4 rounded-4xl border border-line bg-surface p-5 shadow-card"
      [attr.aria-label]="p.name"
    >
      <div class="flex items-start justify-between gap-3">
        <span
          class="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-135 from-brand-600 to-accent-600 text-white shadow-pop-sm"
        >
          <svg [lucideIcon]="p.vendor.category.icon" [size]="20"></svg>
        </span>
        @if (p.demo) {
          <ev-demo-badge />
        }
      </div>

      <div>
        <h3 class="font-display text-lg leading-snug font-extrabold tracking-tight text-ink">{{ p.name }}</h3>
        <p class="mt-1 text-sm text-ink-soft">
          <a
            [routerLink]="['/vendors', p.vendor.slug]"
            class="font-semibold text-brand-700 underline-offset-2 hover:underline"
            >{{ p.vendor.businessName }}</a
          >
          · {{ p.vendor.city }}
        </p>
      </div>

      <div class="rounded-2xl bg-linear-120 from-lavender to-blush px-4 py-3">
        <p class="text-xs font-semibold text-ink-mute">
          {{ (p.demo ? 'price.samplePrice' : 'price.price') | translate }}
        </p>
        <p class="font-display text-2xl font-extrabold tracking-tight text-ink">{{ p.price | price: p.priceUnit }}</p>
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

      <div class="mt-auto flex justify-end border-t border-line pt-4">
        <ev-compare-toggle [item]="compareItem()" />
      </div>
    </article>
  `,
})
export class PackageCard {
  readonly pkg = input.required<PackageCardModel>();

  protected readonly guestKey = computed(() => guestsKey(this.pkg().minGuests, this.pkg().maxGuests));

  protected readonly compareItem = computed<CompareItem>(() => {
    const p = this.pkg();
    return { id: p.id, name: p.name, vendorName: p.vendor.businessName, vendorSlug: p.vendor.slug, demo: p.demo };
  });
}
