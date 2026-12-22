import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testCategory } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Booking, EventOverview, Page, PlannedEvent } from '../../core/api/api.models';
import { formatDate, formatTime } from '../../core/format/dates';
import { formatMoney } from '../../core/format/money';
import { EventOverviewPage } from './event-overview.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** 12:00 in India on 21 December 2026. */
const NOW = new Date('2026-12-21T06:30:00Z');

function testEvent(changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id: 1,
    title: "Asha's Sangeet",
    eventType: { code: 'sangeet', name: 'Sangeet', icon: 'music' },
    customCategoryName: null,
    description: 'Dholki practice the week before.',
    eventDate: '2027-01-09',
    startTime: '18:00:00',
    endTime: '23:00:00',
    city: 'Delhi',
    venueAddress: 'Lodhi Road, New Delhi',
    guestCount: 120,
    totalBudget: 500_000,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-11-01T06:30:00Z',
    updatedAt: '2026-11-01T06:30:00Z',
    ...changes,
  };
}

function testOverview(event: Partial<PlannedEvent> = {}, changes: Partial<EventOverview> = {}): EventOverview {
  return {
    event: testEvent(event),
    bookingsByStatus: { REQUESTED: 1, ACCEPTED: 1 },
    openBookings: 2,
    agreedTotal: 30_000,
    paidTotal: 10_000,
    budgetRemaining: 470_000,
    daysToGo: 19,
    ...changes,
  };
}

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
  return { items, page: 0, size: 50, totalItems: items.length, totalPages: items.length > 0 ? 1 : 0, ...changes };
}

/** Two bookings for event 1, and one for another event that the server should not have sent. */
function testBookings(): Page<Booking> {
  return testPage([
    testBooking(41),
    testBooking(42, {
      status: 'ACCEPTED',
      agreedAmount: 30_000,
      vendor: { ...testBooking(42).vendor, slug: 'shutter-tales', businessName: 'Shutter Tales' },
    }),
    testBooking(43, {
      event: { ...testBooking(43).event, id: 2, title: 'Roka lunch' },
      vendor: { ...testBooking(43).vendor, slug: 'roka-caterers', businessName: 'Roka Caterers' },
    }),
  ]);
}

describe('EventOverviewPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectOverview(id = 1): TestRequest {
    return http.expectOne({ method: 'GET', url: `/api/events/${id}/overview` });
  }

  function expectBookings(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/bookings');
  }

  async function open(overview = testOverview(), bookings = testBookings()): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(`/app/events/${overview.event.id}`);
    expectOverview(overview.event.id).flush(ok(overview));
    expectBookings().flush(ok(bookings));
    return render();
  }

  function norm(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  function text(el: Element | null | undefined): string {
    return norm(el?.textContent ?? '');
  }

  function link(root: HTMLElement, label: string): HTMLAnchorElement | undefined {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) => text(a) === label);
  }

  /** Path and query of a link, so the order of query parameters does not matter. */
  function target(a: HTMLAnchorElement | undefined): { path: string; query: Record<string, string> } {
    expect(a).toBeDefined();
    const url = new URL(a!.getAttribute('href')!, 'http://localhost');
    return { path: url.pathname, query: Object.fromEntries(url.searchParams.entries()) };
  }

  function rows(root: HTMLElement, sectionTitleId: string): [string, string][] {
    const section = root.querySelector(`section[aria-labelledby="${sectionTitleId}"]`) as HTMLElement;
    return Array.from(section.querySelectorAll('dl > div')).map((row) => [
      text(row.querySelector('dt')),
      text(row.querySelector('dd')),
    ]);
  }

  function bookingsSection(root: HTMLElement): HTMLElement {
    return root.querySelector('section[aria-labelledby="ev-bookings-title"]') as HTMLElement;
  }

  function badgeTexts(root: HTMLElement): string[] {
    const strip = root.querySelector('ev-event-status')!.parentElement!;
    return Array.from(strip.children).map((c) => text(c));
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'app/events/:id', component: EventOverviewPage },
            { path: 'app/events/:id/:page', component: Landing },
            { path: 'app/events', component: Landing },
            { path: 'app/bookings', component: Landing },
            { path: 'app/bookings/:id', component: Landing },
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
    vi.useRealTimers();
  });

  it('shows the event, its planning pages, the vendors asked and the money so far', async () => {
    harness = await RouterTestingHarness.create('/app/events/1');
    const loading = (harness.routeNativeElement as HTMLElement).querySelector('[role="status"]');
    expect(loading?.getAttribute('aria-label')).toBe(t('events.overview.loading'));

    expectOverview().flush(ok(testOverview()));
    const req = expectBookings();
    expect(req.request.params.get('eventId')).toBe('1');
    expect(req.request.params.get('size')).toBe('50');
    req.flush(ok(testBookings()));
    const root = await render();

    expect(text(root.querySelector('h1'))).toBe("Asha's Sangeet");
    expect(root.textContent).toContain(t('cat.event.sangeet', { fallback: 'Sangeet' }));
    expect(document.title).toContain("Asha's Sangeet");
    expect(link(root, 'All events')?.getAttribute('href')).toBe('/app/events');

    expect(link(root, 'Edit details')?.getAttribute('href')).toBe('/app/events/1/edit');
    expect(target(link(root, 'Find vendors'))).toEqual({
      path: '/vendors',
      query: { city: 'Delhi', eventType: 'sangeet', guests: '120' },
    });

    expect(badgeTexts(root)).toEqual(['Planning', 'Days to go: 19']);

    const plan = root.querySelector(`nav[aria-label="${t('events.overview.planTitle')}"]`) as HTMLElement;
    const planLinks = Array.from(plan.querySelectorAll('a')).map((a) => [
      a.getAttribute('href'),
      ...Array.from(a.querySelectorAll(':scope > span:last-child > span')).map((s) => text(s)),
    ]);
    expect(planLinks).toEqual([
      ['/app/events/1/budget', 'Budget', 'Plan and track spending'],
      ['/app/events/1/checklist', 'Checklist', 'Tasks to tick off'],
      ['/app/events/1/guests', 'Guests', 'Guest list and RSVPs'],
      ['/app/events/1/invitation', 'Invitation', 'Share an RSVP link'],
      ['/app/events/1/team', 'Team', 'Invite, vote and split costs'],
    ]);

    // Only this event's bookings, each linking to its page.
    const cards = Array.from(bookingsSection(root).querySelectorAll<HTMLAnchorElement>('ev-booking-card a'));
    expect(cards.map((a) => [a.getAttribute('href'), text(a.querySelector('h3'))])).toEqual([
      ['/app/bookings/41', 'Beat Bazaar DJs'],
      ['/app/bookings/42', 'Shutter Tales'],
    ]);
    expect(bookingsSection(root).textContent).not.toContain('Roka Caterers');
    expect(link(root, 'See all bookings')).toBeUndefined();

    const byStatus = root.querySelector(`ul[aria-label="${t('events.overview.byStatus')}"]`) as HTMLElement;
    const counts = Array.from(byStatus.querySelectorAll('li')).map((li) => [
      text(li.querySelector('ev-booking-status')),
      text(li.querySelector(':scope > span')),
    ]);
    expect(counts).toEqual([
      [t('bookings.status.REQUESTED'), '1'],
      [t('bookings.status.ACCEPTED'), '1'],
    ]);

    expect(rows(root, 'ev-money-title')).toEqual([
      ['Total budget (₹)', formatMoney(500_000)],
      ['Agreed with vendors', formatMoney(30_000)],
      ['Paid (net of refunds)', formatMoney(10_000)],
      ['Left in budget', formatMoney(470_000)],
    ]);
    expect(root.textContent).not.toContain("You've agreed more than your budget.");

    expect(rows(root, 'ev-details-title')).toEqual([
      ['Date', norm(`${formatDate('2027-01-09', 'en', 'long')} ${formatTime('18:00:00', 'en')} – ${formatTime('23:00:00', 'en')}`)],
      ['City', 'Delhi'],
      ['Venue or address', 'Lodhi Road, New Delhi'],
      ['Guests', '120'],
      ['Notes for yourself', 'Dholki practice the week before.'],
    ]);
  });

  it('shows a viewer the event without ways to change it', async () => {
    const root = await open(
      testOverview({ myRole: 'VIEWER' }, { bookingsByStatus: {}, openBookings: 0, agreedTotal: 0, paidTotal: 0 }),
      testPage([]),
    );

    expect(link(root, 'Edit details')).toBeUndefined();
    expect(link(root, 'Find vendors')).toBeUndefined();
    expect(badgeTexts(root)).toEqual(['Planning', 'Days to go: 19', 'View only']);
    expect(root.querySelector(`ul[aria-label="${t('events.overview.byStatus')}"]`)).toBeNull();

    const empty = bookingsSection(root).querySelector('ev-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('No vendors asked yet');
    expect(empty.textContent).toContain('No vendors were booked for this event.');
    expect(empty.querySelector('a')).toBeNull();
  });

  it('invites the planner to find vendors when none has been asked', async () => {
    const root = await open(
      testOverview({}, { bookingsByStatus: {}, openBookings: 0, agreedTotal: 0, paidTotal: 0 }),
      testPage([]),
    );

    const empty = bookingsSection(root).querySelector('ev-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('No vendors asked yet');
    expect(empty.textContent).toContain(t('events.overview.noBookingsBody'));
    expect(target(link(empty, 'Find vendors'))).toEqual({
      path: '/vendors',
      query: { city: 'Delhi', eventType: 'sangeet', guests: '120' },
    });
  });

  it.each([
    ['COMPLETED', 'OWNER', ['Completed', 'This date has passed']],
    ['CANCELLED', 'EDITOR', ['Cancelled', 'Days to go: 19', 'Can edit']],
    ['CONFIRMED', 'OWNER', ['Confirmed', 'Days to go: 19']],
  ] as const)('offers no changes once the event is %s', async (status, myRole, badges) => {
    const root = await open(
      testOverview({ status, myRole }, { daysToGo: status === 'COMPLETED' ? -3 : 19 }),
      testPage([]),
    );
    expect(link(root, 'Edit details')).toBeUndefined();
    expect(link(root, 'Find vendors')).toBeUndefined();
    expect(badgeTexts(root)).toEqual(badges);
    expect(bookingsSection(root).textContent).toContain('No vendors were booked for this event.');
  });

  it('shows the event day as today', async () => {
    const root = await open(testOverview({ eventDate: '2026-12-21' }, { daysToGo: 0 }));
    expect(badgeTexts(root)).toEqual(['Planning', 'Today']);
  });

  it('shows a demo event as a demo', async () => {
    const root = await open(testOverview({ demo: true }));
    expect(root.querySelector('ev-demo-badge')).not.toBeNull();
  });

  it('says when there is no budget, and leaves out the rest of the budget', async () => {
    const root = await open(testOverview({ totalBudget: null }, { budgetRemaining: null }));
    expect(rows(root, 'ev-money-title')).toEqual([
      ['Total budget (₹)', 'Not set'],
      ['Agreed with vendors', formatMoney(30_000)],
      ['Paid (net of refunds)', formatMoney(10_000)],
    ]);
  });

  it('warns when more has been agreed than the budget', async () => {
    const root = await open(testOverview({ totalBudget: 20_000 }, { budgetRemaining: -10_000 }));
    expect(rows(root, 'ev-money-title')).toContainEqual(['Left in budget', formatMoney(-10_000)]);
    expect(root.textContent).toContain("You've agreed more than your budget.");
  });

  it('shows a custom event type by its name, and only the details that are set', async () => {
    const root = await open(
      testOverview({
        eventType: { code: 'custom', name: 'Something else', icon: 'sparkles' },
        customCategoryName: 'Housewarming brunch',
        endTime: null,
        guestCount: null,
        venueAddress: null,
        description: null,
      }),
    );

    expect(text(root.querySelector('ev-dashboard-heading p'))).toBe('Housewarming brunch');
    // No event type filter for a custom type, and no guests when there's no count.
    expect(target(link(root, 'Find vendors'))).toEqual({ path: '/vendors', query: { city: 'Delhi' } });
    expect(rows(root, 'ev-details-title')).toEqual([
      ['Date', norm(`${formatDate('2027-01-09', 'en', 'long')} ${formatTime('18:00:00', 'en')} onwards`)],
      ['City', 'Delhi'],
      ['Guests', 'Not set'],
    ]);
  });

  it('shows only the date when there is no start time', async () => {
    const root = await open(testOverview({ startTime: null, endTime: null }));
    expect(rows(root, 'ev-details-title')[0]).toEqual(['Date', norm(formatDate('2027-01-09', 'en', 'long'))]);
  });

  it('links to all bookings when the event has more than fit', async () => {
    const root = await open(testOverview(), { ...testBookings(), totalItems: 60, totalPages: 2 });
    expect(link(root, 'See all bookings')?.getAttribute('href')).toBe('/app/bookings');
  });

  it.each(['abc', '0', '-4', '2.5'])('shows "not found" for the bad id %s without asking the server', async (id) => {
    harness = await RouterTestingHarness.create(`/app/events/${id}`);
    const root = await render();

    const empty = root.querySelector('ev-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('Event not found');
    expect(empty.textContent).toContain(t('events.overview.notFoundBody'));
    expect(link(empty, 'All events')?.getAttribute('href')).toBe('/app/events');
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(root.querySelector('h1')).toBeNull();
    http.expectNone(() => true);
  });

  it('shows "not found" when the server has no such event', async () => {
    harness = await RouterTestingHarness.create('/app/events/99');
    expectOverview(99).flush(fail('NOT_FOUND', 'Event not found.'), { status: 404, statusText: 'Not Found' });
    expectBookings().flush(ok(testPage([])));
    const root = await render();

    expect(root.querySelector('ev-empty-state')?.textContent).toContain('Event not found');
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(root.querySelector('h1')).toBeNull();
  });

  it('offers a retry when the event fails to load, and reloads the event and its bookings', async () => {
    harness = await RouterTestingHarness.create('/app/events/1');
    expectOverview().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    expectBookings().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await render();

    const error = root.querySelector('ev-error-state') as HTMLElement;
    expect(error.textContent).toContain("We couldn't load this");
    expect(root.querySelector('h1')).toBeNull();

    Array.from(error.querySelectorAll('button')).find((b) => text(b) === 'Try again')!.click();
    await render();
    expectOverview().flush(ok(testOverview()));
    expectBookings().flush(ok(testBookings()));
    await render();

    expect(text(root.querySelector('h1'))).toBe("Asha's Sangeet");
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(bookingsSection(root).querySelectorAll('ev-booking-card')).toHaveLength(2);
  });

  it('shows the event when only its bookings fail, with a retry for the bookings', async () => {
    harness = await RouterTestingHarness.create('/app/events/1');
    expectOverview().flush(ok(testOverview()));
    expectBookings().error(new ProgressEvent('error'), { status: 0, statusText: '' });
    const root = await render();

    expect(text(root.querySelector('h1'))).toBe("Asha's Sangeet");
    const error = bookingsSection(root).querySelector('ev-error-state') as HTMLElement;
    expect(error.textContent).toContain(t('errors.NETWORK'));
    expect(rows(root, 'ev-money-title')).toHaveLength(4);

    Array.from(error.querySelectorAll('button')).find((b) => text(b) === 'Try again')!.click();
    await render();
    http.expectNone({ method: 'GET', url: '/api/events/1/overview' });
    expectBookings().flush(ok(testBookings()));
    await render();

    expect(bookingsSection(root).querySelector('ev-error-state')).toBeNull();
    expect(bookingsSection(root).querySelectorAll('ev-booking-card')).toHaveLength(2);
  });
});
