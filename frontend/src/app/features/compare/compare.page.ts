import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ComparedPackage } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { PackageApi } from '../../core/api/eventora-api';
import { COMPARE_LIMIT, CompareStore } from '../../core/compare/compare.store';
import { guestsKey } from '../../core/format/guests';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import {
  COMPARE_ROWS,
  CompareRow,
  Comparison,
  buildComparison,
  normaliseText,
  parseCompareIds,
} from './compare';

/**
 * Side-by-side view of up to three packages. The ids come from the address bar (`?ids=12,13`), so
 * a copied link shows the same comparison; the compare tray only helps build that link.
 */
@Component({
  selector: 'ev-compare-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon, PricePipe, DemoBadge, EmptyState, ErrorState, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compare.page.html',
})
export class ComparePage {
  private readonly api = inject(PackageApi);
  private readonly router = inject(Router);
  protected readonly store = inject(CompareStore);

  /** From `?ids=`. */
  readonly ids = input<string>();

  protected readonly max = COMPARE_LIMIT;
  protected readonly rows = COMPARE_ROWS;
  protected readonly guestsKey = guestsKey;

  protected readonly parsed = computed(() => parseCompareIds(this.ids()));

  protected readonly packages = rxResource({
    // No ids: stay idle and show the empty state instead of calling the API.
    params: () => (this.parsed().ids.length ? this.parsed().ids : undefined),
    stream: ({ params }) => this.api.compare(params),
  });

  protected readonly comparison = computed(() =>
    this.packages.hasValue() ? buildComparison(this.packages.value()) : null,
  );
  protected readonly error = computed<ApiError | null>(() => {
    const err = this.packages.error();
    return err ? toApiError(err) : null;
  });
  /** A package in the link was removed or never existed. */
  protected readonly unavailable = computed(() => {
    const code = this.error()?.code;
    return code === 'NOT_FOUND' || code === 'VALIDATION_FAILED';
  });

  protected readonly onlyDifferences = signal(false);
  protected readonly visibleRows = computed<readonly CompareRow[]>(() => {
    const c = this.comparison();
    if (!c || !this.onlyDifferences() || c.differs.size === 0) {
      return this.rows;
    }
    return this.rows.filter((r) => c.differs.has(r));
  });

  /** The visitor's own tray picks, offered when the page has nothing to show. */
  protected readonly trayLink = computed(() => this.store.ids().join(','));

  constructor() {
    // A shared link becomes the visitor's picks when they have none of their own, so "add another"
    // keeps these packages in the tray.
    effect(() => {
      const c = this.comparison();
      if (!c) {
        return;
      }
      untracked(() => {
        if (this.store.count() === 0) {
          c.packages.forEach((p) =>
            this.store.add({
              id: p.id,
              name: p.name,
              vendorName: p.vendor.businessName,
              vendorSlug: p.vendor.slug,
              demo: p.demo,
            }),
          );
        }
      });
    });
  }

  protected remove(pkg: ComparedPackage): void {
    this.store.remove(pkg.id);
    const rest = this.parsed().ids.filter((id) => id !== pkg.id);
    void this.router.navigate([], { queryParams: { ids: rest.length ? rest.join(',') : null } });
  }

  /** Takes every package on this page out of the comparison and the tray. */
  protected clear(): void {
    this.parsed().ids.forEach((id) => this.store.remove(id));
    this.onlyDifferences.set(false);
    void this.router.navigate([], { queryParams: { ids: null } });
  }

  protected isUnique(c: Comparison, id: number, item: string): boolean {
    return c.uniqueInclusions.get(id)?.has(normaliseText(item)) ?? false;
  }
}
