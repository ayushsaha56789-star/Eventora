import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fail, ok, testAuthResponse } from '../../../testing/test-providers';
import { AppNotification } from '../api/api.models';
import { AuthService, SESSION_STORAGE_KEY } from '../auth/auth.service';
import { LATEST_NOTIFICATIONS, NOTIFICATION_POLL_MS, NotificationsStore, isInternalLink } from './notifications.store';

@Component({ template: '' })
class Blank {}

const COUNT_URL = '/api/notifications/unread-count';

function signIn(id = 7): void {
  const res = testAuthResponse({ id, role: 'CUSTOMER' });
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }));
}

function notification(id: number, read = false, changes: Partial<AppNotification> = {}): AppNotification {
  return {
    id,
    type: 'BOOKING_CONFIRMED',
    title: `Booking ${id} confirmed`,
    body: 'Beat Bazaar DJs confirmed your booking.',
    link: `/app/bookings/${id}`,
    bookingId: id,
    read,
    createdAt: '2026-12-20T10:00:00Z',
    ...changes,
  };
}

function page(items: AppNotification[]) {
  return { items, page: 0, size: LATEST_NOTIFICATIONS, totalItems: items.length, totalPages: items.length ? 1 : 0 };
}

describe('NotificationsStore', () => {
  let http: HttpTestingController;

  function setup(): NotificationsStore {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Blank },
          { path: 'a', component: Blank },
          { path: 'b', component: Blank },
          { path: 'c', component: Blank },
        ]),
        { provide: NOTIFICATION_POLL_MS, useValue: 0 },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const store = TestBed.inject(NotificationsStore);
    TestBed.tick();
    return store;
  }

  function expectCount(): TestRequest {
    return http.expectOne(COUNT_URL);
  }

  function expectList(): TestRequest {
    return http.expectOne(
      (r) => r.url === '/api/notifications' && r.params.get('page') === '0' && r.params.get('size') === String(LATEST_NOTIFICATIONS),
    );
  }

  /** A signed-in store with the count and the latest notifications loaded. */
  function loaded(items: AppNotification[], unread = items.filter((n) => !n.read).length): NotificationsStore {
    signIn();
    const store = setup();
    expectCount().flush(ok({ count: unread }));
    store.loadLatest();
    expectList().flush(ok(page(items)));
    expectCount().flush(ok({ count: unread }));
    return store;
  }

  beforeEach(() => localStorage.clear());

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('signed out', () => {
    it('asks for nothing and stays empty', () => {
      const store = setup();
      store.refreshCount();
      store.loadLatest();

      http.expectNone(() => true);
      expect(store.unread()).toBe(0);
      expect(store.hasUnread()).toBe(false);
      expect(store.items()).toEqual([]);
      expect(store.status()).toBe('idle');
    });
  });

  describe('unread count', () => {
    it('loads on start for a signed-in user', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 4 }));

      expect(store.unread()).toBe(4);
      expect(store.hasUnread()).toBe(true);
      expect(store.status()).toBe('idle');
    });

    it('never goes below zero', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: -2 }));
      expect(store.unread()).toBe(0);
      expect(store.hasUnread()).toBe(false);
    });

    it('does not ask again while a check is running', () => {
      signIn();
      const store = setup();
      store.refreshCount();
      store.refreshCount();
      expectCount().flush(ok({ count: 1 }));

      store.refreshCount();
      expectCount().flush(ok({ count: 2 }));
      expect(store.unread()).toBe(2);
    });

    it('keeps the last count when a check fails', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 3 }));

      store.refreshCount();
      expectCount().flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      expect(store.unread()).toBe(3);
      expect(store.status()).toBe('idle');
      expect(store.error()).toBeNull();
    });

    it('checks again after a navigation, at most every 15 seconds', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 1 }));
      const router = TestBed.inject(Router);

      await router.navigateByUrl('/a');
      http.expectNone(COUNT_URL);

      vi.setSystemTime(Date.now() + 15_000);
      await router.navigateByUrl('/b');
      expectCount().flush(ok({ count: 2 }));
      expect(store.unread()).toBe(2);

      vi.setSystemTime(Date.now() + 5000);
      await router.navigateByUrl('/c');
      http.expectNone(COUNT_URL);
    });

    it('checks again when the tab becomes visible', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 1 }));
      const visibility = vi.spyOn(document, 'visibilityState', 'get');

      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      http.expectNone(COUNT_URL);

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expectCount().flush(ok({ count: 5 }));
      expect(store.unread()).toBe(5);
    });
  });

  describe('latest notifications', () => {
    it('loads the latest page and the count with it', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 1 }));

      store.loadLatest();
      expect(store.status()).toBe('loading');
      expectList().flush(ok(page([notification(2), notification(1, true)])));
      expectCount().flush(ok({ count: 1 }));

      expect(store.status()).toBe('ready');
      expect(store.items().map((n) => n.id)).toEqual([2, 1]);
      expect(store.unread()).toBe(1);
    });

    it('shows the error and loads again on retry', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 0 }));

      store.loadLatest();
      expectList().flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      expectCount().flush(ok({ count: 0 }));
      expect(store.status()).toBe('error');
      expect(store.error()?.code).toBe('INTERNAL_ERROR');

      store.loadLatest();
      expect(store.status()).toBe('loading');
      expect(store.error()).toBeNull();
      expectList().flush(ok(page([])));
      expectCount().flush(ok({ count: 0 }));
      expect(store.status()).toBe('ready');
      expect(store.items()).toEqual([]);
    });

    it('reports a network failure as such', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 0 }));

      store.loadLatest();
      expectList().error(new ProgressEvent('error'));
      expectCount().flush(ok({ count: 0 }));
      expect(store.status()).toBe('error');
      expect(store.error()?.code).toBe('NETWORK');
    });

    it('drops an earlier load when the panel asks again', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 0 }));

      store.loadLatest();
      const first = expectList();
      expectCount().flush(ok({ count: 0 }));
      store.loadLatest();
      expect(first.cancelled).toBe(true);
      expectList().flush(ok(page([notification(9)])));
      expectCount().flush(ok({ count: 1 }));
      expect(store.items().map((n) => n.id)).toEqual([9]);
    });
  });

  describe('marking as read', () => {
    it('marks one as read straight away', () => {
      const store = loaded([notification(2), notification(1)]);

      store.markRead(store.items()[0]);
      expect(store.items().map((n) => n.read)).toEqual([true, false]);
      expect(store.unread()).toBe(1);

      const req = http.expectOne('/api/notifications/2/read');
      expect(req.request.method).toBe('POST');
      req.flush(ok(notification(2, true)));
      expect(store.items()[0].read).toBe(true);
      expect(store.unread()).toBe(1);
    });

    it('does nothing for one that is already read', () => {
      const store = loaded([notification(1, true)], 0);
      store.markRead(store.items()[0]);
      http.expectNone('/api/notifications/1/read');
      expect(store.unread()).toBe(0);
    });

    it('puts it back and reloads the count when the API refuses', () => {
      const store = loaded([notification(2), notification(1)]);

      store.markRead(store.items()[0]);
      http
        .expectOne('/api/notifications/2/read')
        .flush(fail('NOT_FOUND', 'Notification not found.'), { status: 404, statusText: 'Not Found' });

      expect(store.items().map((n) => n.read)).toEqual([false, false]);
      expectCount().flush(ok({ count: 2 }));
      expect(store.unread()).toBe(2);
    });

    it('marks all as read straight away', () => {
      const store = loaded([notification(3), notification(2, true), notification(1)]);
      expect(store.unread()).toBe(2);

      store.markAllRead();
      expect(store.items().every((n) => n.read)).toBe(true);
      expect(store.unread()).toBe(0);
      expect(store.hasUnread()).toBe(false);

      const req = http.expectOne('/api/notifications/read-all');
      expect(req.request.method).toBe('POST');
      req.flush(ok({ updated: 2 }));
      expect(store.unread()).toBe(0);
    });

    it('ignores a count that was asked for before marking all as read', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 2 }));
      store.loadLatest();
      expectList().flush(ok(page([notification(2), notification(1)])));
      const staleCount = expectCount();

      store.markAllRead();
      http.expectOne('/api/notifications/read-all').flush(ok({ updated: 2 }));
      expect(staleCount.cancelled).toBe(true);
      expect(store.unread()).toBe(0);
      expect(store.items().every((n) => n.read)).toBe(true);
    });

    it('ignores a count that was asked for before marking one as read', () => {
      signIn();
      const store = setup();
      expectCount().flush(ok({ count: 2 }));
      store.loadLatest();
      expectList().flush(ok(page([notification(2), notification(1)])));
      const staleCount = expectCount();

      store.markRead(store.items()[0]);
      http.expectOne('/api/notifications/2/read').flush(ok(notification(2, true)));
      expect(staleCount.cancelled).toBe(true);
      expect(store.unread()).toBe(1);
    });

    it('marks all as read even when the unread ones are not in the latest page', () => {
      const store = loaded([notification(1, true)], 12);
      store.markAllRead();
      expect(store.unread()).toBe(0);
      http.expectOne('/api/notifications/read-all').flush(ok({ updated: 12 }));
    });

    it('does nothing when everything is already read', () => {
      const store = loaded([notification(1, true)], 0);
      store.markAllRead();
      http.expectNone('/api/notifications/read-all');
    });

    it('puts back only the ones it changed when marking all fails', () => {
      const store = loaded([notification(3), notification(2, true), notification(1)]);

      store.markAllRead();
      http
        .expectOne('/api/notifications/read-all')
        .flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });

      expect(store.items().map((n) => [n.id, n.read])).toEqual([
        [3, false],
        [2, true],
        [1, false],
      ]);
      expectCount().flush(ok({ count: 2 }));
      expect(store.unread()).toBe(2);
    });
  });

  describe('account changes', () => {
    it('clears everything on sign-out and cancels running requests', () => {
      const store = loaded([notification(1)]);
      store.loadLatest();
      const list = expectList();
      const count = expectCount();

      TestBed.inject(AuthService).logout(null);
      http.expectOne('/api/auth/logout').flush(ok(null));
      TestBed.tick();

      expect(list.cancelled).toBe(true);
      expect(count.cancelled).toBe(true);
      expect(store.unread()).toBe(0);
      expect(store.items()).toEqual([]);
      expect(store.status()).toBe('idle');
      expect(store.error()).toBeNull();
    });

    it('ignores a refused mark-as-read that answers after sign-out', () => {
      const store = loaded([notification(1)]);
      store.markRead(store.items()[0]);
      const req = http.expectOne('/api/notifications/1/read');

      TestBed.inject(AuthService).logout(null);
      http.expectOne('/api/auth/logout').flush(ok(null));
      TestBed.tick();
      req.flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });

      http.expectNone(COUNT_URL);
      expect(store.items()).toEqual([]);
      expect(store.unread()).toBe(0);
    });

    it('loads the new account’s count after signing in again', () => {
      const store = loaded([notification(1)]);
      const auth = TestBed.inject(AuthService);
      auth.logout(null);
      http.expectOne('/api/auth/logout').flush(ok(null));
      TestBed.tick();
      http.expectNone(COUNT_URL);

      auth.login({ email: 'ravi@example.com', password: 'secret123' }).subscribe();
      http.expectOne('/api/auth/login').flush(ok(testAuthResponse({ id: 8, email: 'ravi@example.com' })));
      TestBed.tick();

      expectCount().flush(ok({ count: 6 }));
      expect(store.unread()).toBe(6);
      expect(store.items()).toEqual([]);
    });

    it('keeps its state when the same user’s profile changes', () => {
      const store = loaded([notification(1)]);
      TestBed.inject(AuthService).patchUser({ fullName: 'Asha V.' });
      TestBed.tick();

      http.expectNone(COUNT_URL);
      expect(store.items().map((n) => n.id)).toEqual([1]);
      expect(store.unread()).toBe(1);
    });
  });
});

describe('isInternalLink', () => {
  it('accepts paths inside the app', () => {
    expect(isInternalLink('/app/bookings/3')).toBe(true);
    expect(isInternalLink('/vendor/bookings/3?tab=payments')).toBe(true);
    expect(isInternalLink('/')).toBe(true);
  });

  it('rejects other sites, scripts and missing links', () => {
    for (const link of [
      'https://evil.example/app',
      '//evil.example/app',
      '/\\evil.example',
      'javascript:alert(1)',
      'app/bookings/3',
      '',
      null,
      undefined,
    ]) {
      expect(isInternalLink(link)).toBe(false);
    }
  });
});
