import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EVENT_GROUPS, VendorSearchParams } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CatalogApi, VendorApi } from '../../core/api/eventora-api';
import { CITY_SUGGESTIONS } from '../../core/cities';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { VendorCard } from '../../shared/ui/vendor-card';

export const VENDORS_PAGE_SIZE = 12;

/** Parses the 1-based `?page=` value shown in the address bar. Anything invalid means page 1. */
export function parsePageParam(value: string | null | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 10_001 ? n : 1;
}

/** Page numbers to show, with `null` for a gap: 1 … 4 5 6 … 12 */
export function pageWindow(current: number, total: number): (number | null)[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  for (const p of sorted) {
    const prev = out.at(-1);
    if (typeof prev === 'number' && p - prev > 1) {
      out.push(null);
    }
    out.push(p);
  }
  return out;
}

@Component({
  selector: 'ev-vendors-page',
  imports: [FormsModule, RouterLink, TranslatePipe, LucideDynamicIcon, VendorCard, ErrorState, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vendors.page.html',
})
export class VendorsPage {
  private readonly vendorsApi = inject(VendorApi);
  private readonly catalog = inject(CatalogApi);
  private readonly router = inject(Router);

  // Query-string filters (bound by the router). The URL is the source of truth.
  readonly q = input<string>();
  readonly category = input<string>();
  readonly eventType = input<string>();
  readonly city = input<string>();
  readonly page = input<string>();

  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly currentPage = computed(() => parsePageParam(this.page()));

  protected readonly searchParams = computed<VendorSearchParams>(() => ({
    q: this.q()?.trim() || undefined,
    category: this.category() || undefined,
    eventType: this.eventType() || undefined,
    city: this.city()?.trim() || undefined,
    page: this.currentPage() - 1,
    size: VENDORS_PAGE_SIZE,
  }));

  protected readonly results = rxResource({
    params: () => this.searchParams(),
    stream: ({ params }) => this.vendorsApi.search(params),
  });
  protected readonly resultsError = computed<ApiError | null>(() => {
    const err = this.results.error();
    return err ? toApiError(err) : null;
  });

  protected readonly vendorCategories = rxResource({ stream: () => this.catalog.vendorCategories() });
  protected readonly eventCategories = rxResource({ stream: () => this.catalog.eventCategories() });

  protected readonly eventGroups = computed(() => {
    const all = this.eventCategories.hasValue() ? this.eventCategories.value() : [];
    return EVENT_GROUPS.map((group) => ({ group, items: all.filter((c) => c.group === group) })).filter(
      (g) => g.items.length > 0,
    );
  });

  // Editable copies of the text filters; applied on submit.
  protected readonly draftQuery = signal('');
  protected readonly draftCity = signal('');

  protected readonly activeFilters = computed(() => {
    const filters: { key: 'q' | 'category' | 'eventType' | 'city'; labelKey: string; value: string; fallback: string }[] =
      [];
    const p = this.searchParams();
    if (p.q) {
      filters.push({ key: 'q', labelKey: 'vendors.filters.keyword', value: p.q, fallback: p.q });
    }
    if (p.category) {
      const name = this.vendorCategoryName(p.category);
      filters.push({ key: 'category', labelKey: 'cat.vendor.' + p.category, value: p.category, fallback: name });
    }
    if (p.eventType) {
      const name = this.eventCategoryName(p.eventType);
      filters.push({ key: 'eventType', labelKey: 'cat.event.' + p.eventType, value: p.eventType, fallback: name });
    }
    if (p.city) {
      filters.push({ key: 'city', labelKey: 'vendors.filters.inCity', value: p.city, fallback: p.city });
    }
    return filters;
  });

  protected readonly pages = computed(() => {
    const total = this.results.hasValue() ? this.results.value().totalPages : 0;
    return pageWindow(this.currentPage(), total);
  });

  constructor() {
    // Keep the text boxes in step with the URL (back/forward, links from the home page).
    effect(() => {
      this.draftQuery.set(this.q() ?? '');
      this.draftCity.set(this.city() ?? '');
    });
  }

  protected applyText(): void {
    this.navigate({ q: this.draftQuery().trim() || null, city: this.draftCity().trim() || null });
  }

  protected setFilter(key: 'category' | 'eventType', value: string): void {
    this.navigate({ [key]: value || null });
  }

  protected removeFilter(key: 'q' | 'category' | 'eventType' | 'city'): void {
    this.navigate({ [key]: null });
  }

  protected clearAll(): void {
    this.navigate({ q: null, category: null, eventType: null, city: null });
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], {
      queryParams: { page: page > 1 ? page : null },
      queryParamsHandling: 'merge',
    });
  }

  private navigate(changes: Record<string, string | null>): void {
    // Any filter change starts again from the first page.
    void this.router.navigate([], { queryParams: { ...changes, page: null }, queryParamsHandling: 'merge' });
  }

  private vendorCategoryName(code: string): string {
    const list = this.vendorCategories.hasValue() ? this.vendorCategories.value() : [];
    return list.find((c) => c.code === code)?.name ?? code;
  }

  private eventCategoryName(code: string): string {
    const list = this.eventCategories.hasValue() ? this.eventCategories.value() : [];
    return list.find((c) => c.code === code)?.name ?? code;
  }
}
