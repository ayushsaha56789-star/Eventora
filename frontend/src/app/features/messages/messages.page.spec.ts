import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testBooking, testPage } from '../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Booking, BookingDetail, BookingMessage, Page } from '../../core/api/api.models';
import { INBOX_REFRESH_DELAY_MS, INBOX_SIZE } from './inbox';
import { MessagesPage } from './messages.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

/** Three conversations: 42 has unread messages, 43 is the newest and closed, 41 is the oldest. */
function threeBookings(): Booking[] {
  const base = testBooking(1);
  return [
    testBooking(41, { updatedAt: '2026-12-19T06:30:00Z' }),
    testBooking(42, {
      customer: { name: 'Ravi Kapoor' },
      vendor: { ...base.vendor, slug: 'shutter-tales', businessName: 'Shutter Tales' },
      event: { ...base.event, title: 'Roka lunch' },
      status: 'ACCEPTED',
      unreadMessages: 2,
      demo: true,
      updatedAt: '2026-12-15T06:30:00Z',
    }),
    testBooking(43, {
      customer: { name: 'Meera Iyer' },
      vendor: { ...base.vendor, slug: 'mehendi-magic', businessName: 'Mehendi Magic' },
      event: { ...base.event, title: 'Mehendi brunch' },
      status: 'COMPLETED',
      actions: [],
      updatedAt: '2026-12-20T06:30:00Z',
    }),
  ];
}

function message(id: number, body: string, mine = false): BookingMessage {
  return {
    id,
    mine,
    senderRole: mine ? 'VENDOR' : 'CUSTOMER',
    senderName: mine ? 'Beat Bazaar DJs' : 'Asha Verma',
    body,
    createdAt: '2026-12-20T06:30:00Z',
    readAt: null,
  };
}

function detail(booking: Booking): BookingDetail {
  return { booking, quotations: [], history: [], payments: [] };
}

describe('MessagesPage', () => {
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

  function expectList(): TestRequest {
    const req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/bookings');
    const params = req.request.params;
    expect(Object.fromEntries(params.keys().map((k) => [k, params.get(k)]))).toEqual({ size: String(INBOX_SIZE) });
    return req;
  }

  function expectThread(id: number): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === `/api/bookings/${id}/messages`);
  }

  async function open(url: string, page: Page<Booking> = testPage(threeBookings())): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    expectList().flush(ok(page));
    return render();
  }

  function items(root: HTMLElement): HTMLAnchorElement[] {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('a[data-conversation]'));
  }

  function item(root: HTMLElement, id: number): HTMLAnchorElement {
    const found = root.querySelector<HTMLAnchorElement>(`a[data-conversation="${id}"]`);
    expect(found, `conversation ${id}`).not.toBeNull();
    return found!;
  }

  function search(root: HTMLElement): HTMLInputElement {
    return root.querySelector<HTMLInputElement>('#ev-conversation-search')!;
  }

  function type(field: HTMLInputElement, value: string): void {
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  function threadTitle(root: HTMLElement): HTMLElement | null {
    return root.querySelector<HTMLElement>('#ev-thread-title');
  }

  function link(root: HTMLElement, label: string): HTMLAnchorElement | undefined {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find(
      (a) => a.textContent!.trim() === label || a.getAttribute('aria-label') === label,
    );
  }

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
        { provide: INBOX_REFRESH_DELAY_MS, useValue: 0 },
        provideRouter(
          [
            { path: 'vendor/messages', component: MessagesPage, data: { viewer: 'VENDOR' } },
            { path: 'app/messages', component: MessagesPage, data: { viewer: 'CUSTOMER' } },
            { path: 'vendor/bookings', component: Landing },
            { path: 'vendor/bookings/:id', component: Landing },
            { path: 'app/bookings', component: Landing },
            { path: 'app/bookings/:id', component: Landing },
            { path: 'vendor/profile', component: Landing },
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

  it('lists a vendor’s conversations by customer, unread first, then the most recent', async () => {
    const root = await open('/vendor/messages');

    expect(root.textContent).toContain(t('messages.leadVendor'));
    expect(items(root).map((a) => a.dataset['conversation'])).toEqual(['42', '43', '41']);
    expect(items(root).map((a) => a.textContent)).toEqual([
      expect.stringContaining('Ravi Kapoor'),
      expect.stringContaining('Meera Iyer'),
      expect.stringContaining('Asha Verma'),
    ]);
    const unread = item(root, 42);
    expect(unread.textContent).toContain(t('messages.unread', { count: 2 }));
    expect(unread.textContent).toContain('Roka lunch');
    expect(unread.querySelector('ev-demo-badge')).not.toBeNull();
    expect(item(root, 41).querySelector('ev-demo-badge')).toBeNull();
    expect(root.textContent).toContain(t('messages.unreadTotal', { count: 2 }));
    expect(root.textContent).toContain(t('messages.count', { count: 3 }));
    expect(target(item(root, 42))).toEqual({ path: '/vendor/messages', query: { booking: '42' } });

    expect(threadTitle(root)).toBeNull();
    expect(root.textContent).toContain(t('messages.pickTitle'));
  });

  it('names the vendor in a customer’s conversations', async () => {
    const root = await open('/app/messages');

    expect(root.textContent).toContain(t('messages.leadCustomer'));
    expect(items(root).map((a) => a.textContent)).toEqual([
      expect.stringContaining('Shutter Tales'),
      expect.stringContaining('Mehendi Magic'),
      expect.stringContaining('Beat Bazaar DJs'),
    ]);
    expect(search(root).placeholder).toBe(t('messages.searchPlaceholderCustomer'));
    expect(target(item(root, 41))).toEqual({ path: '/app/messages', query: { booking: '41' } });
  });

  it('searches by name, event and booking reference', async () => {
    const root = await open('/vendor/messages');

    type(search(root), '  ROKA ');
    await render();
    expect(items(root).map((a) => a.dataset['conversation'])).toEqual(['42']);
    expect(root.textContent).toContain(t('messages.count', { count: 1 }));

    type(search(root), 'evb-2027-0043');
    await render();
    expect(items(root).map((a) => a.dataset['conversation'])).toEqual(['43']);

    type(search(root), 'meera');
    await render();
    expect(items(root).map((a) => a.dataset['conversation'])).toEqual(['43']);

    type(search(root), 'zzz');
    await render();
    expect(items(root)).toEqual([]);
    expect(root.querySelector('#ev-conversation-count')!.textContent).toContain(t('messages.noMatch', { query: 'zzz' }));

    const clear = root.querySelector<HTMLButtonElement>(`button[aria-label="${t('messages.clearSearch')}"]`)!;
    clear.click();
    await render();
    expect(items(root)).toHaveLength(3);
    expect(search(root).value).toBe('');
    expect(document.activeElement).toBe(search(root));
  });

  it('opens a conversation from the list and keeps it in the address', async () => {
    const root = await open('/vendor/messages');

    item(root, 41).click();
    await render();
    expect(TestBed.inject(Router).url).toBe('/vendor/messages?booking=41');
    expectThread(41).flush(ok([message(1, 'Can you play till midnight?'), message(2, 'Yes, happily.', true)]));
    await render();

    expect(threadTitle(root)!.textContent!.trim()).toBe('Asha Verma');
    expect(root.textContent).toContain('Can you play till midnight?');
    expect(root.textContent).toContain('EVB-2027-0041');
    expect(item(root, 41).getAttribute('aria-current')).toBe('true');
    expect(item(root, 42).getAttribute('aria-current')).toBeNull();
    expect(target(link(root, t('messages.openBooking')))).toEqual({ path: '/vendor/bookings/41', query: {} });
    expect(root.querySelector('#ev-message-body')).not.toBeNull();
    expect(root.textContent).not.toContain(t('messages.readOnly'));
  });

  it('reloads the list after opening an unread conversation, so its badge comes from the server', async () => {
    const root = await open('/vendor/messages?booking=42');
    expectThread(42).flush(ok([message(1, 'Can we see the quote?')]));

    // The open thread shows no badge: opening it marks it read.
    expect(item(root, 42).textContent).not.toContain(t('messages.unread', { count: 2 }));
    expect(root.textContent).toContain(t('messages.allRead'));

    await render();
    const reload = expectList();
    const fresh = threeBookings().map((b) => (b.id === 42 ? { ...b, unreadMessages: 0 } : b));
    reload.flush(ok(testPage(fresh)));
    await render();

    expect(items(root).map((a) => a.dataset['conversation'])).toEqual(['43', '41', '42']);
    expect(threadTitle(root)!.textContent!.trim()).toBe('Ravi Kapoor');
    // The thread stays as it was: no second load of the messages.
    http.expectNone((r) => r.url === '/api/bookings/42/messages');
  });

  it('shows a closed booking’s conversation read-only', async () => {
    const root = await open('/vendor/messages?booking=43');
    expectThread(43).flush(ok([message(1, 'Thank you for everything!')]));
    await render();

    expect(threadTitle(root)!.textContent!.trim()).toBe('Meera Iyer');
    expect(root.textContent).toContain(t('messages.readOnly'));
    expect(root.querySelector('#ev-message-body')).toBeNull();
    expect(root.textContent).toContain('Thank you for everything!');
  });

  it('loads a conversation from the address that is not in the latest bookings', async () => {
    const root = await open('/app/messages?booking=77');

    const req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/bookings/77');
    req.flush(ok(detail(testBooking(77, { vendor: { ...testBooking(1).vendor, businessName: 'Dhol Diaries' } }))));
    await render();
    expectThread(77).flush(ok([]));
    await render();

    expect(threadTitle(root)!.textContent!.trim()).toBe('Dhol Diaries');
    expect(target(link(root, t('messages.openBooking')))).toEqual({ path: '/app/bookings/77', query: {} });
    expect(root.querySelector('a[data-conversation="77"]')).toBeNull();
  });

  it('says when the conversation in the address cannot be opened', async () => {
    const root = await open('/vendor/messages?booking=99');

    http
      .expectOne((r) => r.method === 'GET' && r.url === '/api/bookings/99')
      .flush(fail('NOT_FOUND', 'Booking not found.'), { status: 404, statusText: 'Not Found' });
    await render();

    expect(root.textContent).toContain(t('messages.notFoundTitle'));
    expect(root.textContent).toContain(t('messages.notFoundBody'));
    expect(threadTitle(root)).toBeNull();
    const back = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).filter(
      (a) => a.textContent!.trim() === t('messages.back'),
    );
    expect(back.length).toBeGreaterThan(0);
    expect(target(back[0])).toEqual({ path: '/vendor/messages', query: {} });
  });

  it('ignores a booking parameter that is not a booking number', async () => {
    const root = await open('/vendor/messages?booking=abc');

    expect(threadTitle(root)).toBeNull();
    expect(root.textContent).toContain(t('messages.pickTitle'));
  });

  it('goes back to the list and focuses the conversation the user came from', async () => {
    const root = await open('/vendor/messages?booking=41');
    expectThread(41).flush(ok([]));
    await render();

    const list = root.querySelector<HTMLElement>('section[aria-labelledby="ev-conversations-title"]')!;
    expect(list.className).toContain('hidden');

    const back = link(root, t('messages.back'))!;
    expect(target(back)).toEqual({ path: '/vendor/messages', query: {} });
    back.click();
    await render();

    expect(TestBed.inject(Router).url).toBe('/vendor/messages');
    expect(threadTitle(root)).toBeNull();
    expect(list.className).not.toContain('hidden');
    expect(document.activeElement).toBe(item(root, 41));
  });

  it('focuses the thread heading after opening a conversation on a narrow screen', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query })) as unknown as typeof window.matchMedia;
    try {
      const root = await open('/vendor/messages');
      item(root, 41).click();
      await render();
      expectThread(41).flush(ok([]));
      await render();

      expect(document.activeElement).toBe(threadTitle(root));
    } finally {
      window.matchMedia = original;
    }
  });

  it('notes when only the latest bookings are listed', async () => {
    const root = await open('/vendor/messages', testPage(threeBookings(), { totalItems: 75, totalPages: 2, size: INBOX_SIZE }));

    expect(root.textContent).toContain(t('messages.more', { count: 3 }));
    expect(target(link(root, t('messages.allBookings')))).toEqual({ path: '/vendor/bookings', query: {} });
  });

  it('shows a friendly empty state with a next step for vendors and customers', async () => {
    let root = await open('/vendor/messages', testPage([]));
    expect(root.textContent).toContain(t('messages.emptyTitleVendor'));
    expect(root.textContent).toContain(t('messages.emptyBodyVendor'));
    expect(target(link(root, t('messages.ctaVendor')))).toEqual({ path: '/vendor/profile', query: {} });
    expect(root.querySelector('#ev-conversation-search')).toBeNull();

    await harness.navigateByUrl('/app/messages');
    expectList().flush(ok(testPage([])));
    root = await render();
    expect(root.textContent).toContain(t('messages.emptyBodyCustomer'));
    expect(target(link(root, t('messages.ctaCustomer')))).toEqual({ path: '/vendors', query: {} });
  });

  it('shows a load error with a retry', async () => {
    harness = await RouterTestingHarness.create('/vendor/messages');
    expectList().flush(fail('INTERNAL_ERROR', 'Something broke.'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    const error = root.querySelector<HTMLElement>('ev-error-state')!;
    expect(error).not.toBeNull();
    expect(items(root)).toEqual([]);

    const retry = Array.from(error.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent!.trim() === t('common.retry'),
    )!;
    retry.click();
    await render();
    expectList().flush(ok(testPage(threeBookings())));
    root = await render();

    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(items(root)).toHaveLength(3);
  });
});
