import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminReview } from '../../core/api/admin.models';
import { NoticeService } from '../../core/notice/notice.service';
import { AdminReviewsPage, reviewActions } from './admin-reviews.page';
import {
  buttonNamed,
  hasButton,
  pageOf,
  renderFixture,
  review,
  seedAdminSession,
  textOf,
  typeInto,
} from './admin-testing';

describe('reviewActions', () => {
  it('offers keep or hide for reported reviews, hide for published ones and publish for hidden ones', () => {
    expect(reviewActions('FLAGGED')).toEqual(['KEEP', 'HIDE']);
    expect(reviewActions('PUBLISHED')).toEqual(['HIDE']);
    expect(reviewActions('HIDDEN')).toEqual(['PUBLISH']);
  });
});

describe('AdminReviewsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminReviewsPage>;

  function create(params: { status?: string; page?: string; q?: string } = {}): void {
    fixture = TestBed.createComponent(AdminReviewsPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/reviews');
  }

  async function load(rows: AdminReview[], changes = {}): Promise<HTMLElement> {
    expectList().flush(ok(pageOf(rows, changes)));
    return renderFixture(fixture);
  }

  function row(root: HTMLElement, vendor: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => textOf(el).includes(vendor));
    if (!li) {
      throw new Error(`No row for ${vendor}`);
    }
    return li as HTMLElement;
  }

  function confirmButton(panel: HTMLElement, label: string): HTMLButtonElement {
    const buttons = Array.from(panel.querySelectorAll('button')).filter((b) => textOf(b) === label);
    return buttons[buttons.length - 1];
  }

  const flagged = (id: number, changes: Partial<AdminReview> = {}) =>
    review(id, { status: 'FLAGGED', reportCount: 2, lastReportReason: 'Looks fake', ...changes });

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminReviewsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('opens on reported reviews and shows each one in full', async () => {
    create();
    const req = expectList();
    expect(req.request.params.get('status')).toBe('FLAGGED');
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    req.flush(
      ok(
        pageOf([
          flagged(1, { vendorReply: 'Thank you for the kind words!' }),
          flagged(2, { verified: false, bookingRef: null, title: null, demo: true, lastReportReason: null }),
        ]),
      ),
    );
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('2 reviews');
    const first = row(root, 'Studio 1');
    expect(first.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('4 out of 5');
    expect(textOf(first)).toContain('Reported');
    expect(textOf(first)).toContain('Verified booking');
    expect(textOf(first)).toContain('Lovely photos');
    expect(textOf(first)).toContain('They arrived on time and the photos were ready in a week.');
    expect(textOf(first)).toContain('By Customer 1 · Studio 1 · EV-2026-00001 · 18 Dec 2026');
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/vendors/studio-1');
    expect(textOf(first)).toContain('Reports: 2');
    expect(textOf(first)).toContain('Latest reason: Looks fake');
    expect(textOf(first)).toContain("Vendor's reply Thank you for the kind words!");
    expect(textOf(first)).not.toContain('Demo data');

    const second = row(root, 'Studio 2');
    expect(textOf(second)).not.toContain('Verified booking');
    expect(textOf(second)).not.toContain('EV-2026');
    expect(textOf(second)).not.toContain('Latest reason');
    expect(textOf(second)).toContain('Demo data');

    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Reported');
  });

  it('shows all statuses on the All tab and ignores an unknown one', async () => {
    create({ status: 'ALL', page: '2' });
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.get('page')).toBe('1');
    req.flush(ok(pageOf([review(1)], { page: 1, totalPages: 2, totalItems: 21 })));
    const root = await renderFixture(fixture);
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('All reviews');
    expect(textOf(root)).toContain('Page 2 of 2');

    fixture.componentRef.setInput('status', 'NOPE');
    fixture.componentRef.setInput('page', undefined);
    fixture.detectChanges();
    const again = expectList();
    expect(again.request.params.get('status')).toBe('FLAGGED');
    again.flush(ok(pageOf([])));
  });

  it('says plainly when this server has no admin reviews API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([flagged(1)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Studio 1');
  });

  it('offers a retry when the list fails to load', async () => {
    create();
    expectList().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('shows an empty state for each tab', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No reported reviews. All clear!');

    fixture.componentRef.setInput('status', 'HIDDEN');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No hidden reviews');
  });

  it('sends the search from the address bar, and says when nothing matches', async () => {
    create({ q: '  jaipur ' });
    const req = expectList();
    expect(req.request.params.get('q')).toBe('jaipur');
    expect(req.request.params.get('status')).toBe('FLAGGED');
    req.flush(ok(pageOf([flagged(1)])));
    let root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Studio 1');
    expect((root.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('jaipur');
    expect(textOf(root)).toContain('Vendor, customer or review text');

    fixture.componentRef.setInput('q', 'zzz');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No reviews match your search');
  });

  it('offers the actions that fit each status', async () => {
    create({ status: 'ALL' });
    const root = await load([
      flagged(1),
      review(2, { status: 'PUBLISHED' }),
      review(3, { status: 'HIDDEN' }),
    ]);

    const reported = row(root, 'Studio 1');
    expect(hasButton(reported, 'Keep published')).toBe(true);
    expect(hasButton(reported, 'Hide')).toBe(true);
    const published = row(root, 'Studio 2');
    expect(hasButton(published, 'Hide')).toBe(true);
    expect(hasButton(published, 'Publish')).toBe(false);
    const hidden = row(root, 'Studio 3');
    expect(hasButton(hidden, 'Publish')).toBe(true);
    expect(hasButton(hidden, 'Hide')).toBe(false);
    expect(textOf(hidden)).toContain('Hidden');
  });

  it('keeps a reported review up after confirming, then reloads', async () => {
    create();
    let root = await load([flagged(1)]);
    const notices = TestBed.inject(NoticeService);

    buttonNamed(row(root, 'Studio 1'), 'Keep published').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'Studio 1');
    expect(textOf(panel)).toContain("Keep this review on Studio 1's profile? Its reports will be cleared.");
    expect(panel.querySelector('textarea')).toBeNull();

    confirmButton(panel, 'Keep published').click();
    const patch = http.expectOne('/api/admin/reviews/1/status');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ status: 'PUBLISHED', note: null });
    patch.flush(ok(review(1, { status: 'PUBLISHED' })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.reviews.done.KEEP');
    expectList().flush(ok(pageOf([])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('No reported reviews');
  });

  it('publishes a hidden review again without a note', async () => {
    create({ status: 'HIDDEN' });
    let root = await load([review(3, { status: 'HIDDEN' })]);

    buttonNamed(row(root, 'Studio 3'), 'Publish').click();
    root = await renderFixture(fixture);
    confirmButton(row(root, 'Studio 3'), 'Publish').click();
    const patch = http.expectOne('/api/admin/reviews/3/status');
    expect(patch.request.body).toEqual({ status: 'PUBLISHED', note: null });
    patch.flush(ok(review(3)));
    fixture.detectChanges();
    expect(TestBed.inject(NoticeService).current()?.key).toBe('admin.reviews.done.PUBLISH');
    expectList().flush(ok(pageOf([])));
  });

  it('needs a note to hide a review, and sends it', async () => {
    create();
    let root = await load([flagged(1)]);

    buttonNamed(row(root, 'Studio 1'), 'Hide').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'Studio 1');
    expect(textOf(panel)).toContain("Hide this review from Studio 1's profile?");
    expect(textOf(panel)).toContain('Why are you hiding it?');
    const form = panel.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'Studio 1'))).toContain('Write a reason of 3 to 500 characters.');

    typeInto(row(root, 'Studio 1').querySelector('textarea')!, '  Abusive language  ');
    form.dispatchEvent(new Event('submit'));
    const patch = http.expectOne('/api/admin/reviews/1/status');
    expect(patch.request.body).toEqual({ status: 'HIDDEN', note: 'Abusive language' });
    patch.flush(ok(review(1, { status: 'HIDDEN' })));
    fixture.detectChanges();
    expect(TestBed.inject(NoticeService).current()?.key).toBe('admin.reviews.done.HIDE');
    expectList().flush(ok(pageOf([])));
  });

  it('explains when another admin got there first and offers a refresh', async () => {
    create();
    let root = await load([flagged(1)]);

    buttonNamed(row(root, 'Studio 1'), 'Keep published').click();
    root = await renderFixture(fixture);
    confirmButton(row(root, 'Studio 1'), 'Keep published').click();
    http
      .expectOne('/api/admin/reviews/1/status')
      .flush(fail('INVALID_REVIEW_STATUS', 'Already moderated.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const alert = row(root, 'Studio 1').querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain('That review has already changed.');
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('cancels without sending anything', async () => {
    create();
    let root = await load([flagged(1)]);

    buttonNamed(row(root, 'Studio 1'), 'Hide').click();
    root = await renderFixture(fixture);
    buttonNamed(row(root, 'Studio 1'), 'Go back').click();
    root = await renderFixture(fixture);
    expect(row(root, 'Studio 1').querySelector('form')).toBeNull();
  });
});
