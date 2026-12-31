import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VendorCard } from '../../core/api/api.models';
import { FavouritesStore } from '../../core/favourites/favourites.store';

/**
 * Heart that saves a vendor to the customer's favourites. Visitors who are not signed in are sent
 * to sign in; vendors and admins never see it.
 *
 * - `icon`: a round heart for cards; a toggle button with the vendor's name as its label.
 * - `label`: a full button for the vendor page whose text says what it will do.
 */
@Component({
  selector: 'ev-favourite-button',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (store.available()) {
      @if (variant() === 'icon') {
        <button
          type="button"
          class="relative z-10 grid size-10 place-items-center rounded-full border border-line bg-surface/95 text-ink shadow-pop-sm transition-colors hover:bg-surface hover:text-blush-strong disabled:cursor-wait"
          [attr.aria-pressed]="saved()"
          [attr.aria-label]="'favourites.toggle' | translate: { name: vendor().businessName }"
          [disabled]="pending()"
          (click)="store.toggle(vendor())"
        >
          <svg lucideIcon="heart" [size]="18" [class]="saved() ? 'fill-current text-blush-strong' : ''"></svg>
        </button>
      } @else {
        <button
          type="button"
          class="btn btn-secondary disabled:cursor-wait"
          [disabled]="pending()"
          (click)="store.toggle(vendor())"
        >
          <svg lucideIcon="heart" [size]="18" [class]="saved() ? 'fill-current text-blush-strong' : ''"></svg>
          {{ (saved() ? 'favourites.savedRemove' : 'favourites.save') | translate }}
        </button>
      }
    }
  `,
})
export class FavouriteButton {
  protected readonly store = inject(FavouritesStore);
  readonly vendor = input.required<VendorCard>();
  readonly variant = input<'icon' | 'label'>('icon');

  protected readonly saved = computed(() => this.store.slugs().has(this.vendor().slug));
  protected readonly pending = computed(() => this.store.isPending(this.vendor().slug));
}
