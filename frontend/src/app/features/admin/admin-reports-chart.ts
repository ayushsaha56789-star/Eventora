/**
 * Chart pieces for the admin reports page, built from plain HTML and theme tokens (no chart library).
 *
 * Colour: every mark is brand-600, one hue. The theme ramps are analogous (ocean is blue, cyan and
 * teal; matcha is green, teal and olive), so a categorical palette taken from them can't be told
 * apart reliably. Monthly reports with several series are therefore small multiples that share one
 * scale, each titled with its series, rather than grouped bars that rely on colour. brand-600 passes
 * the 3:1 contrast check against the surface in all four themes, light and dark.
 *
 * Every chart has a table twin (`ev-admin-report-table`), so no value depends on hover or colour.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Language } from '../../core/api/api.models';
import { ApiError } from '../../core/api/api-error';
import { firstDayOf, formatMonth, localeOf } from '../../core/format/dates';
import { formatMoney } from '../../core/format/money';
import { LanguageService } from '../../core/i18n/language.service';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { AdminLoadError } from './admin-ui';

/** One measure over the months, e.g. customer sign-ups. */
export interface ChartSeries {
  key: string;
  labelKey: string;
  values: readonly number[];
}

/** One row of a ranked bar list. */
export interface RankedRow {
  key: string;
  label: string;
  icon: string | null;
  value: number;
  noteKey: string;
  noteParams: Record<string, unknown>;
}

/** A row of a report table: the first cell is the row's heading. */
export interface ReportTableRow {
  key: string;
  cells: readonly string[];
}

/** A clean top for a scale: 1, 2 or 5 times a power of ten, at least `max` (and at least 1). */
export function niceCeiling(max: number): number {
  if (!(max > 0)) {
    return 1;
  }
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5]) {
    if (step * power >= max) {
      return step * power;
    }
  }
  return 10 * power;
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const monthFormats = new Map<string, Intl.DateTimeFormat>();

function numberFormat(lang: Language, compact: boolean): Intl.NumberFormat {
  const id = `${lang}|${compact}`;
  let f = numberFormats.get(id);
  if (!f) {
    f = new Intl.NumberFormat(
      localeOf(lang),
      compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 0 },
    );
    numberFormats.set(id, f);
  }
  return f;
}

/** A count in full ("1,234"), or rupees in full ("₹12,500"). */
export function formatValue(value: number, lang: Language, money: boolean): string {
  return money ? formatMoney(value) : numberFormat(lang, false).format(value);
}

/** A short form for axis ticks and labels on narrow columns: in full under 10,000, compact above ("₹12.5L"). */
export function formatShortValue(value: number, lang: Language, money: boolean): string {
  if (Math.abs(value) < 10_000) {
    return formatValue(value, lang, money);
  }
  const text = numberFormat(lang, true).format(value);
  return money ? `₹${text}` : text;
}

/** `2026-12` → "Dec" (or "दिस॰"). */
export function formatShortMonth(month: string, lang: Language): string {
  let f = monthFormats.get(lang);
  if (!f) {
    f = new Intl.DateTimeFormat(localeOf(lang), { month: 'short', timeZone: 'UTC' });
    monthFormats.set(lang, f);
  }
  const day = firstDayOf(month);
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(time) ? month : f.format(new Date(time));
}

/** A report's card: heading, explanation, then its own error, loading or content state. */
@Component({
  selector: 'ev-admin-report-card',
  imports: [LucideDynamicIcon, TranslatePipe, AdminLoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-card border border-line bg-surface p-5 sm:p-6" [attr.aria-labelledby]="headingId()">
      <div class="flex items-start gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-control bg-raised text-ink-soft" aria-hidden="true">
          <svg [lucideIcon]="icon()" [size]="18"></svg>
        </span>
        <div class="min-w-0">
          <h2 [id]="headingId()" class="font-medium text-ink">{{ titleKey() | translate }}</h2>
          <p class="mt-1 text-sm text-ink-soft">{{ leadKey() | translate }}</p>
        </div>
      </div>
      <div class="mt-5">
        @if (error(); as err) {
          <ev-admin-load-error [error]="err" (retry)="retry.emit()" />
        } @else if (loading()) {
          <div class="skeleton h-40" role="status" [attr.aria-label]="'admin.loading' | translate"></div>
        } @else {
          <ng-content />
        }
      </div>
    </section>
  `,
})
export class AdminReportCard {
  readonly headingId = input.required<string>();
  readonly titleKey = input.required<string>();
  readonly leadKey = input.required<string>();
  readonly icon = input('info');
  readonly error = input<ApiError | null>(null);
  readonly loading = input(false);
  readonly retry = output<void>();
}

/** Says how many sample (DEMO DATA) rows a report counted (`demoRows`); nothing when there are none. */
@Component({
  selector: 'ev-admin-demo-note',
  imports: [LucideDynamicIcon, TranslatePipe, DemoBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (count() > 0) {
      <p class="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-mute" data-demo-note>
        <svg lucideIcon="info" [size]="16" class="shrink-0"></svg>
        {{ 'admin.reports.demoIncluded' | translate: { count: count() } }}
        <ev-demo-badge />
      </p>
    }
  `,
})
export class AdminDemoNote {
  readonly count = input.required<number>();
}

/** A report with nothing to chart for the period; says so, and whether sample data was left out. */
@Component({
  selector: 'ev-admin-report-empty',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center gap-2 rounded-control bg-cream px-4 py-6 text-center">
      <svg lucideIcon="circle-dashed" [size]="18" class="text-ink-mute"></svg>
      <p class="text-sm font-medium text-ink">{{ messageKey() | translate }}</p>
      @if (demoLeftOut()) {
        <p class="text-sm text-ink-soft">{{ 'admin.reports.emptyWithoutDemo' | translate }}</p>
      }
    </div>
  `,
})
export class AdminReportEmpty {
  readonly messageKey = input.required<string>();
  readonly demoLeftOut = input(false);
}

/** The table twin of a chart, folded away under "Show as table". */
@Component({
  selector: 'ev-admin-report-table',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="mt-4 rounded-control border border-line bg-cream px-4 py-3">
      <summary class="cursor-pointer text-sm font-medium text-brand-700">{{ 'admin.reports.showTable' | translate }}</summary>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full text-sm">
          <caption class="sr-only">{{ caption() }}</caption>
          <thead>
            <tr class="border-b border-line text-ink-soft">
              @for (h of headers(); track $index; let first = $first) {
                <th scope="col" class="px-2 py-2 font-medium" [class.text-left]="first" [class.text-right]="!first">{{ h | translate }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track row.key) {
              <tr class="border-b border-line last:border-b-0">
                @for (cell of row.cells; track $index; let first = $first) {
                  @if (first) {
                    <th scope="row" class="px-2 py-2 text-left font-medium text-ink">{{ cell }}</th>
                  } @else {
                    <td class="px-2 py-2 text-right tabular-nums text-ink">{{ cell }}</td>
                  }
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    </details>
  `,
})
export class AdminReportTable {
  /** Translated caption, read by screen readers. */
  readonly caption = input.required<string>();
  /** i18n keys of the column headings. */
  readonly headers = input.required<readonly string[]>();
  readonly rows = input.required<readonly ReportTableRow[]>();
}

/**
 * Monthly columns as small multiples: one titled panel per series, all on the same scale, each
 * with its total and its peak labelled. Hovering a column shows its value and month. The table
 * twin lists every value.
 */
@Component({
  selector: 'ev-admin-month-chart',
  imports: [TranslatePipe, AdminReportTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-6">
      @for (m of multiples(); track m.key) {
        <div>
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 class="text-sm font-medium text-ink">{{ m.labelKey | translate }}</h3>
            <p class="text-sm text-ink-soft">{{ 'admin.reports.total' | translate: { value: m.total } }}</p>
          </div>
          <div class="mt-3 flex gap-2" aria-hidden="true">
            <div class="relative h-28 w-12 shrink-0 text-right text-xs tabular-nums text-ink-mute">
              @for (t of ticks(); track t.value) {
                <span class="absolute right-0 translate-y-1/2 leading-none" [style.bottom.%]="t.percent">{{ t.text }}</span>
              }
            </div>
            <div class="min-w-0 flex-1">
              <div class="relative h-28 border-b border-line">
                @for (t of ticks(); track t.value) {
                  @if (t.value > 0) {
                    <div class="absolute inset-x-0 border-t border-line" [style.bottom.%]="t.percent"></div>
                  }
                }
                <div class="absolute inset-0 flex">
                  @for (b of m.bars; track b.month; let i = $index) {
                    <div class="group relative flex h-full flex-1 items-end justify-center" [attr.data-month]="b.month">
                      @if (i === m.peak) {
                        <span
                          class="absolute left-1/2 -translate-x-1/2 text-xs font-medium whitespace-nowrap text-ink"
                          [style.bottom]="'calc(' + b.percent + '% + 4px)'"
                          data-peak
                        >{{ b.short }}</span>
                      }
                      <div
                        class="w-3/5 max-w-6 rounded-t-sm bg-brand-600 transition-opacity group-hover:opacity-75"
                        [style.height.%]="b.percent"
                      ></div>
                      <div
                        class="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-control border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-soft group-hover:block"
                      >
                        <p class="font-medium text-ink">{{ b.full }}</p>
                        <p class="text-ink-soft">{{ b.monthName }}</p>
                      </div>
                    </div>
                  }
                </div>
              </div>
              <div class="mt-1.5 flex">
                @for (b of m.bars; track b.month; let i = $index) {
                  <span class="flex-1 text-center text-xs text-ink-mute">{{ showMonth(i) ? b.monthShort : '' }}</span>
                }
              </div>
            </div>
          </div>
        </div>
      }
    </div>
    <ev-admin-report-table [caption]="caption()" [headers]="tableHeaders()" [rows]="tableRows()" />
  `,
})
export class AdminMonthChart {
  private readonly language = inject(LanguageService);

  /** `YYYY-MM`, oldest first. */
  readonly months = input.required<readonly string[]>();
  readonly series = input.required<readonly ChartSeries[]>();
  readonly money = input(false);
  /** Translated caption for the table twin. */
  readonly caption = input.required<string>();

  /** One scale for every panel, so their heights compare. */
  private readonly top = computed(() => niceCeiling(Math.max(0, ...this.series().flatMap((s) => s.values))));

  protected readonly ticks = computed(() => {
    const lang = this.language.current();
    const top = this.top();
    const values = [0, top];
    if (this.money() || Number.isInteger(top / 2)) {
      values.splice(1, 0, top / 2);
    }
    return values.map((value) => ({
      value,
      percent: (value / top) * 100,
      text: formatShortValue(value, lang, this.money()),
    }));
  });

  protected readonly multiples = computed(() => {
    const lang = this.language.current();
    const money = this.money();
    const top = this.top();
    const months = this.months();
    return this.series().map((s) => {
      const max = Math.max(0, ...s.values);
      return {
        key: s.key,
        labelKey: s.labelKey,
        total: formatValue(
          s.values.reduce((sum, v) => sum + v, 0),
          lang,
          money,
        ),
        peak: max > 0 ? s.values.indexOf(max) : -1,
        bars: months.map((month, i) => {
          const value = s.values[i] ?? 0;
          return {
            month,
            percent: (value / top) * 100,
            full: formatValue(value, lang, money),
            short: formatShortValue(value, lang, money),
            monthName: formatMonth(month, lang),
            monthShort: formatShortMonth(month, lang),
          };
        }),
      };
    });
  });

  protected readonly tableHeaders = computed(() => ['admin.reports.month', ...this.series().map((s) => s.labelKey)]);

  protected readonly tableRows = computed<ReportTableRow[]>(() => {
    const lang = this.language.current();
    const money = this.money();
    const series = this.series();
    return this.months().map((month, i) => ({
      key: month,
      cells: [formatMonth(month, lang), ...series.map((s) => formatValue(s.values[i] ?? 0, lang, money))],
    }));
  });

  /** Every month label up to six months; with more, every other one, always including the latest. */
  protected showMonth(index: number): boolean {
    const count = this.months().length;
    return count <= 6 || (count - 1 - index) % 2 === 0;
  }
}

/**
 * Ranked horizontal bars, largest first, one hue, each with its value at the end and a note
 * (other measures) under the name. Shows the top `limit`; the page's table twin lists them all.
 */
@Component({
  selector: 'ev-admin-ranked-bars',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-col gap-4">
      @for (row of shown(); track row.key) {
        <li>
          <div class="flex flex-wrap items-baseline justify-between gap-x-3">
            <span class="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink">
              @if (row.icon) {
                <svg [lucideIcon]="row.icon" [size]="16" class="shrink-0 text-ink-soft"></svg>
              }
              {{ row.label }}
            </span>
            <span class="text-xs text-ink-mute">{{ row.noteKey | translate: row.noteParams }}</span>
          </div>
          <div class="mt-1.5 flex items-center gap-3">
            <div class="min-w-0 flex-1" aria-hidden="true">
              <div class="h-2.5 rounded-r-sm bg-brand-600" [style.width.%]="row.percent"></div>
            </div>
            <span class="w-14 shrink-0 text-right text-sm font-medium tabular-nums text-ink">{{ row.text }}</span>
          </div>
        </li>
      }
    </ul>
    @if (rows().length > limit()) {
      <p class="mt-4 text-sm text-ink-mute">{{ 'admin.reports.topShown' | translate: { shown: limit(), count: rows().length } }}</p>
    }
  `,
})
export class AdminRankedBars {
  private readonly language = inject(LanguageService);

  readonly rows = input.required<readonly RankedRow[]>();
  readonly limit = input(10);

  protected readonly shown = computed(() => {
    const lang = this.language.current();
    const ranked = [...this.rows()]
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, this.limit());
    const max = Math.max(0, ...ranked.map((r) => r.value));
    return ranked.map((r) => ({
      ...r,
      percent: max > 0 ? (r.value / max) * 100 : 0,
      text: formatValue(r.value, lang, false),
    }));
  });
}
