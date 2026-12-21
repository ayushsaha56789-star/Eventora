import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  InjectionToken,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AppNotification } from '../api/api.models';
import { ApiError, toApiError } from '../api/api-error';
import { NotificationApi } from '../api/eventora-api';
import { AuthService } from '../auth/auth.service';

/** How often the unread count is checked while the tab is visible. 0 turns polling off. */
export const NOTIFICATION_POLL_MS = new InjectionToken<number>('NOTIFICATION_POLL_MS', {
  providedIn: 'root',
  factory: () => 60_000,
});

/** Navigations within this time of the last check don't ask again. */
const NAVIGATION_REFRESH_MS = 15_000;
/** How many of the latest notifications the panel shows. */
export const LATEST_NOTIFICATIONS = 8;

export type NotificationsStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * The signed-in user's unread count and latest notifications, for the bell in the header.
 *
 * - The count loads on sign-in, after navigations (at most every 15 seconds), when the tab comes
 *   back into view and once a minute while it's visible. Everything clears on sign-out.
 * - The list loads when the panel opens. Marking one or all as read updates straight away and
 *   reloads the count if the API refuses.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly auth = inject(AuthService);
  private readonly api = inject(NotificationApi);
  private readonly document = inject(DOCUMENT);
  private readonly pollMs = inject(NOTIFICATION_POLL_MS);

  private readonly _unread = signal(0);
  private readonly _items = signal<AppNotification[]>([]);
  private readonly _status = signal<NotificationsStatus>('idle');
  private readonly _error = signal<ApiError | null>(null);

  private countSub: Subscription | undefined;
  private listSub: Subscription | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastCount = 0;
  /** Bumped on every account change so late responses for the previous account are ignored. */
  private generation = 0;
  private account: number | null | undefined;

  private readonly userId = computed(() => this.auth.user()?.id ?? null);

  readonly unread = this._unread.asReadonly();
  /** Newest first. */
  readonly items = this._items.asReadonly();
  readonly status = this._status.asReadonly();
  readonly error = this._error.asReadonly();
  readonly hasUnread = computed(() => this._unread() > 0);

  constructor() {
    this.follow(this.userId());
    effect(() => {
      const id = this.userId();
      untracked(() => this.follow(id));
    });

    const navigations = inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => {
        if (Date.now() - this.lastCount >= NAVIGATION_REFRESH_MS) {
          this.refreshCount();
        }
      });
    const onVisible = () => {
      if (this.document.visibilityState === 'visible') {
        this.refreshCount();
      }
    };
    this.document.addEventListener('visibilitychange', onVisible);

    inject(DestroyRef).onDestroy(() => {
      navigations.unsubscribe();
      this.document.removeEventListener('visibilitychange', onVisible);
      this.stopPolling();
      this.countSub?.unsubscribe();
      this.listSub?.unsubscribe();
    });
  }

  /** Checks the unread count again, unless signed out or a check is already running. */
  refreshCount(): void {
    if (this.account === null || this.account === undefined || (this.countSub && !this.countSub.closed)) {
      return;
    }
    const generation = this.generation;
    this.lastCount = Date.now();
    this.countSub = this.api.unreadCount().subscribe({
      next: ({ count }) => {
        if (generation === this.generation) {
          this._unread.set(Math.max(0, count));
        }
      },
      // A failed background check keeps the last count; the panel shows errors when opened.
      error: () => undefined,
    });
  }

  /** Loads the latest notifications (when the panel opens) and the count with them. */
  loadLatest(): void {
    if (this.account === null || this.account === undefined) {
      return;
    }
    this.listSub?.unsubscribe();
    const generation = this.generation;
    this._status.set('loading');
    this._error.set(null);
    this.listSub = this.api.list(0, LATEST_NOTIFICATIONS).subscribe({
      next: (page) => {
        if (generation !== this.generation) {
          return;
        }
        this._items.set(page.items);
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
    this.refreshCount();
  }

  markRead(notification: AppNotification): void {
    if (notification.read) {
      return;
    }
    this.dropPendingCount();
    this.setRead(notification.id);
    this._unread.update((n) => Math.max(0, n - 1));
    const generation = this.generation;
    this.api.markRead(notification.id).subscribe({
      error: () => {
        if (generation === this.generation) {
          this.restore([notification.id]);
          this.forceRefreshCount();
        }
      },
    });
  }

  markAllRead(): void {
    const unreadIds = this._items()
      .filter((n) => !n.read)
      .map((n) => n.id);
    if (unreadIds.length === 0 && this._unread() === 0) {
      return;
    }
    this.dropPendingCount();
    this._items.update((items) => items.map((n) => (n.read ? n : { ...n, read: true })));
    this._unread.set(0);
    const generation = this.generation;
    this.api.markAllRead().subscribe({
      error: () => {
        if (generation === this.generation) {
          this.restore(unreadIds);
          this.forceRefreshCount();
        }
      },
    });
  }

  private setRead(id: number): void {
    this._items.update((items) => items.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }

  private restore(ids: number[]): void {
    const set = new Set(ids);
    this._items.update((items) => items.map((n) => (set.has(n.id) ? { ...n, read: false } : n)));
  }

  private forceRefreshCount(): void {
    this.dropPendingCount();
    this.refreshCount();
  }

  /** A count asked for before a local change is out of date, so its answer must not land. */
  private dropPendingCount(): void {
    this.countSub?.unsubscribe();
    this.countSub = undefined;
  }

  private follow(userId: number | null): void {
    if (userId === this.account) {
      return;
    }
    this.account = userId;
    this.generation++;
    this.countSub?.unsubscribe();
    this.listSub?.unsubscribe();
    this.countSub = undefined;
    this.listSub = undefined;
    this._unread.set(0);
    this._items.set([]);
    this._status.set('idle');
    this._error.set(null);
    this.stopPolling();
    if (userId !== null) {
      this.refreshCount();
      this.startPolling();
    }
  }

  private startPolling(): void {
    if (this.pollMs <= 0) {
      return;
    }
    this.timer = setInterval(() => {
      if (this.document.visibilityState !== 'hidden') {
        this.refreshCount();
      }
    }, this.pollMs);
  }

  private stopPolling(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}

/** True for a path inside the app (`/app/bookings/3`), never another site or a script. */
export function isInternalLink(link: string | null | undefined): link is string {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') && !link.includes('\\');
}
