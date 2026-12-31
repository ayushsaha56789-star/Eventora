import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BusyDay } from '../../core/api/api.models';
import { VendorApi } from '../../core/api/eventora-api';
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
} from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';
import { EvDatePipe, EvTimePipe } from '../pipes/date-time.pipes';

/** How far ahead the calendar goes: events can be planned up to three years ahead. */
const MONTHS_AHEAD = 36;
/** 1 Jan 2024 was a Monday; used to name the weekday columns. */
const A_MONDAY = '2024-01-01';

type DayState = 'past' | 'blocked' | 'booked' | 'free';

/**
 * A vendor's busy days for one month at a time: days the vendor has blocked, and the times of
 * confirmed bookings. It never claims a day is free for certain — only that nothing is booked
 * yet — because the vendor still has to accept every request.
 */
@Component({
  selector: 'ev-availability-calendar',
  imports: [LucideDynamicIcon, TranslatePipe, EvDatePipe, EvTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center justify-between gap-3">
      <button
        type="button"
        class="btn btn-icon btn-ghost"
        [disabled]="!canGoBack()"
        [attr.aria-label]="'calendar.previous' | translate"
        (click)="month.set(previousMonth())"
      >
        <svg lucideIcon="chevron-left" [size]="20"></svg>
      </button>
      <h3 class="font-display text-lg font-medium text-ink" aria-live="polite">{{ monthLabel() }}</h3>
      <button
        type="button"
        class="btn btn-icon btn-ghost"
        [disabled]="!canGoForward()"
        [attr.aria-label]="'calendar.next' | translate"
        (click)="month.set(nextMonth())"
      >
        <svg lucideIcon="chevron-right" [size]="20"></svg>
      </button>
    </div>

    @if (availability.error()) {
      <div role="alert" class="mt-3 flex flex-wrap items-center gap-3 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
        <svg lucideIcon="circle-exclamation-point" [size]="16"></svg>
        <span class="flex-1">{{ 'calendar.loadFailed' | translate }}</span>
        <button type="button" class="btn btn-secondary btn-sm" (click)="availability.reload()">
          {{ 'common.retry' | translate }}
        </button>
      </div>
    }

    <table class="mt-3 w-full table-fixed border-separate border-spacing-1 text-center" [attr.aria-busy]="availability.isLoading()">
      <caption class="sr-only">{{ 'calendar.caption' | translate: { month: monthLabel() } }}</caption>
      <thead>
        <tr>
          @for (w of weekdays(); track w.date) {
            <th scope="col" class="pb-1 text-xs font-medium text-ink-mute">
              <abbr [attr.title]="w.long" class="no-underline">{{ w.short }}</abbr>
            </th>
          }
        </tr>
      </thead>
      <tbody [class]="availability.isLoading() ? 'opacity-50' : ''">
        @for (week of weeks(); track week[0].date) {
          <tr>
            @for (cell of week; track cell.date) {
              @if (cell.inMonth) {
                @let state = stateOf(cell.date);
                <td
                  class="h-11 rounded-control text-sm font-medium tabular-nums"
                  [class]="cellClass(state, cell.date === selectedDate())"
                  [attr.aria-current]="cell.date === selectedDate() ? 'date' : null"
                >
                  <span aria-hidden="true">{{ cell.day }}</span>
                  <span class="sr-only">{{ cell.date | evDate: 'long' }}, {{ 'calendar.state.' + state | translate }}</span>
                  @if (state === 'booked') {
                    <span class="mx-auto mt-0.5 block size-1.5 rounded-full bg-warning" aria-hidden="true"></span>
                  }
                </td>
              } @else {
                <td aria-hidden="true"></td>
              }
            }
          </tr>
        }
      </tbody>
    </table>

    <ul class="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-soft" [attr.aria-label]="'calendar.legend' | translate">
      <li class="flex items-center gap-1.5"><span class="size-3 rounded bg-surface ring-1 ring-line"></span>{{ 'calendar.state.free' | translate }}</li>
      <li class="flex items-center gap-1.5"><span class="size-3 rounded bg-warning-soft ring-1 ring-warning/40"></span>{{ 'calendar.state.booked' | translate }}</li>
      <li class="flex items-center gap-1.5"><span class="size-3 rounded bg-danger-soft ring-1 ring-danger/40"></span>{{ 'calendar.state.blocked' | translate }}</li>
      @if (selectedDate()) {
        <li class="flex items-center gap-1.5"><span class="size-3 rounded ring-2 ring-brand-600"></span>{{ 'calendar.yourDate' | translate }}</li>
      }
    </ul>

    @if (availability.hasValue()) {
      @if (busyDays().length > 0) {
        <h4 class="mt-5 text-sm font-medium text-ink">{{ 'calendar.busyTitle' | translate }}</h4>
        <ul class="mt-2 flex flex-col gap-2 text-sm">
          @for (day of busyDays(); track day.date) {
            <li class="flex flex-wrap items-baseline gap-x-2 rounded-control bg-raised px-3 py-2">
              <span class="font-medium text-ink">{{ day.date | evDate: 'short' }}</span>
              @if (day.blocked) {
                <span class="text-danger">{{ 'calendar.blockedDay' | translate }}</span>
              } @else {
                <span class="text-warning">{{ 'calendar.booked' | translate }}</span>
                <span class="flex flex-wrap gap-x-3 text-ink-soft">
                  @for (slot of day.booked; track $index) {
                    <span>
                      @if (slot.allDay || !slot.startTime) {
                        {{ 'calendar.allDay' | translate }}
                      } @else {
                        {{ slot.startTime | evTime }} –
                        {{ slot.endTime ? (slot.endTime | evTime) : ('calendar.midnight' | translate) }}
                      }
                    </span>
                  }
                </span>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="mt-5 text-sm text-ink-soft">{{ 'calendar.noneBusy' | translate }}</p>
      }
    }
    <p class="mt-3 flex items-start gap-2 text-xs text-ink-mute">
      <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
      {{ 'calendar.note' | translate }}
    </p>
  `,
})
export class AvailabilityCalendar {
  private readonly vendors = inject(VendorApi);
  private readonly language = inject(LanguageService);

  readonly slug = input.required<string>();
  /** `YYYY-MM` to open at; defaults to this month (or the selected date's month). */
  readonly initialMonth = input<string | null>(null);
  /** A date to ring, such as the event's date. */
  readonly selectedDate = input<string | null>(null);

  private readonly today = indiaToday();
  private readonly firstMonth = monthOf(this.today);
  private readonly lastMonth = addMonths(this.firstMonth, MONTHS_AHEAD);

  protected readonly month = linkedSignal(() => {
    const start = this.initialMonth() ?? (this.selectedDate() ? monthOf(this.selectedDate()!) : this.firstMonth);
    return start < this.firstMonth ? this.firstMonth : start > this.lastMonth ? this.lastMonth : start;
  });

  protected readonly availability = rxResource({
    params: () => ({ slug: this.slug(), month: this.month() }),
    stream: ({ params }) =>
      this.vendors.availability(params.slug, firstDayOf(params.month), lastDayOf(params.month)),
  });

  private readonly busy = computed(() => {
    const map = new Map<string, BusyDay>();
    if (this.availability.hasValue()) {
      for (const day of this.availability.value().days) {
        map.set(day.date, day);
      }
    }
    return map;
  });

  protected readonly busyDays = computed(() =>
    [...this.busy().values()]
      .filter((d) => monthOf(d.date) === this.month() && d.date >= this.today)
      .sort((a, b) => a.date.localeCompare(b.date)),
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
  protected readonly previousMonth = computed(() => addMonths(this.month(), -1));
  protected readonly nextMonth = computed(() => addMonths(this.month(), 1));

  protected stateOf(date: string): DayState {
    if (date < this.today) {
      return 'past';
    }
    const day = this.busy().get(date);
    if (day?.blocked) {
      return 'blocked';
    }
    return day && day.booked.length > 0 ? 'booked' : 'free';
  }

  protected cellClass(state: DayState, selected: boolean): string {
    const base =
      state === 'past'
        ? 'text-ink-mute'
        : state === 'blocked'
          ? 'bg-danger-soft text-danger ring-1 ring-danger/40'
          : state === 'booked'
            ? 'bg-warning-soft text-warning ring-1 ring-warning/40'
            : 'bg-surface text-ink ring-1 ring-line';
    return selected ? `${base} ring-2! ring-brand-600!` : base;
  }
}
