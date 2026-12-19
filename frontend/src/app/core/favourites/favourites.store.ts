import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { Favourite, VendorCard } from '../api/api.models';
import { ApiError, toApiError } from '../api/api-error';
import { FavouriteApi } from '../api/eventora-api';
import { AuthService } from '../auth/auth.service';
import { NoticeService } from '../notice/notice.service';

export type FavouritesStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * The signed-in customer's saved vendors, shared by every heart button and the favourites page.
 *
 * - Loads once when a customer signs in and clears on sign-out or a change of account.
 * - Saving and removing update the list straight away and undo the change if the API refuses it
 *   (for example FAVOURITES_LIMIT), with a notice explaining why.
 * - Signed-out visitors who press a heart are sent to sign in and brought back. Vendors and
 *   admins have no favourites, so hearts are hidden for them ({@link available}).
 */
@Injectable({ providedIn: 'root' })
export class FavouritesStore {
  private readonly auth = inject(AuthService);
  private readonly api = inject(FavouriteApi);
  private readonly router = inject(Router);
  private readonly notices = inject(NoticeService);

  private readonly _items = signal<Favourite[]>([]);
  private readonly _pending = signal<ReadonlySet<string>>(new Set());
  private readonly _status = signal<FavouritesStatus>('idle');
  private readonly _error = signal<ApiError | null>(null);
  private loadSub: Subscription | undefined;
  /** Bumped on every account change so late responses for the previous account are ignored. */
  private generation = 0;

  private readonly customerId = computed(() => {
    const user = this.auth.user();
    return user?.role === 'CUSTOMER' ? user.id : null;
  });

  /** Newest first. */
  readonly items = this._items.asReadonly();
  readonly status = this._status.asReadonly();
  readonly error = this._error.asReadonly();
  readonly slugs = computed(() => new Set(this._items().map((f) => f.vendor.slug)));
  readonly count = computed(() => this._items().length);
  /** Hearts are shown to visitors (who are asked to sign in) and customers. */
  readonly available = computed(() => !this.auth.isAuthenticated() || this.customerId() !== null);

  /** The account the list belongs to; undefined until the first check. */
  private account: number | null | undefined;

  constructor() {
    // Start loading straight away, then follow sign-in, sign-out and account changes.
    this.follow(this.customerId());
    effect(() => {
      const id = this.customerId();
      untracked(() => this.follow(id));
    });
  }

  isFavourite(slug: string): boolean {
    return this.slugs().has(slug);
  }

  isPending(slug: string): boolean {
    return this._pending().has(slug);
  }

  /** Loads the list again (after an error, or when the favourites page opens) unless it is already loading. */
  reload(): void {
    if (this.customerId() !== null && this._status() !== 'loading') {
      this.load();
    }
  }

  /** Saves the vendor, or removes it when it is already saved. */
  toggle(vendor: VendorCard): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    const slug = vendor.slug;
    if (this.customerId() === null || this.isPending(slug)) {
      return;
    }

    const adding = !this.isFavourite(slug);
    const before = this._items();
    this._items.set(
      adding
        ? [{ vendor: toCard(vendor), savedAt: new Date().toISOString() }, ...before]
        : before.filter((f) => f.vendor.slug !== slug),
    );
    this.setPending(slug, true);

    const generation = this.generation;
    const request = adding ? this.api.add(slug) : this.api.remove(slug);
    request.subscribe({
      next: () => {
        if (generation !== this.generation) {
          return;
        }
        this.setPending(slug, false);
        this.notices.show({
          tone: 'success',
          key: adding ? 'favourites.saved' : 'favourites.removed',
          params: { name: vendor.businessName },
          action: adding ? { key: 'favourites.view', link: '/app/favourites' } : undefined,
        });
      },
      error: (err: unknown) => {
        if (generation !== this.generation) {
          return;
        }
        this.setPending(slug, false);
        this.rollback(slug, adding, before);
        const error = toApiError(err);
        this.notices.show({
          tone: 'danger',
          key: noticeKeyFor(error, adding),
          params: { name: vendor.businessName },
        });
      },
    });
  }

  private rollback(slug: string, wasAdding: boolean, before: Favourite[]): void {
    if (wasAdding) {
      this._items.update((items) => items.filter((f) => f.vendor.slug !== slug));
      return;
    }
    const restored = before.find((f) => f.vendor.slug === slug);
    if (restored && !this.isFavourite(slug)) {
      this._items.update((items) => sortNewestFirst([...items, restored]));
    }
  }

  private follow(customerId: number | null): void {
    if (customerId !== this.account) {
      this.account = customerId;
      this.reset(customerId);
    }
  }

  private reset(customerId: number | null): void {
    this.generation++;
    this.loadSub?.unsubscribe();
    this.loadSub = undefined;
    this._items.set([]);
    this._pending.set(new Set());
    this._error.set(null);
    this._status.set('idle');
    if (customerId !== null) {
      this.load();
    }
  }

  private load(): void {
    this.loadSub?.unsubscribe();
    const generation = this.generation;
    this._status.set('loading');
    this._error.set(null);
    this.loadSub = this.api.list().subscribe({
      next: (list) => {
        if (generation !== this.generation) {
          return;
        }
        // Keep the local state of anything saved or removed while the list was loading.
        const pending = this._pending();
        const local = this._items().filter((f) => pending.has(f.vendor.slug));
        const loaded = list.filter((f) => !pending.has(f.vendor.slug));
        this._items.set(sortNewestFirst([...local, ...loaded]));
        this._status.set('ready');
      },
      error: (err: unknown) => {
        if (generation !== this.generation) {
          return;
        }
        this._error.set(toApiError(err));
        this._status.set('error');
      },
    });
  }

  private setPending(slug: string, on: boolean): void {
    this._pending.update((set) => {
      const next = new Set(set);
      if (on) {
        next.add(slug);
      } else {
        next.delete(slug);
      }
      return next;
    });
  }
}

function noticeKeyFor(error: ApiError, adding: boolean): string {
  if (error.code === 'FAVOURITES_LIMIT' || error.code === 'NETWORK') {
    return error.i18nKey;
  }
  return adding ? 'favourites.saveFailed' : 'favourites.removeFailed';
}

function sortNewestFirst(items: Favourite[]): Favourite[] {
  return [...items].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

/** Keeps only the card fields, so a full vendor profile can be saved from its page. */
function toCard(v: VendorCard): VendorCard {
  return {
    slug: v.slug,
    businessName: v.businessName,
    tagline: v.tagline,
    city: v.city,
    primaryCategory: v.primaryCategory,
    startingPrice: v.startingPrice,
    startingPriceUnit: v.startingPriceUnit,
    featured: v.featured,
    ratingAvg: v.ratingAvg,
    reviewCount: v.reviewCount,
    coverImageUrl: v.coverImageUrl,
    demo: v.demo,
  };
}
