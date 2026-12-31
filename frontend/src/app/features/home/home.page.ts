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
import { AutoplayVideoDirective, canAutoplayVideo } from '../../shared/directives/autoplay-video.directive';
import { CountUpDirective } from '../../shared/directives/count-up.directive';
import { RevealDirective } from '../../shared/directives/reveal.directive';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { EventCard } from '../../shared/ui/event-card';
import { PackageCard } from '../../shared/ui/package-card';
import { ErrorState } from '../../shared/ui/status-blocks';
import { VendorCard } from '../../shared/ui/vendor-card';

const INITIAL_EVENT_TILES = 12;
const BUDGET_PRESETS = [50_000, 150_000, 300_000, 800_000];

/** A muted background clip (or just a photo when `video` is null). Files live in public/. */
interface Media {
  poster: string;
  video: string | null;
}

/** "Start with the occasion" cards. Each opens the guide for a real event type (`/events/:code`). */
interface Vibe extends Media {
  key: string;
  event: string;
}

const HERO_MEDIA: Media = { poster: '/videos/hero-poster.webp', video: '/videos/hero.mp4' };

const VIBES: readonly Vibe[] = [
  { key: 'shaadi', event: 'wedding', poster: '/videos/reel-wedding-poster.webp', video: '/videos/reel-wedding.mp4' },
  { key: 'party', event: 'birthday', poster: '/videos/reel-party-poster.webp', video: '/videos/reel-party.mp4' },
  { key: 'festive', event: 'navratri', poster: '/videos/reel-festival-poster.webp', video: '/videos/reel-festival.mp4' },
  { key: 'fest', event: 'college-fest', poster: '/images/events/college-fest.webp', video: null },
];

/** Bento layout for the services grid: a few tiles span two cells, the rest fill in around them. */
const BENTO_SPANS: Record<number, string> = {
  0: 'col-span-2 row-span-2',
  4: 'row-span-2',
  9: 'col-span-2',
};

const TOOL_TINTS = ['bg-brand-50', 'bg-raised', 'bg-peach', 'bg-blush'];

@Component({
  selector: 'ev-home-page',
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    LucideDynamicIcon,
    AutoplayVideoDirective,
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

  // ---- Background videos ----
  protected readonly heroMedia = HERO_MEDIA;
  protected readonly vibes = VIBES;
  /** One switch pauses every video on the page (WCAG 2.2.2 "Pause, Stop, Hide"). */
  protected readonly videosPaused = signal(false);
  /** Only offer the switch when something can actually play (not with reduced motion or Save-Data). */
  protected readonly showVideoToggle =
    canAutoplayVideo() && (HERO_MEDIA.video !== null || VIBES.some((v) => v.video !== null));

  protected toggleVideos(): void {
    this.videosPaused.update((paused) => !paused);
  }

  protected bentoSpan(index: number): string {
    return BENTO_SPANS[index] ?? '';
  }

  protected toolTint(index: number): string {
    return TOOL_TINTS[index % TOOL_TINTS.length];
  }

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
