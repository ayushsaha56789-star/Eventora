import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testStats } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { VendorStats } from '../../../core/api/studio.models';
import { formatMonth } from '../../../core/format/dates';
import { formatMoney } from '../../../core/format/money';
import { StudioEarningsPage } from './studio-earnings.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** 21 December 2026 in India: the years on offer are 2022–2026. */
const NOW = new Date('2026-12-21T06:30:00Z');

/** The stats of another year, with figures in March. */
function statsFor(year: number, changes: Partial<VendorStats> = {}): VendorStats {
  return testStats({
    year,
    totals: { bookedValue: 40_000, received: 10_000, outstanding: 30_000, refunded: 5_000 },
    months: Array.from({ length: 12 }, (_, i) => ({
      month: `${year}-${String(i + 1).padStart(2, '0')}`,
      bookedValue: i === 2 ? 40_000 : 0,
      received: i === 2 ? 10_000 : 0,
    })),
    ...changes,
  });
}

describe('StudioEarningsPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectStats(year: number): TestRequest {
    const req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/vendors/me/stats');
    expect(req.request.params.get('year')).toBe(String(year));
    return req;
  }

  async function open(url = '/vendor/earnings', stats: VendorStats = testStats()): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    expectStats(stats.year).flush(ok(stats));
    return render();
  }

  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  function yearLinks(root: HTMLElement): HTMLAnchorElement[] {
    const nav = root.querySelector(`nav[aria-label="${t('studioEarnings.years')}"]`);
    return Array.from(nav?.querySelectorAll<HTMLAnchorElement>('a') ?? []);
  }

  function kpis(root: HTMLElement): HTMLElement {
    return root.querySelector(`section[aria-label="${t('studioEarnings.kpiLabel')}"]`) as HTMLElement;
  }

  function months(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>('[role="listitem"]'));
  }

  function button(root: HTMLElement, label: string): HTMLButtonElement {
    const found = Array.from(root.querySelectorAll('button')).find((b) => text(b) === label);
    expect(found, `button "${label}"`).toBeDefined();
    return found!;
  }

  function key(target: HTMLElement, name: string): void {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'vendor/earnings', component: StudioEarningsPage },
            { path: 'vendor/bookings', component: Landing },
            { path: 'vendor/reviews', component: Landing },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('shows a skeleton, then the server figures for this year', async () => {
    harness = await RouterTestingHarness.create('/vendor/earnings');
    const loading = harness.routeNativeElement as HTMLElement;
    expect(loading.querySelector(`[role="status"][aria-label="${t('studioEarnings.loading')}"]`)).not.toBeNull();
    expectStats(2026).flush(ok(testStats()));
    const root = await render();

    expect(text(root.querySelector('h1'))).toBe(t('titles.studioEarnings'));
    expect(root.textContent).toContain(t('studioEarnings.recordsNote'));
    expect(root.querySelector(`[aria-label="${t('studioEarnings.loading')}"]`)).toBeNull();
    expect(root.querySelector('ev-demo-badge')).toBeNull();

    const tiles = text(kpis(root));
    expect(tiles).toContain(t('studioEarnings.kpi.booked'));
    expect(tiles).toContain(formatMoney(90_000));
    expect(tiles).toContain(`${t('studioEarnings.kpi.received')} ${formatMoney(30_000)}`);
    expect(tiles).toContain(`${t('studioEarnings.kpi.outstanding')} ${formatMoney(60_000)}`);
    expect(tiles).toContain(`${t('studioEarnings.kpi.refunded')} ${formatMoney(0)}`);
    expect(tiles).toContain(`${t('studioEarnings.kpi.average')} ${formatMoney(30_000)}`);
    expect(tiles).toContain(`${t('studioEarnings.kpi.conversion')} 50%`);
    expect(tiles).toContain('4.5');
    expect(tiles).toContain(t('studioEarnings.kpi.ratingHint', { count: 2 }));
    expect(kpis(root).querySelector('a')?.getAttribute('href')).toBe('/vendor/reviews');
  });

  it('offers this year and the four before it, never a future one', async () => {
    const root = await open();

    const links = yearLinks(root);
    expect(links.map((a) => text(a))).toEqual(['2026', '2025', '2024', '2023', '2022']);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual(['page', null, null, null, null]);
    expect(links[0].getAttribute('href')).toBe('/vendor/earnings');
    expect(links[1].getAttribute('href')).toBe('/vendor/earnings?year=2025');
  });

  it('loads the year in the address, and a year link switches without a skeleton', async () => {
    let root = await open('/vendor/earnings?year=2025', statsFor(2025));

    expect(yearLinks(root)[1].getAttribute('aria-current')).toBe('page');
    expect(text(kpis(root))).toContain(formatMoney(40_000));

    yearLinks(root)[2].click();
    root = await render();
    expect(TestBed.inject(Router).url).toBe('/vendor/earnings?year=2024');
    // The previous year stays on screen, dimmed, while the next one loads.
    const busy = root.querySelector('[aria-busy="true"]');
    expect(busy).not.toBeNull();
    expect(text(busy)).toContain(formatMoney(40_000));
    expect(root.querySelector(`[aria-label="${t('studioEarnings.loading')}"]`)).toBeNull();

    expectStats(2024).flush(ok(statsFor(2024, { totals: { bookedValue: 12_345, received: 0, outstanding: 0, refunded: 0 } })));
    root = await render();
    expect(root.querySelector('[aria-busy="true"]')).toBeNull();
    expect(text(kpis(root))).toContain(formatMoney(12_345));
    expect(yearLinks(root)[2].getAttribute('aria-current')).toBe('page');
  });

  it.each(['2027', '2021', 'abc'])('falls back to this year for year=%s', async (year) => {
    const root = await open(`/vendor/earnings?year=${year}`);
    expect(yearLinks(root)[0].getAttribute('aria-current')).toBe('page');
  });

  it('draws twelve months the keyboard can step through, with a legend readout', async () => {
    const root = await open();

    const list = root.querySelector(`[role="list"][aria-label="${t('studioEarnings.chart.listLabel', { year: 2026 })}"]`);
    expect(list).not.toBeNull();
    const items = months(root);
    expect(items).toHaveLength(12);
    // Tab lands on the latest month with figures.
    expect(items.map((m) => m.getAttribute('tabindex'))).toEqual([...Array(11).fill('-1'), '0']);
    expect(items[11].getAttribute('aria-label')).toBe(
      t('studioEarnings.chart.monthLabel', {
        month: formatMonth('2026-12', 'en'),
        booked: formatMoney(90_000),
        received: formatMoney(30_000),
      }),
    );
    // Booked value and received are told apart by fill and legend, not colour alone.
    expect(items[11].querySelector('.bar-booked')).not.toBeNull();
    expect(items[11].querySelector('.bar-received')).not.toBeNull();
    expect(root.querySelectorAll('.bar-booked[aria-hidden="true"], .bar-received[aria-hidden="true"]')).toHaveLength(2);
    expect(text(root.querySelector('ev-earnings-chart [data-testid="chart-readout"]'))).toBe(t('studioEarnings.chart.yearTotal', { year: 2026 }));

    items[11].focus();
    key(items[11], 'ArrowLeft');
    let now = await render();
    expect(document.activeElement).toBe(months(now)[10]);
    expect(months(now)[10].getAttribute('tabindex')).toBe('0');
    expect(months(now)[11].getAttribute('tabindex')).toBe('-1');
    expect(text(now.querySelector('ev-earnings-chart [data-testid="chart-readout"]'))).toBe(formatMonth('2026-11', 'en'));

    key(months(now)[10], 'Home');
    now = await render();
    expect(document.activeElement).toBe(months(now)[0]);

    key(months(now)[0], 'ArrowLeft');
    now = await render();
    expect(document.activeElement).toBe(months(now)[0]);

    key(months(now)[0], 'End');
    now = await render();
    expect(document.activeElement).toBe(months(now)[11]);
  });

  it('has the same figures in a table that can be shown', async () => {
    let root = await open();

    const table = root.querySelector('#ev-earn-table') as HTMLElement;
    expect(table.classList).toContain('sr-only');
    // Hidden, it is no scroll box and no tab stop.
    expect(table.classList).not.toContain('overflow-x-auto');
    expect(table.hasAttribute('tabindex')).toBe(false);
    expect(text(table.querySelector('caption'))).toBe(t('studioEarnings.chart.tableCaption', { year: 2026 }));
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(12);
    expect(Array.from(rows[11].children).map((cell) => text(cell))).toEqual([
      formatMonth('2026-12', 'en'),
      formatMoney(90_000),
      formatMoney(30_000),
    ]);
    expect(text(table.querySelector('tfoot'))).toContain(formatMoney(90_000));

    const toggle = button(root, t('studioEarnings.chart.showTable'));
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('ev-earn-table');
    toggle.click();
    root = await render();
    const shown = root.querySelector('#ev-earn-table') as HTMLElement;
    expect(shown.classList).not.toContain('sr-only');
    // Shown, it may scroll sideways, so the keyboard can reach it and it has a name.
    expect(shown.classList).toContain('overflow-x-auto');
    expect(shown.getAttribute('tabindex')).toBe('0');
    expect(shown.getAttribute('role')).toBe('region');
    expect(shown.getAttribute('aria-label')).toBe(t('studioEarnings.chart.tableCaption', { year: 2026 }));
    expect(button(root, t('studioEarnings.chart.hideTable')).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the pipeline with every count as text', async () => {
    const root = await open();

    const pipeline = root.querySelector('section[aria-labelledby="ev-earn-pipeline-title"]') as HTMLElement;
    const rows = Array.from(pipeline.querySelectorAll('ol li')).map((li) => text(li));
    expect(rows).toEqual([
      `${t('studioEarnings.pipeline.requested')} 4`,
      `${t('studioEarnings.pipeline.quoted')} 2`,
      `${t('studioEarnings.pipeline.accepted')} 1`,
      `${t('studioEarnings.pipeline.confirmed')} 2`,
      `${t('studioEarnings.pipeline.completed')} 1`,
    ]);
    const closed = Array.from(pipeline.querySelectorAll('.grid-cols-2 > div')).map((tile) =>
      Array.from(tile.querySelectorAll('span span')).map((part) => text(part)),
    );
    expect(closed).toEqual([
      ['1', t('studioEarnings.pipeline.cancelled')],
      ['1', t('studioEarnings.pipeline.rejected')],
    ]);
    expect(pipeline.querySelector('a')?.getAttribute('href')).toBe('/vendor/bookings');
  });

  it('says so when a figure cannot be worked out yet, and marks demo figures', async () => {
    const root = await open(
      '/vendor/earnings',
      testStats({
        conversionRate: null,
        averageBookingValue: null,
        rating: { average: null, count: 0 },
        totals: { bookedValue: 0, received: 0, outstanding: 0, refunded: 0 },
        months: testStats().months.map((m) => ({ ...m, bookedValue: 0, received: 0 })),
        demo: true,
      }),
    );

    const tiles = text(kpis(root));
    expect(tiles).toContain(t('studioEarnings.kpi.conversionNone'));
    expect(tiles).toContain(t('studioEarnings.kpi.notYet'));
    expect(tiles).toContain(t('studioEarnings.kpi.ratingNone'));
    expect(tiles).not.toContain('%');
    expect(root.querySelector('ev-demo-badge')).not.toBeNull();
    expect(root.textContent).toContain(t('studioEarnings.chart.empty', { year: 2026 }));
    // With no figures, Tab lands on January.
    expect(months(root)[0].getAttribute('tabindex')).toBe('0');
  });

  it('shows the pending notice while the endpoint is not live', async () => {
    harness = await RouterTestingHarness.create('/vendor/earnings');
    expectStats(2026).flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    const root = await render();

    const pending = root.querySelector('ev-pending-feature');
    expect(pending).not.toBeNull();
    expect(pending!.textContent).toContain(t('studioEarnings.pendingTitle'));
    expect(pending!.textContent).toContain(t('pending.body'));
    expect(pending!.querySelector('a')?.getAttribute('href')).toBe('/vendor/bookings');
    expect(root.textContent).toContain(t('studioEarnings.recordsNote'));
    expect(yearLinks(root)).toHaveLength(0);
    expect(root.querySelector('ev-error-state')).toBeNull();
  });

  it('shows a server error with a retry', async () => {
    harness = await RouterTestingHarness.create('/vendor/earnings');
    expectStats(2026).flush(fail('INTERNAL_ERROR', 'Something went wrong.'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    expect(root.querySelector('ev-error-state')).not.toBeNull();
    expect(root.querySelector('ev-pending-feature')).toBeNull();

    button(root, t('common.retry')).click();
    root = await render();
    expectStats(2026).flush(ok(testStats()));
    root = await render();
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(text(kpis(root))).toContain(formatMoney(90_000));
  });
});
