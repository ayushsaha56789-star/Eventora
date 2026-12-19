import { Injectable, signal } from '@angular/core';

export type NoticeTone = 'success' | 'danger' | 'info';

export interface Notice {
  id: number;
  tone: NoticeTone;
  /** i18n key of the message. */
  key: string;
  params?: Record<string, unknown>;
  /** Optional link shown after the message, for example "View favourites". */
  action?: { key: string; link: string; queryParams?: Record<string, string> };
}

export const NOTICE_DURATION_MS = 6000;

/**
 * One short message at a time (a toast), shown by `<ev-notice-outlet>` in the root component.
 * Used for the result of small actions that happen away from a form, such as saving a vendor.
 */
@Injectable({ providedIn: 'root' })
export class NoticeService {
  private readonly _current = signal<Notice | null>(null);
  readonly current = this._current.asReadonly();
  private nextId = 1;
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(notice: Omit<Notice, 'id'>, durationMs = NOTICE_DURATION_MS): number {
    const id = this.nextId++;
    clearTimeout(this.timer);
    this._current.set({ ...notice, id });
    this.timer = setTimeout(() => this.dismiss(id), durationMs);
    return id;
  }

  /** Hides the notice with `id`, or whatever is showing when no id is given. */
  dismiss(id?: number): void {
    const current = this._current();
    if (current && (id === undefined || current.id === id)) {
      clearTimeout(this.timer);
      this._current.set(null);
    }
  }
}
