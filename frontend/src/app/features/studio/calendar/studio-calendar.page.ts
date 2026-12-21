import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, catchError, map, of, switchMap, tap, throwError } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../../core/api/api-error';
import { BookingApi, VendorApi } from '../../../core/api/eventora-api';
import { StudioApi } from '../../../core/api/studio-api';
import { MyBusyDay } from '../../../core/api/studio.models';
import {
  addDays,
  addMonths,
  firstDayOf,
  formatDate,
  formatMonth,
  indiaToday,
  lastDayOf,
  monthGrid,
  monthOf,
} from '../../../core/format/dates';
import { LanguageService } from '../../../core/i18n/language.service';
import { EvDatePipe, EvTimePipe } from '../../../shared/pipes/date-time.pipes';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { PendingFeature } from '../../../shared/ui/pending-feature';
import { ErrorState } from '../../../shared/ui/status-blocks';
import { DashboardHeading } from '../../dashboard/dashboard-heading';
import { CalendarDayPanel } from './calendar-day-panel';
import {
  CALENDAR_MONTHS_AHEAD,
  DayState,
  clampDate,
  dayStateOf,
  moveDate,
  upcomingInMonth,
  withDay,
  withoutBlock,
} from './calendar-days';

/** How many confirmed bookings the "upcoming" list asks for (the API's page size cap). */
export const UPCOMING_SIZE = 50;
/** 1 Jan 2024 was a Monday; used to name the weekday columns. */
const A_MONDAY = '2024-01-01';

/** One month of the vendor's calendar. `live` is false for the read-only public fallback. */
interface MonthDays {
  month: string;
  live: boolean;
  days: MyBusyDay[];
}

/**
 * The vendor's own calendar: a month at a time, Monday first, with confirmed bookings and the
 * days the vendor has blocked (each with a private note). Picking a day opens a panel to block
 * or unblock it. Until the server has the vendor calendar endpoints, it shows the public busy
 * days read-only and says that blocking arrives with the next server update.
 */
@Component({
  selector: 'ev-studio-calendar-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvTimePipe,
    DemoBadge,
    PendingFeature,
    ErrorState,
    DashboardHeading,
    CalendarDayPanel,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* Blocked days are hatched as well as tinted and marked with a lock, so colour is never the only cue. */
    .ev-hatch {
      background-image: repeating-linear-gradient(
        135deg,
        color-mix(in oklab, var(--color-danger) 16%, transparent) 0 5px,
        transparent 5px 11px
      );
    }
  `,
  template: `
    <ev-dashboard-heading [title]="'studioCalendar.title' | translate" [lead]="'studioCalendar.lead' | translate">
      <button type="button" class="btn btn-secondary self-start sm:self-auto" (click)="goToday()">
        <svg lucideIcon="calendar-heart" [size]="18"></svg>
        {{ 'studioCalendar.today' | translate }}
      </button>
    </ev-dashboard-heading>

    @if (live() === false) {
      <div class="mt-6">
        <ev-pending-feature icon="calendar-days" [heading]="'studioCalendar.pending.heading' | translate">
          <p class="max-w-md text-sm font-semibold text-ink">{{ 'studioCalendar.pending.readOnly' | translate }}</p>
        </ev-pending-feature>
      </div>
    }

    <div class="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section class="card relative overflow-hidden p-3 sm:p-6" aria-labelledby="ev-cal-month">
        <div
          class="pointer-events-none absolute -top-24 -right-20 size-56 rounded-full bg-linear-to-br from-brand-200/50 to-accent-200/40 blur-3xl"
          aria-hidden="true"
        ></div>

        <div class="relative flex flex-wrap items-center justify-between gap-3 px-1 sm:px-0">
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="btn btn-icon btn-ghost"
              [disabled]="!canGoBack()"
              [attr.aria-label]="'studioCalendar.previous' | translate"
              (click)="showMonth(addMonths(month(), -1))"
            >
              <svg lucideIcon="chevron-left" [size]="20"></svg>
            </button>
            <h2 id="ev-cal-month" class="min-w-40 text-center font-display text-xl font-semibold text-ink sm:text-2xl" aria-live="polite">
              {{ monthLabel() }}
            </h2>
            <button
              type="button"
              class="btn btn-icon btn-ghost"
              [disabled]="!canGoForward()"
              [attr.aria-label]="'studioCalendar.next' | translate"
              (click)="showMonth(addMonths(month(), 1))"
            >
              <svg lucideIcon="chevron-right" [size]="20"></svg>
            </button>
          </div>
          @if (ready()) {
            <p class="flex flex-wrap gap-2 text-xs font-bold" aria-live="polite">
              <span class="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-success">
                <svg lucideIcon="calendar-check" [size]="13"></svg>
                {{ 'studioCalendar.summary.booked' | translate: { count: bookedCount() } }}
              </span>
              <span class="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3 py-1 text-danger">
                <svg lucideIcon="lock" [size]="13"></svg>
                {{ 'studioCalendar.summary.blocked' | translate: { count: blockedCount() } }}
              </span>
            </p>
          }
        </div>

        @if (loadError(); as err) {
          <div class="relative mt-5"><ev-error-state [error]="err" (retry)="calendar.reload()" /></div>
        } @else {
          <table
            role="grid"
            class="relative mt-4 w-full table-fixed border-separate border-spacing-1 sm:border-spacing-1.5"
            aria-labelledby="ev-cal-month"
            aria-describedby="ev-cal-hint"
            [attr.aria-busy]="!ready()"
          >
            <thead>
              <tr>
                @for (w of weekdays(); track w.date) {
                  <th scope="col" class="pb-1 text-xs font-bold tracking-wide text-ink-mute uppercase">
                    <abbr [attr.title]="w.long" class="no-underline">{{ w.short }}</abbr>
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (week of weeks(); track week[0].date) {
                <tr>
                  @for (cell of week; track cell.date) {
                    @if (cell.inMonth) {
                      @let state = stateOf(cell.date);
                      @let day = dayOf(cell.date);
                      @let isSelected = cell.date === selected();
                      @let slotCount = day?.booked.length ?? 0;
                      <td role="gridcell" class="p-0 align-top" [attr.aria-selected]="isSelected">
                        <button
                          type="button"
                          [attr.data-date]="cell.date"
                          [attr.tabindex]="cell.date === focusedDate() ? 0 : -1"
                          [attr.aria-current]="cell.date === today ? 'date' : null"
                          [class]="cellClass(state, cell.date)"
                          (click)="select(cell.date, true)"
                          (keydown)="onKey($event, cell.date)"
                        >
                          <span class="flex w-full items-center justify-center gap-1 sm:justify-between" aria-hidden="true">
                            <span class="text-sm font-bold sm:text-base" [class]="dayNumberTone(state, isSelected)">{{ cell.day }}</span>
                            @if (cell.date === today) {
                              <span class="hidden rounded-full px-1.5 text-[10px] font-extrabold tracking-wide uppercase sm:inline" [class]="isSelected ? 'bg-surface/25 text-white' : 'bg-brand-100 text-brand-800'">
                                {{ 'studioCalendar.cell.todayShort' | translate }}
                              </span>
                            }
                          </span>
                          <span class="flex w-full min-w-0 flex-col items-center gap-0.5 sm:items-start" aria-hidden="true">
                            @if (state === 'blocked') {
                              <span class="inline-flex min-w-0 items-center gap-1 text-[11px] font-bold" [class]="isSelected ? 'text-white' : 'text-danger'">
                                <svg lucideIcon="lock" [size]="12" class="shrink-0"></svg>
                                <span class="hidden truncate sm:inline">{{ 'studioCalendar.cell.blockedShort' | translate }}</span>
                              </span>
                              @if (day?.note) {
                                <span class="hidden w-full truncate text-left text-[11px] xl:block" [class]="isSelected ? 'text-white/90' : 'text-ink-soft'">{{ day?.note }}</span>
                              }
                            }
                            @if (slotCount > 0) {
                              <span class="inline-flex min-w-0 items-center gap-1 text-[11px] font-bold" [class]="isSelected ? 'text-white' : state === 'past' ? 'text-ink-mute' : 'text-success'">
                                <svg lucideIcon="calendar-check" [size]="12" class="shrink-0"></svg>
                                <span class="hidden truncate sm:inline">{{ 'studioCalendar.cell.bookedShort' | translate: { count: slotCount } }}</span>
                              </span>
                            }
                          </span>
                          <span class="sr-only">{{ cell.date | evDate: 'long' }}@if (state) {, {{ 'studioCalendar.cell.' + state | translate }}}@if (slotCount > 0) {, {{ 'studioCalendar.cell.slots' | translate: { count: slotCount } }}}@if (day?.note) {, {{ 'studioCalendar.cell.note' | translate }}}@if (cell.date === today) {, {{ 'studioCalendar.cell.today' | translate }}}</span>
                        </button>
                      </td>
                    } @else {
                      <td></td>
                    }
                  }
                </tr>
              }
            </tbody>
          </table>

          <ul class="relative mt-4 flex flex-wrap gap-x-4 gap-y-2 px-1 text-xs font-semibold text-ink-soft" [attr.aria-label]="'studioCalendar.legend.title' | translate">
            <li class="flex items-center gap-1.5">
              <span class="size-5 rounded-md bg-surface ring-1 ring-line" aria-hidden="true"></span>
              {{ 'studioCalendar.legend.free' | translate }}
            </li>
            <li class="flex items-center gap-1.5">
              <span class="grid size-5 place-items-center rounded-md bg-success-soft text-success ring-1 ring-success/40" aria-hidden="true">
                <svg lucideIcon="calendar-check" [size]="12"></svg>
              </span>
              {{ 'studioCalendar.legend.booked' | translate }}
            </li>
            <li class="flex items-center gap-1.5">
              <span class="ev-hatch grid size-5 place-items-center rounded-md bg-danger-soft text-danger ring-1 ring-danger/40" aria-hidden="true">
                <svg lucideIcon="lock" [size]="12"></svg>
              </span>
              {{ 'studioCalendar.legend.blocked' | translate }}
            </li>
            <li class="flex items-center gap-1.5">
              <span class="size-5 rounded-md bg-cream ring-1 ring-line/60" aria-hidden="true"></span>
              {{ 'studioCalendar.legend.past' | translate }}
            </li>
            <li class="flex items-center gap-1.5">
              <span class="size-5 rounded-md bg-surface ring-2 ring-brand-500" aria-hidden="true"></span>
              {{ 'studioCalendar.legend.today' | translate }}
            </li>
          </ul>
          <p id="ev-cal-hint" class="relative mt-3 hidden items-start gap-2 px-1 text-xs text-ink-mute sm:flex">
            <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
            {{ 'studioCalendar.gridHint' | translate }}
          </p>
        }
      </section>

      <aside id="ev-calendar-panel" class="scroll-mt-24 lg:sticky lg:top-24" [attr.aria-label]="'studioCalendar.panel.region' | translate">
        @for (date of selectedList(); track date) {
          @if (ready()) {
            <ev-calendar-day-panel
              [date]="date"
              [state]="stateOf(date) ?? 'free'"
              [day]="dayOf(date) ?? null"
              [bookings]="bookingsOn(date)"
              [editable]="live() === true"
              (saved)="onSaved($event)"
              (unblocked)="onUnblocked($event)"
            />
          } @else {
            <div class="card flex flex-col gap-3 p-5" role="status" [attr.aria-label]="'studioCalendar.loading' | translate">
              <div class="skeleton h-6 w-2/3"></div>
              <div class="skeleton h-20"></div>
            </div>
          }
        } @empty {
          <div class="card relative overflow-hidden p-6 text-center">
            <div class="pointer-events-none absolute inset-0 bg-linear-to-br from-lavender via-blush/50 to-peach/50 opacity-80" aria-hidden="true"></div>
            <div class="relative flex flex-col items-center gap-3">
              <span class="grid size-14 place-items-center rounded-2xl bg-surface text-brand-700 shadow-pop-sm motion-safe:animate-float" aria-hidden="true">
                <svg lucideIcon="calendar-plus" [size]="26"></svg>
              </span>
              <h2 class="font-display text-lg font-semibold text-ink">{{ 'studioCalendar.panel.promptTitle' | translate }}</h2>
              <p class="text-sm text-ink-soft">
                {{ (live() === false ? 'studioCalendar.panel.promptReadOnly' : 'studioCalendar.panel.prompt') | translate }}
              </p>
              <p class="flex items-start gap-2 rounded-2xl bg-surface/80 px-3 py-2 text-left text-xs text-ink-soft">
                <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0 text-brand-700"></svg>
                {{ 'studioCalendar.panel.explain' | translate }}
              </p>
            </div>
          </div>
        }
      </aside>
    </div>

    <section class="mt-10" aria-labelledby="ev-upcoming-title">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="eyebrow">
            <svg lucideIcon="sparkles" [size]="14"></svg>
            {{ monthLabel() }}
          </p>
          <h2 id="ev-upcoming-title" class="mt-1 font-display text-2xl font-semibold text-ink">
            {{ 'studioCalendar.upcoming.title' | translate }}
          </h2>
        </div>
        <a routerLink="/vendor/bookings" [queryParams]="{ status: 'CONFIRMED' }" class="btn btn-ghost btn-sm">
          {{ 'studioCalendar.upcoming.seeAll' | translate }}
          <svg lucideIcon="arrow-right" [size]="16"></svg>
        </a>
      </div>

      @if (confirmedError(); as err) {
        <div role="alert" class="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <svg lucideIcon="circle-exclamation-point" [size]="16"></svg>
          <span class="flex-1">{{ 'studioCalendar.upcoming.loadFailed' | translate }}</span>
          <button type="button" class="btn btn-secondary btn-sm" (click)="confirmed.reload()">
            {{ 'common.retry' | translate }}
          </button>
        </div>
      } @else if (confirmed.hasValue()) {
        @if (upcoming().length === 0) {
          <p class="mt-4 flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-line px-5 py-8 text-center text-sm text-ink-soft">
            <svg lucideIcon="calendar-heart" [size]="24" class="text-brand-700"></svg>
            {{ 'studioCalendar.upcoming.empty' | translate: { month: monthLabel() } }}
          </p>
        } @else {
          <ul class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" [attr.aria-label]="'studioCalendar.upcoming.listLabel' | translate: { month: monthLabel() }">
            @for (b of upcoming(); track b.id) {
              <li>
                <a [routerLink]="['/vendor/bookings', b.id]" class="card card-hover flex h-full items-center gap-4 p-4">
                  <span
                    class="flex w-14 shrink-0 flex-col items-center rounded-2xl bg-linear-to-br from-brand-600 to-accent-600 py-2 text-white shadow-pop-sm"
                    aria-hidden="true"
                  >
                    <span class="text-[11px] font-bold tracking-wide uppercase opacity-90">{{ b.date | evDate: 'weekday' }}</span>
                    <span class="font-display text-2xl leading-none font-semibold">{{ dayNumber(b.date) }}</span>
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-bold text-ink">{{ b.customer.name }}</span>
                    <span class="block truncate text-sm text-ink-soft">{{ b.event.title }}</span>
                    <span class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-mute">
                      <span class="sr-only">{{ b.date | evDate: 'long' }},</span>
                      <span class="inline-flex items-center gap-1">
                        <svg lucideIcon="clock" [size]="12"></svg>
                        @if (b.allDay || !b.startTime) {
                          {{ 'studioCalendar.allDay' | translate }}
                        } @else {
                          {{ b.startTime | evTime }} –
                          {{ b.endTime ? (b.endTime | evTime) : ('studioCalendar.midnight' | translate) }}
                        }
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{{ b.bookingRef }}</span>
                    </span>
                  </span>
                  @if (b.demo) {
                    <ev-demo-badge />
                  }
                </a>
              </li>
            }
          </ul>
        }
        @if (confirmed.value().totalItems > confirmed.value().items.length) {
          <p class="mt-3 flex items-start gap-2 text-xs text-ink-mute">
            <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
            {{ 'studioCalendar.upcoming.more' | translate: { count: confirmed.value().items.length } }}
          </p>
        }
      } @else {
        <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" [attr.aria-label]="'studioCalendar.upcoming.loading' | translate">
          <div class="skeleton h-24"></div>
          <div class="skeleton h-24"></div>
        </div>
      }
    </section>
  `,
})
export class StudioCalendarPage {
  private readonly studio = inject(StudioApi);
  private readonly vendors = inject(VendorApi);
  private readonly bookingApi = inject(BookingApi);
  private readonly language = inject(LanguageService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly today = indiaToday();
  private readonly firstMonth = monthOf(this.today);
  private readonly lastMonth = addMonths(this.firstMonth, CALENDAR_MONTHS_AHEAD);
  protected readonly addMonths = addMonths;

  protected readonly month = signal(this.firstMonth);
  /** The picked day; cleared when the month changes. */
  protected readonly selected = linkedSignal<string, string | null>({
    source: this.month,
    computation: (month, previous) => (previous?.value && monthOf(previous.value) === month ? previous.value : null),
  });
  /** The one day button in the tab order (roving tabindex). */
  protected readonly focusedDate = linkedSignal<string, string>({
    source: this.month,
    computation: (month, previous) => {
      if (previous && monthOf(previous.value) === month) {
        return previous.value;
      }
      return month === this.firstMonth ? this.today : firstDayOf(month);
    },
  });

  /** null until the first answer; false once the server says the vendor calendar isn't live yet. */
  protected readonly live = signal<boolean | null>(null);
  private slug: string | null = null;

  protected readonly calendar = rxResource({
    params: () => this.month(),
    stream: ({ params }) => this.load(params),
  });

  protected readonly confirmed = rxResource({
    stream: () => this.bookingApi.list({ status: 'CONFIRMED', size: UPCOMING_SIZE }),
  });

  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.calendar.error();
    return err ? toApiError(err) : null;
  });
  protected readonly confirmedError = computed(() => this.confirmed.error() ?? null);

  /** True when the days shown belong to the month on screen. */
  protected readonly ready = computed(() => this.calendar.hasValue() && this.calendar.value().month === this.month());

  private readonly days = computed(() => {
    const byDate = new Map<string, MyBusyDay>();
    if (this.ready()) {
      for (const day of this.calendar.value()!.days) {
        byDate.set(day.date, day);
      }
    }
    return byDate;
  });

  protected readonly bookedCount = computed(
    () => [...this.days().values()].filter((d) => d.date >= this.today && d.booked.length > 0).length,
  );
  protected readonly blockedCount = computed(
    () => [...this.days().values()].filter((d) => d.date >= this.today && d.blocked).length,
  );

  protected readonly weeks = computed(() => monthGrid(this.month()));
  protected readonly monthLabel = computed(() => formatMonth(this.month(), this.language.current()));
  protected readonly weekdays = computed(() => {
    const lang = this.language.current();
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(A_MONDAY, i);
      return {
        date,
        short: formatDate(date, lang, 'weekday'),
        long: new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', timeZone: 'UTC' }).format(
          new Date(`${date}T00:00:00Z`),
        ),
      };
    });
  });

  protected readonly canGoBack = computed(() => this.month() > this.firstMonth);
  protected readonly canGoForward = computed(() => this.month() < this.lastMonth);
  protected readonly selectedList = computed(() => {
    const date = this.selected();
    return date ? [date] : [];
  });

  private readonly confirmedBookings = computed(() =>
    this.confirmed.hasValue() ? this.confirmed.value().items.filter((b) => b.status === 'CONFIRMED') : [],
  );
  protected readonly upcoming = computed(() => upcomingInMonth(this.confirmedBookings(), this.month(), this.today));

  protected stateOf(date: string): DayState | null {
    return this.ready() ? dayStateOf(date, this.today, this.days().get(date)) : null;
  }

  protected dayOf(date: string): MyBusyDay | undefined {
    return this.days().get(date);
  }

  protected bookingsOn(date: string) {
    return this.confirmedBookings().filter((b) => b.date === date);
  }

  protected dayNumber(date: string): number {
    return Number(date.slice(8, 10));
  }

  protected cellClass(state: DayState | null, date: string): string {
    const base =
      'group relative flex h-12 w-full flex-col items-center justify-between gap-0.5 rounded-xl p-1 text-ink transition duration-200 sm:h-20 sm:items-start sm:rounded-2xl sm:p-2';
    if (date === this.selected()) {
      return `${base} bg-linear-to-br from-brand-600 to-accent-600 shadow-pop-sm motion-safe:scale-[1.03]`;
    }
    const lift = 'cursor-pointer motion-safe:hover:-translate-y-0.5 hover:shadow-card';
    let tone: string;
    switch (state) {
      case null:
        tone = 'bg-cream/70 ring-1 ring-line/60';
        break;
      case 'past':
        tone = 'bg-cream/60';
        break;
      case 'blocked':
        tone = `ev-hatch bg-danger-soft ring-1 ring-danger/40 ${lift}`;
        break;
      case 'booked':
        tone = `bg-success-soft ring-1 ring-success/40 ${lift}`;
        break;
      default:
        tone = `bg-surface ring-1 ring-line hover:bg-brand-50 hover:ring-brand-300 ${lift}`;
    }
    return date === this.today ? `${base} ${tone} ring-2! ring-brand-500!` : `${base} ${tone}`;
  }

  protected dayNumberTone(state: DayState | null, selected: boolean): string {
    if (selected) {
      return 'text-white';
    }
    return state === 'past' ? 'text-ink-mute' : 'text-ink';
  }

  protected showMonth(month: string): void {
    if (month < this.firstMonth || month > this.lastMonth) {
      return;
    }
    this.month.set(month);
  }

  protected goToday(): void {
    this.month.set(this.firstMonth);
    this.focusedDate.set(this.today);
    this.selected.set(this.today);
    this.focusCellAfterRender(this.today);
  }

  protected select(date: string, reveal = false): void {
    this.focusedDate.set(date);
    this.selected.set(date);
    if (reveal) {
      this.revealPanel();
    }
  }

  protected onKey(event: KeyboardEvent, date: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.select(date);
      return;
    }
    const next = moveDate(date, event.key);
    if (!next) {
      return;
    }
    event.preventDefault();
    const target = clampDate(next, this.firstMonth, this.lastMonth);
    if (monthOf(target) !== this.month()) {
      this.month.set(monthOf(target));
    }
    this.focusedDate.set(target);
    this.focusCellAfterRender(target);
  }

  protected onSaved(day: MyBusyDay): void {
    this.calendar.value.update((v) => (v && v.month === monthOf(day.date) ? { ...v, days: withDay(v.days, day) } : v));
  }

  protected onUnblocked(date: string): void {
    this.calendar.value.update((v) => (v && v.month === monthOf(date) ? { ...v, days: withoutBlock(v.days, date) } : v));
  }

  /**
   * The month from the vendor calendar endpoint; while that isn't live, the public busy days
   * (no notes) from the vendor's public calendar, read-only.
   */
  private load(month: string): Observable<MonthDays> {
    const from = firstDayOf(month);
    const to = lastDayOf(month);
    if (untracked(this.live) === false) {
      return this.publicDays(month, from, to);
    }
    return this.studio.availability(from, to).pipe(
      map((a): MonthDays => ({ month, live: true, days: a.days })),
      tap(() => this.live.set(true)),
      catchError((err: unknown) => {
        if (isEndpointPending(err)) {
          this.live.set(false);
          return this.publicDays(month, from, to);
        }
        return throwError(() => err);
      }),
    );
  }

  private publicDays(month: string, from: string, to: string): Observable<MonthDays> {
    const slug$ = this.slug
      ? of(this.slug)
      : this.vendors.myDashboard().pipe(
          map((d) => d.slug),
          tap((slug) => (this.slug = slug)),
        );
    return slug$.pipe(
      switchMap((slug) => this.vendors.availability(slug, from, to)),
      map((a): MonthDays => ({ month, live: false, days: a.days.map((d) => ({ ...d, note: null })) })),
    );
  }

  private focusCellAfterRender(date: string): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`button[data-date="${date}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  /** On narrow screens the panel sits under the grid: bring it into view after a tap. */
  private revealPanel(): void {
    afterNextRender(
      () => {
        if (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 1023.98px)').matches) {
          return;
        }
        const panel = this.host.nativeElement.querySelector<HTMLElement>('#ev-calendar-panel');
        if (panel && typeof panel.scrollIntoView === 'function') {
          const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          panel.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
        }
      },
      { injector: this.injector },
    );
  }
}
