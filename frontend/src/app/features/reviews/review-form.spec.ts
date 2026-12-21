import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { testBooking, testReview } from '../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Review } from '../../core/api/studio.models';
import { NoticeService } from '../../core/notice/notice.service';
import { ReviewForm, trimmedMinLength } from './review-form';

const STORY = 'The DJ read the room perfectly and the dance floor never emptied.';

@Component({
  imports: [ReviewForm],
  template: `<ev-review-form [booking]="booking" (reviewed)="reviewed.push($event)" (refresh)="refreshed = refreshed + 1" />`,
})
class Host {
  booking = testBooking(41, { status: 'COMPLETED', actions: ['REVIEW', 'MESSAGE'] });
  reviewed: Review[] = [];
  refreshed = 0;
}

describe('ReviewForm', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Host>;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function stars(root: HTMLElement): HTMLInputElement[] {
    return Array.from(root.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  }

  function pick(root: HTMLElement, n: number): void {
    const radio = stars(root)[n - 1];
    radio.checked = true;
    radio.dispatchEvent(new Event('change'));
  }

  function type(root: HTMLElement, selector: string, value: string): void {
    const el = root.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
  }

  function submit(root: HTMLElement): void {
    (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
  }

  function expectCreate(): TestRequest {
    return http.expectOne({ method: 'POST', url: '/api/reviews' });
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Host);
    await render();
  });

  afterEach(() => http.verify());

  it('counts the story without the spaces around it', () => {
    const check = trimmedMinLength(20);
    const control = { value: '   short story   ' } as never;
    expect(check(control)).toEqual({ tooShort: { min: 20, length: 11 } });
    expect(check({ value: '' } as never)).toBeNull();
    expect(check({ value: STORY } as never)).toBeNull();
  });

  it('asks for a rating and a story, labelled and keyboard-ready', async () => {
    const root = fixture.nativeElement as HTMLElement;

    expect(text(root.querySelector('h2'))).toBe(t('reviews.form.title', { vendor: 'Beat Bazaar DJs' }));
    const group = root.querySelector('[role="radiogroup"]') as HTMLElement;
    expect(group.getAttribute('aria-labelledby')).toBe('ev-review-rating-label');
    expect(text(root.querySelector('#ev-review-rating-label'))).toBe(t('reviews.form.rating'));
    expect(stars(root)).toHaveLength(5);
    expect(stars(root).map((s) => s.name)).toEqual(Array(5).fill('ev-review-rating'));
    expect(text(stars(root)[4].closest('label'))).toBe(
      t('reviews.stars.option', { n: 5, word: t('reviews.stars.word.5') }),
    );
    expect(root.querySelector('label[for="ev-review-headline"]')).not.toBeNull();
    expect(root.querySelector('label[for="ev-review-body"]')).not.toBeNull();
    expect(root.textContent).toContain(t('reviews.form.publicNote'));
    expect(text(root.querySelector('#ev-review-body-count'))).toBe('0/2000');
  });

  it('does not send an empty form, and focuses the stars first', async () => {
    let root = fixture.nativeElement as HTMLElement;
    submit(root);
    root = await render();

    expect(root.textContent).toContain(t('reviews.form.ratingRequired'));
    expect(root.textContent).toContain(t('reviews.form.bodyRequired'));
    expect(root.querySelector('[role="radiogroup"]')!.getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelector('[role="radiogroup"]')!.getAttribute('aria-describedby')).toBe('ev-review-rating-error');
    expect(root.querySelector('#ev-review-body')!.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(stars(root)[0]);
    http.expectNone('/api/reviews');
  });

  it('wants at least 20 characters of story', async () => {
    let root = fixture.nativeElement as HTMLElement;
    pick(root, 4);
    type(root, '#ev-review-body', '  Great DJ  ');
    root = await render();
    expect(text(root.querySelector('#ev-review-body-count'))).toBe('12/2000');
    expect(root.querySelector('#ev-review-body-count')!.className).toContain('text-warning');

    submit(root);
    root = await render();
    expect(text(root.querySelector('#ev-review-body-error'))).toBe(t('reviews.form.bodyTooShort', { min: 20 }));
    expect(root.querySelector('#ev-review-body')!.getAttribute('aria-describedby')).toBe(
      'ev-review-body-error ev-review-body-count',
    );
    expect(document.activeElement).toBe(root.querySelector('#ev-review-body'));
    http.expectNone('/api/reviews');
  });

  it('sends the review and thanks the customer once the server saved it', async () => {
    let root = fixture.nativeElement as HTMLElement;
    pick(root, 5);
    type(root, '#ev-review-headline', '  Full dance floor  ');
    type(root, '#ev-review-body', `  ${STORY}  `);
    root = await render();
    expect(text(root.querySelector('[role="radiogroup"]'))).toContain(t('reviews.stars.word.5'));

    submit(root);
    root = await render();
    const req = expectCreate();
    expect(req.request.body).toEqual({ bookingId: 41, rating: 5, title: 'Full dance floor', body: STORY });
    expect(text(root.querySelector('button[type="submit"]'))).toBe(t('reviews.form.sending'));
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(fixture.componentInstance.reviewed).toHaveLength(0);

    const saved = testReview(9, { body: STORY, title: 'Full dance floor' });
    req.flush(ok(saved));
    await render();
    expect(TestBed.inject(NoticeService).current()).toMatchObject({
      tone: 'success',
      key: 'reviews.form.thanksNotice',
      params: { vendor: 'Beat Bazaar DJs' },
    });
    expect(fixture.componentInstance.reviewed).toEqual([saved]);
  });

  it('sends no title when the headline is blank', async () => {
    let root = fixture.nativeElement as HTMLElement;
    pick(root, 3);
    type(root, '#ev-review-headline', '   ');
    type(root, '#ev-review-body', STORY);
    submit(root);
    root = await render();
    const req = expectCreate();
    expect(req.request.body).toEqual({ bookingId: 41, rating: 3, title: null, body: STORY });
    req.flush(ok(testReview(9)));
    await render();
  });

  it("puts the server's field errors on the fields", async () => {
    let root = fixture.nativeElement as HTMLElement;
    pick(root, 5);
    type(root, '#ev-review-body', STORY);
    submit(root);
    await render();
    expectCreate().flush(fail('VALIDATION_FAILED', 'Check the highlighted fields.', { body: 'Please keep it about the booking.' }), {
      status: 400,
      statusText: 'Bad Request',
    });
    root = await render();

    expect(text(root.querySelector('#ev-review-body-error'))).toContain('Please keep it about the booking.');
    expect(document.activeElement).toBe(root.querySelector('#ev-review-body'));
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(fixture.componentInstance.reviewed).toHaveLength(0);
  });

  it('offers a refresh when the booking was already reviewed', async () => {
    let root = fixture.nativeElement as HTMLElement;
    pick(root, 5);
    type(root, '#ev-review-body', STORY);
    submit(root);
    await render();
    expectCreate().flush(fail('ALREADY_REVIEWED', 'This booking already has a review.'), {
      status: 409,
      statusText: 'Conflict',
    });
    root = await render();

    const alert = root.querySelector('[role="alert"]') as HTMLElement;
    expect(text(alert)).toContain(t('errors.ALREADY_REVIEWED'));
    expect(text(alert)).not.toContain('This booking already has a review.');
    expect(document.activeElement).toBe(alert.closest('[tabindex="-1"]'));
    const refresh = Array.from(root.querySelectorAll('button')).find((b) => text(b) === t('common.refresh'));
    expect(refresh).toBeDefined();
    refresh!.click();
    expect(fixture.componentInstance.refreshed).toBe(1);
    expect(fixture.componentInstance.reviewed).toHaveLength(0);
  });

  it('says plainly that saving waits for the next server update', async () => {
    let root = fixture.nativeElement as HTMLElement;
    pick(root, 4);
    type(root, '#ev-review-body', STORY);
    submit(root);
    await render();
    expectCreate().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    root = await render();

    expect(root.querySelector('ev-form-alert')?.textContent).toContain(t('pending.body'));
    expect(root.querySelector('ev-action-error')).toBeNull();
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(fixture.componentInstance.reviewed).toHaveLength(0);
    // The form keeps what was typed.
    expect((root.querySelector('#ev-review-body') as HTMLTextAreaElement).value).toBe(STORY);
  });
});
