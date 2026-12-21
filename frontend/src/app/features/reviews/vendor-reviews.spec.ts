import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { testPage, testReview, testReviewPage } from '../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Review, ReviewPage } from '../../core/api/studio.models';
import { VENDOR_REVIEWS_PAGE_SIZE, VendorReviews } from './vendor-reviews';

@Component({
  imports: [VendorReviews],
  template: `<ev-vendor-reviews slug="beat-bazaar" [average]="4.5" [count]="7" vendorName="Beat Bazaar DJs" />`,
})
class Host {}

/** Page `page` (0-based) of seven reviews, five to a page. */
function pageOf(page: number, reviews: Review[], totalItems = 7): ReviewPage {
  const base = testReviewPage(reviews);
  return {
    summary: { ...base.summary, average: 4.5, count: totalItems },
    reviews: testPage(reviews, { page, size: VENDOR_REVIEWS_PAGE_SIZE, totalItems, totalPages: Math.ceil(totalItems / 5) }),
  };
}

const FIRST = [1, 2, 3, 4, 5].map((id) =>
  testReview(id, {
    customerName: `Customer${id} K.`,
    rating: id === 2 ? 4 : 5,
    reply:
      id === 1
        ? { body: 'Thank you, Asha!', createdAt: '2026-12-02T06:30:00Z', updatedAt: '2026-12-02T06:30:00Z' }
        : null,
  }),
);

describe('VendorReviews', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Host>;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    // No whenStable(): the reviews resource keeps the app unstable until its request is flushed.
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function expectPage(page: number): TestRequest {
    const req = http.expectOne((r) => r.url === '/api/vendors/beat-bazaar/reviews');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe(String(page));
    expect(req.request.params.get('size')).toBe('5');
    return req;
  }

  function button(root: HTMLElement, key: string): HTMLButtonElement | undefined {
    return Array.from(root.querySelectorAll('button')).find((b) => text(b) === t(key));
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Host);
  });

  afterEach(() => http.verify());

  it("shows the profile's figures while loading, then the server's summary and the first five reviews", async () => {
    let root = await render();
    const req = expectPage(0);

    expect(text(root.querySelector('#reviews-title'))).toBe(t('reviews.vendor.title'));
    expect(root.querySelector('[role="status"]')!.getAttribute('aria-label')).toBe(t('reviews.vendor.loading'));
    expect(root.textContent).toContain('4.5');
    expect(root.textContent).toContain(t('reviews.summary.count', { count: 7 }));

    req.flush(ok(pageOf(0, FIRST)));
    root = await render();

    expect(root.querySelector('[role="status"]')).toBeNull();
    const items = root.querySelectorAll('li.review-item');
    expect(items).toHaveLength(5);
    const first = items[0].querySelector('article')!;
    expect(first.getAttribute('aria-label')).toBe(t('reviews.card.label', { name: 'Customer1 K.', rating: 5 }));
    expect(first.textContent).toContain('Sangeet');
    expect(first.textContent).toContain(t('reviews.card.verified'));
    expect(first.textContent).toContain(t('reviews.card.posted', { date: '1 Dec 2026' }));
    expect(first.textContent).toContain(t('reviews.card.replyFrom', { name: 'Beat Bazaar DJs' }));
    expect(first.textContent).toContain('Thank you, Asha!');
    expect(first.textContent).toContain(t('reviews.card.replyPosted', { date: '2 Dec 2026' }));
    expect(items[1].querySelector('ev-rating-stars [role="img"]')?.getAttribute('aria-label')).toBe(
      t('reviews.stars.label', { value: '4' }),
    );
    expect(root.querySelector('ev-demo-badge')).toBeNull();

    // The breakdown always has five rows, 5 stars first.
    const rows = Array.from(root.querySelectorAll('ev-review-summary li .sr-only')).map((el) => text(el));
    expect(rows).toEqual([
      t('reviews.summary.rowLabel', { n: 5, count: 4 }),
      t('reviews.summary.rowLabel', { n: 4, count: 1 }),
      t('reviews.summary.rowLabel', { n: 3, count: 0 }),
      t('reviews.summary.rowLabel', { n: 2, count: 0 }),
      t('reviews.summary.rowLabel', { n: 1, count: 0 }),
    ]);
    expect(root.textContent).toContain(t('reviews.vendor.showing', { shown: 5, total: 7 }));
  });

  it('adds the next page under "Show more" and moves focus to the first new review', async () => {
    let root = await render();
    expectPage(0).flush(ok(pageOf(0, FIRST)));
    root = await render();

    button(root, 'reviews.vendor.showMore')!.click();
    root = await render();
    const req = expectPage(1);
    expect(text(root.querySelector('section button'))).toContain(t('reviews.vendor.loadingMore'));

    // Review 5 slid onto page 2 because a new review arrived meanwhile: it isn't shown twice.
    req.flush(ok(pageOf(1, [FIRST[4], testReview(6, { demo: true }), testReview(7)])));
    root = await render();

    const items = Array.from(root.querySelectorAll<HTMLElement>('li.review-item'));
    expect(items).toHaveLength(7);
    expect(items[5].querySelector('ev-demo-badge')).not.toBeNull();
    expect(document.activeElement).toBe(items[5]);
    expect(root.textContent).toContain(t('reviews.vendor.showing', { shown: 7, total: 7 }));
    expect(button(root, 'reviews.vendor.showMore')).toBeUndefined();
  });

  it('keeps what is shown when the next page fails', async () => {
    let root = await render();
    expectPage(0).flush(ok(pageOf(0, FIRST)));
    root = await render();

    button(root, 'reviews.vendor.showMore')!.click();
    await render();
    expectPage(1).flush(fail('INTERNAL_ERROR', 'Something went wrong.'), { status: 500, statusText: 'Server Error' });
    root = await render();

    expect(text(root.querySelector('p[role="alert"]'))).toBe(t('reviews.vendor.moreError'));
    expect(root.querySelectorAll('li.review-item')).toHaveLength(5);
    expect(button(root, 'reviews.vendor.showMore')).toBeDefined();
  });

  it('stays out of the page while the reviews endpoint is not live', async () => {
    let root = await render();
    expectPage(0).flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    root = await render();

    expect(root.querySelector('#reviews')).toBeNull();
    expect(text(root)).toBe('');
  });

  it('says when the reviews could not be loaded, and tries again', async () => {
    let root = await render();
    expectPage(0).flush(fail('INTERNAL_ERROR', 'Something went wrong.'), { status: 500, statusText: 'Server Error' });
    root = await render();

    const alert = root.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain(t('reviews.vendor.loadError'));
    button(root, 'common.retry')!.click();
    await render();
    expectPage(0).flush(ok(pageOf(0, FIRST.slice(0, 2), 2)));
    root = await render();

    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(root.querySelectorAll('li.review-item')).toHaveLength(2);
    expect(button(root, 'reviews.vendor.showMore')).toBeUndefined();
  });

  it('says so when the server has no reviews to show', async () => {
    let root = await render();
    expectPage(0).flush(ok(pageOf(0, [], 0)));
    root = await render();
    expect(root.textContent).toContain(t('reviews.vendor.empty'));
    expect(root.querySelector('li.review-item')).toBeNull();
  });
});
