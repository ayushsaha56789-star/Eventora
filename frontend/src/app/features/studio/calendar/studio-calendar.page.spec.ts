import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testBooking, testPage, testVendorDashboard } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { Booking } from '../../../core/api/api.models';
import { MyBusyDay } from '../../../core/api/studio.models';
import { formatDate, formatMonth } from '../../../core/format/dates';
import { NoticeService } from '../../../core/notice/notice.service';
import { StudioCalendarPage, UPCOMING_SIZE } from './studio-calendar.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** December 2026 as the server sees it. "Today" is Monday 21 December 2026. */
function december(): MyBusyDay[] {
  return [
    { date: '2026-12-10', blocked: false, booked: [{ startTime: '18:00:00', endTime: '23:00:00', allDay: false }], note: null },
    { date: '2026-12-24', blocked: true, booked: [], note: 'Family function' },
    { date: '2026-12-26', blocked: false, booked: [{ startTime: '18:00:00', endTime: null, allDay: false }], note: null },
    { date: '2026-12-31', blocked: true, booked: [{ startTime: null, endTime: null, allDay: true }], note: null },
  ];
}

function confirmedBookings(): Booking[] {
  return [
    testBooking(51, {
      status: 'CONFIRMED',
      date: '2026-12-26',
      startTime: '18:00:00',
      endTime: null,
      customer: { name: 'Ravi Kapoor' },
      event: { ...testBooking(51).event, title: 'Roka lunch' },
      demo: true,
    }),
    testBooking(52, { status: 'CONFIRMED', date: '2027-01-09' }),
    testBooking(53, { status: 'CONFIRMED', date: '2026-12-10', customer: { name: 'Past Person' } }),
  ];
}

describe('StudioCalendarPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function paramsOf(req: TestRequest): Record<string, string> {
    const params = req.request.params;
    return Object.fromEntries(params.keys().map((k) => [k, params.get(k)!]));
  }

  function expectMine(from = '2026-12-01', to = '2026-12-31'): TestRequest {
    const req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/vendors/me/availability');
    expect(paramsOf(req)).toEqual({ from, to });
    return req;
  }

  function expectConfirmed(): TestRequest {
    const req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/bookings');
    expect(paramsOf(req)).toEqual({ status: 'CONFIRMED', size: String(UPCOMING_SIZE) });
    return req;
  }

  function pending(req: TestRequest): void {
    req.flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
  }

  async function open(days: MyBusyDay[] = december(), bookings: Booking[] = confirmedBookings()): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create('/vendor/calendar');
    expectMine().flush(ok({ from: '2026-12-01', to: '2026-12-31', days }));
    expectConfirmed().flush(ok(testPage(bookings, { size: UPCOMING_SIZE })));
    return render();
  }

  function cell(root: HTMLElement, date: string): HTMLButtonElement {
    const found = root.querySelector<HTMLButtonElement>(`button[data-date="${date}"]`);
    expect(found, `cell ${date}`).not.toBeNull();
    return found!;
  }

  function label(root: HTMLElement, date: string): string {
    return cell(root, date).querySelector('.sr-only')!.textContent!.replace(/\s+/g, ' ').trim();
  }

  function button(root: HTMLElement, text: string): HTMLButtonElement {
    const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.trim() === text);
    expect(found, `button "${text}"`).toBeDefined();
    return found!;
  }

  function panel(root: HTMLElement): HTMLElement {
    return root.querySelector<HTMLElement>('#ev-calendar-panel')!;
  }

  function note(root: HTMLElement): HTMLTextAreaElement {
    return panel(root).querySelector<HTMLTextAreaElement>('textarea')!;
  }

  function type(field: HTMLTextAreaElement, value: string): void {
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  function key(target: HTMLElement, name: string): void {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  }

  function heading(root: HTMLElement): string {
    return root.querySelector('#ev-cal-month')!.textContent!.trim();
  }

  const longDate = (date: string) => formatDate(date, 'en', 'long');

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T06:30:00Z'));
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'vendor/calendar', component: StudioCalendarPage },
            { path: 'vendor/bookings', component: Landing },
            { path: 'vendor/bookings/:id', component: Landing },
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
    localStorage.clear();
  });

  it('shows the month with past, blocked, booked and free days', async () => {
    const root = await open();

    expect(heading(root)).toBe(formatMonth('2026-12', 'en'));
    expect(root.querySelector('ev-pending-feature')).toBeNull();
    expect(root.querySelector('table[role="grid"]')!.getAttribute('aria-busy')).toBe('false');

    expect(label(root, '2026-12-10')).toContain(t('studioCalendar.cell.past'));
    expect(label(root, '2026-12-24')).toContain(t('studioCalendar.cell.blocked'));
    expect(label(root, '2026-12-24')).toContain(t('studioCalendar.cell.note'));
    expect(label(root, '2026-12-26')).toContain(t('studioCalendar.cell.booked'));
    expect(label(root, '2026-12-26')).toContain(t('studioCalendar.cell.slots', { count: 1 }));
    expect(label(root, '2026-12-28')).toContain(t('studioCalendar.cell.free'));
    expect(label(root, '2026-12-28')).toContain(longDate('2026-12-28'));

    const today = cell(root, '2026-12-21');
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.getAttribute('tabindex')).toBe('0');
    expect(label(root, '2026-12-21')).toContain(t('studioCalendar.cell.today'));
    expect(cell(root, '2026-12-22').getAttribute('tabindex')).toBe('-1');

    // Only days still ahead count: the 26th and the 31st are booked, the 24th and the 31st blocked.
    expect(root.textContent).toContain(t('studioCalendar.summary.booked', { count: 2 }));
    expect(root.textContent).toContain(t('studioCalendar.summary.blocked', { count: 2 }));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.promptTitle'));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.prompt'));
  });

  it('blocks a free day with a private note once the server says so', async () => {
    const root = await open();
    const notices = TestBed.inject(NoticeService);

    cell(root, '2026-12-28').click();
    await render();
    expect(cell(root, '2026-12-28').closest('td')!.getAttribute('aria-selected')).toBe('true');
    expect(panel(root).querySelector('h2')!.textContent!.trim()).toBe(longDate('2026-12-28'));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.freeText'));

    type(note(root), '  Gear servicing  ');
    await render();
    expect(panel(root).textContent).toContain('18/200');
    button(panel(root), t('studioCalendar.panel.block')).click();
    await render();

    const req = http.expectOne((r) => r.method === 'PUT' && r.url === '/api/vendors/me/availability/2026-12-28');
    expect(req.request.body).toEqual({ note: 'Gear servicing' });
    expect(notices.current()).toBeNull();
    req.flush(ok({ date: '2026-12-28', blocked: true, booked: [], note: 'Gear servicing' }));
    await render();

    expect(notices.current()).toMatchObject({
      tone: 'success',
      key: 'studioCalendar.panel.blockedNotice',
      params: { date: longDate('2026-12-28') },
    });
    expect(label(root, '2026-12-28')).toContain(t('studioCalendar.cell.blocked'));
    expect(root.textContent).toContain(t('studioCalendar.summary.blocked', { count: 3 }));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.blockedText'));
    expect(note(root).value).toBe('Gear servicing');
    // Nothing changed yet, so there is nothing to save.
    expect(button(panel(root), t('studioCalendar.panel.saveNote')).disabled).toBe(true);
  });

  it('saves a changed note on a blocked day', async () => {
    const root = await open();
    const notices = TestBed.inject(NoticeService);

    cell(root, '2026-12-24').click();
    await render();
    expect(note(root).value).toBe('Family function');
    type(note(root), 'Cousin wedding');
    await render();
    button(panel(root), t('studioCalendar.panel.saveNote')).click();
    await render();

    const req = http.expectOne((r) => r.method === 'PUT' && r.url === '/api/vendors/me/availability/2026-12-24');
    expect(req.request.body).toEqual({ note: 'Cousin wedding' });
    req.flush(ok({ date: '2026-12-24', blocked: true, booked: [], note: 'Cousin wedding' }));
    await render();

    expect(notices.current()?.key).toBe('studioCalendar.panel.noteSavedNotice');
    expect(note(root).value).toBe('Cousin wedding');
  });

  it('refuses a note over 200 characters without calling the server', async () => {
    const root = await open();

    cell(root, '2026-12-28').click();
    await render();
    type(note(root), 'x'.repeat(201));
    await render();
    button(panel(root), t('studioCalendar.panel.block')).click();
    await render();

    http.expectNone((r) => r.method === 'PUT');
    const field = note(root);
    const error = panel(root).querySelector<HTMLElement>('.field-error')!;
    expect(error.textContent!.trim()).toBe(t('validation.maxLength', { max: 200 }));
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toContain(error.id);
    expect(document.activeElement).toBe(field);
  });

  it("shows the server's message for the note under the field", async () => {
    const root = await open();

    cell(root, '2026-12-28').click();
    await render();
    type(note(root), 'Something odd');
    await render();
    button(panel(root), t('studioCalendar.panel.block')).click();
    await render();

    http
      .expectOne((r) => r.method === 'PUT' && r.url === '/api/vendors/me/availability/2026-12-28')
      .flush(fail('VALIDATION_FAILED', 'Check the form.', { note: 'Keep the note short.' }), {
        status: 400,
        statusText: 'Bad Request',
      });
    await render();

    expect(panel(root).querySelector('.field-error')!.textContent!.trim()).toBe(
      t('validation.server', { fallback: 'Keep the note short.' }),
    );
    expect(note(root).getAttribute('aria-invalid')).toBe('true');
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(label(root, '2026-12-28')).toContain(t('studioCalendar.cell.free'));
  });

  it('shows a failed save as an alert and keeps the day as it was', async () => {
    const root = await open();

    cell(root, '2026-12-28').click();
    await render();
    button(panel(root), t('studioCalendar.panel.block')).click();
    await render();

    const req = http.expectOne((r) => r.method === 'PUT' && r.url === '/api/vendors/me/availability/2026-12-28');
    expect(req.request.body).toEqual({ note: null });
    req.flush(fail('INTERNAL_ERROR', 'Something broke.'), { status: 500, statusText: 'Server Error' });
    await render();

    expect(panel(root).querySelector('[role="alert"]')).not.toBeNull();
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(label(root, '2026-12-28')).toContain(t('studioCalendar.cell.free'));
  });

  it('says a save waits for the next server update when the endpoint is not live', async () => {
    const root = await open();

    cell(root, '2026-12-28').click();
    await render();
    button(panel(root), t('studioCalendar.panel.block')).click();
    await render();
    pending(http.expectOne((r) => r.method === 'PUT' && r.url === '/api/vendors/me/availability/2026-12-28'));
    await render();

    const status = panel(root).querySelector<HTMLElement>('[role="status"]')!;
    expect(status.textContent).toContain(t('pending.body'));
    expect(panel(root).querySelector('[role="alert"]')).toBeNull();
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(label(root, '2026-12-28')).toContain(t('studioCalendar.cell.free'));
  });

  it('unblocks a day only after the inline confirmation', async () => {
    const root = await open();
    const notices = TestBed.inject(NoticeService);

    cell(root, '2026-12-24').click();
    await render();
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.blockedText'));

    button(panel(root), t('studioCalendar.panel.unblock')).click();
    await render();
    const confirm = t('studioCalendar.panel.unblockConfirm', { date: longDate('2026-12-24') });
    expect(panel(root).textContent).toContain(confirm);
    expect(document.activeElement).toBe(button(panel(root), t('studioCalendar.panel.keep')));

    button(panel(root), t('studioCalendar.panel.keep')).click();
    await render();
    expect(panel(root).textContent).not.toContain(confirm);
    http.expectNone((r) => r.method === 'DELETE');

    button(panel(root), t('studioCalendar.panel.unblock')).click();
    await render();
    button(panel(root), t('studioCalendar.panel.unblockYes')).click();
    await render();

    const req = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/vendors/me/availability/2026-12-24');
    expect(notices.current()).toBeNull();
    req.flush(ok(null));
    await render();

    expect(notices.current()).toMatchObject({ tone: 'success', key: 'studioCalendar.panel.unblockedNotice' });
    expect(label(root, '2026-12-24')).toContain(t('studioCalendar.cell.free'));
    expect(root.textContent).toContain(t('studioCalendar.summary.blocked', { count: 1 }));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.freeText'));
  });

  it('keeps the confirmed bookings of a day when its block is removed', async () => {
    const root = await open();

    cell(root, '2026-12-31').click();
    await render();
    button(panel(root), t('studioCalendar.panel.unblock')).click();
    await render();
    button(panel(root), t('studioCalendar.panel.unblockYes')).click();
    await render();
    http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/vendors/me/availability/2026-12-31').flush(ok(null));
    await render();

    expect(label(root, '2026-12-31')).toContain(t('studioCalendar.cell.booked'));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.bookedText'));
  });

  it("lists who is booked on a day and links to each booking", async () => {
    const root = await open();

    cell(root, '2026-12-26').click();
    await render();

    expect(panel(root).textContent).toContain(t('studioCalendar.panel.slotsTitle'));
    expect(panel(root).textContent).toContain(t('studioCalendar.midnight'));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.whoTitle'));
    const link = Array.from(panel(root).querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent!.includes('Ravi Kapoor'),
    );
    expect(link?.getAttribute('href')).toBe('/vendor/bookings/51');
    expect(link?.textContent).toContain('Roka lunch');
    expect(link?.querySelector('ev-demo-badge')).not.toBeNull();
    // A booked day can still be blocked to stop new requests.
    expect(button(panel(root), t('studioCalendar.panel.block'))).toBeDefined();
  });

  it('shows past days, with who was booked, without a form', async () => {
    const root = await open();

    cell(root, '2026-12-10').click();
    await render();

    expect(panel(root).textContent).toContain(t('studioCalendar.panel.pastText'));
    expect(panel(root).querySelector('textarea')).toBeNull();
    // Who was booked that day is still worth seeing.
    expect(panel(root).textContent).toContain('Past Person');
  });

  it('lists the upcoming confirmed bookings of the month on screen', async () => {
    const root = await open(december(), confirmedBookings());

    const section = root.querySelector<HTMLElement>('section[aria-labelledby="ev-upcoming-title"]')!;
    const items = Array.from(section.querySelectorAll<HTMLAnchorElement>('ul a'));
    expect(items.map((a) => a.getAttribute('href'))).toEqual(['/vendor/bookings/51']);
    expect(items[0].textContent).toContain('Ravi Kapoor');
    expect(items[0].textContent).toContain(t('studioCalendar.midnight'));
    expect(section.textContent).not.toContain('Past Person');
  });

  it('says when no confirmed bookings are ahead this month', async () => {
    const root = await open(december(), []);
    const section = root.querySelector<HTMLElement>('section[aria-labelledby="ev-upcoming-title"]')!;
    expect(section.textContent).toContain(t('studioCalendar.upcoming.empty', { month: formatMonth('2026-12', 'en') }));
  });

  it('moves between days with the arrow keys and opens a day with Enter', async () => {
    const root = await open();

    cell(root, '2026-12-21').focus();
    key(cell(root, '2026-12-21'), 'ArrowRight');
    await render();
    expect(cell(root, '2026-12-22').getAttribute('tabindex')).toBe('0');
    expect(cell(root, '2026-12-21').getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(cell(root, '2026-12-22'));

    key(cell(root, '2026-12-22'), 'End');
    await render();
    expect(document.activeElement).toBe(cell(root, '2026-12-27'));

    key(cell(root, '2026-12-27'), 'Enter');
    await render();
    expect(panel(root).querySelector('h2')!.textContent!.trim()).toBe(longDate('2026-12-27'));
  });

  it('crosses into the next month from the keyboard', async () => {
    const root = await open();

    key(cell(root, '2026-12-28'), 'ArrowDown');
    await render();
    expect(heading(root)).toBe(formatMonth('2027-01', 'en'));
    expectMine('2027-01-01', '2027-01-31').flush(ok({ from: '2027-01-01', to: '2027-01-31', days: [] }));
    await render();

    expect(cell(root, '2027-01-04').getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(cell(root, '2027-01-04'));
  });

  it('pages through months and jumps back to today', async () => {
    const root = await open();

    const previous = root.querySelector<HTMLButtonElement>(`button[aria-label="${t('studioCalendar.previous')}"]`)!;
    const next = root.querySelector<HTMLButtonElement>(`button[aria-label="${t('studioCalendar.next')}"]`)!;
    expect(previous.disabled).toBe(true);

    next.click();
    await render();
    expect(heading(root)).toBe(formatMonth('2027-01', 'en'));
    // Until the new month arrives, no day claims to be free or busy.
    expect(root.querySelector('table[role="grid"]')!.getAttribute('aria-busy')).toBe('true');
    expect(label(root, '2027-01-09')).not.toContain(t('studioCalendar.cell.free'));
    expectMine('2027-01-01', '2027-01-31').flush(ok({ from: '2027-01-01', to: '2027-01-31', days: [] }));
    await render();
    expect(label(root, '2027-01-09')).toContain(t('studioCalendar.cell.free'));
    expect(previous.disabled).toBe(false);
    expect(cell(root, '2027-01-01').getAttribute('tabindex')).toBe('0');

    button(root, t('studioCalendar.today')).click();
    await render();
    expectMine().flush(ok({ from: '2026-12-01', to: '2026-12-31', days: december() }));
    await render();

    expect(heading(root)).toBe(formatMonth('2026-12', 'en'));
    expect(panel(root).querySelector('h2')!.textContent!.trim()).toBe(longDate('2026-12-21'));
    expect(document.activeElement).toBe(cell(root, '2026-12-21'));
  });

  it('falls back to the public calendar, read-only, while the vendor calendar is not live', async () => {
    harness = await RouterTestingHarness.create('/vendor/calendar');
    pending(expectMine());
    expectConfirmed().flush(ok(testPage(confirmedBookings(), { size: UPCOMING_SIZE })));
    http.expectOne((r) => r.method === 'GET' && r.url === '/api/vendors/me').flush(ok(testVendorDashboard()));
    const publicReq = http.expectOne((r) => r.method === 'GET' && r.url === '/api/vendors/beat-bazaar/availability');
    expect(paramsOf(publicReq)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    publicReq.flush(
      ok({
        vendorSlug: 'beat-bazaar',
        from: '2026-12-01',
        to: '2026-12-31',
        days: [
          { date: '2026-12-24', blocked: true, booked: [] },
          { date: '2026-12-26', blocked: false, booked: [{ startTime: '18:00:00', endTime: null, allDay: false }] },
        ],
      }),
    );
    const root = await render();

    const card = root.querySelector('ev-pending-feature')!;
    expect(card.textContent).toContain(t('studioCalendar.pending.heading'));
    expect(card.textContent).toContain(t('studioCalendar.pending.readOnly'));
    expect(label(root, '2026-12-24')).toContain(t('studioCalendar.cell.blocked'));
    expect(label(root, '2026-12-26')).toContain(t('studioCalendar.cell.booked'));
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.promptReadOnly'));

    cell(root, '2026-12-24').click();
    await render();
    expect(panel(root).textContent).toContain(t('studioCalendar.panel.readOnly'));
    expect(panel(root).querySelector('textarea')).toBeNull();
    expect(panel(root).querySelector('button[type="submit"]')).toBeNull();

    // Later months go straight to the public calendar, without asking again.
    root.querySelector<HTMLButtonElement>(`button[aria-label="${t('studioCalendar.next')}"]`)!.click();
    await render();
    http.expectNone((r) => r.url === '/api/vendors/me/availability' || r.url === '/api/vendors/me');
    const january = http.expectOne((r) => r.method === 'GET' && r.url === '/api/vendors/beat-bazaar/availability');
    expect(paramsOf(january)).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    january.flush(ok({ vendorSlug: 'beat-bazaar', from: '2027-01-01', to: '2027-01-31', days: [] }));
    await render();
    expect(root.querySelector('ev-pending-feature')).not.toBeNull();
    expect(label(root, '2027-01-09')).toContain(t('studioCalendar.cell.free'));
  });

  it('shows a load error with a retry', async () => {
    harness = await RouterTestingHarness.create('/vendor/calendar');
    expectMine().flush(fail('INTERNAL_ERROR', 'Something broke.'), { status: 500, statusText: 'Server Error' });
    expectConfirmed().flush(ok(testPage([], { size: UPCOMING_SIZE })));
    let root = await render();

    const error = root.querySelector('ev-error-state')!;
    expect(error).not.toBeNull();
    expect(root.querySelector('table[role="grid"]')).toBeNull();
    expect(root.querySelector('ev-pending-feature')).toBeNull();

    button(error as HTMLElement, t('common.retry')).click();
    await render();
    expectMine().flush(ok({ from: '2026-12-01', to: '2026-12-31', days: december() }));
    root = await render();
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(label(root, '2026-12-24')).toContain(t('studioCalendar.cell.blocked'));
  });

  it('shows when the confirmed bookings could not load, with a retry', async () => {
    harness = await RouterTestingHarness.create('/vendor/calendar');
    expectMine().flush(ok({ from: '2026-12-01', to: '2026-12-31', days: december() }));
    expectConfirmed().flush(fail('INTERNAL_ERROR', 'Something broke.'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    const alert = root.querySelector<HTMLElement>('section[aria-labelledby="ev-upcoming-title"] [role="alert"]')!;
    expect(alert.textContent).toContain(t('studioCalendar.upcoming.loadFailed'));
    button(alert, t('common.retry')).click();
    await render();
    expectConfirmed().flush(
      ok(testPage(confirmedBookings(), { size: UPCOMING_SIZE, totalItems: 80, totalPages: 2 })),
    );
    root = await render();

    const section = root.querySelector<HTMLElement>('section[aria-labelledby="ev-upcoming-title"]')!;
    expect(section.querySelector('[role="alert"]')).toBeNull();
    expect(section.textContent).toContain('Ravi Kapoor');
    expect(section.textContent).toContain(t('studioCalendar.upcoming.more', { count: 3 }));
  });
});
