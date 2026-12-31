import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { COMPARE_LIMIT, CompareStore } from '../core/compare/compare.store';

/**
 * Bar that sticks to the bottom of public pages while packages are picked for comparison.
 * Hidden on the compare page itself.
 */
@Component({
  selector: 'ev-compare-tray',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky bottom-0 z-30 block' },
  template: `
    @if (visible()) {
      <section
        class="border-t border-edge bg-surface/95 shadow-[0_-4px_16px_-8px_var(--color-shadow)] backdrop-blur-md"
        [attr.aria-label]="'compare.trayLabel' | translate"
      >
        <div class="container-page flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
          <p class="flex shrink-0 items-center gap-2 text-sm font-medium text-ink">
            <svg lucideIcon="git-compare-arrows" [size]="18" class="text-brand-700"></svg>
            {{ 'compare.trayCount' | translate: { count: store.count(), max: limit } }}
          </p>
          <ul class="flex min-w-0 flex-1 flex-wrap gap-2">
            @for (item of store.items(); track item.id) {
              <li class="chip max-w-full bg-raised py-1 pr-1 text-sm">
                <span class="truncate">{{ item.name }} · {{ item.vendorName }}</span>
                <button
                  type="button"
                  class="grid size-6 shrink-0 place-items-center rounded-full hover:bg-surface"
                  [attr.aria-label]="'compare.removeNamed' | translate: { name: item.name }"
                  (click)="store.remove(item.id)"
                >
                  <svg lucideIcon="x" [size]="14"></svg>
                </button>
              </li>
            }
          </ul>
          <div class="flex shrink-0 gap-2">
            <button type="button" class="btn btn-ghost btn-sm" (click)="store.clear()">
              {{ 'compare.clear' | translate }}
            </button>
            <a
              class="btn btn-primary btn-sm"
              routerLink="/compare"
              [queryParams]="{ ids: store.ids().join(',') }"
            >
              {{ 'compare.openNow' | translate }}
              <svg lucideIcon="arrow-right" [size]="16"></svg>
            </a>
          </div>
        </div>
      </section>
    }
  `,
})
export class CompareTray {
  protected readonly store = inject(CompareStore);
  private readonly router = inject(Router);
  protected readonly limit = COMPARE_LIMIT;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly visible = computed(
    () => this.store.count() > 0 && !/^\/compare(?:[/?#]|$)/.test(this.url()),
  );
}
