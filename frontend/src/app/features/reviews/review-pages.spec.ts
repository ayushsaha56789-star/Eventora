import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testVendorDetail } from '../../../testing/fixtures';
import { testBooking, testReview, testReviewPage } from '../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Booking, BookingDetail } from '../../core/api/api.models';
import { BookingDetailPage } from '../bookings/booking-detail.page';
import { VendorDetailPage } from '../vendor-detail/vendor-detail.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

const NOW = new Date('2026-12-21T06:30:00Z');
const STORY = 'The DJ read the room perfectly and the dance floor never emptied.';

function detail(changes: Partial<Booking> = {}): BookingDetail {
  return { booking: testBooking(41, changes), quotations: [], history: [], payments: [] };
}

/** Where the review form and the vendor's reviews sit on existing pages. */
describe('reviews on the booking and vendor pages', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  /** The messages panel loads its own thread; an empty one is enough here. */
  function flushMessages(): void {
    for (const req of http.match('/api/bookings/41/messages')) {
      if (!req.cancelled) {
        req.flush(ok([]));
      }
    }
  }

  async function openBooking(url: string, data: BookingDetail): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    http.expectOne({ method: 'GET', url: '/api/bookings/41' }).flush(ok(data));
    await render();
    flushMessages();
    return render();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'app/bookings/:id', component: BookingDetailPage, data: { viewer: 'CUSTOMER' } },
            { path: 'vendor/bookings/:id', component: BookingDetailPage, data: { viewer: 'VENDOR' } },
            { path: 'vendors/:slug', component: VendorDetailPage },
            { path: '**', component: Landing },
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

  describe('booking page', () => {
    it('invites the customer to review a completed booking, then reloads it once the review is saved', async () => {
      let root = await openBooking('/app/bookings/41', detail({ status: 'COMPLETED', actions: ['REVIEW', 'MESSAGE'] }));
      expect(root.querySelector('ev-review-form')).not.toBeNull();
      expect(root.textContent).toContain(t('reviews.form.title', { vendor: 'Beat Bazaar DJs' }));

      const star = root.querySelectorAll<HTMLInputElement>('ev-review-form input[type="radio"]')[4];
      star.checked = true;
      star.dispatchEvent(new Event('change'));
      const body = root.querySelector('#ev-review-body') as HTMLTextAreaElement;
      body.value = STORY;
      body.dispatchEvent(new Event('input'));
      (root.querySelector('ev-review-form button[type="submit"]') as HTMLButtonElement).click();
      await render();
      http.expectOne({ method: 'POST', url: '/api/reviews' }).flush(ok(testReview(9, { body: STORY })));
      await render();

      // The page asks the server for the booking again; without REVIEW the form is gone.
      http
        .expectOne({ method: 'GET', url: '/api/bookings/41' })
        .flush(ok(detail({ status: 'COMPLETED', actions: ['MESSAGE'] })));
      root = await render();
      flushMessages();
      root = await render();
      expect(root.querySelector('ev-review-form')).toBeNull();
    });

    it('shows no review form without the REVIEW action', async () => {
      const root = await openBooking('/app/bookings/41', detail({ status: 'COMPLETED', actions: ['MESSAGE'] }));
      expect(root.querySelector('ev-review-form')).toBeNull();
    });

    it('never shows the review form to the vendor', async () => {
      const root = await openBooking('/vendor/bookings/41', detail({ status: 'COMPLETED', actions: ['REVIEW', 'MESSAGE'] }));
      expect(root.querySelector('ev-review-form')).toBeNull();
    });
  });

  describe('vendor page', () => {
    async function openVendor(reviewCount: number): Promise<HTMLElement> {
      harness = await RouterTestingHarness.create('/vendors/beat-bazaar');
      http
        .expectOne('/api/vendors/beat-bazaar')
        .flush(ok(testVendorDetail({ reviewCount, ratingAvg: reviewCount > 0 ? 4.5 : null })));
      await render();
      const req = http.expectOne((r) => r.url === '/api/vendors/beat-bazaar/availability');
      req.flush(ok({ vendorSlug: 'beat-bazaar', from: req.request.params.get('from'), to: req.request.params.get('to'), days: [] }));
      return render();
    }

    it('adds the verified reviews when the vendor has some', async () => {
      await openVendor(2);
      const req = http.expectOne((r) => r.url === '/api/vendors/beat-bazaar/reviews');
      expect(req.request.params.get('page')).toBe('0');
      req.flush(ok(testReviewPage()));
      const root = await render();

      const section = root.querySelector('section#reviews')!;
      expect(section.querySelector('h2')!.textContent!.trim()).toBe(t('reviews.vendor.title'));
      expect(section.querySelectorAll('li.review-item')).toHaveLength(2);
    });

    it('leaves the section out while the reviews endpoint is not live', async () => {
      await openVendor(2);
      http
        .expectOne((r) => r.url === '/api/vendors/beat-bazaar/reviews')
        .flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
      const root = await render();
      expect(root.querySelector('section#reviews')).toBeNull();
      expect(root.querySelector('h1')!.textContent).toContain('Beat Bazaar DJs');
    });

    it('asks for no reviews when the vendor has none', async () => {
      const root = await openVendor(0);
      http.expectNone((r) => r.url === '/api/vendors/beat-bazaar/reviews');
      expect(root.querySelector('ev-vendor-reviews')).toBeNull();
    });
  });
});
