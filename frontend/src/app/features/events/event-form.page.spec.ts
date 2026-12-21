import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testEventCategory } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { EventCategory, EventOverview, PlannedEvent } from '../../core/api/api.models';
import { NoticeService } from '../../core/notice/notice.service';
import { EventFormPage } from './event-form.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** 12:00 in India on 21 December 2026. */
const NOW = new Date('2026-12-21T06:30:00Z');

/** Two wedding types, a personal one and the "custom" type, in the API's order. */
function testCategories(): EventCategory[] {
  return [
    testEventCategory('sangeet'),
    testEventCategory('birthday', { group: 'PERSONAL', name: 'Birthday' }),
    testEventCategory('haldi', { name: 'Haldi' }),
    testEventCategory('custom', { group: 'CUSTOM', name: 'Something else' }),
  ];
}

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
    bookingsByStatus: {},
    openBookings: 0,
    agreedTotal: 0,
    paidTotal: 0,
    budgetRemaining: 500_000,
    daysToGo: 19,
    ...changes,
  };
}

/** What the form sends for the unchanged test event. */
const UNCHANGED_REQUEST = {
  title: "Asha's Sangeet",
  eventType: 'sangeet',
  customCategoryName: null,
  description: 'Dholki practice the week before.',
  eventDate: '2027-01-09',
  startTime: '18:00',
  endTime: '23:00',
  city: 'Delhi',
  venueAddress: 'Lodhi Road, New Delhi',
  guestCount: 120,
  totalBudget: 500_000,
};

describe('EventFormPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  async function openNew(url = '/app/events/new'): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
    return render();
  }

  async function openEdit(overview: EventOverview = testOverview()): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(`/app/events/${overview.event.id}/edit`);
    http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
    http.expectOne({ method: 'GET', url: `/api/events/${overview.event.id}/overview` }).flush(ok(overview));
    return render();
  }

  function field<T extends HTMLElement = HTMLInputElement>(root: HTMLElement, id: string): T {
    const el = root.querySelector<T>(`#${id}`);
    expect(el, `#${id}`).not.toBeNull();
    return el!;
  }

  /** Types into a text, number, date or time field and leaves it, as a person would. */
  function type(root: HTMLElement, id: string, value: string): void {
    const el = field<HTMLInputElement | HTMLTextAreaElement>(root, id);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    el.dispatchEvent(new Event('blur'));
    harness.detectChanges();
  }

  function chooseType(root: HTMLElement, code: string): void {
    const select = field<HTMLSelectElement>(root, 'ev-type');
    select.value = code;
    select.dispatchEvent(new Event('change'));
    select.dispatchEvent(new Event('blur'));
    harness.detectChanges();
  }

  function errorOf(root: HTMLElement, id: string): string | null {
    return root.querySelector(`#${id}-error`)?.textContent?.trim() ?? null;
  }

  function submitButton(root: HTMLElement): HTMLButtonElement | null {
    return root.querySelector<HTMLButtonElement>('form button[type="submit"]');
  }

  function submit(root: HTMLElement): void {
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  function alertTexts(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll('ev-form-alert')).map((a) => a.textContent!.trim());
  }

  function button(root: HTMLElement, label: string): HTMLButtonElement {
    const found = Array.from(root.querySelectorAll('button')).find((b) => b.textContent!.trim() === label);
    expect(found, `button "${label}"`).toBeDefined();
    return found!;
  }

  function deleteSection(root: HTMLElement): HTMLElement | null {
    return root.querySelector('section[aria-labelledby="ev-delete-title"]');
  }

  function fillNewEvent(root: HTMLElement): void {
    type(root, 'ev-title', "  Ananya's 7th birthday  ");
    chooseType(root, 'birthday');
    type(root, 'ev-date', '2027-02-14');
    type(root, 'ev-start', '16:00');
    type(root, 'ev-city', ' Pune ');
    type(root, 'ev-guests', '40');
    type(root, 'ev-budget', '75000.5');
  }

  const NEW_REQUEST = {
    title: "Ananya's 7th birthday",
    eventType: 'birthday',
    customCategoryName: null,
    description: null,
    eventDate: '2027-02-14',
    startTime: '16:00',
    endTime: null,
    city: 'Pune',
    venueAddress: null,
    guestCount: 40,
    totalBudget: 75_000.5,
  };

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
            { path: 'app/events/new', component: EventFormPage },
            { path: 'app/events/:id/edit', component: EventFormPage },
            { path: 'app/events/:id', component: Landing },
            { path: 'app/events', component: Landing },
            { path: 'vendors/:slug/book', component: Landing },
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

  describe('creating', () => {
    it('shows an empty form with the event types grouped, once the types have loaded', async () => {
      harness = await RouterTestingHarness.create('/app/events/new');
      const loading = (harness.routeNativeElement as HTMLElement).querySelector('[role="status"]');
      expect(loading?.getAttribute('aria-label')).toBe(t('events.form.loading'));
      expect((harness.routeNativeElement as HTMLElement).querySelector('form')).toBeNull();

      http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
      const root = await render();

      expect(root.querySelector('h1')?.textContent?.trim()).toBe('New event');
      expect(root.querySelector('#ev-form-title')?.textContent?.trim()).toBe('Event details');
      const groups = Array.from(root.querySelectorAll('#ev-type optgroup')).map((g) => [
        g.getAttribute('label'),
        Array.from(g.querySelectorAll('option')).map((o) => o.value),
      ]);
      expect(groups).toEqual([
        [t('groups.PERSONAL'), ['birthday']],
        [t('groups.WEDDING'), ['sangeet', 'haldi']],
        [t('groups.CUSTOM'), ['custom']],
      ]);
      expect(root.querySelector('#ev-type option[value="birthday"]')?.textContent?.trim()).toBe(
        t('cat.event.birthday', { fallback: 'Birthday' }),
      );
      expect(field<HTMLSelectElement>(root, 'ev-type').value).toBe('');
      expect(field(root, 'ev-title').value).toBe('');
      expect(field(root, 'ev-date').min).toBe('2026-12-21');
      expect(field(root, 'ev-date').max).toBe('2029-12-21');
      expect(root.querySelector('#ev-custom')).toBeNull();

      expect(submitButton(root)?.textContent?.trim()).toBe('Create event');
      expect(submitButton(root)?.disabled).toBe(false);
      const cancel = Array.from(root.querySelectorAll('a')).find((a) => a.textContent!.trim() === 'Cancel');
      expect(cancel?.getAttribute('href')).toBe('/app/events');
      expect(deleteSection(root)).toBeNull();
      expect(alertTexts(root)).toEqual([]);
    });

    it('marks the missing fields and sends nothing', async () => {
      const root = await openNew();
      submit(root);

      expect(errorOf(root, 'ev-title')).toBe('Give your event a name.');
      expect(errorOf(root, 'ev-type')).toBe('Choose an event type.');
      expect(errorOf(root, 'ev-date')).toBe('Choose the event date.');
      expect(errorOf(root, 'ev-city')).toBe('Enter the city.');
      expect(errorOf(root, 'ev-start')).toBeNull();
      expect(errorOf(root, 'ev-guests')).toBeNull();
      expect(field(root, 'ev-title').getAttribute('aria-invalid')).toBe('true');
      expect(field(root, 'ev-title').getAttribute('aria-describedby')).toBe('ev-title-error');
      expect(document.activeElement).toBe(field(root, 'ev-title'));
      http.expectNone({ method: 'POST', url: '/api/events' });

      // Spaces alone are not a name or a city.
      type(root, 'ev-title', '   ');
      type(root, 'ev-city', '  ');
      expect(errorOf(root, 'ev-title')).toBe('Give your event a name.');
      expect(errorOf(root, 'ev-city')).toBe('Enter the city.');

      type(root, 'ev-title', 'Housewarming');
      expect(errorOf(root, 'ev-title')).toBeNull();
      expect(field(root, 'ev-title').getAttribute('aria-invalid')).toBe('false');
    });

    it('asks for a name for a custom event type', async () => {
      const root = await openNew();
      chooseType(root, 'custom');
      expect(root.querySelector('#ev-custom')).not.toBeNull();
      submit(root);
      expect(errorOf(root, 'ev-custom')).toBe('Give your event type a name.');

      type(root, 'ev-custom', 'Housewarming brunch');
      expect(errorOf(root, 'ev-custom')).toBeNull();

      chooseType(root, 'sangeet');
      expect(root.querySelector('#ev-custom')).toBeNull();
    });

    it('refuses past dates and dates more than three years ahead', async () => {
      const root = await openNew();

      type(root, 'ev-date', '2026-12-20');
      expect(errorOf(root, 'ev-date')).toBe("The event date can't be in the past.");
      type(root, 'ev-date', '2029-12-22');
      expect(errorOf(root, 'ev-date')).toBe(t('validation.event.tooFar', { years: 3 }));
      expect(errorOf(root, 'ev-date')).toBe('Choose a date within 3 years.');
      type(root, 'ev-date', '2029-12-21');
      expect(errorOf(root, 'ev-date')).toBeNull();
      type(root, 'ev-date', '2026-12-21');
      expect(errorOf(root, 'ev-date')).toBeNull();
    });

    it('needs a start time before an end time, and an end after the start', async () => {
      const root = await openNew();
      expect(root.querySelector('#ev-end-hint')?.textContent?.trim()).toBe('Leave empty if it runs on.');

      type(root, 'ev-end', '22:00');
      expect(errorOf(root, 'ev-start')).toBeNull();
      submit(root);
      expect(errorOf(root, 'ev-start')).toBe('Add a start time too, or clear the end time.');

      type(root, 'ev-start', '22:30');
      expect(errorOf(root, 'ev-start')).toBeNull();
      expect(errorOf(root, 'ev-end')).toBe('The end time must be after the start time.');
      expect(root.querySelector('#ev-end-hint')).toBeNull();

      type(root, 'ev-start', '22:00');
      expect(errorOf(root, 'ev-end')).toBe('The end time must be after the start time.');

      type(root, 'ev-end', '23:30');
      expect(errorOf(root, 'ev-end')).toBeNull();
      expect(root.querySelector('#ev-end-hint')).not.toBeNull();
    });

    it.each([
      ['ev-guests', '0', 'Enter 1 or more.'],
      ['ev-guests', '100001', 'Enter 100000 or less.'],
      ['ev-guests', '2.5', 'Enter a whole number.'],
      ['ev-budget', '-1', 'Enter 0 or more.'],
      ['ev-budget', '100000001', 'Enter 100000000 or less.'],
      ['ev-budget', '10.555', 'Use at most two decimal places (paise).'],
    ])('checks %s = %s', async (id, value, message) => {
      const root = await openNew();
      type(root, id, value);
      expect(errorOf(root, id)).toBe(message);
      submit(root);
      http.expectNone({ method: 'POST', url: '/api/events' });
    });

    it('creates the event, then opens it with a notice', async () => {
      const root = await openNew();
      fillNewEvent(root);
      submitButton(root)!.click();
      harness.detectChanges();

      const req = http.expectOne({ method: 'POST', url: '/api/events' });
      expect(req.request.body).toEqual(NEW_REQUEST);
      expect(submitButton(root)?.disabled).toBe(true);
      expect(submitButton(root)?.textContent?.trim()).toBe('Saving…');

      req.flush(ok(testEvent({ id: 9, title: "Ananya's 7th birthday" })));
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/app/events/9');
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'events.form.created',
        params: { title: "Ananya's 7th birthday" },
      });
    });

    it('sends the custom type name only for the custom type, and the end time with its start', async () => {
      const root = await openNew();
      type(root, 'ev-title', 'Griha pravesh');
      chooseType(root, 'custom');
      type(root, 'ev-custom', '  Housewarming brunch ');
      type(root, 'ev-date', '2027-03-01');
      type(root, 'ev-start', '10:00');
      type(root, 'ev-end', '14:00');
      type(root, 'ev-city', 'Jaipur');
      type(root, 'ev-venue', '  ');
      type(root, 'ev-description', ' Ask about parking. ');
      submit(root);

      const req = http.expectOne({ method: 'POST', url: '/api/events' });
      expect(req.request.body).toEqual({
        title: 'Griha pravesh',
        eventType: 'custom',
        customCategoryName: 'Housewarming brunch',
        description: 'Ask about parking.',
        eventDate: '2027-03-01',
        startTime: '10:00',
        endTime: '14:00',
        city: 'Jaipur',
        venueAddress: null,
        guestCount: null,
        totalBudget: null,
      });
      req.flush(ok(testEvent({ id: 10, title: 'Griha pravesh' })));
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/app/events/10');
    });

    it('picks the event type from ?type= when it is a real one', async () => {
      const root = await openNew('/app/events/new?type=birthday');
      expect(field<HTMLSelectElement>(root, 'ev-type').value).toBe('birthday');
      expect(errorOf(root, 'ev-type')).toBeNull();
    });

    it('ignores an unknown ?type=', async () => {
      const root = await openNew('/app/events/new?type=moon-landing');
      expect(field<HTMLSelectElement>(root, 'ev-type').value).toBe('');
    });

    it('goes back to the page that sent the customer here, with the new event', async () => {
      const back = encodeURIComponent('/vendors/beat-bazaar/book?package=12');
      const root = await openNew(`/app/events/new?returnUrl=${back}`);

      fillNewEvent(root);
      submit(root);
      http.expectOne({ method: 'POST', url: '/api/events' }).flush(ok(testEvent({ id: 9, title: "Ananya's 7th birthday" })));
      await harness.fixture.whenStable();

      const url = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url);
      expect(url.root.children['primary'].segments.map((s) => s.path)).toEqual(['vendors', 'beat-bazaar', 'book']);
      expect(url.queryParams).toEqual({ package: '12', event: '9' });
      expect(TestBed.inject(NoticeService).current()).toMatchObject({ key: 'events.form.created' });
    });

    it('links Cancel and the back link to the return address, keeping its query string', async () => {
      const root = await openNew(`/app/events/new?returnUrl=${encodeURIComponent('/vendors/beat-bazaar/book?package=12')}`);
      const hrefs = ['Cancel', 'My events'].map(
        (label) => Array.from(root.querySelectorAll('a')).find((a) => a.textContent!.trim() === label)?.getAttribute('href'),
      );
      expect(hrefs).toEqual(['/vendors/beat-bazaar/book?package=12', '/vendors/beat-bazaar/book?package=12']);
    });

    it.each(['https://evil.example/steal', '//evil.example', '/login'])(
      'ignores the unsafe return address %s',
      async (unsafe) => {
        const root = await openNew(`/app/events/new?returnUrl=${encodeURIComponent(unsafe)}`);
        const cancel = Array.from(root.querySelectorAll('a')).find((a) => a.textContent!.trim() === 'Cancel');
        expect(cancel?.getAttribute('href')).toBe('/app/events');

        fillNewEvent(root);
        submit(root);
        http.expectOne({ method: 'POST', url: '/api/events' }).flush(ok(testEvent({ id: 9 })));
        await harness.fixture.whenStable();
        expect(TestBed.inject(Router).url).toBe('/app/events/9');
      },
    );

    it('shows a refusal in the alert and on the fields, and stays on the form', async () => {
      const root = await openNew();
      fillNewEvent(root);
      submit(root);
      http
        .expectOne({ method: 'POST', url: '/api/events' })
        .flush(fail('VALIDATION_FAILED', 'Validation failed.', { city: 'We do not cover this city yet.' }), {
          status: 400,
          statusText: 'Bad Request',
        });
      await render();

      expect(alertTexts(root)).toEqual([t('errors.VALIDATION_FAILED')]);
      expect(errorOf(root, 'ev-city')).toBe('We do not cover this city yet.');
      expect(submitButton(root)?.disabled).toBe(false);
      expect(submitButton(root)?.textContent?.trim()).toBe('Create event');
      expect(TestBed.inject(Router).url).toBe('/app/events/new');
      expect(TestBed.inject(NoticeService).current()).toBeNull();

      // Changing the field clears the server's message; sending again clears the alert.
      type(root, 'ev-city', 'Mumbai');
      expect(errorOf(root, 'ev-city')).toBeNull();
      submit(root);
      const again = http.expectOne({ method: 'POST', url: '/api/events' });
      expect(again.request.body.city).toBe('Mumbai');
      harness.detectChanges();
      expect(alertTexts(root)).toEqual([]);
      again.flush(fail('EVENTS_LIMIT', 'Too many events.'), { status: 409, statusText: 'Conflict' });
      await render();
      expect(alertTexts(root)).toEqual(["You can have up to 100 events, and you've reached that limit."]);
    });
  });

  describe('editing', () => {
    it('fills the form from the event and saves only once something changed', async () => {
      const root = await openEdit();

      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Edit event');
      expect(root.querySelector('#ev-form-title')?.textContent?.trim()).toBe("Asha's Sangeet");
      expect(document.title).toContain("Asha's Sangeet");
      expect(field(root, 'ev-title').value).toBe("Asha's Sangeet");
      expect(field<HTMLSelectElement>(root, 'ev-type').value).toBe('sangeet');
      expect(field(root, 'ev-date').value).toBe('2027-01-09');
      expect(field(root, 'ev-start').value).toBe('18:00');
      expect(field(root, 'ev-end').value).toBe('23:00');
      expect(field(root, 'ev-city').value).toBe('Delhi');
      expect(field(root, 'ev-venue').value).toBe('Lodhi Road, New Delhi');
      expect(field(root, 'ev-guests').value).toBe('120');
      expect(field(root, 'ev-budget').value).toBe('500000');
      expect(field<HTMLTextAreaElement>(root, 'ev-description').value).toBe('Dholki practice the week before.');
      expect(alertTexts(root)).toEqual([]);

      const back = Array.from(root.querySelectorAll('a')).find((a) => a.textContent!.trim() === 'Back to event');
      expect(back?.getAttribute('href')).toBe('/app/events/1');
      const cancel = Array.from(root.querySelectorAll('a')).find((a) => a.textContent!.trim() === 'Cancel');
      expect(cancel?.getAttribute('href')).toBe('/app/events/1');

      expect(submitButton(root)?.textContent?.trim()).toBe('Save changes');
      expect(submitButton(root)?.disabled).toBe(true);

      type(root, 'ev-guests', '150');
      expect(submitButton(root)?.disabled).toBe(false);
      submitButton(root)!.click();
      harness.detectChanges();

      const req = http.expectOne({ method: 'PUT', url: '/api/events/1' });
      expect(req.request.body).toEqual({ ...UNCHANGED_REQUEST, guestCount: 150 });
      expect(submitButton(root)?.disabled).toBe(true);
      req.flush(ok(testEvent({ guestCount: 150 })));
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/app/events/1');
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'events.form.updated',
        params: { title: "Asha's Sangeet" },
      });
    });

    it('does not go to the return address after an edit', async () => {
      const overview = testOverview();
      harness = await RouterTestingHarness.create('/app/events/1/edit?returnUrl=%2Fvendors%2Fbeat-bazaar%2Fbook');
      http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
      http.expectOne({ method: 'GET', url: '/api/events/1/overview' }).flush(ok(overview));
      const root = await render();

      type(root, 'ev-title', 'Sangeet night');
      submit(root);
      const req = http.expectOne({ method: 'PUT', url: '/api/events/1' });
      expect(req.request.body.title).toBe('Sangeet night');
      req.flush(ok(testEvent({ title: 'Sangeet night' })));
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/app/events/1');
    });

    it('keeps the date an event already has, even once it has passed, but refuses another past date', async () => {
      const root = await openEdit(testOverview({ eventDate: '2026-12-01' }, { daysToGo: -20 }));
      expect(errorOf(root, 'ev-date')).toBeNull();

      type(root, 'ev-date', '2026-12-02');
      expect(errorOf(root, 'ev-date')).toBe("The event date can't be in the past.");
      submit(root);
      http.expectNone({ method: 'PUT', url: '/api/events/1' });

      type(root, 'ev-date', '2026-12-01');
      expect(errorOf(root, 'ev-date')).toBeNull();
      type(root, 'ev-title', 'Sangeet (moved)');
      submit(root);
      const req = http.expectOne({ method: 'PUT', url: '/api/events/1' });
      expect(req.request.body).toEqual({ ...UNCHANGED_REQUEST, title: 'Sangeet (moved)', eventDate: '2026-12-01' });
      req.flush(ok(testEvent({ title: 'Sangeet (moved)', eventDate: '2026-12-01' })));
      await harness.fixture.whenStable();
    });

    it('fills a custom type with its name', async () => {
      const root = await openEdit(
        testOverview({
          eventType: { code: 'custom', name: 'Something else', icon: 'sparkles' },
          customCategoryName: 'Housewarming brunch',
          startTime: null,
          endTime: null,
          guestCount: null,
          totalBudget: null,
          venueAddress: null,
          description: null,
        }),
      );
      expect(field<HTMLSelectElement>(root, 'ev-type').value).toBe('custom');
      expect(field(root, 'ev-custom').value).toBe('Housewarming brunch');
      expect(field(root, 'ev-start').value).toBe('');
      expect(field(root, 'ev-guests').value).toBe('');
      expect(field(root, 'ev-budget').value).toBe('');
      expect(field(root, 'ev-venue').value).toBe('');
    });

    it('locks the date and times while booking requests are open', async () => {
      const root = await openEdit(testOverview({}, { openBookings: 2, bookingsByStatus: { REQUESTED: 1, QUOTATION_SENT: 1 } }));

      expect(alertTexts(root)).toEqual([t('events.form.whenLocked', { count: 2 })]);
      expect(root.textContent).toContain('To move the date or times, cancel the open requests first.');
      expect(field(root, 'ev-date').disabled).toBe(true);
      expect(field(root, 'ev-start').disabled).toBe(true);
      expect(field(root, 'ev-end').disabled).toBe(true);
      expect(field(root, 'ev-title').disabled).toBe(false);
      expect(field<HTMLSelectElement>(root, 'ev-type').disabled).toBe(false);
      expect(field(root, 'ev-city').disabled).toBe(false);

      // Booked events can't be deleted.
      expect(deleteSection(root)?.textContent).toContain(t('events.form.cannotDelete', { count: 2 }));
      expect(Array.from(deleteSection(root)!.querySelectorAll('button'))).toEqual([]);

      // The locked values are still sent, unchanged.
      type(root, 'ev-city', 'New Delhi');
      submit(root);
      const req = http.expectOne({ method: 'PUT', url: '/api/events/1' });
      expect(req.request.body).toEqual({ ...UNCHANGED_REQUEST, city: 'New Delhi' });
      req.flush(ok(testEvent({ city: 'New Delhi' })));
      await harness.fixture.whenStable();
    });

    it.each([
      ['a viewer', { myRole: 'VIEWER' } as Partial<PlannedEvent>, 'You can view this event but not change it.'],
      ['a confirmed event', { status: 'CONFIRMED' } as Partial<PlannedEvent>, 'This event is Confirmed, so its details can no longer change.'],
      ['a cancelled event', { status: 'CANCELLED', myRole: 'EDITOR' } as Partial<PlannedEvent>, 'This event is Cancelled, so its details can no longer change.'],
    ])('shows %s read-only', async (_label, changes, message) => {
      const root = await openEdit(testOverview(changes));

      expect(alertTexts(root)).toEqual([message]);
      expect(submitButton(root)).toBeNull();
      const controls = Array.from(root.querySelectorAll<HTMLInputElement>('form input, form select, form textarea'));
      expect(controls.length).toBeGreaterThan(5);
      expect(controls.filter((c) => !c.disabled).map((c) => c.id)).toEqual([]);
      expect(field(root, 'ev-title').value).toBe("Asha's Sangeet");

      submit(root);
      http.expectNone({ method: 'PUT', url: '/api/events/1' });
    });

    it('lets the owner delete an event no vendor has been asked about, after confirming', async () => {
      const root = await openEdit();
      const section = deleteSection(root)!;
      expect(section.querySelector('h2')?.textContent?.trim()).toBe('Delete this event');
      expect(section.textContent).toContain(t('events.form.deleteBody'));
      expect(section.querySelector('[role="group"]')).toBeNull();

      button(section, 'Delete event').click();
      harness.detectChanges();
      const confirm = section.querySelector('[role="group"]') as HTMLElement;
      expect(confirm.textContent).toContain('Delete "Asha\'s Sangeet" for good?');
      http.expectNone({ method: 'DELETE', url: '/api/events/1' });

      button(section, 'Keep it').click();
      harness.detectChanges();
      expect(section.querySelector('[role="group"]')).toBeNull();

      button(section, 'Delete event').click();
      harness.detectChanges();
      button(section, 'Yes, delete').click();
      harness.detectChanges();

      const req = http.expectOne({ method: 'DELETE', url: '/api/events/1' });
      expect(button(section, 'Yes, delete').disabled).toBe(true);
      expect(button(section, 'Keep it').disabled).toBe(true);
      req.flush(ok(null));
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/app/events');
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'events.form.deleted',
        params: { title: "Asha's Sangeet" },
      });
    });

    it('shows why a delete was refused and keeps the event open', async () => {
      const root = await openEdit();
      const section = deleteSection(root)!;
      button(section, 'Delete event').click();
      harness.detectChanges();
      button(section, 'Yes, delete').click();
      http
        .expectOne({ method: 'DELETE', url: '/api/events/1' })
        .flush(fail('EVENT_HAS_BOOKINGS', 'Event has bookings.'), { status: 409, statusText: 'Conflict' });
      await render();

      expect(section.querySelector('ev-form-alert')?.textContent?.trim()).toBe(t('errors.EVENT_HAS_BOOKINGS'));
      expect(button(section, 'Yes, delete').disabled).toBe(false);
      expect(TestBed.inject(Router).url).toBe('/app/events/1/edit');
      expect(TestBed.inject(NoticeService).current()).toBeNull();

      // Starting over clears the old refusal.
      button(section, 'Keep it').click();
      harness.detectChanges();
      button(section, 'Delete event').click();
      harness.detectChanges();
      expect(section.querySelector('ev-form-alert')).toBeNull();
    });

    it('offers no delete to an editor', async () => {
      const root = await openEdit(testOverview({ myRole: 'EDITOR' }));
      expect(deleteSection(root)).toBeNull();
      expect(submitButton(root)).not.toBeNull();
    });

    it('shows a refusal from the server and stays', async () => {
      const root = await openEdit();
      type(root, 'ev-title', 'Sangeet night');
      submit(root);
      http
        .expectOne({ method: 'PUT', url: '/api/events/1' })
        .flush(fail('EVENT_HAS_ACTIVE_BOOKINGS', 'Has bookings.'), { status: 409, statusText: 'Conflict' });
      await render();

      expect(alertTexts(root)).toEqual([t('errors.EVENT_HAS_ACTIVE_BOOKINGS')]);
      expect(TestBed.inject(Router).url).toBe('/app/events/1/edit');
      expect(TestBed.inject(NoticeService).current()).toBeNull();
      expect(submitButton(root)?.disabled).toBe(false);
    });
  });

  describe('loading problems', () => {
    it('offers a retry when the event types fail to load', async () => {
      harness = await RouterTestingHarness.create('/app/events/new');
      http
        .expectOne({ method: 'GET', url: '/api/categories/events' })
        .flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
      const root = await render();

      const error = root.querySelector('ev-error-state [role="alert"]') as HTMLElement;
      expect(error.textContent).toContain("We couldn't load this");
      expect(root.querySelector('form')).toBeNull();

      button(error, 'Try again').click();
      await render();
      http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
      await render();
      expect(root.querySelector('ev-error-state')).toBeNull();
      expect(root.querySelector('form')).not.toBeNull();
    });

    it('offers a retry when the event fails to load, and reloads it', async () => {
      harness = await RouterTestingHarness.create('/app/events/1/edit');
      http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
      http.expectOne({ method: 'GET', url: '/api/events/1/overview' }).error(new ProgressEvent('error'), {
        status: 0,
        statusText: '',
      });
      const root = await render();

      const error = root.querySelector('ev-error-state [role="alert"]') as HTMLElement;
      expect(error.textContent).toContain(t('errors.NETWORK'));
      expect(root.querySelector('form')).toBeNull();

      button(error, 'Try again').click();
      await render();
      // The event types are kept; only the event is asked for again.
      http.expectNone({ method: 'GET', url: '/api/categories/events' });
      http.expectOne({ method: 'GET', url: '/api/events/1/overview' }).flush(ok(testOverview()));
      await render();
      expect(field(root, 'ev-title').value).toBe("Asha's Sangeet");
    });

    it.each(['abc', '0', '-2', '1.5'])('asks for nothing about the bad event id %s', async (id) => {
      harness = await RouterTestingHarness.create(`/app/events/${id}/edit`);
      http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
      const root = await render();

      expectNotFound(root);
      expect(deleteSection(root)).toBeNull();
      http.expectNone((r) => r.url.startsWith('/api/events'));
    });

    it('shows no form for an event that does not exist', async () => {
      harness = await RouterTestingHarness.create('/app/events/99/edit');
      http.expectOne({ method: 'GET', url: '/api/categories/events' }).flush(ok(testCategories()));
      http
        .expectOne({ method: 'GET', url: '/api/events/99/overview' })
        .flush(fail('NOT_FOUND', 'Event not found.'), { status: 404, statusText: 'Not Found' });
      const root = await render();

      expectNotFound(root);
    });
  });

  /** "Event not found" with a way back to the list, and no retry that could never work. */
  function expectNotFound(root: HTMLElement): void {
    expect(root.querySelector('ev-empty-state')?.textContent).toContain(t('events.overview.notFoundTitle'));
    expect(root.querySelector('ev-empty-state a')?.getAttribute('href')).toBe('/app/events');
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(root.querySelector('form')).toBeNull();
  }
});
