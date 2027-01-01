import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { PlannedEvent } from '../../core/api/api.models';
import { formatDate, formatTime } from '../../core/format/dates';
import { EventsPage } from './events.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** 12:00 in India on 21 December 2026. */
const NOW = new Date('2026-12-21T06:30:00Z');

function testEvent(id: number, changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id,
    title: "Asha's Sangeet",
    eventType: { code: 'sangeet', name: 'Sangeet', icon: 'music' },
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
    createdAt: '2026-11-01T06:30:00Z',
    updatedAt: '2026-11-01T06:30:00Z',
    ...changes,
  };
}

/** As the API sends them, soonest first: two past events, one today and one ahead. */
function testEvents(): PlannedEvent[] {
  return [
    testEvent(4, {
      title: 'Diwali puja',
      eventType: { code: 'diwali', name: 'Diwali', icon: 'flame' },
      eventDate: '2026-11-01',
      startTime: null,
      endTime: null,
      city: 'Lucknow',
      guestCount: null,
      status: 'CANCELLED',
      demo: true,
    }),
    testEvent(3, {
      title: 'Office party',
      eventType: { code: 'custom', name: 'Something else', icon: 'sparkles' },
      customCategoryName: 'Year-end party',
      eventDate: '2026-11-15',
      startTime: '19:00:00',
      endTime: null,
      city: 'Bengaluru',
      guestCount: 80,
      status: 'COMPLETED',
      myRole: 'VIEWER',
    }),
    testEvent(2, {
      title: 'Roka lunch',
      eventType: { code: 'roka', name: 'Roka', icon: 'gift' },
      eventDate: '2026-12-21',
      startTime: '13:00:00',
      endTime: null,
      city: 'Delhi',
      guestCount: null,
      myRole: 'EDITOR',
    }),
    testEvent(1),
  ];
}

describe('EventsPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  function norm(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  function text(el: Element | null | undefined): string {
    return norm(el?.textContent ?? '');
  }

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectList(): TestRequest {
    return http.expectOne({ method: 'GET', url: '/api/events' });
  }

  async function open(events: PlannedEvent[] = testEvents()): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create('/app/events');
    expectList().flush(ok(events));
    return render();
  }

  function sections(root: HTMLElement): { heading: string; cards: HTMLAnchorElement[] }[] {
    return Array.from(root.querySelectorAll('section')).map((s) => ({
      heading: text(s.querySelector('h2')),
      cards: Array.from(s.querySelectorAll<HTMLAnchorElement>('li > a')),
    }));
  }

  /** A card's title, type, details and badges, as a person would read them. */
  function describeCard(card: HTMLAnchorElement) {
    const badges = card.querySelector('dl')!.nextElementSibling!;
    return {
      href: card.getAttribute('href'),
      title: text(card.querySelector('h3')),
      type: text(card.querySelector('h3 + p')),
      status: text(card.querySelector('ev-event-status')),
      details: Array.from(card.querySelectorAll('dd')).map((dd) => text(dd)),
      badges: Array.from(badges.children)
        .filter((b) => b.tagName !== 'EV-EVENT-STATUS')
        .map((b) => (b.tagName === 'EV-DEMO-BADGE' ? 'demo' : text(b))),
    };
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
            { path: 'app/events', component: EventsPage },
            { path: 'app/events/new', component: Landing },
            { path: 'app/events/:id', component: Landing },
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

  it('lists upcoming events soonest first, then past events most recent first', async () => {
    harness = await RouterTestingHarness.create('/app/events');
    const loading = (harness.routeNativeElement as HTMLElement).querySelector('[role="status"]');
    expect(loading?.getAttribute('aria-label')).toBe(t('events.list.loading'));
    expectList().flush(ok(testEvents()));
    const root = await render();

    expect(text(root.querySelector('h1'))).toBe('My events');
    expect(root.querySelector('a[href="/app/events/new"]')?.textContent).toContain('New event');

    const groups = sections(root);
    expect(groups.map((g) => g.heading)).toEqual(['Coming up (2)', 'Past events (2)']);
    expect(groups.map((g) => g.cards.map((c) => c.getAttribute('href')))).toEqual([
      ['/app/events/2', '/app/events/1'],
      ['/app/events/3', '/app/events/4'],
    ]);
  });

  it('shows each event with its type, date, place, guests and badges', async () => {
    const root = await open();
    const [upcoming, past] = sections(root);

    expect(describeCard(upcoming.cards[1])).toEqual({
      href: '/app/events/1',
      title: "Asha's Sangeet",
      type: t('cat.event.sangeet', { fallback: 'Sangeet' }),
      status: 'Planning',
      details: [
        norm(`${formatDate('2027-01-09', 'en', 'long')} · ${formatTime('18:00:00', 'en')} – ${formatTime('23:00:00', 'en')}`),
        'Delhi',
        'Guests: 120',
      ],
      badges: ['Days to go: 19'],
    });

    expect(describeCard(upcoming.cards[0])).toEqual({
      href: '/app/events/2',
      title: 'Roka lunch',
      type: t('cat.event.roka', { fallback: 'Roka' }),
      status: 'Planning',
      details: [norm(`${formatDate('2026-12-21', 'en', 'long')} · ${formatTime('13:00:00', 'en')}`), 'Delhi'],
      badges: ['Today', 'Can edit'],
    });

    expect(describeCard(past.cards[0])).toEqual({
      href: '/app/events/3',
      title: 'Office party',
      type: 'Year-end party',
      status: 'Completed',
      details: [norm(`${formatDate('2026-11-15', 'en', 'long')} · ${formatTime('19:00:00', 'en')}`), 'Bengaluru', 'Guests: 80'],
      badges: ['View only'],
    });

    expect(describeCard(past.cards[1])).toEqual({
      href: '/app/events/4',
      title: 'Diwali puja',
      type: t('cat.event.diwali', { fallback: 'Diwali' }),
      status: 'Cancelled',
      details: [norm(formatDate('2026-11-01', 'en', 'long')), 'Lucknow'],
      badges: ['demo'],
    });
  });

  it('leaves out a group that has no events', async () => {
    const root = await open([testEvent(1), testEvent(5, { title: 'Reception', eventDate: '2027-02-02' })]);
    expect(sections(root).map((g) => g.heading)).toEqual(['Coming up (2)']);
    expect(root.textContent).not.toContain('Past events');
  });

  it('invites the customer to add a first event', async () => {
    const root = await open([]);

    const empty = root.querySelector('ev-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('No events yet');
    expect(empty.textContent).toContain(t('events.list.emptyBody'));
    expect(text(empty.querySelector('a'))).toBe('New event');
    expect(empty.querySelector('a')?.getAttribute('href')).toBe('/app/events/new');
    expect(sections(root)).toEqual([]);
  });

  it('offers a retry when the events fail to load', async () => {
    harness = await RouterTestingHarness.create('/app/events');
    expectList().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await render();

    const error = root.querySelector('ev-error-state') as HTMLElement;
    expect(error.textContent).toContain("We couldn't load this");
    expect(sections(root)).toEqual([]);

    Array.from(error.querySelectorAll('button')).find((b) => text(b) === 'Try again')!.click();
    await render();
    expectList().flush(ok(testEvents()));
    await render();

    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(sections(root).map((g) => g.heading)).toEqual(['Coming up (2)', 'Past events (2)']);
  });
});
