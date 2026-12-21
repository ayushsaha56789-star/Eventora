import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EMPTY, map, switchMap, timer } from 'rxjs';
import { Booking, Party } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BookingApi } from '../../core/api/eventora-api';
import { EvDatePipe, EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { BookingStatusBadge } from '../../shared/ui/booking-badges';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { bookingLink } from '../bookings/booking-card';
import { BookingMessages } from '../bookings/booking-messages';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import {
  INBOX_REFRESH_DELAY_MS,
  INBOX_SIZE,
  avatarTone,
  initialsOf,
  matchesSearch,
  otherPartyName,
  sortConversations,
} from './inbox';

type PendingFocus = { kind: 'thread' } | { kind: 'item'; id: number };

/**
 * Every booking conversation in one place: the list on the left (unread first), the chosen
 * thread on the right. On small screens one pane shows at a time, with a back link. The chosen
 * booking is in the address (`?booking=41`), so a reload opens the same conversation.
 */
@Component({
  selector: 'ev-messages-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvDateTimePipe,
    BookingStatusBadge,
    DemoBadge,
    EmptyState,
    ErrorState,
    DashboardHeading,
    BookingMessages,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let vendor = viewer() === 'VENDOR';
    <ev-dashboard-heading
      [title]="'messages.title' | translate"
      [lead]="(vendor ? 'messages.leadVendor' : 'messages.leadCustomer') | translate"
    >
      @if (inbox.hasValue() && conversations().length > 0) {
        <p
          class="inline-flex items-center gap-2 self-start rounded-full px-4 py-2 text-sm font-bold shadow-card sm:self-auto"
          [class]="totalUnread() > 0 ? 'bg-linear-to-r from-brand-600 to-accent-600 text-white' : 'bg-success-soft text-success'"
          aria-live="polite"
        >
          <svg [lucideIcon]="totalUnread() > 0 ? 'bell-dot' : 'check-check'" [size]="16"></svg>
          {{ totalUnread() > 0 ? ('messages.unreadTotal' | translate: { count: totalUnread() }) : ('messages.allRead' | translate) }}
        </p>
      }
    </ev-dashboard-heading>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-error-state [error]="err" (retry)="inbox.reload()" /></div>
    } @else if (inbox.hasValue()) {
      @if (conversations().length === 0) {
        <div class="mt-6">
          <ev-empty-state
            icon="messages-square"
            [heading]="(vendor ? 'messages.emptyTitleVendor' : 'messages.emptyTitleCustomer') | translate"
            [body]="(vendor ? 'messages.emptyBodyVendor' : 'messages.emptyBodyCustomer') | translate"
          >
            @if (vendor) {
              <a routerLink="/vendor/profile" class="btn btn-primary mt-2">
                <svg lucideIcon="sparkles" [size]="18"></svg>
                {{ 'messages.ctaVendor' | translate }}
              </a>
            } @else {
              <a routerLink="/vendors" class="btn btn-primary mt-2">
                <svg lucideIcon="search" [size]="18"></svg>
                {{ 'messages.ctaCustomer' | translate }}
              </a>
            }
          </ev-empty-state>
        </div>
      } @else {
        <div class="mt-6 grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
          <section [class]="selectedId() !== null ? 'hidden lg:block' : 'block'" aria-labelledby="ev-conversations-title">
            <div class="card overflow-hidden lg:sticky lg:top-24">
              <div class="border-b border-line bg-linear-to-br from-lavender via-blush/50 to-peach/50 p-4">
                <h2 id="ev-conversations-title" class="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                  <svg lucideIcon="messages-square" [size]="20" class="text-brand-700"></svg>
                  {{ 'messages.conversations' | translate }}
                </h2>
                <div class="relative mt-3">
                  <label for="ev-conversation-search" class="sr-only">{{ 'messages.searchLabel' | translate }}</label>
                  <svg lucideIcon="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-mute"></svg>
                  <input
                    id="ev-conversation-search"
                    type="search"
                    class="input pr-10 pl-10"
                    autocomplete="off"
                    [value]="query()"
                    [placeholder]="(vendor ? 'messages.searchPlaceholderVendor' : 'messages.searchPlaceholderCustomer') | translate"
                    aria-describedby="ev-conversation-count"
                    (input)="onSearch($event)"
                    (keydown.escape)="clearSearch()"
                  />
                  @if (query()) {
                    <button
                      type="button"
                      class="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-ink-mute hover:bg-surface hover:text-ink"
                      [attr.aria-label]="'messages.clearSearch' | translate"
                      (click)="clearSearch()"
                    >
                      <svg lucideIcon="x" [size]="14"></svg>
                    </button>
                  }
                </div>
                <p id="ev-conversation-count" class="mt-2 text-xs font-semibold text-ink-soft" aria-live="polite">
                  @if (filtered().length === 0) {
                    {{ 'messages.noMatch' | translate: { query: query().trim() } }}
                  } @else {
                    {{ 'messages.count' | translate: { count: filtered().length } }}
                  }
                </p>
              </div>

              @if (filtered().length > 0) {
                <ul class="flex max-h-[65vh] flex-col gap-1 overflow-y-auto p-2" [attr.aria-label]="'messages.conversations' | translate">
                  @for (b of filtered(); track b.id) {
                    @let name = nameOf(b);
                    @let unread = unreadOf(b);
                    @let current = b.id === selectedId();
                    <li>
                      <a
                        routerLink="."
                        [queryParams]="{ booking: b.id }"
                        queryParamsHandling="merge"
                        [replaceUrl]="true"
                        [attr.data-conversation]="b.id"
                        [attr.aria-current]="current ? 'true' : null"
                        class="group flex items-start gap-3 rounded-2xl p-3 transition-colors"
                        [class]="current ? 'bg-lavender ring-1 ring-brand-300' : 'hover:bg-brand-50'"
                        (click)="onOpen()"
                      >
                        <span
                          class="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-to-br text-sm font-extrabold text-white shadow-card"
                          [class]="tone(b.id)"
                          aria-hidden="true"
                          >{{ initials(name) }}</span
                        >
                        <span class="min-w-0 flex-1">
                          <span class="flex items-baseline justify-between gap-2">
                            <span class="truncate text-ink" [class]="unread > 0 ? 'font-extrabold' : 'font-bold'">{{ name }}</span>
                            <span class="shrink-0 text-[11px] text-ink-mute">{{ b.updatedAt | evDateTime: 'relative' }}</span>
                          </span>
                          <span class="block truncate text-sm text-ink-soft">{{ b.event.title }} · {{ b.date | evDate: 'short' }}</span>
                          <span class="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <ev-booking-status [status]="b.status" />
                            @if (unread > 0) {
                              <span class="badge bg-accent-600 text-white">
                                <svg lucideIcon="bell-dot" [size]="12"></svg>
                                {{ 'messages.unread' | translate: { count: unread } }}
                              </span>
                            }
                            @if (b.demo) {
                              <ev-demo-badge />
                            }
                          </span>
                        </span>
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <div class="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-ink-soft">
                  <svg lucideIcon="search" [size]="22" class="text-ink-mute"></svg>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="clearSearch()">
                    {{ 'messages.clearSearch' | translate }}
                  </button>
                </div>
              }

              @if (inbox.value().totalItems > inbox.value().items.length) {
                <p class="flex items-start gap-2 border-t border-line px-4 py-3 text-xs text-ink-mute">
                  <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
                  <span>
                    {{ 'messages.more' | translate: { count: inbox.value().items.length } }}
                    <a [routerLink]="vendor ? '/vendor/bookings' : '/app/bookings'" class="font-bold text-brand-700 underline underline-offset-2">
                      {{ 'messages.allBookings' | translate }}
                    </a>
                  </span>
                </p>
              }
            </div>
          </section>

          <section [class]="selectedId() !== null ? 'block' : 'hidden lg:block'" [attr.aria-label]="'messages.threadRegion' | translate">
            @for (b of threadList(); track b.id) {
              @let name = nameOf(b);
              <div class="card animate-pop-in relative overflow-hidden p-4 sm:p-5">
                <div
                  class="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full bg-linear-to-br from-brand-200/60 to-accent-200/50 blur-3xl"
                  aria-hidden="true"
                ></div>
                <div class="relative flex flex-wrap items-center gap-3 sm:gap-4">
                  <a
                    routerLink="."
                    [queryParams]="{ booking: null }"
                    queryParamsHandling="merge"
                    [replaceUrl]="true"
                    class="btn btn-ghost btn-icon lg:hidden"
                    [attr.aria-label]="'messages.back' | translate"
                    (click)="onBack(b.id)"
                  >
                    <svg lucideIcon="arrow-left" [size]="20"></svg>
                  </a>
                  <span
                    class="grid size-12 shrink-0 place-items-center rounded-2xl bg-linear-to-br text-base font-extrabold text-white shadow-pop-sm"
                    [class]="tone(b.id)"
                    aria-hidden="true"
                    >{{ initials(name) }}</span
                  >
                  <div class="min-w-0 flex-1">
                    <h2 id="ev-thread-title" tabindex="-1" class="truncate font-display text-xl font-semibold text-ink outline-none">
                      {{ name }}
                    </h2>
                    <p class="truncate text-sm text-ink-soft">{{ b.event.title }} · {{ b.date | evDate }}</p>
                    <p class="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
                      <ev-booking-status [status]="b.status" />
                      <span class="font-semibold">{{ b.bookingRef }}</span>
                      @if (b.demo) {
                        <ev-demo-badge />
                      }
                    </p>
                  </div>
                  <a [routerLink]="linkTo(b)" class="btn btn-secondary btn-sm">
                    {{ 'messages.openBooking' | translate }}
                    <svg lucideIcon="arrow-up-right" [size]="16"></svg>
                  </a>
                </div>
              </div>
              @if (!canSend(b)) {
                <p class="mt-3 flex items-start gap-2 rounded-2xl bg-cream px-4 py-3 text-sm text-ink-soft">
                  <svg lucideIcon="lock" [size]="16" class="mt-0.5 shrink-0 text-ink-mute"></svg>
                  {{ 'messages.readOnly' | translate }}
                </p>
              }
              <div class="mt-4">
                <ev-booking-messages [bookingId]="b.id" [otherName]="name" [canSend]="canSend(b)" />
              </div>
            } @empty {
              @if (selectedId() === null) {
                <div class="card relative flex min-h-80 flex-col items-center justify-center gap-3 overflow-hidden p-8 text-center">
                  <div class="pointer-events-none absolute inset-0 bg-linear-to-br from-lavender via-blush/40 to-peach/40" aria-hidden="true"></div>
                  <span class="relative grid size-16 place-items-center rounded-3xl bg-surface text-brand-700 shadow-pop-sm motion-safe:animate-float" aria-hidden="true">
                    <svg lucideIcon="message-circle" [size]="30"></svg>
                  </span>
                  <h2 class="relative font-display text-xl font-semibold text-ink">{{ 'messages.pickTitle' | translate }}</h2>
                  <p class="relative max-w-sm text-sm text-ink-soft">{{ 'messages.pickBody' | translate }}</p>
                </div>
              } @else if (threadError(); as err) {
                <a
                  routerLink="."
                  [queryParams]="{ booking: null }"
                  queryParamsHandling="merge"
                  [replaceUrl]="true"
                  class="btn btn-ghost btn-sm mb-3 lg:hidden"
                >
                  <svg lucideIcon="arrow-left" [size]="16"></svg>
                  {{ 'messages.back' | translate }}
                </a>
                @if (err.status === 404 || err.status === 403) {
                  <ev-empty-state icon="inbox" [heading]="'messages.notFoundTitle' | translate" [body]="'messages.notFoundBody' | translate">
                    <a routerLink="." [queryParams]="{ booking: null }" queryParamsHandling="merge" [replaceUrl]="true" class="btn btn-secondary mt-2">
                      {{ 'messages.back' | translate }}
                    </a>
                  </ev-empty-state>
                } @else {
                  <ev-error-state [error]="err" (retry)="extra.reload()" />
                }
              } @else {
                <div class="flex flex-col gap-4" role="status" [attr.aria-label]="'messages.loadingThread' | translate">
                  <div class="skeleton h-24"></div>
                  <div class="skeleton h-72"></div>
                </div>
              }
            }
          </section>
        </div>
      }
    } @else {
      <div class="mt-6 grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]" role="status" [attr.aria-label]="'messages.loading' | translate">
        <div class="flex flex-col gap-2">
          <div class="skeleton h-28"></div>
          <div class="skeleton h-20"></div>
          <div class="skeleton h-20"></div>
        </div>
        <div class="skeleton hidden h-96 lg:block"></div>
      </div>
    }
  `,
})
export class MessagesPage {
  private readonly api = inject(BookingApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** From the route's data. */
  readonly viewer = input<Party>('CUSTOMER');
  /** The open conversation (`?booking=41`). */
  readonly bookingParam = input<string | undefined>(undefined, { alias: 'booking' });

  protected readonly query = signal('');
  protected readonly selectedId = computed(() => parseWholeParam(this.bookingParam(), 1, Number.MAX_SAFE_INTEGER) ?? null);

  protected readonly inbox = rxResource({
    stream: () => this.api.list({ size: INBOX_SIZE }),
  });

  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.inbox.error();
    return err ? toApiError(err) : null;
  });

  protected readonly conversations = computed(() => (this.inbox.hasValue() ? sortConversations(this.inbox.value().items) : []));
  protected readonly filtered = computed(() => {
    const query = this.query();
    const viewer = this.viewer();
    return this.conversations().filter((b) => matchesSearch(b, viewer, query));
  });
  protected readonly totalUnread = computed(() => this.conversations().reduce((sum, b) => sum + this.unreadOf(b), 0));

  /** The open booking when it is in the inbox list. */
  private readonly listed = computed(() => {
    const id = this.selectedId();
    return id === null ? null : (this.conversations().find((b) => b.id === id) ?? null);
  });

  /** A booking from the address that isn't among the latest bookings: loaded on its own. */
  protected readonly extra = rxResource({
    params: () => {
      const id = this.selectedId();
      return id === null || !this.inbox.hasValue() || this.listed() ? undefined : id;
    },
    stream: ({ params }) => this.api.get(params).pipe(map((detail) => detail.booking)),
  });

  protected readonly threadError = computed<ApiError | null>(() => {
    const err = this.extra.error();
    return err ? toApiError(err) : null;
  });

  private readonly thread = computed<Booking | null>(
    () => this.listed() ?? (this.selectedId() !== null && this.extra.hasValue() ? this.extra.value() : null),
  );
  /** As a list so the thread is created afresh per booking (a draft never carries over). */
  protected readonly threadList = computed(() => {
    const b = this.thread();
    return b && b.id === this.selectedId() ? [b] : [];
  });

  private pendingFocus: PendingFocus | null = null;

  constructor() {
    // Opening a conversation marks its messages read on the server; reload the list afterwards
    // so its unread badge (and the total) come from the server again.
    const delay = inject(INBOX_REFRESH_DELAY_MS);
    const openedUnread = computed(() => {
      const b = this.listed();
      return b && b.unreadMessages > 0 ? b.id : null;
    });
    toObservable(openedUnread)
      .pipe(
        switchMap((id) => (id === null ? EMPTY : timer(delay))),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.inbox.reload());

    // Move focus once the pane the user asked for is on screen.
    afterRenderEffect(() => {
      const id = this.selectedId();
      const thread = this.threadList()[0];
      const want = this.pendingFocus;
      if (!want) {
        return;
      }
      if (want.kind === 'thread' && thread && thread.id === id) {
        this.pendingFocus = null;
        this.focus('#ev-thread-title');
      } else if (want.kind === 'item' && id === null) {
        this.pendingFocus = null;
        this.focus(`[data-conversation="${want.id}"]`);
      }
    });
  }

  protected nameOf(b: Booking): string {
    return otherPartyName(b, this.viewer());
  }

  /** The open conversation shows no badge: the thread has just marked it read. */
  protected unreadOf(b: Booking): number {
    return b.id === this.selectedId() ? 0 : b.unreadMessages;
  }

  protected canSend(b: Booking): boolean {
    return b.actions.includes('MESSAGE');
  }

  protected linkTo(b: Booking): string {
    return bookingLink(this.viewer(), b.id);
  }

  protected initials(name: string): string {
    return initialsOf(name);
  }

  protected tone(id: number): string {
    return avatarTone(id);
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected clearSearch(): void {
    this.query.set('');
    this.focus('#ev-conversation-search');
  }

  /** On one-pane screens the list hides once a conversation opens: focus the thread's heading. */
  protected onOpen(): void {
    if (this.isNarrow()) {
      this.pendingFocus = { kind: 'thread' };
    }
  }

  /** Back to the list: focus the conversation the user came from. */
  protected onBack(id: number): void {
    this.pendingFocus = { kind: 'item', id };
  }

  private isNarrow(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023.98px)').matches;
  }

  private focus(selector: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
  }
}
