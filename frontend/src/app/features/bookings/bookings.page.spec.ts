import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testCategory } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { BOOKING_STATUSES, Booking, Page } from '../../core/api/api.models';
import { formatMoney } from '../../core/format/money';
import { BookingsPage } from './bookings.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

function testBooking(id: number, changes: Partial<Booking> = {}): Booking {
  return {
    id,
    bookingRef: `EVB-2027-00${id}`,
    status: 'REQUESTED',
    paymentStatus: 'NOT_REQUIRED',
    event: {
      id: 1,
      title: "Asha's Sangeet",
      eventType: 'sangeet',
      eventTypeName: 'Sangeet',
      customCategoryName: null,
      eventDate: '2027-01-09',
      city: 'Delhi',
      guestCount: 120,
    },
    vendor: {
      slug: 'beat-bazaar',
      businessName: 'Beat Bazaar DJs',
      city: 'Delhi',
      coverImageUrl: null,
      primaryCategory: testCategory('djs'),
      demo: false,
    },
    customer: { name: 'Asha Verma' },
    servicePackage: { id: 12, name: 'Sangeet Starter', price: 25_000, priceUnit: 'FIXED' },
    startAt: '2027-01-09T12:30:00Z',
    endAt: '2027-01-09T17:30:00Z',
    allDay: false,
    date: '2027-01-09',
    startTime: '18:00:00',
    endTime: '23:00:00',
    guestCount: 150,
    estimatedAmount: 25_000,
    agreedAmount: null,
    advanceAmount: null,
    amountPaid: 0,
    amountRefunded: 0,
    balanceDue: null,
    customerNote: null,
    rejectionReason: null,
    cancelledBy: null,
    cancelReason: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
    unreadMessages: 0,
    actions: ['CANCEL', 'MESSAGE'],
    demo: false,
    createdAt: '2026-12-20T06:30:00Z',
    updatedAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

function testPage(items: Booking[], changes: Partial<Page<Booking>> = {}): Page<Booking> {
  return { items, page: 0, size: 12, totalItems: items.length, totalPages: items.length > 0 ? 1 : 0, ...changes };
}

/** Two bookings: one agreed with a package, one quotation request with only an estimate missing. */
function twoBookings(): Booking[] {
  return [
    testBooking(41, { status: 'ACCEPTED', agreedAmount: 30_000, paymentStatus: 'PENDING' }),
    testBooking(42, {
      vendor: { ...testBooking(42).vendor, slug: 'shutter-tales', businessName: 'Shutter Tales' },
      customer: { name: 'Ravi Kapoor' },
      event: { ...testBooking(42).event, title: 'Roka lunch' },
      servicePackage: null,
      estimatedAmount: null,
    }),
  ];
}

describe('BookingsPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/bookings');
  }

  function paramsOf(req: TestRequest): Record<string, string> {
    const params = req.request.params;
    return Object.fromEntries(params.keys().map((k) => [k, params.get(k)!]));
  }

  async function open(url: string, page: Page<Booking> = testPage(twoBookings())): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    expectList().flush(ok(page));
    return render();
  }

  function tabs(root: HTMLElement): HTMLAnchorElement[] {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('nav a')).filter((a) =>
      a.closest('nav')!.getAttribute('aria-label') === t('bookings.list.filter'),
    );
  }

  function tab(root: HTMLElement, label: string): HTMLAnchorElement {
    const found = tabs(root).find((a) => a.textContent!.trim() === label);
    expect(found, `tab "${label}"`).toBeDefined();
    return found!;
  }

  function link(root: HTMLElement, label: string): HTMLAnchorElement | undefined {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) => a.textContent!.trim() === label);
  }

  function cards(root: HTMLElement): HTMLAnchorElement[] {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('ul li a')).filter((a) => a.querySelector('h3'));
  }

  /** Path and query of a link, so the order of query parameters does not matter. */
  function target(a: HTMLAnchorElement | undefined): { path: string; query: Record<string, string> } {
    const url = new URL(a!.getAttribute('href')!, 'http://localhost');
    return { path: url.pathname, query: Object.fromEntries(url.searchParams.entries()) };
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'app/bookings', component: BookingsPage, data: { viewer: 'CUSTOMER' } },
            { path: 'vendor/bookings', component: BookingsPage, data: { viewer: 'VENDOR' } },
            { path: 'app/bookings/:id', component: Landing },
            { path: 'vendor/bookings/:id', component: Landing },
            { path: 'vendors', component: Landing },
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
  });

  describe('for a customer', () => {
    it('lists the bookings as cards that open each booking', async () => {
      harness = await RouterTestingHarness.create('/app/bookings');
      expect((harness.routeNativeElement as HTMLElement).querySelector('[role="status"]')).not.toBeNull();
      const req = expectList();
      expect(paramsOf(req)).toEqual({ page: '0', size: '12' });
      req.flush(ok(testPage(twoBookings(), { totalItems: 2 })));
      const root = await render();

      expect(root.querySelector('[role="status"]')).toBeNull();
      expect(root.querySelector('h1')?.textContent?.trim()).toBe(t('bookings.list.title'));
      expect(target(link(root, t('bookings.list.findVendors'))).path).toBe('/vendors');
      expect(root.textContent).toContain(t('bookings.list.count', { count: 2 }));

      const [first, second] = cards(root);
      expect(cards(root)).toHaveLength(2);
      expect(first.getAttribute('href')).toBe('/app/bookings/41');
      expect(first.querySelector('h3')?.textContent?.trim()).toBe('Beat Bazaar DJs');
      expect(first.textContent).toContain("Asha's Sangeet");
      expect(first.textContent).toContain('Sangeet Starter');
      expect(first.textContent).toContain('EVB-2027-0041');
      expect(first.textContent).toContain(formatMoney(30_000));
      expect(first.textContent).toContain(t('bookings.card.agreed'));

      expect(second.getAttribute('href')).toBe('/app/bookings/42');
      expect(second.querySelector('h3')?.textContent?.trim()).toBe('Shutter Tales');
      expect(second.textContent).toContain(t('bookings.card.quoteRequest'));
      expect(second.textContent).not.toContain('₹');

      // One page only: no pagination.
      expect(link(root, 'Next')).toBeUndefined();
      expect(link(root, 'Previous')).toBeUndefined();
    });

    it('shows the estimate when nothing is agreed yet', async () => {
      const root = await open('/app/bookings', testPage([testBooking(43, { estimatedAmount: 48_000 })]));

      const [card] = cards(root);
      expect(card.textContent).toContain(formatMoney(48_000));
      expect(card.textContent).toContain(t('bookings.card.estimate'));
    });

    it('has a tab for all bookings and one per status', async () => {
      const root = await open('/app/bookings');

      const all = tabs(root);
      expect(all.map((a) => a.textContent!.trim())).toEqual([
        t('bookings.list.all'),
        ...BOOKING_STATUSES.map((s) => t(`bookings.status.${s}`)),
      ]);
      expect(target(all[0])).toEqual({ path: '/app/bookings', query: {} });
      expect(target(all[1])).toEqual({ path: '/app/bookings', query: { status: 'REQUESTED' } });
      expect(all.map((a) => a.getAttribute('aria-current'))).toEqual([
        'page',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
      ]);
    });

    it('filters by the status in the address, and a tab changes it', async () => {
      let root = await open('/app/bookings?status=CONFIRMED&page=2', testPage([testBooking(41)], { totalPages: 3 }));

      expect(tab(root, t('bookings.status.CONFIRMED')).getAttribute('aria-current')).toBe('page');
      expect(tab(root, t('bookings.list.all')).getAttribute('aria-current')).toBeNull();

      // Changing the status starts again at page 1.
      tab(root, t('bookings.status.REQUESTED')).click();
      await render();
      expect(TestBed.inject(Router).url).toBe('/app/bookings?status=REQUESTED');
      const req = expectList();
      expect(paramsOf(req)).toEqual({ status: 'REQUESTED', page: '0', size: '12' });
      req.flush(ok(testPage([testBooking(42)])));
      root = await render();

      expect(tab(root, t('bookings.status.REQUESTED')).getAttribute('aria-current')).toBe('page');
      expect(cards(root).map((a) => a.getAttribute('href'))).toEqual(['/app/bookings/42']);
    });

    it('asks for the right status and page', async () => {
      harness = await RouterTestingHarness.create('/app/bookings?status=CONFIRMED&page=2');
      const req = expectList();
      expect(paramsOf(req)).toEqual({ status: 'CONFIRMED', page: '1', size: '12' });
      req.flush(ok(testPage([])));
    });

    it('ignores an unknown status and page', async () => {
      harness = await RouterTestingHarness.create('/app/bookings?status=LOST&page=abc');
      const req = expectList();
      expect(paramsOf(req)).toEqual({ page: '0', size: '12' });
      req.flush(ok(testPage(twoBookings())));
      const root = await render();

      expect(tab(root, t('bookings.list.all')).getAttribute('aria-current')).toBe('page');
    });

    it('pages through the results, keeping the status', async () => {
      let root = await open(
        '/app/bookings?status=REQUESTED&page=2',
        testPage(twoBookings(), { page: 1, totalItems: 30, totalPages: 3 }),
      );

      expect(root.textContent).toContain(t('bookings.list.pageOf', { page: 2, total: 3 }));
      expect(target(link(root, 'Previous'))).toEqual({ path: '/app/bookings', query: { status: 'REQUESTED' } });
      expect(target(link(root, 'Next'))).toEqual({ path: '/app/bookings', query: { status: 'REQUESTED', page: '3' } });

      link(root, 'Next')!.click();
      await render();
      const req = expectList();
      expect(paramsOf(req)).toEqual({ status: 'REQUESTED', page: '2', size: '12' });
      req.flush(ok(testPage(twoBookings(), { page: 2, totalItems: 30, totalPages: 3 })));
      root = await render();

      expect(root.textContent).toContain(t('bookings.list.pageOf', { page: 3, total: 3 }));
      expect(target(link(root, 'Previous'))).toEqual({ path: '/app/bookings', query: { status: 'REQUESTED', page: '2' } });
      expect(link(root, 'Next')).toBeUndefined();
    });

    it('has no previous link on the first page', async () => {
      const root = await open('/app/bookings', testPage(twoBookings(), { totalItems: 14, totalPages: 2 }));

      expect(root.textContent).toContain(t('bookings.list.pageOf', { page: 1, total: 2 }));
      expect(link(root, 'Previous')).toBeUndefined();
      expect(target(link(root, 'Next'))).toEqual({ path: '/app/bookings', query: { page: '2' } });
    });

    it('invites a customer with no bookings to find vendors', async () => {
      const root = await open('/app/bookings', testPage([]));

      expect(root.textContent).toContain(t('bookings.list.emptyTitle'));
      expect(root.textContent).toContain(t('bookings.list.emptyBody'));
      expect(cards(root)).toEqual([]);
      const findLinks = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).filter(
        (a) => a.textContent!.trim() === t('bookings.list.findVendors'),
      );
      // One in the heading, one in the empty state.
      expect(findLinks).toHaveLength(2);
      expect(findLinks.every((a) => a.getAttribute('href') === '/vendors')).toBe(true);
    });

    it('says when no booking has the chosen status, with a way back to all of them', async () => {
      const root = await open('/app/bookings?status=CANCELLED', testPage([]));

      expect(root.textContent).toContain(
        t('bookings.list.noneWithStatus', { status: t('bookings.status.CANCELLED') }),
      );
      expect(root.textContent).toContain(t('bookings.list.noneWithStatusBody'));
      expect(target(link(root, t('bookings.list.showAll')))).toEqual({ path: '/app/bookings', query: {} });
    });

    it('offers a retry when the list cannot be loaded', async () => {
      harness = await RouterTestingHarness.create('/app/bookings');
      expectList().flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      let root = await render();

      const alert = root.querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain("We couldn't load this");
      (Array.from(alert.querySelectorAll('button')).at(-1) as HTMLButtonElement).click();
      await render();

      expectList().flush(ok(testPage(twoBookings())));
      root = await render();
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(cards(root)).toHaveLength(2);
    });
  });

  describe('for a vendor', () => {
    it('names the customer on each card and links to the vendor area', async () => {
      const root = await open('/vendor/bookings');

      expect(root.querySelector('h1')?.textContent?.trim()).toBe(t('bookings.list.vendorTitle'));
      expect(link(root, t('bookings.list.findVendors'))).toBeUndefined();

      const [first, second] = cards(root);
      expect(first.getAttribute('href')).toBe('/vendor/bookings/41');
      expect(first.querySelector('h3')?.textContent?.trim()).toBe('Asha Verma');
      expect(first.textContent).toContain("Asha's Sangeet");
      expect(second.getAttribute('href')).toBe('/vendor/bookings/42');
      expect(second.querySelector('h3')?.textContent?.trim()).toBe('Ravi Kapoor');
      expect(second.textContent).toContain('Roka lunch');
      expect(target(tabs(root)[0])).toEqual({ path: '/vendor/bookings', query: {} });
    });

    it('says when the inbox is empty, without sending the vendor to find vendors', async () => {
      const root = await open('/vendor/bookings', testPage([]));

      expect(root.textContent).toContain(t('bookings.list.vendorEmptyTitle'));
      expect(root.textContent).toContain(t('bookings.list.vendorEmptyBody'));
      expect(link(root, t('bookings.list.findVendors'))).toBeUndefined();
    });
  });
});
