import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ok, fail, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { PlannedEvent } from '../../core/api/api.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { addDays, indiaToday } from '../../core/format/dates';
import { CustomerDashboardPage, UPCOMING_EVENTS_SHOWN } from './customer-dashboard.page';

function plannedEvent(id: number, daysAhead: number, changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id,
    title: `Event ${id}`,
    eventType: { code: 'sangeet', name: 'Sangeet', icon: 'music' },
    customCategoryName: null,
    description: null,
    eventDate: addDays(indiaToday(), daysAhead),
    startTime: null,
    endTime: null,
    city: 'Jaipur',
    venueAddress: null,
    guestCount: 120,
    totalBudget: 300_000,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...changes,
  };
}

describe('CustomerDashboardPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CustomerDashboardPage>;

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Answers the profile and home feed requests, and the events list with `events`. */
  async function load(events: PlannedEvent[]): Promise<HTMLElement> {
    http.expectOne('/api/users/me').flush(ok({ id: 7, fullName: 'Asha Verma', role: 'CUSTOMER', customer: {} }));
    http.expectOne('/api/home').flush(ok({ trendingEvents: [] }));
    http.expectOne('/api/events').flush(ok(events));
    return render();
  }

  function upcomingTitles(root: HTMLElement): string[] {
    const section = root.querySelector('[aria-labelledby="dash-upcoming-title"]') as HTMLElement;
    return Array.from(section.querySelectorAll('li a')).map(
      (a) => a.querySelector('.text-lg')?.textContent?.trim() ?? '',
    );
  }

  beforeEach(() => {
    localStorage.clear();
    const res = testAuthResponse({ role: 'CUSTOMER' });
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
    );
    TestBed.configureTestingModule({
      imports: [CustomerDashboardPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CustomerDashboardPage);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('links the live tools and keeps the rest marked as coming soon', async () => {
    const root = await load([]);

    const tools = root.querySelector('[aria-labelledby="dash-tools-title"]') as HTMLElement;
    const links = Array.from(tools.querySelectorAll<HTMLAnchorElement>('a')).map((a) => [
      a.querySelector('h3, .font-bold')?.textContent?.trim(),
      a.getAttribute('href'),
    ]);
    // Budget, guests and the checklist live on each event's page, so they open the events list.
    expect(links).toEqual([
      ['My events', '/app/events'],
      ['Bookings', '/app/bookings'],
      ['Budget', '/app/events'],
      ['Guests', '/app/events'],
      ['Checklist', '/app/events'],
    ]);
    const soonBadges = Array.from(tools.querySelectorAll('.badge')).map((b) => b.textContent?.trim());
    expect(soonBadges).toEqual(['Coming soon']);
    expect(tools.textContent).toContain('AI assistant');
  });

  it('lists upcoming events soonest first, leaving out past, cancelled and completed ones', async () => {
    const root = await load([
      plannedEvent(1, 40),
      plannedEvent(2, -3),
      plannedEvent(3, 5, { status: 'CANCELLED' }),
      plannedEvent(4, 0),
      plannedEvent(5, 10, { status: 'COMPLETED' }),
      plannedEvent(6, 12, { customCategoryName: 'Office party', status: 'CONFIRMED' }),
    ]);

    expect(upcomingTitles(root)).toEqual(['Event 4', 'Event 6', 'Event 1']);
    expect(root.textContent).toContain('Office party');
    const first = root.querySelector<HTMLAnchorElement>('[aria-labelledby="dash-upcoming-title"] li a');
    expect(first?.getAttribute('href')).toBe('/app/events/4');
  });

  it(`shows at most ${UPCOMING_EVENTS_SHOWN} events and links to the rest`, async () => {
    const root = await load([1, 2, 3, 4, 5].map((id) => plannedEvent(id, id)));

    expect(upcomingTitles(root)).toEqual(['Event 1', 'Event 2', 'Event 3']);
    const more = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('See all 2 more'),
    );
    expect(more?.getAttribute('href')).toBe('/app/events');
  });

  it('invites the customer to create an event when none are coming up', async () => {
    const root = await load([plannedEvent(1, -1)]);

    expect(root.textContent).toContain('No events coming up yet');
    const create = root.querySelector<HTMLAnchorElement>('a[href="/app/events/new"]');
    expect(create?.textContent).toContain('New event');
  });

  it('offers a retry when the events cannot be loaded', async () => {
    http.expectOne('/api/users/me').flush(ok({ id: 7, fullName: 'Asha Verma', role: 'CUSTOMER', customer: {} }));
    http.expectOne('/api/home').flush(ok({ trendingEvents: [] }));
    http.expectOne('/api/events').flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    const alert = root.querySelector('[aria-labelledby="dash-upcoming-title"] [role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain("We couldn't load your events.");
    alert.querySelector('button')!.click();
    await render();

    http.expectOne('/api/events').flush(ok([plannedEvent(9, 3)]));
    root = await render();
    expect(upcomingTitles(root)).toEqual(['Event 9']);
  });
});
