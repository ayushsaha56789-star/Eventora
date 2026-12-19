import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VendorCard as VendorCardModel } from '../../core/api/api.models';
import { PricePipe } from '../pipes/price.pipe';
import { CategoryVisual } from './category-visual';
import { DemoBadge } from './demo-badge';
import { FavouriteButton } from './favourite-button';

/**
 * A vendor in the directory, linking to its profile. The name is the link and stretches over the
 * whole card, so the heart can sit on top as its own button (a button inside a link is invalid).
 * Ratings are only shown when real reviews exist.
 */
@Component({
  selector: 'ev-vendor-card',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, PricePipe, CategoryVisual, DemoBadge, FavouriteButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let v = vendor();
    <article
      class="relative flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-ink hover:shadow-pop-sm has-[a:focus-visible]:outline-4 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-brand-500"
      [attr.aria-label]="v.businessName"
    >
      <div class="relative aspect-[16/10] overflow-hidden">
        <ev-category-visual
          [imageUrl]="v.coverImageUrl"
          [icon]="v.primaryCategory.icon"
          [seed]="v.slug"
          [alt]="''"
        />
        <div class="absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
          <span class="badge border border-ink bg-white text-ink">
            <svg [lucideIcon]="v.primaryCategory.icon" [size]="13"></svg>
            {{ 'cat.vendor.' + v.primaryCategory.code | translate: { fallback: v.primaryCategory.name } }}
          </span>
          <div class="flex gap-1.5">
            @if (v.featured) {
              <span class="badge border border-ink bg-brand-600 text-white">
                <svg lucideIcon="sparkles" [size]="12"></svg>
                {{ 'vendor.featured' | translate }}
              </span>
            }
            @if (v.demo) {
              <ev-demo-badge />
            }
          </div>
        </div>
        @if (showFavourite()) {
          <div class="absolute right-3 bottom-3">
            <ev-favourite-button [vendor]="v" />
          </div>
        }
      </div>

      <div class="flex flex-1 flex-col gap-2 p-5">
        <h3 class="font-display text-xl leading-tight font-semibold text-ink">
          <a
            [routerLink]="['/vendors', v.slug]"
            class="outline-none after:absolute after:inset-0 after:content-[''] hover:text-brand-700"
            >{{ v.businessName }}</a
          >
        </h3>
        <p class="flex items-center gap-1.5 text-sm font-medium text-ink-soft">
          <svg lucideIcon="map-pin" [size]="15" class="text-brand-600"></svg>
          {{ v.city }}
        </p>
        @if (v.tagline) {
          <p class="line-clamp-2 text-sm text-ink-soft">{{ v.tagline }}</p>
        }

        <div class="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
          <div>
            @if (v.startingPrice !== null) {
              <p class="text-xs font-semibold text-ink-mute">
                {{ (v.demo ? 'price.fromSample' : 'price.from') | translate }}
              </p>
              <p class="text-lg font-extrabold text-ink">
                {{ v.startingPrice | price: v.startingPriceUnit }}
              </p>
            } @else {
              <p class="text-sm font-semibold text-ink-mute">{{ 'price.onRequest' | translate }}</p>
            }
          </div>
          @if (v.ratingAvg !== null && v.reviewCount > 0) {
            <p class="flex items-center gap-1 text-sm font-bold text-ink">
              <svg lucideIcon="star" [size]="16" class="fill-current text-warning"></svg>
              {{ v.ratingAvg.toFixed(1) }}
              <span class="font-medium text-ink-mute">
                ({{ 'vendor.reviews' | translate: { count: v.reviewCount } }})
              </span>
            </p>
          } @else {
            <p class="text-xs font-semibold text-ink-mute">{{ 'vendor.noReviews' | translate }}</p>
          }
        </div>
      </div>
    </article>
  `,
})
export class VendorCard {
  readonly vendor = input.required<VendorCardModel>();
  /** Shows the save-to-favourites heart (hidden for vendors and admins either way). */
  readonly showFavourite = input(true);
}
