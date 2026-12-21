import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fail, ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { AppNotification } from '../../core/api/api.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { LATEST_NOTIFICATIONS, NOTIFICATION_POLL_MS } from '../../core/notifications/notifications.store';
import { NotificationBell } from './notification-bell';

@Component({ template: '' })
class Blank {}

const COUNT_URL = '/api/notifications/unread-count';

function notification(id: number, changes: Partial<AppNotification> = {}): AppNotification {
  return {
    id,
    type: 'BOOKING_CONFIRMED',
    title: `Booking EVT-00${id} confirmed`,
    body: 'Beat Bazaar DJs confirmed your booking.',
    link: `/app/bookings/${id}`,
    bookingId: id,
    read: false,
    createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    ...changes,
  };
}

function page(items: AppNotification[]) {
  return { items, page: 0, size: LATEST_NOTIFICATIONS, totalItems: items.length, totalPages: items.length ? 1 : 0 };
}

describe('NotificationBell', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<NotificationBell>;

  function render(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function toggle(): HTMLButtonElement {
    return render().querySelector('button[aria-controls="notification-panel"]') as HTMLButtonElement;
  }

  function panel(): HTMLElement | null {
    return render().querySelector('#notification-panel');
  }

  function badge(): string | null {
    return toggle().querySelector('span[aria-hidden="true"]')?.textContent?.trim() ?? null;
  }

  function button(label: string): HTMLButtonElement | undefined {
    return Array.from(render().querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.url === '/api/notifications' && r.params.get('size') === String(LATEST_NOTIFICATIONS));
  }

  /** Opens the panel and answers its two requests. */
  function open(items: AppNotification[], unread = items.filter((n) => !n.read).length): HTMLElement {
    toggle().click();
    expectList().flush(ok(page(items)));
    http.expectOne(COUNT_URL).flush(ok({ count: unread }));
    return panel()!;
  }

  beforeEach(() => {
    localStorage.clear();
    const res = testAuthResponse({ role: 'CUSTOMER' });
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
    );
    TestBed.configureTestingModule({
      imports: [NotificationBell],
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'app/bookings/:id', component: Blank }]),
        { provide: NOTIFICATION_POLL_MS, useValue: 0 },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('the bell', () => {
    it('shows the unread count', () => {
      http.expectOne(COUNT_URL).flush(ok({ count: 3 }));
      expect(badge()).toBe('3');
      expect(toggle().getAttribute('aria-label')).toBe('Notifications, 3 unread');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(panel()).toBeNull();
    });

    it('caps a large count at 99+', () => {
      http.expectOne(COUNT_URL).flush(ok({ count: 120 }));
      expect(badge()).toBe('99+');
      expect(toggle().getAttribute('aria-label')).toBe('Notifications, 120 unread');
    });

    it('shows no badge when everything is read', () => {
      http.expectOne(COUNT_URL).flush(ok({ count: 0 }));
      expect(badge()).toBeNull();
      expect(toggle().getAttribute('aria-label')).toBe('Notifications');
    });
  });

  describe('the panel', () => {
    beforeEach(() => http.expectOne(COUNT_URL).flush(ok({ count: 2 })));

    it('opens, says it is loading, then lists the latest notifications', () => {
      toggle().click();
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(panel()?.querySelector('h2')?.textContent?.trim()).toBe('Notifications');
      expect(panel()?.querySelector('[role="status"]')?.textContent).toContain('Loading notifications…');

      expectList().flush(
        ok(page([notification(2), notification(1, { read: true, type: 'MESSAGE_RECEIVED', title: 'Message from Asha' })])),
      );
      http.expectOne(COUNT_URL).flush(ok({ count: 1 }));
      const items = Array.from(panel()!.querySelectorAll('li'));

      expect(items).toHaveLength(2);
      expect(items[0].textContent).toContain('Booking confirmed');
      expect(items[0].textContent).toContain('Booking EVT-002 confirmed');
      expect(items[0].textContent).toContain('Beat Bazaar DJs confirmed your booking.');
      expect(items[0].textContent).toContain('2 hours ago');
      expect(items[0].querySelector('.sr-only')?.textContent).toContain('unread');
      expect(items[1].textContent).toContain('New message');
      expect(items[1].querySelector('.sr-only')).toBeNull();
      expect(badge()).toBe('1');
    });

    it('moves focus into the panel when it opens', () => {
      toggle().click();
      const opened = panel();
      expect(document.activeElement).toBe(opened);
      expectList().flush(ok(page([])));
      http.expectOne(COUNT_URL).flush(ok({ count: 0 }));
    });

    it('links only to pages inside the app', () => {
      const root = open([
        notification(3),
        notification(2, { link: 'https://evil.example/phish', title: 'Outside link' }),
        notification(1, { link: null, type: 'SOMETHING_NEW', title: 'Plain notice' }),
      ]);
      const items = Array.from(root.querySelectorAll('li'));

      expect(items[0].querySelector('a')?.getAttribute('href')).toBe('/app/bookings/3');
      expect(items[1].querySelector('a')).toBeNull();
      expect(items[1].querySelector('button')?.textContent).toContain('Outside link');
      expect(root.innerHTML).not.toContain('evil.example');
      expect(items[2].querySelector('a')).toBeNull();
      // Unknown types show only the server's title.
      expect(items[2].querySelector('button')?.textContent?.trim().startsWith('Plain notice')).toBe(true);
    });

    it('marks all as read', () => {
      open([notification(2), notification(1)]);
      button('Mark all as read')!.click();

      const req = http.expectOne('/api/notifications/read-all');
      expect(req.request.method).toBe('POST');
      expect(badge()).toBeNull();
      expect(button('Mark all as read')).toBeUndefined();
      expect(panel()?.querySelectorAll('li .sr-only')).toHaveLength(0);

      req.flush(ok({ updated: 2 }));
      expect(badge()).toBeNull();
    });

    it('shows the unread ones again when marking all fails', () => {
      open([notification(2), notification(1)]);
      button('Mark all as read')!.click();
      http
        .expectOne('/api/notifications/read-all')
        .flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      http.expectOne(COUNT_URL).flush(ok({ count: 2 }));

      expect(badge()).toBe('2');
      expect(panel()?.querySelectorAll('li .sr-only')).toHaveLength(2);
      expect(button('Mark all as read')).toBeDefined();
    });

    it('says when there is nothing to show', () => {
      const root = open([], 0);
      expect(root.textContent).toContain("You're all caught up");
      expect(root.textContent).toContain('Updates on your bookings will appear here.');
      expect(root.querySelector('li')).toBeNull();
      expect(button('Mark all as read')).toBeUndefined();
    });

    it('shows an error with a retry', () => {
      toggle().click();
      expectList().flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      http.expectOne(COUNT_URL).flush(ok({ count: 2 }));
      const alert = panel()?.querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain("We couldn't load your notifications.");

      (alert.querySelector('button') as HTMLButtonElement).click();
      expect(panel()?.querySelector('[role="status"]')).not.toBeNull();
      expectList().flush(ok(page([notification(1)])));
      http.expectOne(COUNT_URL).flush(ok({ count: 1 }));

      expect(panel()?.querySelector('[role="alert"]')).toBeNull();
      expect(panel()?.querySelectorAll('li')).toHaveLength(1);
    });

    it('explains a network failure', () => {
      toggle().click();
      expectList().error(new ProgressEvent('error'));
      http.expectOne(COUNT_URL).flush(ok({ count: 2 }));
      expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain("We can't reach Eventora right now.");
    });

    it('opens a notification: marks it read, closes and follows the link', async () => {
      const root = open([notification(2), notification(1)]);
      (root.querySelector('a[href="/app/bookings/2"]') as HTMLAnchorElement).click();

      const req = http.expectOne('/api/notifications/2/read');
      expect(req.request.method).toBe('POST');
      req.flush(ok(notification(2, { read: true })));
      expect(panel()).toBeNull();
      expect(badge()).toBe('1');

      await fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/app/bookings/2');
    });

    it('marks a notification without a link as read and stays open', () => {
      const root = open([notification(1, { link: null })]);
      (root.querySelector('li button') as HTMLButtonElement).click();

      http.expectOne('/api/notifications/1/read').flush(ok(notification(1, { read: true })));
      expect(panel()).not.toBeNull();
      expect(panel()?.querySelector('li .sr-only')).toBeNull();
      expect(badge()).toBeNull();
    });

    it('closes on Escape and returns focus to the bell', () => {
      open([notification(1)]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(panel()).toBeNull();
      expect(document.activeElement).toBe(toggle());
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
    });

    it('closes on a click outside, but not inside', () => {
      const root = open([notification(1)]);
      (root.querySelector('h2') as HTMLElement).click();
      expect(panel()).not.toBeNull();

      document.body.click();
      expect(panel()).toBeNull();
    });

    it('closes when the bell is pressed again', () => {
      open([notification(1)]);
      toggle().click();
      expect(panel()).toBeNull();
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
    });

    it('closes when navigation starts', async () => {
      open([notification(1)]);
      await TestBed.inject(Router).navigateByUrl('/app/bookings/1');
      expect(panel()).toBeNull();
    });
  });
});
