import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { BusyDay, VendorAvailability } from '../../core/api/api.models';
import { AvailabilityCalendar } from './availability-calendar';

/** 12:00 on Monday 21 December 2026 in India. */
const NOW = new Date('2026-12-21T06:30:00Z');

function availability(from: string, to: string, days: BusyDay[]): VendorAvailability {
  return { vendorSlug: 'beat-bazaar', from, to, days };
}

const DECEMBER_DAYS: BusyDay[] = [
  // Deliberately out of order: the list is sorted by date.
  { date: '2026-12-28', blocked: false, booked: [{ startTime: '18:00:00', endTime: null, allDay: false }] },
  { date: '2026-12-25', blocked: true, booked: [] },
  {
    date: '2026-12-24',
    blocked: false,
    booked: [
      { startTime: '17:00:00', endTime: '23:00:00', allDay: false },
      { startTime: null, endTime: null, allDay: true },
    ],
  },
  // Blocked wins over bookings.
  { date: '2026-12-30', blocked: true, booked: [{ startTime: '10:00:00', endTime: '12:00:00', allDay: false }] },
  // Busy days that have passed are shown as past and left out of the list.
  { date: '2026-12-10', blocked: false, booked: [{ startTime: null, endTime: null, allDay: true }] },
];

describe('AvailabilityCalendar', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AvailabilityCalendar>;

  function create(inputs: { selectedDate?: string | null; initialMonth?: string | null } = {}): void {
    fixture = TestBed.createComponent(AvailabilityCalendar);
    fixture.componentRef.setInput('slug', 'beat-bazaar');
    if (inputs.selectedDate !== undefined) {
      fixture.componentRef.setInput('selectedDate', inputs.selectedDate);
    }
    if (inputs.initialMonth !== undefined) {
      fixture.componentRef.setInput('initialMonth', inputs.initialMonth);
    }
    fixture.detectChanges();
  }

  /** Resources deliver their value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function expectMonth(from: string, to: string): TestRequest {
    return http.expectOne(
      (r) =>
        r.url === '/api/vendors/beat-bazaar/availability' && r.params.get('from') === from && r.params.get('to') === to,
    );
  }

  function heading(root: HTMLElement): string | undefined {
    return root.querySelector('h3')?.textContent?.trim();
  }

  function navButton(root: HTMLElement, label: 'Previous month' | 'Next month'): HTMLButtonElement {
    return root.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
  }

  /** The cells of the shown month, by day of the month (index 0 is the 1st). */
  function days(root: HTMLElement): HTMLTableCellElement[] {
    return Array.from(root.querySelectorAll<HTMLTableCellElement>('tbody td:not([aria-hidden])'));
  }

  function spoken(cell: HTMLElement): string | undefined {
    return cell.querySelector('.sr-only')?.textContent?.replace(/\s+/g, ' ').trim();
  }

  function busyList(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll('h4 + ul > li')).map((li) =>
      Array.from(li.children)
        .map((part) => part.textContent!.replace(/\s+/g, ' ').trim())
        .join(' '),
    );
  }

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('opens at this month with Monday-first weekday columns', async () => {
    create();
    let root = await render();
    expect(heading(root)).toBe('December 2026');
    expect(root.querySelector('caption')?.textContent?.trim()).toBe('Busy days in December 2026');
    expect(root.querySelector('table')?.getAttribute('aria-busy')).toBe('true');

    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', [])));
    root = await render();

    const columns = Array.from(root.querySelectorAll('thead abbr'));
    expect(columns.map((a) => a.textContent?.trim())).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(columns[0].getAttribute('title')).toBe('Monday');
    // 1 December 2026 is a Tuesday, so the first row starts with one padding cell.
    const firstRow = root.querySelectorAll('tbody tr')[0].querySelectorAll('td');
    expect(firstRow[0].getAttribute('aria-hidden')).toBe('true');
    expect(firstRow[1].textContent).toContain('1');
    expect(days(root)).toHaveLength(31);
    expect(root.querySelector('table')?.getAttribute('aria-busy')).toBe('false');
  });

  it('shows past, free, booked and blocked days, and lists what is busy', async () => {
    create();
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', DECEMBER_DAYS)));
    const root = await render();
    const cells = days(root);

    expect(spoken(cells[9])).toBe('Thursday, 10 December 2026, past');
    expect(spoken(cells[19])).toBe('Sunday, 20 December 2026, past');
    expect(spoken(cells[20])).toBe('Monday, 21 December 2026, nothing booked yet');
    expect(spoken(cells[23])).toBe('Thursday, 24 December 2026, has confirmed bookings');
    expect(spoken(cells[24])).toBe('Friday, 25 December 2026, not taking bookings');
    expect(spoken(cells[27])).toBe('Monday, 28 December 2026, has confirmed bookings');
    expect(spoken(cells[29])).toBe('Wednesday, 30 December 2026, not taking bookings');

    // Booked days get a dot; other days don't.
    const dot = (cell: HTMLElement) => cell.querySelector('span.rounded-full');
    expect(dot(cells[23])).not.toBeNull();
    expect(dot(cells[24])).toBeNull();
    expect(dot(cells[20])).toBeNull();
    expect(dot(cells[9])).toBeNull();

    expect(root.querySelector('h4')?.textContent?.trim()).toBe('Busy this month');
    expect(busyList(root)).toEqual([
      '24 Dec Booked: 5:00 pm – 11:00 pm all day',
      '25 Dec Not taking bookings',
      '28 Dec Booked: 6:00 pm – midnight',
      '30 Dec Not taking bookings',
    ]);
    expect(root.querySelector('[aria-current="date"]')).toBeNull();
  });

  it('says when nothing is booked or blocked', async () => {
    create();
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', [])));
    const root = await render();

    expect(root.textContent).toContain('Nothing is booked or blocked this month yet.');
    expect(root.querySelector('h4')).toBeNull();
    expect(days(root).slice(20).every((c) => spoken(c)?.endsWith('nothing booked yet'))).toBe(true);
  });

  it('opens at the selected date’s month and rings that day', async () => {
    create({ selectedDate: '2027-03-14' });
    expectMonth('2027-03-01', '2027-03-31').flush(
      ok(availability('2027-03-01', '2027-03-31', [{ date: '2027-03-14', blocked: false, booked: [] }])),
    );
    const root = await render();

    expect(heading(root)).toBe('March 2027');
    const ringed = root.querySelectorAll('[aria-current="date"]');
    expect(ringed).toHaveLength(1);
    expect(spoken(ringed[0] as HTMLElement)).toBe('Sunday, 14 March 2027, nothing booked yet');
    expect(ringed[0].className).toContain('ring-brand-600');
    expect(root.querySelector('ul[aria-label="Calendar key"]')?.textContent).toContain('Your event date');
  });

  it('leaves the event date out of the key when there is none', async () => {
    create();
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', [])));
    const root = await render();
    const key = root.querySelector('ul[aria-label="Calendar key"]')?.textContent;
    expect(key).toContain('nothing booked yet');
    expect(key).toContain('has confirmed bookings');
    expect(key).toContain('not taking bookings');
    expect(key).not.toContain('Your event date');
  });

  it('prefers the month it is asked to open at over the selected date', async () => {
    create({ selectedDate: '2027-03-14', initialMonth: '2027-01' });
    expectMonth('2027-01-01', '2027-01-31').flush(ok(availability('2027-01-01', '2027-01-31', [])));
    const root = await render();
    expect(heading(root)).toBe('January 2027');
    expect(root.querySelector('[aria-current="date"]')).toBeNull();
  });

  it('moves between months and cannot go before this month', async () => {
    create();
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', DECEMBER_DAYS)));
    let root = await render();
    expect(navButton(root, 'Previous month').disabled).toBe(true);
    expect(navButton(root, 'Next month').disabled).toBe(false);

    navButton(root, 'Next month').click();
    root = await render();
    expect(heading(root)).toBe('January 2027');
    expectMonth('2027-01-01', '2027-01-31').flush(
      ok(
        availability('2027-01-01', '2027-01-31', [
          { date: '2027-01-09', blocked: false, booked: [{ startTime: '19:00:00', endTime: '23:30:00', allDay: false }] },
        ]),
      ),
    );
    root = await render();
    expect(navButton(root, 'Previous month').disabled).toBe(false);
    expect(busyList(root)).toEqual(['9 Jan Booked: 7:00 pm – 11:30 pm']);
    // Every day of a future month is open to bookings unless busy.
    expect(spoken(days(root)[0])).toBe('Friday, 1 January 2027, nothing booked yet');

    navButton(root, 'Previous month').click();
    root = await render();
    expect(heading(root)).toBe('December 2026');
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', [])));
    root = await render();
    expect(navButton(root, 'Previous month').disabled).toBe(true);
  });

  it('cannot go more than three years ahead', async () => {
    create({ initialMonth: '2029-12' });
    expectMonth('2029-12-01', '2029-12-31').flush(ok(availability('2029-12-01', '2029-12-31', [])));
    const root = await render();
    expect(heading(root)).toBe('December 2029');
    expect(navButton(root, 'Next month').disabled).toBe(true);
    expect(navButton(root, 'Previous month').disabled).toBe(false);
  });

  it('keeps a start month outside the allowed range within it', async () => {
    create({ initialMonth: '2035-06' });
    expectMonth('2029-12-01', '2029-12-31').flush(ok(availability('2029-12-01', '2029-12-31', [])));
    expect(heading(await render())).toBe('December 2029');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    create({ selectedDate: '2026-10-02' });
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', [])));
    expect(heading(await render())).toBe('December 2026');
  });

  it('shows a load error with a retry', async () => {
    create();
    expectMonth('2026-12-01', '2026-12-31').flush(fail('INTERNAL_ERROR', 'Broken.'), {
      status: 500,
      statusText: 'Server Error',
    });
    let root = await render();
    const alert = root.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain("We couldn't load this vendor's calendar.");
    expect(root.querySelector('h4')).toBeNull();
    expect(root.textContent).not.toContain('Nothing is booked or blocked');
    // The month grid still shows, so the visitor can move to another month.
    expect(days(root)).toHaveLength(31);

    (alert.querySelector('button') as HTMLButtonElement).click();
    root = await render();
    expectMonth('2026-12-01', '2026-12-31').flush(ok(availability('2026-12-01', '2026-12-31', DECEMBER_DAYS)));
    root = await render();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(busyList(root)).toHaveLength(4);
  });
});
