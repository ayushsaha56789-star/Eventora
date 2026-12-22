import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { AdminToolsApi } from '../../core/api/admin-api';
import { REPORT_MONTH_CHOICES, ReportQuery } from '../../core/api/admin.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { LanguageService } from '../../core/i18n/language.service';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import {
  AdminDemoNote,
  AdminMonthChart,
  AdminRankedBars,
  AdminReportCard,
  AdminReportEmpty,
  AdminReportTable,
  ChartSeries,
  RankedRow,
  ReportTableRow,
  formatValue,
} from './admin-reports-chart';
import { AdminFilter } from './admin-ui';

/** The period chips, as `?months=` values. */
export const REPORT_MONTH_OPTIONS: readonly string[] = REPORT_MONTH_CHOICES.map(String);
export const DEFAULT_REPORT_MONTHS = 6;

/** `?demo=include` puts DEMO DATA rows back in; by default reports count real activity only. */
export const INCLUDE_DEMO_PARAM = 'include';

interface MonthlyView {
  months: string[];
  series: ChartSeries[];
  empty: boolean;
  demoRows: number;
}

interface RankedView {
  rows: RankedRow[];
  table: ReportTableRow[];
  demoRows: number;
}

function monthly<T extends { month: string }>(
  report: { months: T[]; demoRows: number },
  series: { key: keyof T & string; labelKey: string }[],
): MonthlyView {
  const built = series.map((s) => ({
    key: s.key,
    labelKey: s.labelKey,
    values: report.months.map((m) => Number(m[s.key]) || 0),
  }));
  return {
    months: report.months.map((m) => m.month),
    series: built,
    empty: built.every((s) => s.values.every((v) => v === 0)),
    demoRows: report.demoRows,
  };
}

/**
 * Reports (`/admin/reports`): sign-ups, booking requests and amounts recorded per month, and
 * activity by vendor category and by city. One period (`?months=` 3, 6 or 12) and one sample-data
 * switch (`?demo=include`) scope every report. Each report loads on its own, so one that fails
 * or isn't on the server yet doesn't hide the others.
 */
@Component({
  selector: 'ev-admin-reports-page',
  imports: [
    LucideDynamicIcon,
    TranslatePipe,
    DashboardHeading,
    AdminFilter,
    AdminDemoNote,
    AdminMonthChart,
    AdminRankedBars,
    AdminReportCard,
    AdminReportEmpty,
    AdminReportTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.reports.title' | translate" [lead]="'admin.reports.lead' | translate" />

    <div class="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <ev-admin-filter
        param="months"
        [options]="monthOptions"
        [value]="monthsValue()"
        keyPrefix="admin.reports.months."
        labelKey="admin.reports.period"
        [allowAll]="false"
      />
      <div class="sm:max-w-sm">
        <label class="inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <input
            type="checkbox"
            class="size-4 accent-brand-600"
            aria-describedby="report-demo-hint"
            [checked]="!includeDemo()"
            (change)="setExcludeDemo($any($event.target).checked)"
          />
          {{ 'admin.reports.excludeDemo' | translate }}
        </label>
        <p id="report-demo-hint" class="mt-1 text-xs text-ink-mute">
          {{ (includeDemo() ? 'admin.reports.demoCountedHint' : 'admin.reports.demoLeftOutHint') | translate }}
        </p>
      </div>
    </div>

    <div class="mt-6 flex flex-col gap-6">
      <ev-admin-report-card
        headingId="report-signups"
        titleKey="admin.reports.signups.title"
        leadKey="admin.reports.signups.lead"
        icon="user-plus"
        [error]="errorOf(signups.error())"
        [loading]="!signups.hasValue()"
        (retry)="signups.reload()"
      >
        @if (signupsView(); as v) {
          <div [class.opacity-60]="signups.isLoading()">
            @if (v.empty) {
              <ev-admin-report-empty messageKey="admin.reports.signups.empty" [demoLeftOut]="!includeDemo()" />
            } @else {
              <ev-admin-month-chart [months]="v.months" [series]="v.series" [caption]="'admin.reports.signups.title' | translate" />
            }
            <ev-admin-demo-note [count]="v.demoRows" />
          </div>
        }
      </ev-admin-report-card>

      <ev-admin-report-card
        headingId="report-bookings"
        titleKey="admin.reports.bookings.title"
        leadKey="admin.reports.bookings.lead"
        icon="ticket"
        [error]="errorOf(bookings.error())"
        [loading]="!bookings.hasValue()"
        (retry)="bookings.reload()"
      >
        @if (bookingsView(); as v) {
          <div [class.opacity-60]="bookings.isLoading()">
            @if (v.empty) {
              <ev-admin-report-empty messageKey="admin.reports.bookings.empty" [demoLeftOut]="!includeDemo()" />
            } @else {
              <ev-admin-month-chart [months]="v.months" [series]="v.series" [caption]="'admin.reports.bookings.title' | translate" />
            }
            <ev-admin-demo-note [count]="v.demoRows" />
          </div>
        }
      </ev-admin-report-card>

      <ev-admin-report-card
        headingId="report-revenue"
        titleKey="admin.reports.revenue.title"
        leadKey="admin.reports.revenue.lead"
        icon="indian-rupee"
        [error]="errorOf(revenue.error())"
        [loading]="!revenue.hasValue()"
        (retry)="revenue.reload()"
      >
        @if (revenueView(); as v) {
          <div [class.opacity-60]="revenue.isLoading()">
            @if (v.empty) {
              <ev-admin-report-empty messageKey="admin.reports.revenue.empty" [demoLeftOut]="!includeDemo()" />
            } @else {
              <ev-admin-month-chart
                [months]="v.months"
                [series]="v.series"
                [money]="true"
                [caption]="'admin.reports.revenue.title' | translate"
              />
            }
            <p class="mt-4 flex items-start gap-2 text-sm text-ink-mute">
              <svg lucideIcon="info" [size]="15" class="mt-0.5 shrink-0"></svg>
              {{ 'admin.reports.revenue.note' | translate }}
            </p>
            <ev-admin-demo-note [count]="v.demoRows" />
          </div>
        }
      </ev-admin-report-card>

      <div class="grid gap-6 xl:grid-cols-2">
        <ev-admin-report-card
          headingId="report-categories"
          titleKey="admin.reports.categories.title"
          leadKey="admin.reports.categories.lead"
          icon="layout-grid"
          [error]="errorOf(categories.error())"
          [loading]="!categories.hasValue()"
          (retry)="categories.reload()"
        >
          @if (categoriesView(); as v) {
            <div [class.opacity-60]="categories.isLoading()">
              @if (v.rows.length === 0) {
                <ev-admin-report-empty messageKey="admin.reports.categories.empty" [demoLeftOut]="!includeDemo()" />
              } @else {
                <ev-admin-ranked-bars [rows]="v.rows" />
                <ev-admin-report-table
                  [caption]="'admin.reports.categories.title' | translate"
                  [headers]="categoryHeaders"
                  [rows]="v.table"
                />
              }
              <ev-admin-demo-note [count]="v.demoRows" />
            </div>
          }
        </ev-admin-report-card>

        <ev-admin-report-card
          headingId="report-cities"
          titleKey="admin.reports.cities.title"
          leadKey="admin.reports.cities.lead"
          icon="map-pin"
          [error]="errorOf(cities.error())"
          [loading]="!cities.hasValue()"
          (retry)="cities.reload()"
        >
          @if (citiesView(); as v) {
            <div [class.opacity-60]="cities.isLoading()">
              @if (v.rows.length === 0) {
                <ev-admin-report-empty messageKey="admin.reports.cities.empty" [demoLeftOut]="!includeDemo()" />
              } @else {
                <ev-admin-ranked-bars [rows]="v.rows" />
                <ev-admin-report-table [caption]="'admin.reports.cities.title' | translate" [headers]="cityHeaders" [rows]="v.table" />
              }
              <ev-admin-demo-note [count]="v.demoRows" />
            </div>
          }
        </ev-admin-report-card>
      </div>
    </div>
  `,
})
export class AdminReportsPage {
  private readonly api = inject(AdminToolsApi);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);

  /** Query parameters. */
  readonly monthsParam = input<string | undefined>(undefined, { alias: 'months' });
  readonly demoParam = input<string | undefined>(undefined, { alias: 'demo' });

  protected readonly monthOptions = REPORT_MONTH_OPTIONS;
  protected readonly categoryHeaders = [
    'admin.reports.categories.category',
    'admin.reports.vendors',
    'admin.reports.bookingsColumn',
  ];
  protected readonly cityHeaders = [
    'admin.reports.cities.city',
    'admin.reports.vendors',
    'admin.reports.events',
    'admin.reports.bookingsColumn',
  ];

  protected readonly months = computed(() => {
    const n = Number(this.monthsParam());
    return REPORT_MONTH_CHOICES.includes(n) ? n : DEFAULT_REPORT_MONTHS;
  });
  protected readonly monthsValue = computed(() => String(this.months()));
  protected readonly includeDemo = computed(() => this.demoParam() === INCLUDE_DEMO_PARAM);
  private readonly query = computed<ReportQuery>(() => ({ months: this.months(), excludeDemo: !this.includeDemo() }));

  protected readonly signups = this.report((q) => this.api.signupsReport(q));
  protected readonly bookings = this.report((q) => this.api.bookingsReport(q));
  protected readonly revenue = this.report((q) => this.api.revenueReport(q));
  protected readonly categories = this.report((q) => this.api.categoriesReport(q));
  protected readonly cities = this.report((q) => this.api.citiesReport(q));

  protected readonly signupsView = computed<MonthlyView | null>(() =>
    this.signups.hasValue()
      ? monthly(this.signups.value(), [
          { key: 'customers', labelKey: 'admin.reports.signups.customers' },
          { key: 'vendors', labelKey: 'admin.reports.signups.vendors' },
        ])
      : null,
  );

  protected readonly bookingsView = computed<MonthlyView | null>(() =>
    this.bookings.hasValue()
      ? monthly(this.bookings.value(), [
          { key: 'requested', labelKey: 'admin.reports.bookings.requested' },
          { key: 'confirmed', labelKey: 'admin.reports.bookings.confirmed' },
          { key: 'cancelled', labelKey: 'admin.reports.bookings.cancelled' },
        ])
      : null,
  );

  protected readonly revenueView = computed<MonthlyView | null>(() =>
    this.revenue.hasValue()
      ? monthly(this.revenue.value(), [
          { key: 'agreed', labelKey: 'admin.reports.revenue.agreed' },
          { key: 'paid', labelKey: 'admin.reports.revenue.paid' },
        ])
      : null,
  );

  protected readonly categoriesView = computed<RankedView | null>(() => {
    if (!this.categories.hasValue()) {
      return null;
    }
    const lang = this.language.current();
    const report = this.categories.value();
    return {
      rows: report.rows.map((r) => ({
        key: r.code,
        label: r.name,
        icon: r.icon,
        value: r.bookings,
        noteKey: 'admin.reports.categories.note',
        noteParams: { vendors: formatValue(r.vendors, lang, false) },
      })),
      table: report.rows.map((r) => ({
        key: r.code,
        cells: [r.name, formatValue(r.vendors, lang, false), formatValue(r.bookings, lang, false)],
      })),
      demoRows: report.demoRows,
    };
  });

  protected readonly citiesView = computed<RankedView | null>(() => {
    if (!this.cities.hasValue()) {
      return null;
    }
    const lang = this.language.current();
    const report = this.cities.value();
    return {
      rows: report.rows.map((r) => ({
        key: r.city,
        label: r.city,
        icon: null,
        value: r.bookings,
        noteKey: 'admin.reports.cities.note',
        noteParams: { vendors: formatValue(r.vendors, lang, false), events: formatValue(r.events, lang, false) },
      })),
      table: report.rows.map((r) => ({
        key: r.city,
        cells: [
          r.city,
          formatValue(r.vendors, lang, false),
          formatValue(r.events, lang, false),
          formatValue(r.bookings, lang, false),
        ],
      })),
      demoRows: report.demoRows,
    };
  });

  protected errorOf(err: unknown): ApiError | null {
    return err ? toApiError(err) : null;
  }

  protected setExcludeDemo(exclude: boolean): void {
    void this.router.navigate([], {
      queryParams: { demo: exclude ? null : INCLUDE_DEMO_PARAM },
      queryParamsHandling: 'merge',
    });
  }

  private report<T>(load: (query: ReportQuery) => Observable<T>) {
    return rxResource({ params: () => this.query(), stream: ({ params }) => load(params) });
  }
}
