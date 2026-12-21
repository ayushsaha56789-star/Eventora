import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testPage, testReview, testReviewPage } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { Review, ReviewPage } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { StudioReviewsPage } from './studio-reviews.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

const REPLY = {
  body: 'Thank you, it was a joy to play for your family!',
  createdAt: '2026-12-02T06:30:00Z',
  updatedAt: '2026-12-02T06:30:00Z',
};

/** Review 1 has no reply yet; review 2 already has one. */
function reviews(): Review[] {
  return [testReview(1), testReview(2, { rating: 4, customerName: 'Rohan M.', reply: REPLY })];
}

function pageOf(page: number, totalPages: number, items: Review[] = reviews()): ReviewPage {
  const base = testReviewPage(items);
  return { ...base, reviews: testPage(items, { page, size: 10, totalItems: totalPages * 10, totalPages }) };
}

describe('StudioReviewsPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectReviews(page: number): TestRequest {
    const req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/vendors/me/reviews');
    expect(req.request.params.get('page')).toBe(String(page));
    expect(req.request.params.get('size')).toBe('10');
    return req;
  }

  async function open(url = '/vendor/reviews', data: ReviewPage = pageOf(0, 1), page = 0): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    expectReviews(page).flush(ok(data));
    return render();
  }

  function button(root: ParentNode, label: string): HTMLButtonElement | undefined {
    return Array.from(root.querySelectorAll('button')).find((b) => text(b) === label);
  }

  function cards(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>('ev-review-card'));
  }

  function type(field: HTMLTextAreaElement, value: string): void {
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  function submit(root: ParentNode): void {
    (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
  }

  function expectReply(id: number): TestRequest {
    return http.expectOne({ method: 'PUT', url: `/api/reviews/${id}/reply` });
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'vendor/reviews', component: StudioReviewsPage },
            { path: 'vendor/bookings', component: Landing },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows a skeleton, then the reviews, the summary and the tips', async () => {
    harness = await RouterTestingHarness.create('/vendor/reviews');
    const loading = harness.routeNativeElement as HTMLElement;
    expect(loading.querySelector(`[role="status"][aria-label="${t('reviews.studio.loading')}"]`)).not.toBeNull();
    expectReviews(0).flush(ok(pageOf(0, 1)));
    const root = await render();

    expect(text(root.querySelector('h1'))).toBe(t('titles.studioReviews'));
    expect(root.querySelector('[role="status"]')).toBeNull();
    expect(cards(root)).toHaveLength(2);
    expect(text(root.querySelector('#ev-review-summary'))).toBe(t('reviews.studio.summaryTitle'));
    expect(root.querySelector('ev-review-summary')!.textContent).toContain('4.5');
    expect(root.textContent).toContain(t('reviews.studio.tips.thank.title'));
    expect(root.textContent).toContain(t('reviews.studio.tips.private.body'));
    expect(root.querySelector('nav')).toBeNull();
    expect(root.querySelector('ev-demo-badge')).toBeNull();

    // Review 1 waits for a reply; review 2 shows "Your reply" and can be edited.
    const [first, second] = cards(root);
    expect(button(first, t('reviews.reply.write'))!.getAttribute('aria-label')).toBe(
      t('reviews.reply.writeFor', { name: 'Asha V.' }),
    );
    expect(second.textContent).toContain(t('reviews.card.yourReply'));
    expect(second.textContent).toContain(REPLY.body);
    expect(button(second, t('reviews.reply.edit'))!.getAttribute('aria-label')).toBe(
      t('reviews.reply.editFor', { name: 'Rohan M.' }),
    );
  });

  it('reads the page from the address and pages through the reviews', async () => {
    let root = await open('/vendor/reviews?page=2', pageOf(1, 3), 1);

    const nav = root.querySelector(`nav[aria-label="${t('reviews.studio.pages')}"]`)!;
    expect(nav.textContent).toContain(t('reviews.studio.pageOf', { page: 2, total: 3 }));
    const [previous, next] = Array.from(nav.querySelectorAll('a'));
    expect(text(previous)).toBe(t('common.previous'));
    expect(previous.getAttribute('href')).toBe('/vendor/reviews');
    expect(text(next)).toBe(t('common.next'));
    expect(next.getAttribute('href')).toBe('/vendor/reviews?page=3');

    next.click();
    root = await render();
    const req = expectReviews(2);
    // The old page stays, dimmed, until the next one arrives.
    expect(root.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(cards(root)).toHaveLength(2);

    req.flush(ok(pageOf(2, 3, [testReview(21, { demo: true })])));
    root = await render();
    expect(root.querySelector('[aria-busy="true"]')).toBeNull();
    expect(cards(root)).toHaveLength(1);
    expect(root.textContent).toContain(t('reviews.studio.pageOf', { page: 3, total: 3 }));
    expect(button(root, t('common.next'))).toBeUndefined();
    expect(Array.from(root.querySelectorAll('nav a')).map((a) => text(a))).toEqual([t('common.previous')]);
    expect(root.querySelector('nav a')!.getAttribute('href')).toBe('/vendor/reviews?page=2');
    expect(root.querySelector('ev-demo-badge')).not.toBeNull();
  });

  it.each(['abc', '0', '-1'])('starts at the first page for ?page=%s', async (page) => {
    const root = await open(`/vendor/reviews?page=${page}`);
    expect(cards(root)).toHaveLength(2);
  });

  it('says what is coming while the reviews endpoint is not live', async () => {
    harness = await RouterTestingHarness.create('/vendor/reviews');
    expectReviews(0).flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    const root = await render();

    const pending = root.querySelector('ev-pending-feature')!;
    expect(pending.textContent).toContain(t('reviews.studio.pendingTitle'));
    expect(pending.textContent).toContain(t('pending.body'));
    expect(pending.querySelector('a')!.getAttribute('href')).toBe('/vendor/bookings?status=COMPLETED');
    expect(root.textContent).toContain(t('reviews.studio.tips.specific.title'));
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(cards(root)).toHaveLength(0);
  });

  it('offers a retry when the reviews could not be loaded', async () => {
    harness = await RouterTestingHarness.create('/vendor/reviews');
    expectReviews(0).flush(fail('INTERNAL_ERROR', 'Something went wrong.'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    expect(root.querySelector('ev-error-state')).not.toBeNull();
    button(root, t('common.retry'))!.click();
    await render();
    expectReviews(0).flush(ok(pageOf(0, 1)));
    root = await render();
    expect(root.querySelector('ev-error-state')).toBeNull();
    expect(cards(root)).toHaveLength(2);
  });

  it('explains how reviews arrive when there are none yet', async () => {
    const root = await open('/vendor/reviews', pageOf(0, 0, []));
    const empty = root.querySelector('ev-empty-state')!;
    expect(empty.textContent).toContain(t('reviews.studio.emptyTitle'));
    expect(empty.textContent).toContain(t('reviews.studio.emptyBody'));
    expect(empty.querySelector('a')!.getAttribute('href')).toBe('/vendor/bookings?status=COMPLETED');
  });

  it('links back to the first page from an empty later page', async () => {
    const root = await open('/vendor/reviews?page=4', pageOf(3, 2, []), 3);
    const empty = root.querySelector('ev-empty-state')!;
    expect(empty.textContent).toContain(t('reviews.studio.pageEmptyTitle'));
    const link = empty.querySelector('a')!;
    expect(text(link)).toBe(t('reviews.studio.firstPage'));
    expect(link.getAttribute('href')).toBe('/vendor/reviews');
  });

  it('posts a first reply, then shows it on the card', async () => {
    let root = await open();
    button(cards(root)[0], t('reviews.reply.write'))!.click();
    root = await render();

    const field = root.querySelector('#ev-reply-1') as HTMLTextAreaElement;
    expect(field).not.toBeNull();
    expect(text(root.querySelector('label[for="ev-reply-1"]'))).toBe(t('reviews.reply.label', { name: 'Asha V.' }));
    expect(field.getAttribute('maxlength')).toBe('1000');
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-describedby')).toBe('ev-reply-1-hint ev-reply-1-count');

    // An empty reply is not sent.
    submit(cards(root)[0]);
    root = await render();
    expect(text(root.querySelector('#ev-reply-1-error'))).toBe(t('reviews.reply.required'));
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toBe('ev-reply-1-error ev-reply-1-count');
    expect(document.activeElement).toBe(field);
    http.expectNone('/api/reviews/1/reply');

    type(field, '  Thank you, Asha!  ');
    root = await render();
    expect(text(root.querySelector('#ev-reply-1-count'))).toBe('20/1000');
    submit(cards(root)[0]);
    root = await render();
    const req = expectReply(1);
    expect(req.request.body).toEqual({ body: 'Thank you, Asha!' });
    expect(text(root.querySelector('#ev-reply-1')?.closest('form')?.querySelector('button[type="submit"]'))).toBe(
      t('reviews.reply.saving'),
    );
    expect(TestBed.inject(NoticeService).current()).toBeNull();

    const saved = testReview(1, {
      reply: { body: 'Thank you, Asha!', createdAt: '2026-12-21T06:30:00Z', updatedAt: '2026-12-21T06:30:00Z' },
    });
    req.flush(ok(saved));
    root = await render();

    expect(TestBed.inject(NoticeService).current()).toMatchObject({
      tone: 'success',
      key: 'reviews.reply.postedNotice',
      params: { name: 'Asha V.' },
    });
    const card = cards(root)[0];
    expect(root.querySelector('#ev-reply-1')).toBeNull();
    expect(card.textContent).toContain(t('reviews.card.yourReply'));
    expect(card.textContent).toContain('Thank you, Asha!');
    expect(card.textContent).toContain(t('reviews.card.replyPosted', { date: '21 Dec 2026' }));
    const edit = button(card, t('reviews.reply.edit'))!;
    expect(document.activeElement).toBe(edit);
  });

  it('edits an existing reply, and cancel changes nothing', async () => {
    let root = await open();
    button(cards(root)[1], t('reviews.reply.edit'))!.click();
    root = await render();

    let field = root.querySelector('#ev-reply-2') as HTMLTextAreaElement;
    expect(field.value).toBe(REPLY.body);
    expect(text(cards(root)[1].querySelector('button[type="submit"]'))).toBe(t('reviews.reply.update'));

    type(field, 'Something else');
    button(cards(root)[1], t('common.cancel'))!.click();
    root = await render();
    expect(root.querySelector('#ev-reply-2')).toBeNull();
    expect(document.activeElement).toBe(button(cards(root)[1], t('reviews.reply.edit')));
    http.expectNone('/api/reviews/2/reply');

    // Opening again starts from the saved reply, not the cancelled text.
    button(cards(root)[1], t('reviews.reply.edit'))!.click();
    root = await render();
    field = root.querySelector('#ev-reply-2') as HTMLTextAreaElement;
    expect(field.value).toBe(REPLY.body);

    type(field, 'Thanks again, Rohan. See you at the wedding!');
    submit(cards(root)[1]);
    await render();
    const updated = testReview(2, {
      rating: 4,
      customerName: 'Rohan M.',
      reply: { ...REPLY, body: 'Thanks again, Rohan. See you at the wedding!', updatedAt: '2026-12-21T06:30:00Z' },
    });
    expectReply(2).flush(ok(updated));
    root = await render();

    expect(TestBed.inject(NoticeService).current()).toMatchObject({
      key: 'reviews.reply.updatedNotice',
      params: { name: 'Rohan M.' },
    });
    expect(cards(root)[1].textContent).toContain('Thanks again, Rohan. See you at the wedding!');
    expect(cards(root)[1].textContent).toContain(t('reviews.card.replyEdited', { date: '21 Dec 2026' }));
  });

  it('keeps the reply open and says so plainly while replies cannot be saved yet', async () => {
    let root = await open();
    button(cards(root)[0], t('reviews.reply.write'))!.click();
    root = await render();
    type(root.querySelector('#ev-reply-1') as HTMLTextAreaElement, 'Thank you, Asha!');
    submit(cards(root)[0]);
    await render();
    expectReply(1).flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    root = await render();

    const alert = cards(root)[0].querySelector('.reply-alert') as HTMLElement;
    expect(alert.querySelector('ev-form-alert')!.textContent).toContain(t('pending.body'));
    expect(document.activeElement).toBe(alert);
    expect((root.querySelector('#ev-reply-1') as HTMLTextAreaElement).value).toBe('Thank you, Asha!');
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(cards(root)[0].textContent).not.toContain(t('reviews.card.yourReply'));
  });

  it('shows the server error and puts focus on it', async () => {
    let root = await open();
    button(cards(root)[0], t('reviews.reply.write'))!.click();
    root = await render();
    type(root.querySelector('#ev-reply-1') as HTMLTextAreaElement, 'Thank you, Asha!');
    submit(cards(root)[0]);
    await render();
    expectReply(1).flush(fail('INTERNAL_ERROR', 'Something went wrong.'), { status: 500, statusText: 'Server Error' });
    root = await render();

    const alert = cards(root)[0].querySelector('.reply-alert') as HTMLElement;
    expect(alert.querySelector('ev-action-error')).not.toBeNull();
    expect(document.activeElement).toBe(alert);
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });
});
