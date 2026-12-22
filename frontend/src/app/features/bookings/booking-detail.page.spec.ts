import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateService } from '@ngx-translate/core';
import { testCategory } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Booking, BookingAction, BookingDetail, BookingStatus, Party } from '../../core/api/api.models';
import { formatMoney } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import { BookingDetailPage } from './booking-detail.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

const NOW = new Date('2026-12-21T06:30:00Z');

function testBooking(changes: Partial<Booking> = {}): Booking {
  return {
    id: 41,
    bookingRef: 'EVB-2027-0041',
    status: 'REQUESTED',
    paymentStatus: 'NOT_REQUIRED',
    event: {
      id: 1,
      title: "Asha's Sangeet",
      eventType: 'sangeet',
      eventTypeName: 'Sangeet',
      customCategoryName: null,
      eventDate: '2027-01-09',
      city: 'Delhi',
      guestCount: 120,
    },
    vendor: {
      slug: 'beat-bazaar',
      businessName: 'Beat Bazaar DJs',
      city: 'Delhi',
      coverImageUrl: null,
      primaryCategory: testCategory('djs'),
      demo: false,
    },
    customer: { name: 'Asha Verma' },
    servicePackage: { id: 12, name: 'Sangeet Starter', price: 25_000, priceUnit: 'FIXED' },
    startAt: '2027-01-09T12:30:00Z',
    endAt: '2027-01-09T17:30:00Z',
    allDay: false,
    date: '2027-01-09',
    startTime: '18:00:00',
    endTime: '23:00:00',
    guestCount: 150,
    estimatedAmount: 25_000,
    agreedAmount: null,
    advanceAmount: null,
    amountPaid: 0,
    amountRefunded: 0,
    balanceDue: null,
    customerNote: null,
    rejectionReason: null,
    cancelledBy: null,
    cancelReason: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
    unreadMessages: 0,
    actions: ['CANCEL', 'MESSAGE'],
    demo: false,
    createdAt: '2026-12-20T06:30:00Z',
    updatedAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

function testDetail(changes: Partial<Booking> = {}): BookingDetail {
  return { booking: testBooking(changes), quotations: [], history: [], payments: [] };
}

describe('BookingDetailPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;
  const nextText = (viewer: Party, status: BookingStatus) =>
    t(`bookings.detail.next.${viewer}.${status}`, { vendor: 'Beat Bazaar DJs', customer: 'Asha Verma' });

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  /** The messages panel loads its own thread; an empty one is enough here. */
  function flushMessages(id = 41): void {
    for (const req of http.match(`/api/bookings/${id}/messages`)) {
      if (!req.cancelled) {
        req.flush(ok([]));
      }
    }
  }

  async function open(url: string, detail: BookingDetail): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    http.expectOne({ method: 'GET', url: `/api/bookings/${detail.booking.id}` }).flush(ok(detail));
    await render();
    flushMessages(detail.booking.id);
    return render();
  }

  const asCustomer = (detail: BookingDetail) => open(`/app/bookings/${detail.booking.id}`, detail);
  const asVendor = (detail: BookingDetail) => open(`/vendor/bookings/${detail.booking.id}`, detail);

  function nextSection(root: HTMLElement): HTMLElement {
    return root.querySelector('section[aria-labelledby="ev-next-title"]') as HTMLElement;
  }

  /** The labels of the buttons in the "what happens next" section. */
  function actionLabels(root: HTMLElement): string[] {
    return Array.from(nextSection(root).querySelectorAll('button')).map((b) => b.textContent!.trim());
  }

  function actionButton(root: HTMLElement, label: string): HTMLButtonElement {
    const button = Array.from(nextSection(root).querySelectorAll('button')).find((b) => b.textContent!.trim() === label);
    expect(button, `button "${label}"`).toBeDefined();
    return button!;
  }

  /** The money summary as [label, amount] pairs. */
  function moneyRows(root: HTMLElement): [string, string][] {
    const section = root.querySelector('section[aria-labelledby="ev-booking-money-title"]') as HTMLElement;
    return Array.from(section.querySelectorAll('dl > div')).map((row) => [
      row.querySelector('dt')!.textContent!.trim(),
      row.querySelector('dd')!.textContent!.trim(),
    ]);
  }

  function type(root: HTMLElement, selector: string, value: string): void {
    const el = root.querySelector(selector) as HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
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
            { path: 'app/bookings', component: Landing },
            { path: 'vendor/bookings', component: Landing },
            { path: 'app/events/:id', component: Landing },
            { path: 'vendors/:slug', component: Landing },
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

  describe('loading', () => {
    it('shows the customer the vendor, the next step and the money so far', async () => {
      harness = await RouterTestingHarness.create('/app/bookings/41');
      expect((harness.routeNativeElement as HTMLElement).querySelector('[role="status"]')).not.toBeNull();
      http.expectOne({ method: 'GET', url: '/api/bookings/41' }).flush(ok(testDetail()));
      await render();
      http.expectOne({ method: 'GET', url: '/api/bookings/41/messages' }).flush(ok([]));
      const root = await render();

      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Beat Bazaar DJs');
      expect(root.textContent).toContain("Asha's Sangeet · EVB-2027-0041");
      expect(document.title).toContain('EVB-2027-0041');
      expect(nextSection(root).textContent).toContain(nextText('CUSTOMER', 'REQUESTED'));
      expect(root.querySelector('a[href="/vendors/beat-bazaar"]')).not.toBeNull();
      expect(root.querySelector('a[href="/app/events/1"]')).not.toBeNull();

      expect(moneyRows(root)).toEqual([
        [t('bookings.fields.estimate'), formatMoney(25_000)],
        [t('bookings.fields.agreed'), t('bookings.detail.notAgreed')],
        [t('bookings.fields.paid'), formatMoney(0)],
      ]);
    });

    it('shows the vendor the customer, and every amount once one is agreed', async () => {
      const root = await asVendor(
        testDetail({
          status: 'CONFIRMED',
          paymentStatus: 'PARTIALLY_PAID',
          estimatedAmount: null,
          agreedAmount: 60_000,
          advanceAmount: 15_000,
          amountPaid: 20_000,
          amountRefunded: 5_000,
          balanceDue: 45_000,
          actions: ['COMPLETE', 'CANCEL', 'RECORD_PAYMENT', 'MESSAGE'],
        }),
      );

      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Asha Verma');
      expect(nextSection(root).textContent).toContain(nextText('VENDOR', 'CONFIRMED'));
      // The vendor does not get links to the customer's event.
      expect(root.querySelector('a[href="/app/events/1"]')).toBeNull();
      expect(moneyRows(root)).toEqual([
        [t('bookings.fields.agreed'), formatMoney(60_000)],
        [t('bookings.fields.advance'), formatMoney(15_000)],
        [t('bookings.fields.paid'), formatMoney(20_000)],
        [t('bookings.fields.refunded'), formatMoney(5_000)],
        [t('bookings.fields.balanceDue'), formatMoney(45_000)],
      ]);
    });

    it.each(['abc', '0', '-3', '1.5'])('says the booking was not found for the id "%s" without asking the API', async (id) => {
      harness = await RouterTestingHarness.create(`/app/bookings/${id}`);
      const root = await render();

      expect(root.textContent).toContain(t('bookings.detail.notFoundTitle'));
      expect(root.textContent).toContain(t('bookings.detail.notFoundBody'));
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(Array.from(root.querySelectorAll('a')).some((a) => a.getAttribute('href') === '/app/bookings')).toBe(true);
    });

    it('says the booking was not found when the API has no such booking', async () => {
      harness = await RouterTestingHarness.create('/vendor/bookings/99');
      http
        .expectOne('/api/bookings/99')
        .flush(fail('NOT_FOUND', 'Booking not found.'), { status: 404, statusText: 'Not Found' });
      const root = await render();

      expect(root.textContent).toContain(t('bookings.detail.notFoundTitle'));
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(Array.from(root.querySelectorAll('a')).some((a) => a.getAttribute('href') === '/vendor/bookings')).toBe(true);
    });

    it('offers a retry when the booking cannot be loaded', async () => {
      harness = await RouterTestingHarness.create('/app/bookings/41');
      http.expectOne('/api/bookings/41').flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
      let root = await render();

      const alert = root.querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain("We couldn't load this");
      (Array.from(alert.querySelectorAll('button')).at(-1) as HTMLButtonElement).click();
      await render();

      http.expectOne('/api/bookings/41').flush(ok(testDetail()));
      await render();
      flushMessages();
      root = await render();
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Beat Bazaar DJs');
    });
  });

  describe('report a problem', () => {
    it('sends the customer to their complaints page with this booking chosen', async () => {
      const root = await asCustomer(testDetail());
      const link = root.querySelector('a[href="/app/complaints?booking=41"]');
      expect(link?.textContent?.trim()).toBe(t('complaints.reportLink'));
    });

    it('sends the vendor to the vendor complaints page', async () => {
      const root = await asVendor(testDetail());
      expect(root.querySelector('a[href="/vendor/complaints?booking=41"]')).not.toBeNull();
      expect(root.querySelector('a[href^="/app/complaints"]')).toBeNull();
    });
  });

  describe('where it stands', () => {
    it('gives the reason a request was turned down', async () => {
      const root = await asCustomer(
        testDetail({ status: 'REJECTED', rejectionReason: 'Fully booked that week.', actions: [] }),
      );

      const next = nextSection(root);
      expect(next.textContent).toContain(nextText('CUSTOMER', 'REJECTED'));
      expect(next.textContent).toContain(t('bookings.detail.reason'));
      expect(next.textContent).toContain('Fully booked that week.');
      expect(actionLabels(root)).toEqual([]);
    });

    it.each<[Party, Party | null, string]>([
      ['CUSTOMER', 'CUSTOMER', 'you'],
      ['VENDOR', 'CUSTOMER', 'CUSTOMER'],
      ['CUSTOMER', 'VENDOR', 'VENDOR'],
      ['VENDOR', null, 'unknown'],
    ])('tells the %s who cancelled (%s)', async (viewer, cancelledBy, who) => {
      const detail = testDetail({
        status: 'CANCELLED',
        cancelledBy,
        cancelReason: 'Wedding postponed.',
        cancelledAt: '2026-12-20T08:00:00Z',
        actions: [],
      });
      const root = viewer === 'VENDOR' ? await asVendor(detail) : await asCustomer(detail);

      const next = nextSection(root);
      expect(next.textContent).toContain(nextText(viewer, 'CANCELLED'));
      expect(next.textContent).toContain(t(`bookings.detail.cancelledBy.${who}`));
      expect(next.textContent).toContain('“Wedding postponed.”');
    });
  });

  describe('actions', () => {
    it('shows only the actions the API allows', async () => {
      const root = await asVendor(testDetail({ actions: ['ACCEPT', 'REJECT', 'SEND_QUOTATION', 'MESSAGE'] }));

      expect(actionLabels(root)).toEqual([
        t('bookings.actions.accept', { amount: formatMoney(25_000) }),
        t('bookings.actions.reject'),
      ]);
      expect(nextSection(root).textContent).toContain(t('bookings.actions.acceptHint'));
    });

    it('shows the confirm button and its hint to the customer', async () => {
      const root = await asCustomer(testDetail({ status: 'ACCEPTED', agreedAmount: 25_000, actions: ['CONFIRM', 'CANCEL', 'MESSAGE'] }));

      expect(actionLabels(root)).toEqual([t('bookings.actions.confirm'), t('bookings.actions.cancel')]);
      expect(nextSection(root).textContent).toContain(t('bookings.actions.confirmHint'));
    });

    it('shows no action buttons when there is nothing to do', async () => {
      const root = await asCustomer(testDetail({ status: 'COMPLETED', actions: ['MESSAGE'] }));

      expect(nextSection(root).textContent).toContain(nextText('CUSTOMER', 'COMPLETED'));
      expect(actionLabels(root)).toEqual([]);
    });

    it('accepts a request, shows the updated booking and a notice', async () => {
      let root = await asVendor(testDetail({ actions: ['ACCEPT', 'REJECT', 'MESSAGE'] }));

      actionButton(root, t('bookings.actions.accept', { amount: formatMoney(25_000) })).click();
      root = await render();
      expect(Array.from(nextSection(root).querySelectorAll('button')).every((b) => b.disabled)).toBe(true);

      const req = http.expectOne({ method: 'POST', url: '/api/bookings/41/accept' });
      expect(req.request.body).toBeNull();
      req.flush(
        ok(
          testDetail({
            status: 'ACCEPTED',
            agreedAmount: 25_000,
            balanceDue: 25_000,
            paymentStatus: 'PENDING',
            actions: ['CANCEL', 'RECORD_PAYMENT', 'MESSAGE'],
          }),
        ),
      );
      root = await render();

      expect(nextSection(root).textContent).toContain(nextText('VENDOR', 'ACCEPTED'));
      expect(actionLabels(root)).toEqual([t('bookings.actions.cancel')]);
      expect(moneyRows(root)).toContainEqual([t('bookings.fields.agreed'), formatMoney(25_000)]);
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'bookings.actions.acceptedNotice',
        params: { ref: 'EVB-2027-0041', amount: formatMoney(25_000) },
      });
    });

    it.each<[Party, BookingStatus, BookingAction, string, BookingStatus, string]>([
      ['CUSTOMER', 'ACCEPTED', 'CONFIRM', 'confirm', 'CONFIRMED', 'bookings.actions.confirmedNotice'],
      ['VENDOR', 'CONFIRMED', 'COMPLETE', 'complete', 'COMPLETED', 'bookings.actions.completedNotice'],
    ])('as the %s, moves a %s booking on with %s', async (viewer, status, action, path, after, noticeKey) => {
      const before = testDetail({ status, agreedAmount: 25_000, balanceDue: 25_000, actions: [action, 'CANCEL', 'MESSAGE'] });
      let root = viewer === 'VENDOR' ? await asVendor(before) : await asCustomer(before);

      actionButton(root, t(`bookings.actions.${path}`)).click();
      root = await render();

      const req = http.expectOne({ method: 'POST', url: `/api/bookings/41/${path}` });
      expect(req.request.body).toBeNull();
      req.flush(ok(testDetail({ status: after, agreedAmount: 25_000, balanceDue: 25_000, actions: ['MESSAGE'] })));
      root = await render();

      expect(nextSection(root).textContent).toContain(nextText(viewer, after));
      expect(actionLabels(root)).toEqual([]);
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: noticeKey,
        params: { ref: 'EVB-2027-0041' },
      });
    });

    it('rejects with a reason of at least three characters', async () => {
      let root = await asVendor(testDetail({ actions: ['ACCEPT', 'REJECT', 'MESSAGE'] }));

      actionButton(root, t('bookings.actions.reject')).click();
      root = await render();

      const field = root.querySelector('#ev-reason-REJECT') as HTMLTextAreaElement;
      expect(field).not.toBeNull();
      expect(root.querySelector('label[for="ev-reason-REJECT"]')?.textContent?.trim()).toBe(t('bookings.actions.rejectReason'));
      expect(nextSection(root).textContent).toContain(t('bookings.actions.reasonHintVendor'));
      // The other actions make way for the form.
      expect(actionLabels(root)).toEqual([t('bookings.actions.rejectSubmit'), t('bookings.detail.keep')]);

      actionButton(root, t('bookings.actions.rejectSubmit')).click();
      root = await render();
      expect(root.querySelector('#ev-reason-REJECT-error')?.textContent?.trim()).toBe(
        t('validation.reasonLength', { min: 3, max: 500 }),
      );
      expect(field.getAttribute('aria-invalid')).toBe('true');

      type(root, '#ev-reason-REJECT', '  ab  ');
      actionButton(root, t('bookings.actions.rejectSubmit')).click();
      root = await render();
      expect(root.querySelector('#ev-reason-REJECT-error')).not.toBeNull();
      http.expectNone((r) => r.method === 'POST');

      type(root, '#ev-reason-REJECT', '  Fully booked that week.  ');
      actionButton(root, t('bookings.actions.rejectSubmit')).click();
      root = await render();

      const req = http.expectOne({ method: 'POST', url: '/api/bookings/41/reject' });
      expect(req.request.body).toEqual({ reason: 'Fully booked that week.' });
      req.flush(ok(testDetail({ status: 'REJECTED', rejectionReason: 'Fully booked that week.', actions: ['MESSAGE'] })));
      root = await render();

      expect(root.querySelector('#ev-reason-REJECT')).toBeNull();
      expect(nextSection(root).textContent).toContain(nextText('VENDOR', 'REJECTED'));
      expect(nextSection(root).textContent).toContain('Fully booked that week.');
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'bookings.actions.rejectedNotice',
        params: { ref: 'EVB-2027-0041' },
      });
    });

    it('cancels with a reason, after the customer first changes their mind', async () => {
      let root = await asCustomer(
        testDetail({ status: 'CONFIRMED', agreedAmount: 25_000, balanceDue: 25_000, actions: ['CANCEL', 'MESSAGE'] }),
      );

      actionButton(root, t('bookings.actions.cancel')).click();
      root = await render();
      expect(root.querySelector('label[for="ev-reason-CANCEL"]')?.textContent?.trim()).toBe(t('bookings.actions.cancelReason'));
      expect(nextSection(root).textContent).toContain(t('bookings.actions.reasonHintCustomer'));

      actionButton(root, t('bookings.detail.keep')).click();
      root = await render();
      expect(root.querySelector('#ev-reason-CANCEL')).toBeNull();
      expect(actionLabels(root)).toEqual([t('bookings.actions.cancel')]);

      actionButton(root, t('bookings.actions.cancel')).click();
      root = await render();
      type(root, '#ev-reason-CANCEL', 'Wedding postponed.');
      actionButton(root, t('bookings.actions.cancelSubmit')).click();
      root = await render();

      const req = http.expectOne({ method: 'POST', url: '/api/bookings/41/cancel' });
      expect(req.request.body).toEqual({ reason: 'Wedding postponed.' });
      req.flush(
        ok(
          testDetail({
            status: 'CANCELLED',
            cancelledBy: 'CUSTOMER',
            cancelReason: 'Wedding postponed.',
            cancelledAt: '2026-12-21T06:30:00Z',
            agreedAmount: 25_000,
            actions: ['MESSAGE'],
          }),
        ),
      );
      root = await render();

      expect(nextSection(root).textContent).toContain(t('bookings.detail.cancelledBy.you'));
      expect(nextSection(root).textContent).toContain('“Wedding postponed.”');
      expect(TestBed.inject(NoticeService).current()).toMatchObject({
        tone: 'success',
        key: 'bookings.actions.cancelledNotice',
        params: { ref: 'EVB-2027-0041' },
      });
    });

    it('shows a failed action with the server message, and refreshes an out-of-date booking', async () => {
      let root = await asVendor(testDetail({ actions: ['ACCEPT', 'REJECT', 'MESSAGE'] }));

      actionButton(root, t('bookings.actions.accept', { amount: formatMoney(25_000) })).click();
      root = await render();
      http
        .expectOne({ method: 'POST', url: '/api/bookings/41/accept' })
        .flush(fail('INVALID_STATUS_TRANSITION', 'The customer cancelled this request.'), {
          status: 409,
          statusText: 'Conflict',
        });
      root = await render();

      const alert = nextSection(root).querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain(
        t('errors.INVALID_STATUS_TRANSITION', { fallback: 'The customer cancelled this request.' }),
      );
      expect(alert.textContent).toContain('The customer cancelled this request.');
      expect(nextSection(root).textContent).toContain(nextText('VENDOR', 'REQUESTED'));
      expect(TestBed.inject(NoticeService).current()).toBeNull();

      const refresh = Array.from(alert.querySelectorAll('button')).find(
        (b) => b.textContent!.trim() === t('bookings.detail.refresh'),
      ) as HTMLButtonElement;
      refresh.click();
      await render();

      http
        .expectOne({ method: 'GET', url: '/api/bookings/41' })
        .flush(ok(testDetail({ status: 'CANCELLED', cancelledBy: 'CUSTOMER', actions: ['MESSAGE'] })));
      root = await render();
      expect(nextSection(root).querySelector('[role="alert"]')).toBeNull();
      expect(nextSection(root).textContent).toContain(nextText('VENDOR', 'CANCELLED'));
      expect(actionLabels(root)).toEqual([]);
    });

    it('does not offer a refresh for an error that is not about an old state', async () => {
      let root = await asCustomer(
        testDetail({ status: 'ACCEPTED', agreedAmount: 25_000, actions: ['CONFIRM', 'CANCEL', 'MESSAGE'] }),
      );

      actionButton(root, t('bookings.actions.confirm')).click();
      root = await render();
      http
        .expectOne({ method: 'POST', url: '/api/bookings/41/confirm' })
        .flush(fail('FORBIDDEN', 'Not your booking.'), { status: 403, statusText: 'Forbidden' });
      root = await render();

      const alert = nextSection(root).querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain(t('errors.FORBIDDEN'));
      expect(alert.querySelector('button')).toBeNull();
      // The buttons are usable again.
      expect(actionButton(root, t('bookings.actions.confirm')).disabled).toBe(false);
    });
  });
});
