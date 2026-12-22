import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import {
  BookingsReport,
  CategoriesReport,
  CitiesReport,
  RevenueReport,
  SignupsReport,
} from '../../core/api/admin.models';
import { buttonNamed, renderFixture, seedAdminSession, textOf } from './admin-testing';
import { niceCeiling } from './admin-reports-chart';
import { AdminReportsPage } from './admin-reports.page';

type ReportType = 'signups' | 'bookings' | 'revenue' | 'categories' | 'cities';
const TYPES: readonly ReportType[] = ['signups', 'bookings', 'revenue', 'categories', 'cities'];

function signups(changes: Partial<SignupsReport> = {}): SignupsReport {
  return {
    months: [
      { month: '2026-10', customers: 4, vendors: 1 },
      { month: '2026-11', customers: 0, vendors: 2 },
      { month: '2026-12', customers: 12, vendors: 3 },
    ],
    demoRows: 0,
    ...changes,
  };
}

function bookings(changes: Partial<BookingsReport> = {}): BookingsReport {
  return {
    months: [
      { month: '2026-11', requested: 6, confirmed: 3, cancelled: 1 },
      { month: '2026-12', requested: 9, confirmed: 5, cancelled: 0 },
    ],
    demoRows: 0,
    ...changes,
  };
}

function revenue(changes: Partial<RevenueReport> = {}): RevenueReport {
  return {
    months: [
      { month: '2026-11', agreed: 80_000, paid: 20_000 },
      { month: '2026-12', agreed: 125_000, paid: 40_000 },
    ],
    demoRows: 0,
    ...changes,
  };
}

function categories(changes: Partial<CategoriesReport> = {}): CategoriesReport {
  return {
    rows: [
      { code: 'photography', name: 'Photography', icon: 'camera', vendors: 3, bookings: 5 },
      { code: 'catering', name: 'Catering', icon: null as unknown as string, vendors: 2, bookings: 9 },
    ],
    demoRows: 0,
    ...changes,
  };
}

function cities(changes: Partial<CitiesReport> = {}): CitiesReport {
  return {
    rows: [
      { city: 'Jaipur', vendors: 4, events: 6, bookings: 7 },
      { city: 'Pune', vendors: 2, events: 3, bookings: 2 },
    ],
    demoRows: 0,
    ...changes,
  };
}

const DEFAULTS: Record<ReportType, () => unknown> = { signups, bookings, revenue, categories, cities };

describe('AdminReportsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminReportsPage>;

  function create(params: { months?: string; demo?: string } = {}): void {
    fixture = TestBed.createComponent(AdminReportsPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectReport(type: ReportType): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === `/api/admin/reports/${type}`);
  }

  async function loadAll(data: Partial<Record<ReportType, unknown>> = {}): Promise<HTMLElement> {
    for (const type of TYPES) {
      expectReport(type).flush(ok(data[type] ?? DEFAULTS[type]()));
    }
    return renderFixture(fixture);
  }

  function section(root: HTMLElement, type: ReportType): HTMLElement {
    const el = root.querySelector<HTMLElement>(`section[aria-labelledby="report-${type}"]`);
    if (!el) {
      throw new Error(`No section for ${type}`);
    }
    return el;
  }

  function tableRows(el: HTMLElement): string[] {
    return Array.from(el.querySelectorAll('tbody tr')).map((tr) => textOf(tr));
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminReportsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('asks every report for the last 6 months without sample data by default', async () => {
    create();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('section [role="status"]').length).toBe(5);

    for (const type of TYPES) {
      const req = expectReport(type);
      expect(req.request.params.get('months')).toBe('6');
      expect(req.request.params.get('excludeDemo')).toBe('true');
      req.flush(ok(DEFAULTS[type]()));
    }
    await renderFixture(fixture);

    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Last 6 months');
    expect((root.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
    expect(textOf(root)).toContain('Sample (demo) data is left out, so the numbers show real activity only.');
    expect(root.querySelectorAll('section [role="status"]').length).toBe(0);
  });

  it('sends the period and the sample-data choice from the address bar', async () => {
    create({ months: '12', demo: 'include' });
    for (const type of TYPES) {
      const req = expectReport(type);
      expect(req.request.params.get('months')).toBe('12');
      expect(req.request.params.get('excludeDemo')).toBe('false');
      req.flush(ok(DEFAULTS[type]()));
    }
    const root = await renderFixture(fixture);

    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Last 12 months');
    expect((root.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(false);
    expect(textOf(root)).toContain('Sample (demo) data is counted.');
  });

  it('ignores a period it does not offer', () => {
    create({ months: '7' });
    for (const type of TYPES) {
      const req = expectReport(type);
      expect(req.request.params.get('months')).toBe('6');
      req.flush(ok(DEFAULTS[type]()));
    }
  });

  it('links each period chip and writes the sample-data choice to the address bar', async () => {
    create();
    const root = await loadAll();
    const chips = Array.from(root.querySelectorAll<HTMLAnchorElement>('nav a'));
    expect(chips.map((a) => textOf(a))).toEqual(['Last 3 months', 'Last 6 months', 'Last 12 months']);
    expect(chips[2].getAttribute('href')).toContain('months=12');

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const box = root.querySelector('input[type="checkbox"]') as HTMLInputElement;
    box.click();
    expect(navigate).toHaveBeenCalledWith([], { queryParams: { demo: 'include' }, queryParamsHandling: 'merge' });
  });

  it('draws a monthly report as titled panels on one scale, with a table twin', async () => {
    create();
    const root = await loadAll();
    const el = section(root, 'signups');

    expect(textOf(el.querySelector('h2'))).toBe('New sign-ups');
    const panels = Array.from(el.querySelectorAll('h3')).map((h) => textOf(h));
    expect(panels).toEqual(['Customers', 'Vendors']);
    expect(textOf(el)).toContain('16 in total');
    expect(textOf(el)).toContain('6 in total');

    // One scale for both panels: 12 is the largest value, so the top is 20.
    expect(niceCeiling(12)).toBe(20);
    const december = el.querySelector('[data-month="2026-12"] .bg-brand-600') as HTMLElement;
    expect(december.style.height).toBe('60%');
    expect(textOf(el.querySelector('[data-peak]'))).toBe('12');

    expect(textOf(el.querySelector('caption'))).toBe('New sign-ups');
    expect(Array.from(el.querySelectorAll('thead th')).map((th) => textOf(th))).toEqual(['Month', 'Customers', 'Vendors']);
    expect(tableRows(el)).toEqual(['October 2026 4 1', 'November 2026 0 2', 'December 2026 12 3']);
    expect(textOf(el.querySelector('summary'))).toBe('Show as a table');
  });

  it('shows bookings as three panels', async () => {
    create();
    const root = await loadAll();
    const el = section(root, 'bookings');
    expect(Array.from(el.querySelectorAll('h3')).map((h) => textOf(h))).toEqual(['Requested', 'Confirmed', 'Cancelled']);
    expect(tableRows(el)).toEqual(['November 2026 6 3 1', 'December 2026 9 5 0']);
  });

  it('labels revenue as amounts recorded in Eventora, in rupees', async () => {
    create();
    const root = await loadAll();
    const el = section(root, 'revenue');

    expect(textOf(el.querySelector('h2'))).toBe('Amounts recorded');
    expect(textOf(el)).toContain('Agreed price');
    expect(textOf(el)).toContain('Recorded as paid');
    expect(textOf(el)).toContain('₹2,05,000 in total');
    expect(textOf(el)).toContain('not money processed by Eventora');
    expect(tableRows(el)).toEqual(['November 2026 ₹80,000 ₹20,000', 'December 2026 ₹1,25,000 ₹40,000']);
  });

  it('ranks categories and cities by bookings, with tables', async () => {
    create();
    const root = await loadAll();

    const cats = section(root, 'categories');
    const ranked = Array.from(cats.querySelectorAll('ul > li')).map((li) => textOf(li));
    expect(ranked).toEqual(['Catering Vendors: 2 9', 'Photography Vendors: 3 5']);
    const bars = Array.from(cats.querySelectorAll<HTMLElement>('ul > li .bg-brand-600')).map((b) => b.style.width);
    expect(bars[0]).toBe('100%');
    expect(parseFloat(bars[1])).toBeCloseTo((5 / 9) * 100, 3);
    expect(Array.from(cats.querySelectorAll('thead th')).map((th) => textOf(th))).toEqual([
      'Service category',
      'Vendors',
      'Bookings',
    ]);
    expect(tableRows(cats)).toEqual(['Photography 3 5', 'Catering 2 9']);

    const town = section(root, 'cities');
    expect(textOf(town.querySelector('ul > li'))).toBe('Jaipur Vendors: 4 · Events: 6 7');
    expect(tableRows(town)).toEqual(['Jaipur 4 6 7', 'Pune 2 3 2']);
  });

  it('shows the top ten bars and says the table has the rest', async () => {
    create();
    const many = Array.from({ length: 12 }, (_, i) => ({ city: `City ${i + 1}`, vendors: 1, events: 1, bookings: 20 - i }));
    const root = await loadAll({ cities: cities({ rows: many }) });
    const el = section(root, 'cities');

    expect(el.querySelectorAll('ul > li').length).toBe(10);
    expect(textOf(el)).toContain('Showing the top 10 of 12. The table lists them all.');
    expect(tableRows(el).length).toBe(12);
  });

  it('notes sample rows a report counted, and only on that report', async () => {
    create({ demo: 'include' });
    const root = await loadAll({ signups: signups({ demoRows: 5 }) });

    const note = section(root, 'signups').querySelector('[data-demo-note]');
    expect(textOf(note)).toContain('Sample rows included: 5');
    expect(textOf(note)).toContain('Demo data');
    expect(section(root, 'bookings').querySelector('[data-demo-note]')).toBeNull();
  });

  it('says when a report has nothing for the period, and that sample data was left out', async () => {
    create();
    const zero = signups({ months: [{ month: '2026-12', customers: 0, vendors: 0 }] });
    const root = await loadAll({ signups: zero, categories: categories({ rows: [] }) });

    const el = section(root, 'signups');
    expect(textOf(el)).toContain('No new sign-ups in this period');
    expect(textOf(el)).toContain('Sample data is left out.');
    expect(el.querySelector('table')).toBeNull();
    expect(textOf(section(root, 'categories'))).toContain('No category activity in this period');
    expect(section(root, 'categories').querySelector('table')).toBeNull();
  });

  it('does not mention left-out sample data when it is included', async () => {
    create({ demo: 'include' });
    const root = await loadAll({ cities: cities({ rows: [] }) });
    const el = section(root, 'cities');
    expect(textOf(el)).toContain('No city activity in this period');
    expect(textOf(el)).not.toContain('Sample data is left out.');
  });

  it('keeps the other reports when one is not on this server', async () => {
    create();
    expectReport('signups').flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    for (const type of TYPES.slice(1)) {
      expectReport(type).flush(ok(DEFAULTS[type]()));
    }
    let root = await renderFixture(fixture);

    expect(textOf(section(root, 'signups'))).toContain("This admin tool isn't available on this server yet");
    expect(section(root, 'bookings').querySelector('table')).not.toBeNull();
    expect(section(root, 'cities').querySelector('table')).not.toBeNull();

    buttonNamed(section(root, 'signups'), 'Check again').click();
    fixture.detectChanges();
    expectReport('signups').flush(ok(signups()));
    root = await renderFixture(fixture);
    expect(textOf(section(root, 'signups'))).toContain('16 in total');
  });

  it('offers a retry when a report fails to load', async () => {
    create();
    for (const type of TYPES) {
      const req = expectReport(type);
      if (type === 'revenue') {
        req.flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
      } else {
        req.flush(ok(DEFAULTS[type]()));
      }
    }
    const root = await renderFixture(fixture);
    const el = section(root, 'revenue');

    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(textOf(el)).not.toContain("isn't available on this server");
    expect(section(root, 'signups').querySelector('[role="alert"]')).toBeNull();
    buttonNamed(el, 'Try again').click();
    fixture.detectChanges();
    expectReport('revenue').flush(ok(revenue()));
  });
});
