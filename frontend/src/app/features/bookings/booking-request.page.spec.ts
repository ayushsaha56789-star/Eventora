import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testPackage, testVendorDetail } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Booking, BookingDetail, BusyDay, PlannedEvent, VendorDetail } from '../../core/api/api.models';
import { formatMoney } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import { BookingRequestPage } from './booking-request.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** Today is 21 Dec 2026 in India for every test. */
const NOW = new Date('2026-12-21T06:30:00Z');

function testEvent(id: number, changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id,
    title: `Event ${id}`,
    eventType: { code: 'sangeet', name: 'Sangeet', icon: 'eighth-notes' },
    customCategoryName: null,
    description: null,
    eventDate: '2027-01-09',
    startTime: '18:00:00',
    endTime: '23:00:00',
    city: 'Delhi',
    venueAddress: null,
    guestCount: 120,
    totalBudget: null,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
    ...changes,
  };
}

/** Three events that can be booked for (ids 6, 2, 1 by date) and three that can't. */
function myEvents(): PlannedEvent[] {
  return [
    testEvent(1, { title: "Asha's Sangeet", eventDate: '2027-01-09' }),
    testEvent(2, { title: 'Roka lunch', eventDate: '2026-12-28', myRole: 'EDITOR' }),
    testEvent(3, { title: 'Reception', eventDate: '2027-02-01', status: 'CONFIRMED' }),
    testEvent(4, { title: 'Old party', eventDate: '2026-12-01' }),
    testEvent(5, { title: "Cousin's wedding", eventDate: '2027-03-01', myRole: 'VIEWER' }),
    testEvent(6, { title: 'Dinner tonight', eventDate: '2026-12-21' }),
  ];
}

function testBookingDetail(changes: Partial<Booking> = {}): BookingDetail {
  const booking: Booking = {
    id: 41,
    bookingRef: 'EVB-2027-0041',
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
      primaryCategory: testVendorDetail().primaryCategory,
      demo: true,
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
    createdAt: '2026-12-21T06:30:00Z',
    updatedAt: '2026-12-21T06:30:00Z',
    ...changes,
  };
  return { booking, quotations: [], history: [], payments: [] };
}

/** The vendor with an extra per-guest package (id 14, 100 to 500 guests). */
function vendorWithPerGuest(): VendorDetail {
  const v = testVendorDetail();
  return {
    ...v,
    services: [
      {
        ...v.services[0],
        packages: [
          ...v.services[0].packages,
          testPackage(14, { name: 'Per plate', price: 1_200, priceUnit: 'PER_GUEST', minGuests: 100, maxGuests: 500 }),
        ],
      },
    ],
  };
}

describe('BookingRequestPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  /** `from..to` of every availability request answered, in order. */
  let availabilityCalls: string[];

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  /** Answers the vendor's availability requests (the calendar's month and the event's day). */
  function flushAvailability(busy: BusyDay[]): number {
    let answered = 0;
    for (const req of http.match((r) => r.url === '/api/vendors/beat-bazaar/availability')) {
      if (req.cancelled) {
        continue;
      }
      const from = req.request.params.get('from')!;
      const to = req.request.params.get('to')!;
      availabilityCalls.push(`${from}..${to}`);
      req.flush(ok({ vendorSlug: 'beat-bazaar', from, to, days: busy.filter((d) => d.date >= from && d.date <= to) }));
      answered++;
    }
    return answered;
  }

  /** Renders until no availability request is left open. */
  async function settle(busy: BusyDay[] = []): Promise<HTMLElement> {
    let root = await render();
    for (let i = 0; i < 4 && flushAvailability(busy) > 0; i++) {
      root = await render();
    }
    return root;
  }

  async function open(
    url = '/vendors/beat-bazaar/book',
    events: PlannedEvent[] = myEvents(),
    vendor: VendorDetail = testVendorDetail(),
    busy: BusyDay[] = [],
  ): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    http.expectOne('/api/vendors/beat-bazaar').flush(ok(vendor));
    http.expectOne('/api/events').flush(ok(events));
    return settle(busy);
  }

  function select(root: HTMLElement, selector: string, text: string): void {
    const el = root.querySelector(selector) as HTMLSelectElement;
    const option = Array.from(el.options).find((o) => o.textContent!.includes(text));
    expect(option, `option "${text}" in ${selector}`).toBeDefined();
    el.value = option!.value;
    el.dispatchEvent(new Event('change'));
  }

  function type(root: HTMLElement, selector: string, value: string): void {
    const el = root.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
  }

  function selectedText(root: HTMLElement, selector: string): string {
    const el = root.querySelector(selector) as HTMLSelectElement;
    return el.selectedOptions[0]?.textContent?.trim() ?? '';
  }

  function text(root: HTMLElement, selector: string): string | null {
    return root.querySelector(selector)?.textContent?.trim() ?? null;
  }

  async function submit(root: HTMLElement): Promise<HTMLElement> {
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    return render();
  }

  function submitButton(root: HTMLElement): HTMLButtonElement {
    return root.querySelector('button[type="submit"]') as HTMLButtonElement;
  }

  function formAlert(root: HTMLElement): HTMLElement | null {
    return root.querySelector('form [role="alert"]');
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    localStorage.clear();
    availabilityCalls = [];
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'vendors/:slug/book', component: BookingRequestPage },
            { path: 'vendors/:slug', component: Landing },
            { path: 'app/bookings/:id', component: Landing },
            { path: 'app/events/new', component: Landing },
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

  describe('loading', () => {
    it('loads the vendor and the events, and offers only planned, upcoming events the customer can change', async () => {
      harness = await RouterTestingHarness.create('/vendors/beat-bazaar/book');
      expect((harness.routeNativeElement as HTMLElement).querySelector('[role="status"]')).not.toBeNull();

      http.expectOne((r) => r.method === 'GET' && r.urlWithParams === '/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
      http.expectOne((r) => r.method === 'GET' && r.urlWithParams === '/api/events').flush(ok(myEvents()));
      const root = await settle();

      expect(root.querySelector('[role="status"]')).toBeNull();
      expect(text(root, 'h1')).toBe(t('bookings.request.title', { vendor: 'Beat Bazaar DJs' }));

      const options = Array.from((root.querySelector('#ev-req-event') as HTMLSelectElement).options).map((o) =>
        o.textContent!.trim(),
      );
      expect(options).toHaveLength(4);
      expect(options[0]).toBe(t('bookings.request.pickEvent'));
      // Sorted by date: today's event is still offered; past, confirmed and view-only ones are not.
      expect(options[1]).toContain('Dinner tonight');
      expect(options[2]).toContain('Roka lunch');
      expect(options[3]).toContain("Asha's Sangeet");
      expect(options[3]).toContain('9 Jan 2027');
      expect(options.join(' ')).not.toMatch(/Reception|Old party|Cousin/);

      expect(text(root, '#ev-req-event-hint')).toBe(t('bookings.request.eventHintHidden', { count: 3 }));
      // With several events nothing is picked, so only the calendar's month is asked for.
      expect(selectedText(root, '#ev-req-event')).toBe(t('bookings.request.pickEvent'));
      expect(availabilityCalls).toEqual(['2026-12-01..2026-12-31']);

      const packages = Array.from((root.querySelector('#ev-req-package') as HTMLSelectElement).options).map((o) =>
        o.textContent!.trim(),
      );
      expect(packages[0]).toBe(t('bookings.request.noPackage'));
      expect(packages.slice(1).map((p) => p.split(' · ')[0])).toEqual(['Sangeet Starter', 'Full Night']);
      expect(submitButton(root).textContent).toContain(t('bookings.request.submitQuote'));
    });

    it('prefills the event and the package from the query', async () => {
      const root = await open('/vendors/beat-bazaar/book?event=1&package=13');

      expect(selectedText(root, '#ev-req-event')).toContain("Asha's Sangeet");
      expect(selectedText(root, '#ev-req-package')).toContain('Full Night');
      expect(text(root, 'section[aria-labelledby="ev-req-estimate-title"]')).toContain(formatMoney(60_000));
      expect(submitButton(root).textContent).toContain(t('bookings.request.submit'));
      // The event's day is checked, and the calendar opens on the event's month.
      expect(availabilityCalls).toContain('2027-01-09..2027-01-09');
      expect(availabilityCalls).toContain('2027-01-01..2027-01-31');
    });

    it('picks the only event there is, and ignores a package the vendor does not have', async () => {
      const root = await open('/vendors/beat-bazaar/book?package=99', [
        testEvent(1, { title: "Asha's Sangeet" }),
        testEvent(4, { title: 'Old party', eventDate: '2026-12-01' }),
      ]);

      expect(selectedText(root, '#ev-req-event')).toContain("Asha's Sangeet");
      expect(selectedText(root, '#ev-req-package')).toBe(t('bookings.request.noPackage'));
      expect(text(root, '#ev-req-event-hint')).toBe(t('bookings.request.eventHintHidden', { count: 1 }));
    });

    it('does not pick an event from the query that cannot be booked', async () => {
      const root = await open('/vendors/beat-bazaar/book?event=3&package=12');

      expect(selectedText(root, '#ev-req-event')).toBe(t('bookings.request.pickEvent'));
      expect(selectedText(root, '#ev-req-package')).toContain('Sangeet Starter');
    });

    it('explains that none of the events can be booked for, and links to a new event that comes back here', async () => {
      const root = await open('/vendors/beat-bazaar/book?package=12', [
        testEvent(4, { eventDate: '2026-12-01' }),
        testEvent(5, { myRole: 'VIEWER' }),
      ]);

      expect(root.querySelector('form')).toBeNull();
      expect(root.textContent).toContain(t('bookings.request.noEventsTitle'));
      expect(root.textContent).toContain(t('bookings.request.noOpenEventsBody'));
      const link = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
        a.textContent!.includes(t('bookings.request.createEvent')),
      )!;
      const href = new URL(link.getAttribute('href')!, 'http://localhost');
      expect(href.pathname).toBe('/app/events/new');
      expect(href.searchParams.get('returnUrl')).toBe('/vendors/beat-bazaar/book?package=12');
      // No calendar, so no availability requests.
      expect(availabilityCalls).toEqual([]);
    });

    it('asks a customer with no events to create one', async () => {
      const root = await open('/vendors/beat-bazaar/book', []);

      expect(root.querySelector('form')).toBeNull();
      expect(root.textContent).toContain(t('bookings.request.noEventsTitle'));
      expect(root.textContent).toContain(t('bookings.request.noEventsBody'));
    });

    it('says when the vendor does not exist', async () => {
      harness = await RouterTestingHarness.create('/vendors/nobody/book');
      http
        .expectOne('/api/vendors/nobody')
        .flush(fail('NOT_FOUND', 'Vendor not found.'), { status: 404, statusText: 'Not Found' });
      http.expectOne('/api/events').flush(ok(myEvents()));
      const root = await render();

      expect(root.textContent).toContain(t('vendor.detail.notFoundTitle'));
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(root.querySelector('form')).toBeNull();
    });

    it('offers a retry when the events cannot be loaded, and loads only them again', async () => {
      harness = await RouterTestingHarness.create('/vendors/beat-bazaar/book');
      http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
      http.expectOne('/api/events').flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      let root = await render();

      const alert = root.querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain("We couldn't load this");
      (Array.from(alert.querySelectorAll('button')).at(-1) as HTMLButtonElement).click();
      await render();

      http.expectNone('/api/vendors/beat-bazaar');
      http.expectOne('/api/events').flush(ok(myEvents()));
      root = await settle();
      expect(root.querySelector('form')).not.toBeNull();
    });
  });

  describe('checks before sending', () => {
    it('requires an event', async () => {
      let root = await open();

      root = await submit(root);

      expect(text(root, '#ev-req-event-error')).toBe(t('validation.booking.eventIdRequired'));
      expect(root.querySelector('#ev-req-event')!.getAttribute('aria-invalid')).toBe('true');
      http.expectNone((r) => r.method === 'POST');
    });

    it('needs a start time for custom times, and an end after the start', async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1');
      expect(root.querySelector('#ev-req-start')).toBeNull();

      (root.querySelector('input[type="radio"][value="custom"]') as HTMLInputElement).click();
      root = await render();
      // The event's own times are the starting point.
      expect((root.querySelector('#ev-req-start') as HTMLInputElement).value).toBe('18:00');
      expect((root.querySelector('#ev-req-end') as HTMLInputElement).value).toBe('23:00');

      type(root, '#ev-req-start', '');
      root = await submit(root);
      expect(text(root, '#ev-req-start-error')).toBe(t('validation.event.startNeeded'));
      http.expectNone((r) => r.method === 'POST');

      type(root, '#ev-req-start', '22:00');
      type(root, '#ev-req-end', '21:00');
      root = await submit(root);
      expect(root.querySelector('#ev-req-start-error')).toBeNull();
      expect(text(root, '#ev-req-end-error')).toBe(t('validation.event.endBeforeStart'));
      http.expectNone((r) => r.method === 'POST');

      type(root, '#ev-req-end', '23:30');
      root = await submit(root);
      expect(root.querySelector('#ev-req-end-error')).toBeNull();
      const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/bookings');
      expect(req.request.body).toEqual({
        eventId: 1,
        vendorSlug: 'beat-bazaar',
        packageId: null,
        startTime: '22:00',
        endTime: '23:30',
        guestCount: null,
        note: null,
      });
      req.flush(ok(testBookingDetail()));
      await harness.fixture.whenStable();
    });

    it('needs a guest count for a per-guest package, within the package limits', async () => {
      let root = await open(
        '/vendors/beat-bazaar/book?event=7&package=14',
        [testEvent(7, { title: 'Mehendi', guestCount: null })],
        vendorWithPerGuest(),
      );
      const estimate = () => text(root, 'section[aria-labelledby="ev-req-estimate-title"]')!;
      expect(estimate()).toContain(t('bookings.request.estimateNeedsGuests'));

      root = await submit(root);
      expect(text(root, '#ev-req-guests-error')).toBe(t('validation.booking.guestsNeeded'));
      expect(root.querySelector('#ev-req-guests')!.getAttribute('aria-invalid')).toBe('true');

      type(root, '#ev-req-guests', '80');
      root = await render();
      expect(text(root, '#ev-req-guests-error')).toBe(t('validation.booking.guestsBelow', { min: 100 }));

      type(root, '#ev-req-guests', '600');
      root = await render();
      expect(text(root, '#ev-req-guests-error')).toBe(t('validation.booking.guestsAbove', { max: 500 }));
      root = await submit(root);
      http.expectNone((r) => r.method === 'POST');

      type(root, '#ev-req-guests', '150');
      root = await render();
      expect(root.querySelector('#ev-req-guests-error')).toBeNull();
      expect(estimate()).toContain(formatMoney(180_000));
    });

    it("checks the package limits against the event's guest count when none is entered", async () => {
      let root = await open('/vendors/beat-bazaar/book?event=8&package=12', [testEvent(8, { guestCount: 40 })]);

      root = await submit(root);

      // Package 12 takes 50 to 300 guests.
      expect(text(root, '#ev-req-guests-error')).toBe(t('validation.booking.guestsBelow', { min: 50 }));
      http.expectNone((r) => r.method === 'POST');
    });

    it('warns about a blocked day and does not send', async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1&package=12', myEvents(), testVendorDetail(), [
        { date: '2027-01-09', blocked: true, booked: [] },
      ]);

      expect(formAlert(root)?.textContent).toContain(t('bookings.request.dayBlocked'));
      expect(submitButton(root).disabled).toBe(true);

      root = await submit(root);
      http.expectNone((r) => r.method === 'POST');
    });

    it("warns when a confirmed booking overlaps the event's times and does not send", async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1&package=12', myEvents(), testVendorDetail(), [
        { date: '2027-01-09', blocked: false, booked: [{ startTime: '19:00:00', endTime: '22:00:00', allDay: false }] },
      ]);

      expect(formAlert(root)?.textContent).toContain(t('bookings.request.dayOverlap'));
      // The API refuses overlapping requests (BOOKING_CONFLICT), so the form doesn't send one.
      expect(submitButton(root).disabled).toBe(true);
      root = await submit(root);
      http.expectNone((r) => r.method === 'POST');
    });

    it('lists the busy times on the day when they do not overlap', async () => {
      const root = await open('/vendors/beat-bazaar/book?event=1&package=12', myEvents(), testVendorDetail(), [
        { date: '2027-01-09', blocked: false, booked: [{ startTime: '10:00:00', endTime: '12:00:00', allDay: false }] },
      ]);

      const alert = formAlert(root)!;
      expect(alert.textContent).toContain(t('bookings.request.dayPartlyBooked'));
      expect(alert.textContent).not.toContain(t('bookings.request.dayOverlap'));
      expect(submitButton(root).disabled).toBe(false);
    });
  });

  describe('sending', () => {
    it('sends the request, then opens the new booking with a notice', async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1&package=12');
      type(root, '#ev-req-guests', '150');
      type(root, '#ev-req-note', '  Please bring extra speakers.  ');

      root = await submit(root);

      const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/bookings');
      expect(req.request.body).toEqual({
        eventId: 1,
        vendorSlug: 'beat-bazaar',
        packageId: 12,
        startTime: null,
        endTime: null,
        guestCount: 150,
        note: 'Please bring extra speakers.',
      });
      expect(submitButton(root).disabled).toBe(true);

      req.flush(ok(testBookingDetail()));
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/app/bookings/41');
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'bookings.request.sentNotice',
        params: { ref: 'EVB-2027-0041', vendor: 'Beat Bazaar DJs' },
      });
    });

    it('shows why the vendor cannot take it, checks the day again and stays on the page', async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1&package=12');
      availabilityCalls = [];

      root = await submit(root);
      http
        .expectOne((r) => r.method === 'POST' && r.url === '/api/bookings')
        .flush(fail('VENDOR_UNAVAILABLE', 'The vendor is not taking bookings that day.'), {
          status: 409,
          statusText: 'Conflict',
        });
      root = await settle([{ date: '2027-01-09', blocked: true, booked: [] }]);

      const alert = formAlert(root)!;
      expect(alert.textContent).toContain(
        t('errors.VENDOR_UNAVAILABLE', { fallback: 'The vendor is not taking bookings that day.' }),
      );
      expect(alert.textContent).toContain('The vendor is not taking bookings that day.');
      // The day is loaded again and now shows as blocked.
      expect(availabilityCalls).toEqual(['2027-01-09..2027-01-09']);
      expect(root.textContent).toContain(t('bookings.request.dayBlocked'));
      expect(submitButton(root).disabled).toBe(true);
      expect(TestBed.inject(Router).url).toBe('/vendors/beat-bazaar/book?event=1&package=12');
      expect(TestBed.inject(NoticeService).current()).toBeNull();
    });

    it('puts field errors from the server on the fields, and hidden ones in the alert', async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1&package=12');
      type(root, '#ev-req-guests', '250');

      root = await submit(root);
      http
        .expectOne((r) => r.method === 'POST' && r.url === '/api/bookings')
        .flush(
          fail('VALIDATION_FAILED', 'Validation failed.', {
            guestCount: 'This vendor serves at most 200 guests.',
            startTime: 'The vendor starts no later than 17:00.',
          }),
          { status: 400, statusText: 'Bad Request' },
        );
      root = await render();

      const alert = formAlert(root)!;
      expect(alert.textContent).toContain(t('errors.VALIDATION_FAILED'));
      expect(alert.textContent).not.toContain('Validation failed.');
      // The page uses the event's times, so the time message is shown above the form.
      expect(alert.textContent).toContain('The vendor starts no later than 17:00.');
      expect(text(root, '#ev-req-guests-error')).toBe('This vendor serves at most 200 guests.');
      expect(root.querySelector('#ev-req-guests')!.getAttribute('aria-invalid')).toBe('true');
      expect(TestBed.inject(Router).url).toBe('/vendors/beat-bazaar/book?event=1&package=12');
    });

    it('loads the events and the vendor again when the event can no longer be booked', async () => {
      let root = await open('/vendors/beat-bazaar/book?event=1');

      root = await submit(root);
      http
        .expectOne((r) => r.method === 'POST' && r.url === '/api/bookings')
        .flush(fail('EVENT_CLOSED', 'This event is no longer being planned.'), { status: 409, statusText: 'Conflict' });
      await render();

      http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
      http
        .expectOne('/api/events')
        .flush(ok(myEvents().map((e) => (e.id === 1 ? { ...e, status: 'CONFIRMED' as const } : e))));
      root = await settle();

      expect(formAlert(root)?.textContent).toContain('This event is no longer being planned.');
      const options = Array.from((root.querySelector('#ev-req-event') as HTMLSelectElement).options).map((o) =>
        o.textContent!,
      );
      expect(options.join(' ')).not.toContain("Asha's Sangeet");
      expect(TestBed.inject(Router).url).toBe('/vendors/beat-bazaar/book?event=1');
    });
  });
});
