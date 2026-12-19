import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { FavouritesStore } from '../../core/favourites/favourites.store';
import { LanguageService } from '../../core/i18n/language.service';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { VendorCard } from '../../shared/ui/vendor-card';
import { DashboardHeading } from '../dashboard/dashboard-heading';

/** The customer's saved vendors, newest first, each with the date it was saved. */
@Component({
  selector: 'ev-favourites-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, DashboardHeading, VendorCard, EmptyState, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading
      [title]="'favourites.pageTitle' | translate"
      [lead]="'favourites.pageLead' | translate"
    >
      @if (store.count()) {
        <a routerLink="/vendors" class="btn btn-secondary btn-sm">
          <svg lucideIcon="search" [size]="16"></svg>
          {{ 'favourites.findMore' | translate }}
        </a>
      }
    </ev-dashboard-heading>

    <div class="mt-8" aria-live="polite">
      @if (store.items().length) {
        <p class="mb-4 text-sm font-semibold text-ink-soft">
          {{ 'favourites.count' | translate: { count: store.count() } }}
        </p>
        <ul class="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          @for (f of store.items(); track f.vendor.slug) {
            <li class="flex flex-col gap-2">
              <ev-vendor-card class="grow" [vendor]="f.vendor" [showFavourite]="false" />
              <div class="flex items-center justify-between gap-3 px-2">
                <span class="flex items-center gap-1.5 text-xs font-semibold text-ink-mute">
                  <svg lucideIcon="heart" [size]="13" class="fill-current text-blush-strong"></svg>
                  {{ 'favourites.savedOn' | translate: { date: savedOn(f.savedAt) } }}
                </span>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  [disabled]="store.isPending(f.vendor.slug)"
                  [attr.aria-label]="'favourites.removeNamed' | translate: { name: f.vendor.businessName }"
                  (click)="store.toggle(f.vendor)"
                >
                  <svg lucideIcon="trash-2" [size]="15"></svg>
                  {{ 'favourites.remove' | translate }}
                </button>
              </div>
            </li>
          }
        </ul>
      } @else if (store.status() === 'error') {
        <ev-error-state [error]="store.error()" (retry)="store.reload()" />
      } @else if (store.status() === 'ready') {
        <ev-empty-state
          icon="heart"
          [heading]="'favourites.emptyTitle' | translate"
          [body]="'favourites.emptyBody' | translate"
        >
          <a routerLink="/vendors" class="btn btn-primary mt-2">
            <svg lucideIcon="search" [size]="18"></svg>
            {{ 'favourites.browse' | translate }}
          </a>
        </ev-empty-state>
      } @else {
        <div class="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" role="status" [attr.aria-label]="'favourites.loading' | translate">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton h-80"></div>
          }
        </div>
      }
    </div>
  `,
})
export class FavouritesPage {
  protected readonly store = inject(FavouritesStore);
  private readonly language = inject(LanguageService);

  private readonly dateFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.language.current() === 'hi' ? 'hi-IN' : 'en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
  );

  constructor() {
    // Fresh list each visit, in case it changed in another tab or device.
    this.store.reload();
  }

  protected savedOn(iso: string): string {
    const time = Date.parse(iso);
    return Number.isNaN(time) ? '' : this.dateFormat().format(time);
  }
}
