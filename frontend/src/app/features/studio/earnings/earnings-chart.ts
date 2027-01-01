import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VendorStatsMonth, VendorStatsTotals } from '../../../core/api/studio.models';
import { formatMonth, localeOf } from '../../../core/format/dates';
import { formatMoney } from '../../../core/format/money';
import { LanguageService } from '../../../core/i18n/language.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { BarGeometry, barOf, chartScale, positionOf } from './chart-scale';

interface MonthBars {
  month: string;
  /** "Dec" */
  short: string;
  /** "December 2026" */
  long: string;
  bookedValue: number;
  received: number;
  booked: BarGeometry;
  receivedBar: BarGeometry;
}

/**
 * Booked value and money received, month by month, as pairs of CSS bars. The two series differ in
 * more than colour: booked value is a solid bar, received is striped, and the legend shows the same
 * fills. Each month is a stop in one keyboard group (arrow keys, Home, End) that reads both
 * amounts aloud; hovering or focusing it shows them in the legend. The same numbers are in a
 * table, always there for screen readers and shown on request.
 */
@Component({
  selector: 'ev-earnings-chart',
  imports: [LucideDynamicIcon, TranslatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styles: `
    .bar-booked {
      background-color: var(--color-brand-600);
    }
    .bar-received {
      background-color: var(--color-brand-300);
      background-image: repeating-linear-gradient(
        45deg,
        color-mix(in oklab, var(--color-surface) 62%, transparent) 0 2px,
        transparent 2px 6px
      );
    }
    .bar {
      transition:
        top 0.5s var(--ease-out-expo, ease-out),
        height 0.5s var(--ease-out-expo, ease-out);
    }
    @media (forced-colors: active) {
      .bar-booked,
      .bar-received {
        forced-color-adjust: none;
      }
      .bar-booked {
        background: CanvasText;
      }
      .bar-received {
        background: repeating-linear-gradient(45deg, CanvasText 0 2px, Canvas 2px 6px);
        outline: 1px solid CanvasText;
        outline-offset: -1px;
      }
    }
  `,
  template: `
    <section class="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby="ev-earn-chart-title">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 id="ev-earn-chart-title" class="flex items-center gap-2 text-lg font-medium text-ink">
            <svg lucideIcon="chart-column" [size]="18" class="text-ink-mute"></svg>
            {{ 'studioEarnings.chart.title' | translate }}
          </h2>
          <p class="mt-1 text-sm text-ink-soft">{{ 'studioEarnings.chart.lead' | translate: { year: year() } }}</p>
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          [attr.aria-pressed]="tableShown()"
          aria-controls="ev-earn-table"
          (click)="tableShown.set(!tableShown())"
        >
          <svg [lucideIcon]="tableShown() ? 'chart-column' : 'clipboard-list'" [size]="16"></svg>
          {{ (tableShown() ? 'studioEarnings.chart.hideTable' : 'studioEarnings.chart.showTable') | translate }}
        </button>
      </div>

      <!-- Legend, which doubles as the readout for the month under the pointer or focus. -->
      @let am = activeMonth();
      <div class="mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
        <p class="w-full text-xs font-medium text-ink-mute sm:w-auto" data-testid="chart-readout">
          {{ am ? am.long : ('studioEarnings.chart.yearTotal' | translate: { year: year() }) }}
        </p>
        <div class="flex items-center gap-2.5">
          <span class="bar-booked inline-block size-4 shrink-0 rounded-sm" aria-hidden="true"></span>
          <span class="flex flex-col leading-tight">
            <span class="text-xs font-medium text-ink-soft">{{ 'studioEarnings.chart.booked' | translate }}</span>
            <span class="font-display text-lg font-semibold text-ink tabular-nums">
              {{ (am ? am.bookedValue : totals().bookedValue) | money }}
            </span>
          </span>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="bar-received inline-block size-4 shrink-0 rounded-sm" aria-hidden="true"></span>
          <span class="flex flex-col leading-tight">
            <span class="text-xs font-medium text-ink-soft">{{ 'studioEarnings.chart.received' | translate }}</span>
            <span class="font-display text-lg font-semibold text-ink tabular-nums">
              {{ (am ? am.received : totals().received) | money }}
            </span>
          </span>
        </div>
      </div>

      <div class="mt-4 -mx-1 overflow-x-auto px-1 pb-1">
        <div class="relative min-w-[30rem] pt-3">
          <div class="flex">
            <div class="relative w-14 shrink-0" aria-hidden="true">
              @for (t of scale().ticks; track t) {
                <span
                  class="absolute right-2 -translate-y-1/2 text-xs whitespace-nowrap text-ink-mute tabular-nums"
                  [style.top.%]="at(t)"
                >
                  {{ compact(t) }}
                </span>
              }
            </div>
            <div class="relative h-60 flex-1">
              @for (t of scale().ticks; track t) {
                <span
                  class="pointer-events-none absolute inset-x-0 border-t"
                  [class]="t === 0 ? 'border-ink-mute/60' : 'border-line'"
                  [style.top.%]="at(t)"
                  aria-hidden="true"
                ></span>
              }
              <div
                role="list"
                class="absolute inset-0 flex"
                [attr.aria-label]="'studioEarnings.chart.listLabel' | translate: { year: year() }"
                (keydown)="onKey($event)"
                (mouseleave)="hovered.set(null)"
              >
                @for (m of bars(); track m.month; let i = $index) {
                  <div
                    role="listitem"
                    class="month relative flex flex-1 cursor-default justify-center gap-[2px] rounded-control outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                    [class.bg-brand-50]="activeIndex() === i"
                    [attr.tabindex]="i === focusIndex() ? 0 : -1"
                    [attr.aria-label]="
                      'studioEarnings.chart.monthLabel'
                        | translate: { month: m.long, booked: (m.bookedValue | money), received: (m.received | money) }
                    "
                    (mouseenter)="hovered.set(i)"
                    (focus)="focused.set(i); focusIndex.set(i)"
                    (blur)="focused.set(null)"
                  >
                    <span class="relative h-full w-[min(36%,1.25rem)]" aria-hidden="true">
                      <span
                        class="bar bar-booked absolute inset-x-0"
                        [class]="m.booked.negative ? 'rounded-b-sm' : 'rounded-t-sm'"
                        [style.top.%]="m.booked.top"
                        [style.height.%]="m.booked.height"
                        [style.min-height.px]="m.bookedValue !== 0 ? 2 : 0"
                      ></span>
                    </span>
                    <span class="relative h-full w-[min(36%,1.25rem)]" aria-hidden="true">
                      <span
                        class="bar bar-received absolute inset-x-0"
                        [class]="m.receivedBar.negative ? 'rounded-b-sm' : 'rounded-t-sm'"
                        [style.top.%]="m.receivedBar.top"
                        [style.height.%]="m.receivedBar.height"
                        [style.min-height.px]="m.received !== 0 ? 2 : 0"
                      ></span>
                    </span>
                  </div>
                }
              </div>
              @if (empty()) {
                <p class="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center">
                  <span class="rounded-control border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-soft">
                    {{ 'studioEarnings.chart.empty' | translate: { year: year() } }}
                  </span>
                </p>
              }
            </div>
          </div>
          <div class="ml-14 flex" aria-hidden="true">
            @for (m of bars(); track m.month; let i = $index) {
              <span class="flex-1 pt-2 text-center text-xs" [class]="activeIndex() === i ? 'text-ink' : 'text-ink-mute'">
                {{ m.short }}
              </span>
            }
          </div>
        </div>
      </div>
      <p class="mt-3 text-xs text-ink-mute">{{ 'studioEarnings.chart.keyboardHint' | translate }}</p>

      <!-- Shown, the table can scroll sideways on a narrow screen, so it takes focus for the keyboard. -->
      <div
        id="ev-earn-table"
        class="mt-5 rounded-control"
        [class.sr-only]="!tableShown()"
        [class.overflow-x-auto]="tableShown()"
        [attr.role]="tableShown() ? 'region' : null"
        [attr.tabindex]="tableShown() ? 0 : null"
        [attr.aria-label]="tableShown() ? ('studioEarnings.chart.tableCaption' | translate: { year: year() }) : null"
      >
        <table class="w-full min-w-[22rem] text-sm">
          <caption class="sr-only">{{ 'studioEarnings.chart.tableCaption' | translate: { year: year() } }}</caption>
          <thead>
            <tr class="border-b border-line text-xs font-medium text-ink-mute">
              <th scope="col" class="py-2 pr-3 text-left">{{ 'studioEarnings.chart.month' | translate }}</th>
              <th scope="col" class="px-3 py-2 text-right">{{ 'studioEarnings.chart.booked' | translate }}</th>
              <th scope="col" class="py-2 pl-3 text-right">{{ 'studioEarnings.chart.received' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (m of bars(); track m.month) {
              <tr class="border-b border-line/70">
                <th scope="row" class="py-2 pr-3 text-left font-medium text-ink">{{ m.long }}</th>
                <td class="px-3 py-2 text-right text-ink-soft tabular-nums">{{ m.bookedValue | money }}</td>
                <td class="py-2 pl-3 text-right text-ink-soft tabular-nums">{{ m.received | money }}</td>
              </tr>
            }
          </tbody>
          <tfoot>
            <tr class="font-medium text-ink">
              <th scope="row" class="py-2 pr-3 text-left">{{ 'studioEarnings.chart.yearTotal' | translate: { year: year() } }}</th>
              <td class="px-3 py-2 text-right tabular-nums">{{ totals().bookedValue | money }}</td>
              <td class="py-2 pl-3 text-right tabular-nums">{{ totals().received | money }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  `,
})
export class EarningsChart {
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly months = input.required<VendorStatsMonth[]>();
  /** The server's totals for the year (shown in the legend and the table; never added up here). */
  readonly totals = input.required<VendorStatsTotals>();
  readonly year = input.required<number>();

  protected readonly tableShown = signal(false);
  protected readonly hovered = signal<number | null>(null);
  protected readonly focused = signal<number | null>(null);
  protected readonly activeIndex = computed(() => this.hovered() ?? this.focused());
  protected readonly activeMonth = computed(() => {
    const i = this.activeIndex();
    return i === null ? null : (this.bars()[i] ?? null);
  });
  /** The month that takes Tab focus: the last one with figures, or January. */
  protected readonly focusIndex = linkedSignal(() => {
    const months = this.months();
    for (let i = months.length - 1; i >= 0; i--) {
      if (months[i].bookedValue !== 0 || months[i].received !== 0) {
        return i;
      }
    }
    return 0;
  });

  protected readonly scale = computed(() => chartScale(this.months().flatMap((m) => [m.bookedValue, m.received])));
  protected readonly empty = computed(() => this.months().every((m) => m.bookedValue === 0 && m.received === 0));

  private readonly locale = computed(() => localeOf(this.language.current()));
  private readonly compactFormat = computed(
    () => new Intl.NumberFormat(this.locale(), { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 }),
  );

  protected readonly bars = computed<MonthBars[]>(() => {
    const scale = this.scale();
    const lang = this.language.current();
    const short = new Intl.DateTimeFormat(this.locale(), { month: 'short', timeZone: 'UTC' });
    return this.months().map((m) => {
      const [y, mo] = m.month.split('-').map(Number);
      return {
        month: m.month,
        short: Number.isFinite(y) && Number.isFinite(mo) ? short.format(new Date(Date.UTC(y, mo - 1, 1))) : m.month,
        long: formatMonth(m.month, lang) || m.month,
        bookedValue: m.bookedValue,
        received: m.received,
        booked: barOf(scale, m.bookedValue),
        receivedBar: barOf(scale, m.received),
      };
    });
  });

  protected at(value: number): number {
    return positionOf(this.scale(), value);
  }

  protected compact(value: number): string {
    return value === 0 ? formatMoney(0) : this.compactFormat().format(value);
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.bars().length;
    const current = this.focusIndex();
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = Math.min(current + 1, count - 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = Math.max(current - 1, 0);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.focusIndex.set(next);
    this.host.nativeElement.querySelectorAll<HTMLElement>('.month')[next]?.focus();
  }
}
