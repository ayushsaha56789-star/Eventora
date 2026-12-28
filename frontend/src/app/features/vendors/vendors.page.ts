import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { EVENT_GROUPS, VENDOR_SORTS, VendorMap, VendorMapPin, VendorSearchParams } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CatalogApi, VendorApi } from '../../core/api/eventora-api';
import { CITY_SUGGESTIONS } from '../../core/cities';
import { formatInr } from '../../core/format/price';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { VendorCard } from '../../shared/ui/vendor-card';
import { ResultsMap, mapBoxes } from './results-map';
import {
  GUESTS_MAX,
  PRICE_MAX,
  RATING_CHOICES,
  RangeErrors,
  orderedRange,
  parseRatingParam,
  parseSortParam,
  parseWholeParam,
  validateRange,
} from './vendor-filters';

type FilterKey = 'q' | 'category' | 'eventType' | 'city' | 'price' | 'guests' | 'rating';

interface ActiveFilter {
  key: FilterKey;
  labelKey: string;
  params: Record<string, unknown>;
  /** Plain-text name for the remove button's label. */
  name: string;
}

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
  imports: [FormsModule, RouterLink, TranslatePipe, LucideDynamicIcon, VendorCard, ErrorState, EmptyState, ResultsMap],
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
  readonly minPrice = input<string>();
  readonly maxPrice = input<string>();
  readonly guests = input<string>();
  readonly rating = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();
  /** `map` shows the results on a map above the cards. */
  readonly view = input<string>();

  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly sorts = VENDOR_SORTS;
  protected readonly ratingChoices = RATING_CHOICES;
  protected readonly priceMax = PRICE_MAX;
  protected readonly guestsMax = GUESTS_MAX;
  protected readonly currentPage = computed(() => parsePageParam(this.page()));
  protected readonly mapView = computed(() => this.view() === 'map');

  protected readonly searchParams = computed<VendorSearchParams>(() => {
    const price = orderedRange(
      parseWholeParam(this.minPrice(), 0, PRICE_MAX),
      parseWholeParam(this.maxPrice(), 0, PRICE_MAX),
    );
    return {
      q: this.q()?.trim() || undefined,
      category: this.category() || undefined,
      eventType: this.eventType() || undefined,
      city: this.city()?.trim() || undefined,
      minPrice: price.min,
      maxPrice: price.max,
      guests: parseWholeParam(this.guests(), 1, GUESTS_MAX),
      rating: parseRatingParam(this.rating()),
      sort: parseSortParam(this.sort()),
      page: this.currentPage() - 1,
      size: VENDORS_PAGE_SIZE,
    };
  });

  protected readonly results = rxResource({
    params: () => this.searchParams(),
    stream: ({ params }) => this.vendorsApi.search(params),
  });
  protected readonly resultsError = computed<ApiError | null>(() => {
    const err = this.results.error();
    return err ? toApiError(err) : null;
  });

  /**
   * Vendor pins for the map view, around the cities of the page of results. Asked for only while
   * the map is shown. Without them (an older server, or a failed request) the map shows cities only.
   */
  protected readonly mapPins = rxResource({
    params: () => {
      // While new results load, wait for them, so the pins match the page of cards.
      if (!this.mapView() || !this.results.hasValue() || this.results.isLoading()) {
        return undefined;
      }
      const { q, category, eventType, city, minPrice, maxPrice, guests, rating } = this.searchParams();
      const boxes = mapBoxes(this.results.value().items);
      return boxes.length
        ? { filters: { q, category, eventType, city, minPrice, maxPrice, guests, rating }, boxes }
        : undefined;
    },
    stream: ({ params }) =>
      forkJoin(
        params.boxes.map((box) =>
          this.vendorsApi.map(params.filters, box).pipe(catchError(() => of<VendorMap>({ pins: [], truncated: false }))),
        ),
      ).pipe(map((maps) => maps.flatMap((m) => m.pins))),
  });
  protected readonly pins = computed<VendorMapPin[]>(() => (this.mapPins.hasValue() ? this.mapPins.value() : []));

  protected readonly vendorCategories = rxResource({ stream: () => this.catalog.vendorCategories() });
  protected readonly eventCategories = rxResource({ stream: () => this.catalog.eventCategories() });

  protected readonly eventGroups = computed(() => {
    const all = this.eventCategories.hasValue() ? this.eventCategories.value() : [];
    return EVENT_GROUPS.map((group) => ({ group, items: all.filter((c) => c.group === group) })).filter(
      (g) => g.items.length > 0,
    );
  });

  // Editable copies of the typed filters; applied on submit.
  protected readonly draftQuery = signal('');
  protected readonly draftCity = signal('');
  protected readonly draftMinPrice = signal('');
  protected readonly draftMaxPrice = signal('');
  protected readonly draftGuests = signal('');
  protected readonly rangeErrors = signal<RangeErrors>({});

  /** Budget, guests and rating live behind "More filters"; it opens whenever one of them is set. */
  protected readonly moreFiltersActive = computed(() => {
    const p = this.searchParams();
    return p.minPrice !== undefined || p.maxPrice !== undefined || p.guests !== undefined || p.rating !== undefined;
  });
  protected readonly moreOpen = linkedSignal(() => this.moreFiltersActive());

  protected readonly isPriceSort = computed(() => {
    const sort = this.searchParams().sort;
    return sort === 'price_asc' || sort === 'price_desc';
  });

  protected readonly activeFilters = computed<ActiveFilter[]>(() => {
    const filters: ActiveFilter[] = [];
    const p = this.searchParams();
    if (p.q) {
      filters.push({ key: 'q', labelKey: 'vendors.filters.keyword', params: { value: p.q }, name: p.q });
    }
    if (p.category) {
      const name = this.vendorCategoryName(p.category);
      filters.push({ key: 'category', labelKey: 'cat.vendor.' + p.category, params: { fallback: name }, name });
    }
    if (p.eventType) {
      const name = this.eventCategoryName(p.eventType);
      filters.push({ key: 'eventType', labelKey: 'cat.event.' + p.eventType, params: { fallback: name }, name });
    }
    if (p.city) {
      filters.push({ key: 'city', labelKey: 'vendors.filters.inCity', params: { value: p.city }, name: p.city });
    }
    if (p.minPrice !== undefined || p.maxPrice !== undefined) {
      const min = p.minPrice !== undefined ? formatInr(p.minPrice) : '';
      const max = p.maxPrice !== undefined ? formatInr(p.maxPrice) : '';
      const labelKey =
        min && max ? 'vendors.filters.priceBetween' : min ? 'vendors.filters.priceFrom' : 'vendors.filters.priceUpTo';
      filters.push({ key: 'price', labelKey, params: { min, max }, name: [min, max].filter(Boolean).join(' – ') });
    }
    if (p.guests !== undefined) {
      filters.push({
        key: 'guests',
        labelKey: 'vendors.filters.guestsChip',
        params: { count: p.guests },
        name: String(p.guests),
      });
    }
    if (p.rating !== undefined) {
      filters.push({
        key: 'rating',
        labelKey: 'vendors.filters.ratingChip',
        params: { value: p.rating },
        name: String(p.rating),
      });
    }
    return filters;
  });

  protected readonly pages = computed(() => {
    const total = this.results.hasValue() ? this.results.value().totalPages : 0;
    return pageWindow(this.currentPage(), total);
  });

  constructor() {
    // Keep the boxes in step with the URL (back/forward, links from other pages).
    effect(() => {
      const p = this.searchParams();
      this.draftQuery.set(this.q() ?? '');
      this.draftCity.set(this.city() ?? '');
      this.draftMinPrice.set(p.minPrice !== undefined ? String(p.minPrice) : '');
      this.draftMaxPrice.set(p.maxPrice !== undefined ? String(p.maxPrice) : '');
      this.draftGuests.set(p.guests !== undefined ? String(p.guests) : '');
      this.rangeErrors.set({});
    });
  }

  /** Applies everything typed into the form: keyword, city, budget and guests. */
  protected applyForm(): void {
    const { values, errors } = validateRange({
      minPrice: this.draftMinPrice(),
      maxPrice: this.draftMaxPrice(),
      guests: this.draftGuests(),
    });
    this.rangeErrors.set(errors);
    if (Object.keys(errors).length) {
      this.moreOpen.set(true);
      return;
    }
    this.navigate({
      q: this.draftQuery().trim() || null,
      city: this.draftCity().trim() || null,
      minPrice: values.minPrice !== undefined ? String(values.minPrice) : null,
      maxPrice: values.maxPrice !== undefined ? String(values.maxPrice) : null,
      guests: values.guests !== undefined ? String(values.guests) : null,
    });
  }

  protected setFilter(key: 'category' | 'eventType' | 'rating' | 'sort', value: string): void {
    this.navigate({ [key]: value && value !== 'recommended' ? value : null });
  }

  protected removeFilter(key: FilterKey): void {
    if (key === 'price') {
      this.navigate({ minPrice: null, maxPrice: null });
    } else {
      this.navigate({ [key]: null });
    }
  }

  /** Clears every filter but keeps the chosen sort order. */
  protected clearAll(): void {
    this.navigate({
      q: null,
      category: null,
      eventType: null,
      city: null,
      minPrice: null,
      maxPrice: null,
      guests: null,
      rating: null,
    });
  }

  /** Switches between the card list and the map; keeps the filters and the page. */
  protected setView(view: 'list' | 'map'): void {
    void this.router.navigate([], {
      queryParams: { view: view === 'map' ? 'map' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** A city chosen on the map becomes the city filter (null clears it). */
  protected setCity(city: string | null): void {
    this.navigate({ city });
  }

  /** A vendor chosen on the map: open their page. */
  protected openVendor(slug: string): void {
    void this.router.navigate(['/vendors', slug]);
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
