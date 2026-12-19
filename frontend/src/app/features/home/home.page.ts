import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { of } from 'rxjs';
import { EVENT_GROUPS, EventCategory, EventGroup } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CatalogApi } from '../../core/api/eventora-api';
import { AuthService } from '../../core/auth/auth.service';
import { CITY_SUGGESTIONS } from '../../core/cities';
import { formatInr } from '../../core/format/price';
import { CountUpDirective } from '../../shared/directives/count-up.directive';
import { RevealDirective } from '../../shared/directives/reveal.directive';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { EventCard } from '../../shared/ui/event-card';
import { PackageCard } from '../../shared/ui/package-card';
import { ErrorState } from '../../shared/ui/status-blocks';
import { VendorCard } from '../../shared/ui/vendor-card';

const INITIAL_EVENT_TILES = 12;
const BUDGET_PRESETS = [50_000, 150_000, 300_000, 800_000];

@Component({
  selector: 'ev-home-page',
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    LucideDynamicIcon,
    CountUpDirective,
    RevealDirective,
    CategoryVisual,
    EventCard,
    VendorCard,
    PackageCard,
    ErrorState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage {
  private readonly catalog = inject(CatalogApi);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  protected readonly groups: readonly EventGroup[] = EVENT_GROUPS;
  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly budgetPresets = BUDGET_PRESETS;

  /** Everything the page shows comes from one call: GET /api/home. */
  protected readonly feed = rxResource({ stream: () => this.catalog.home() });
  protected readonly feedError = computed<ApiError | null>(() => {
    const err = this.feed.error();
    return err ? toApiError(err) : null;
  });

  // ---- Hero search ----
  protected readonly searchEventType = signal('');
  protected readonly searchCity = signal('');
  protected readonly searchQuery = signal('');

  protected search(): void {
    void this.router.navigate(['/vendors'], {
      queryParams: {
        eventType: this.searchEventType() || null,
        city: this.searchCity().trim() || null,
        q: this.searchQuery().trim() || null,
      },
    });
  }

  protected readonly categoriesByGroup = computed(() => {
    const all = this.feed.hasValue() ? this.feed.value().eventCategories : [];
    return this.groups
      .map((group) => ({ group, items: all.filter((c) => c.group === group) }))
      .filter((g) => g.items.length > 0);
  });

  // ---- Event category browser ----
  protected readonly activeGroup = signal<EventGroup | 'ALL'>('ALL');
  protected readonly showAllEvents = signal(false);

  protected readonly filteredEvents = computed<EventCategory[]>(() => {
    const all = this.feed.hasValue() ? this.feed.value().eventCategories : [];
    const group = this.activeGroup();
    return group === 'ALL' ? all : all.filter((c) => c.group === group);
  });
  protected readonly visibleEvents = computed(() =>
    this.showAllEvents() ? this.filteredEvents() : this.filteredEvents().slice(0, INITIAL_EVENT_TILES),
  );
  protected readonly hiddenEventCount = computed(
    () => this.filteredEvents().length - this.visibleEvents().length,
  );

  protected selectGroup(group: EventGroup | 'ALL'): void {
    this.activeGroup.set(group);
    this.showAllEvents.set(false);
  }

  // ---- Budget split estimator (GET /api/categories/events/{code}) ----
  protected readonly budgetEvent = signal('sangeet');
  protected readonly budgetTotal = signal(150_000);

  protected readonly budgetDetail = rxResource({
    params: () => this.budgetEvent(),
    stream: ({ params: code }) => (code ? this.catalog.eventCategory(code) : of(null)),
  });

  protected readonly budgetRows = computed(() => {
    const detail = this.budgetDetail.hasValue() ? this.budgetDetail.value() : null;
    const total = Math.max(0, this.budgetTotal() || 0);
    if (!detail) {
      return [];
    }
    return detail.suggestedServices.map((s) => ({
      service: s.vendorCategory,
      essential: s.essential,
      percent: s.defaultBudgetPercent,
      amount: Math.round((total * s.defaultBudgetPercent) / 100 / 100) * 100,
    }));
  });

  protected setBudget(value: number | string | null): void {
    const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^0-9]/g, ''));
    this.budgetTotal.set(Number.isFinite(n) ? Math.min(n, 100_000_000) : 0);
  }

  protected inr(amount: number): string {
    return formatInr(amount);
  }

  protected readonly faqs = ['what', 'free', 'real', 'book', 'vendors', 'hindi'];
  protected readonly steps = [
    { key: 'pick', icon: 'party-popper', live: true },
    { key: 'discover', icon: 'search', live: true },
    { key: 'compare', icon: 'list-checks', live: false },
    { key: 'book', icon: 'calendar-check', live: false },
  ];
  protected readonly tools = [
    { key: 'budget', icon: 'wallet' },
    { key: 'guests', icon: 'users-round' },
    { key: 'checklist', icon: 'list-checks' },
    { key: 'timeline', icon: 'clock' },
  ];
}
