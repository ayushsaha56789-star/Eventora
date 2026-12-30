import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { AppNotification } from '../../core/api/api.models';
import { NotificationsStore, isInternalLink } from '../../core/notifications/notifications.store';
import { EvDateTimePipe } from '../pipes/date-time.pipes';

/** Notification types with a translated label; others show only the server's title. */
const KNOWN_TYPES: ReadonlySet<string> = new Set([
  'BOOKING_REQUESTED',
  'QUOTATION_SENT',
  'QUOTATION_DECLINED',
  'BOOKING_ACCEPTED',
  'BOOKING_REJECTED',
  'BOOKING_CONFIRMED',
  'BOOKING_COMPLETED',
  'BOOKING_CANCELLED',
  'PAYMENT_RECORDED',
  'PAYMENT_CONFIRMED',
  'PAYMENT_REJECTED',
  'PAYMENT_REFUNDED',
  'MESSAGE_RECEIVED',
  'RSVP_RECEIVED',
  'MEMBER_JOINED',
  'INVITE_DECLINED',
  'VENDOR_STATUS_CHANGED',
  'COMPLAINT_UPDATED',
]);

/**
 * The bell in the dashboard header: unread count, and a panel with the latest notifications.
 * Opening a notification marks it as read. Only in-app links are followed.
 */
@Component({
  selector: 'ev-notification-bell',
  imports: [RouterLink, NgTemplateOutlet, LucideDynamicIcon, TranslatePipe, EvDateTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative',
    '(document:keydown.escape)': 'close(true)',
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    <button
      #toggle
      type="button"
      class="btn btn-icon btn-secondary relative"
      aria-controls="notification-panel"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="
        (store.unread() > 0 ? 'notifications.bellUnread' : 'notifications.bell') | translate: { count: store.unread() }
      "
      (click)="toggleOpen()"
    >
      <svg [lucideIcon]="store.hasUnread() ? 'bell-dot' : 'bell'" [size]="20"></svg>
      @if (store.unread() > 0) {
        <span
          class="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-cream bg-danger-strong px-1 text-[0.6875rem] leading-none font-extrabold text-white"
          aria-hidden="true"
          >{{ badge() }}</span
        >
      }
    </button>

    @if (open()) {
      <section
        #panel
        id="notification-panel"
        tabindex="-1"
        class="absolute right-0 z-40 mt-2 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border-2 border-edge bg-surface shadow-card outline-none"
        aria-labelledby="notification-panel-title"
      >
        <header class="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 id="notification-panel-title" class="font-display text-lg font-semibold text-ink">
            {{ 'notifications.title' | translate }}
          </h2>
          @if (store.unread() > 0) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="store.markAllRead()">
              <svg lucideIcon="check-check" [size]="16"></svg>
              {{ 'notifications.markAll' | translate }}
            </button>
          }
        </header>

        <div class="max-h-[min(28rem,70vh)] overflow-y-auto">
          @switch (store.status()) {
            @case ('error') {
              <div role="alert" class="flex flex-col items-center gap-3 px-6 py-8 text-center">
                <p class="text-sm text-ink-soft">
                  {{ (store.error()?.code === 'NETWORK' ? 'errors.NETWORK' : 'notifications.loadFailed') | translate }}
                </p>
                <button type="button" class="btn btn-secondary btn-sm" (click)="store.loadLatest()">
                  <svg lucideIcon="refresh-cw" [size]="16"></svg>
                  {{ 'common.retry' | translate }}
                </button>
              </div>
            }
            @case ('ready') {
              @if (store.items().length === 0) {
                <div class="flex flex-col items-center gap-2 px-6 py-10 text-center">
                  <span class="grid size-12 place-items-center rounded-full bg-lavender text-brand-700">
                    <svg lucideIcon="inbox" [size]="22"></svg>
                  </span>
                  <p class="font-bold text-ink">{{ 'notifications.emptyTitle' | translate }}</p>
                  <p class="text-sm text-ink-soft">{{ 'notifications.emptyBody' | translate }}</p>
                </div>
              } @else {
                <ul class="divide-y divide-line">
                  @for (n of store.items(); track n.id) {
                    <li>
                      @if (linkOf(n); as link) {
                        <a
                          [routerLink]="link"
                          class="flex gap-3 px-4 py-3 text-left hover:bg-lavender focus-visible:bg-lavender"
                          [class]="n.read ? '' : 'bg-brand-50/70'"
                          (click)="openNotification(n)"
                        >
                          <ng-container [ngTemplateOutlet]="item" [ngTemplateOutletContext]="{ $implicit: n }" />
                        </a>
                      } @else {
                        <button
                          type="button"
                          class="flex w-full gap-3 px-4 py-3 text-left hover:bg-lavender"
                          [class]="n.read ? '' : 'bg-brand-50/70'"
                          (click)="store.markRead(n)"
                        >
                          <ng-container [ngTemplateOutlet]="item" [ngTemplateOutletContext]="{ $implicit: n }" />
                        </button>
                      }
                    </li>
                  }
                </ul>
              }
            }
            @default {
              <p role="status" class="flex items-center justify-center gap-2 px-6 py-10 text-sm text-ink-soft">
                <svg lucideIcon="loader-circle" class="animate-spin" [size]="18"></svg>
                {{ 'notifications.loading' | translate }}
              </p>
            }
          }
        </div>

        <ng-template #item let-n>
          <span
            class="mt-1.5 size-2.5 shrink-0 rounded-full"
            [class]="n.read ? 'bg-transparent' : 'bg-brand-600'"
            aria-hidden="true"
          ></span>
          <span class="min-w-0 flex-1">
            @if (typeKey(n); as key) {
              <span class="block text-xs font-extrabold tracking-wide text-brand-700 uppercase">{{
                key | translate
              }}</span>
            }
            <span class="block font-bold text-ink">{{ n.title }}</span>
            <span class="mt-0.5 line-clamp-2 block text-sm text-ink-soft">{{ n.body }}</span>
            <span class="mt-1 block text-xs text-ink-mute">
              <time [attr.datetime]="n.createdAt">{{ n.createdAt | evDateTime: 'relative' }}</time>
              @if (!n.read) {
                <span class="sr-only"> · {{ 'notifications.unread' | translate }}</span>
              }
            </span>
          </span>
        </ng-template>
      </section>
    }
  `,
})
export class NotificationBell {
  protected readonly store = inject(NotificationsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly open = signal(false);
  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggle');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly badge = computed(() => (this.store.unread() > 99 ? '99+' : String(this.store.unread())));

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.open.set(false));
  }

  protected typeKey(n: AppNotification): string | null {
    return KNOWN_TYPES.has(n.type) ? `notifications.types.${n.type}` : null;
  }

  protected linkOf(n: AppNotification): string | null {
    return isInternalLink(n.link) ? n.link : null;
  }

  protected toggleOpen(): void {
    if (this.open()) {
      this.close(false);
      return;
    }
    this.open.set(true);
    this.store.loadLatest();
    afterNextRender(() => this.panel()?.nativeElement.focus(), { injector: this.injector });
  }

  protected openNotification(n: AppNotification): void {
    this.store.markRead(n);
    this.open.set(false);
  }

  protected close(returnFocus: boolean): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (returnFocus) {
      this.toggleButton()?.nativeElement.focus();
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && event.target instanceof Node && !this.host.nativeElement.contains(event.target)) {
      this.open.set(false);
    }
  }
}
