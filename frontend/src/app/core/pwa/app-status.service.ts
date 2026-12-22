import { DOCUMENT, DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { Subscription } from 'rxjs';
import { NoticeService } from '../notice/notice.service';

/** Reloads the page. A token so tests can replace it. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const doc = inject(DOCUMENT);
    return () => doc.location.reload();
  },
});

/** How often, at most, a tab that comes back into view asks the server for a newer version. */
export const UPDATE_CHECK_GAP_MS = 15 * 60_000;

/**
 * What the app shell tells the user about the installed app (PWA):
 * - whether the device is offline (the service worker keeps the app's own files, never API data,
 *   so pages open offline but can't load or save anything);
 * - whether a newer version has been downloaded and is ready after a reload;
 * - whether the cached copy is broken and must be reloaded.
 *
 * The service worker runs only in production builds; elsewhere `SwUpdate` is missing or disabled
 * and only the offline notice works.
 */
@Injectable({ providedIn: 'root' })
export class AppStatusService {
  private readonly doc = inject(DOCUMENT);
  private readonly notices = inject(NoticeService);
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly reloadPage = inject(RELOAD_PAGE);

  private readonly _online = signal(this.doc.defaultView?.navigator.onLine ?? true);
  private readonly _updateReady = signal(false);
  private readonly _broken = signal(false);
  readonly online = this._online.asReadonly();
  readonly updateReady = this._updateReady.asReadonly();
  readonly broken = this._broken.asReadonly();

  private lastCheck = Date.now();

  constructor() {
    const win = this.doc.defaultView;
    const onOffline = () => this._online.set(false);
    const onOnline = () => {
      if (!this._online()) {
        this._online.set(true);
        this.notices.show({ tone: 'success', key: 'pwa.backOnline' });
      }
    };
    const onVisible = () => {
      if (this.doc.visibilityState === 'visible') {
        this.checkForUpdate();
      }
    };
    win?.addEventListener('offline', onOffline);
    win?.addEventListener('online', onOnline);
    this.doc.addEventListener('visibilitychange', onVisible);

    const subs: Subscription[] = [];
    if (this.updates?.isEnabled) {
      subs.push(
        this.updates.versionUpdates.subscribe((event) => {
          if (event.type === 'VERSION_READY') {
            this._updateReady.set(true);
          }
        }),
        this.updates.unrecoverable.subscribe(() => this._broken.set(true)),
      );
    }

    inject(DestroyRef).onDestroy(() => {
      win?.removeEventListener('offline', onOffline);
      win?.removeEventListener('online', onOnline);
      this.doc.removeEventListener('visibilitychange', onVisible);
      subs.forEach((s) => s.unsubscribe());
    });
  }

  /** Loads the page again, which starts the newer version (or a fresh copy when broken). */
  reload(): void {
    this.reloadPage();
  }

  /** "Later": hides the update prompt. The new version starts on the next visit or reload. */
  dismissUpdate(): void {
    this._updateReady.set(false);
  }

  /** Asks the server for a newer version, at most once every {@link UPDATE_CHECK_GAP_MS}. */
  private checkForUpdate(): void {
    if (!this.updates?.isEnabled || !this._online() || Date.now() - this.lastCheck < UPDATE_CHECK_GAP_MS) {
      return;
    }
    this.lastCheck = Date.now();
    // A failed check only means no news; the next visit or reload checks again.
    this.updates.checkForUpdate().catch(() => undefined);
  }
}
