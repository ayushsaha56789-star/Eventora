import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import qrcode from 'qrcode-generator';
import { testCategory } from '../../../testing/fixtures';
import { ok, provideTestUi } from '../../../testing/test-providers';
import { Booking, BookingDetail, Party, PaymentRecord, UpiPayee } from '../../core/api/api.models';
import { NoticeService } from '../../core/notice/notice.service';
import { BookingPayments } from './booking-payments';
import { kindForAmount } from './payment-form';
import { drawQr, upiPayLink } from './upi-pay';

const PAYEE: UpiPayee = { upiId: 'asha.decor@okhdfcbank', payeeName: 'Asha & Co Decor' };

function testBooking(changes: Partial<Booking> = {}): Booking {
  return {
    id: 41,
    bookingRef: 'EVB-2027-0041',
    status: 'ACCEPTED',
    paymentStatus: 'PENDING',
    event: {
      id: 1,
      title: "Asha's Sangeet",
      eventType: 'sangeet',
      eventTypeName: 'Sangeet',
      customCategoryName: null,
      eventDate: '2027-01-09',
      city: 'Pune',
      guestCount: 120,
    },
    vendor: {
      slug: 'asha-decor',
      businessName: 'Asha & Co Decor',
      city: 'Pune',
      coverImageUrl: null,
      primaryCategory: testCategory('decorators'),
      demo: false,
    },
    customer: { name: 'Ravi Kumar' },
    servicePackage: null,
    startAt: '2027-01-09T12:30:00Z',
    endAt: '2027-01-09T17:30:00Z',
    allDay: false,
    date: '2027-01-09',
    startTime: '18:00:00',
    endTime: '23:00:00',
    guestCount: 120,
    estimatedAmount: null,
    agreedAmount: 40_000,
    advanceAmount: 10_000,
    amountPaid: 0,
    amountRefunded: 0,
    balanceDue: 40_000,
    customerNote: null,
    rejectionReason: null,
    cancelledBy: null,
    cancelReason: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
    unreadMessages: 0,
    actions: ['RECORD_PAYMENT', 'CANCEL', 'MESSAGE'],
    demo: false,
    createdAt: '2026-12-20T06:30:00Z',
    updatedAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

function testDetail(changes: Partial<Booking> = {}, upi: UpiPayee | null = PAYEE): BookingDetail {
  return { booking: testBooking(changes), quotations: [], history: [], payments: [], ...(upi ? { upi } : {}) };
}

function recorded(amount: number): PaymentRecord {
  return {
    id: 5,
    amount,
    kind: 'ADVANCE',
    method: 'UPI',
    status: 'RECORDED',
    reference: '412345678901',
    note: null,
    paidAt: null,
    refundOfId: null,
    refundable: 0,
    recordedBy: 'CUSTOMER',
    demo: false,
    createdAt: '2026-12-21T06:30:00Z',
  };
}

describe('upiPayLink', () => {
  it('fills in the vendor, the amount in rupees and paise, and the booking reference', () => {
    expect(upiPayLink(PAYEE, 10_000, 'EVB-2027-0041')).toBe(
      'upi://pay?pa=asha.decor@okhdfcbank&pn=Asha%20%26%20Co%20Decor&am=10000.00&cu=INR&tn=Eventora%20EVB-2027-0041',
    );
  });

  it('rounds to paise, so a floating-point sum never reaches the UPI app', () => {
    expect(upiPayLink(PAYEE, 0.1 + 0.2, 'R')).toContain('&am=0.30&');
    expect(upiPayLink(PAYEE, 1250.5, 'R')).toContain('&am=1250.50&');
  });

  it('keeps the name from adding parameters of its own', () => {
    const link = upiPayLink({ upiId: 'a.b@ybl', payeeName: 'Decor&am=1&pa=thief@ybl' }, 500, 'R');
    expect(new URLSearchParams(link.slice('upi://pay?'.length)).getAll('pa')).toEqual(['a.b@ybl']);
    expect(new URLSearchParams(link.slice('upi://pay?'.length)).getAll('am')).toEqual(['500.00']);
  });
});

describe('drawQr', () => {
  it('draws a square code with its three finder patterns', () => {
    const code = drawQr(qrcode, upiPayLink(PAYEE, 10_000, 'EVB-2027-0041'));
    expect(code.size).toBeGreaterThanOrEqual(21);
    expect((code.size - 17) % 4).toBe(0);
    // Each finder pattern starts with a row of seven dark modules: top left, top right, bottom left.
    expect(code.path.startsWith('M0 0h7v1h-7z')).toBe(true);
    expect(code.path).toContain(`M${code.size - 7} 0h7v1h-7z`);
    expect(code.path).toContain(`M0 ${code.size - 7}h7v1h-7z`);
  });
});

describe('kindForAmount', () => {
  it('keeps the suggested kind for the suggested amount, and settles up with the rest', () => {
    const b = testBooking();
    expect(kindForAmount(b, 40_000, 10_000)).toBe('ADVANCE');
    expect(kindForAmount(b, 40_000, 40_000)).toBe('FINAL');
    expect(kindForAmount(b, 40_000, 5000)).toBe('INSTALMENT');
  });
});

describe('Paying by UPI on a booking', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<BookingPayments>;
  let writeText: ReturnType<typeof vi.fn>;
  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    http.verify();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  async function render(detail: BookingDetail, viewer: Party = 'CUSTOMER'): Promise<HTMLElement> {
    fixture = TestBed.createComponent(BookingPayments);
    fixture.componentRef.setInput('detail', detail);
    fixture.componentRef.setInput('viewer', viewer);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const panel = (root: HTMLElement) => root.querySelector('section[aria-labelledby="ev-upi-title"]') as HTMLElement | null;
  const payLink = (root: HTMLElement) => root.querySelector<HTMLAnchorElement>('a[data-upi-link]');
  const button = (root: HTMLElement, label: string) =>
    Array.from(root.querySelectorAll('button')).find((b) => b.textContent!.trim() === label) as HTMLButtonElement;

  async function typeAmount(root: HTMLElement, value: string): Promise<void> {
    const input = root.querySelector('#ev-upi-amount') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  it('opens the UPI app with the advance filled in, and draws the same link as a QR code', async () => {
    const root = await render(testDetail());

    expect(panel(root)).not.toBeNull();
    expect(panel(root)!.textContent).toContain('asha.decor@okhdfcbank');
    expect((root.querySelector('#ev-upi-amount') as HTMLInputElement).value).toBe('10000');
    // Angular's URL check lets the upi: scheme through unchanged.
    expect(payLink(root)!.getAttribute('href')).toBe(upiPayLink(PAYEE, 10_000, 'EVB-2027-0041'));
    expect(payLink(root)!.textContent!.trim()).toBe(t('bookings.upi.open', { amount: '₹10,000' }));

    // The QR library loads lazily, after the first render.
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(panel(root)!.querySelector('svg[role="img"]')).not.toBeNull();
    });
    const qr = panel(root)!.querySelector('svg[role="img"]') as SVGElement;
    const expected = drawQr(qrcode, upiPayLink(PAYEE, 10_000, 'EVB-2027-0041'));
    expect(qr.querySelector('path')!.getAttribute('d')).toBe(expected.path);
    expect(qr.getAttribute('viewBox')).toBe(`0 0 ${expected.size + 8} ${expected.size + 8}`);
    expect(qr.getAttribute('aria-label')).toBe(t('bookings.upi.qrLabel', { name: PAYEE.payeeName, amount: '₹10,000' }));
    expect(panel(root)!.textContent).toContain(t('bookings.upi.checkName', { name: PAYEE.payeeName }));
    expect(panel(root)!.textContent).toContain(t('bookings.upi.honest'));
  });

  it('follows the amount the customer types, and stops at what is due', async () => {
    const root = await render(testDetail());

    await typeAmount(root, '2500.5');
    expect(payLink(root)!.getAttribute('href')).toContain('&am=2500.50&');

    await typeAmount(root, '40001');
    expect(payLink(root)).toBeNull();
    expect(button(root, t('bookings.upi.openNoAmount')).disabled).toBe(true);
    expect(button(root, t('bookings.upi.paid')).disabled).toBe(true);
    expect(root.querySelector('#ev-upi-amount-error')!.textContent).toContain(
      t('validation.payment.tooMuch', { max: '₹40,000' }),
    );
    expect(panel(root)!.querySelector('svg[role="img"]')).toBeNull();
  });

  it('copies the UPI ID', async () => {
    const root = await render(testDetail());
    const notices = TestBed.inject(NoticeService);
    const show = vi.spyOn(notices, 'show');

    button(root, t('bookings.upi.copy')).click();
    await fixture.whenStable();

    expect(writeText).toHaveBeenCalledWith('asha.decor@okhdfcbank');
    expect(show).toHaveBeenCalledWith({ tone: 'success', key: 'bookings.upi.copied' });
  });

  it('records the UPI payment afterwards, with the amount paid filled in', async () => {
    const root = await render(testDetail());
    await typeAmount(root, '12000');

    button(root, t('bookings.upi.paid')).click();
    await fixture.whenStable();

    expect(panel(root)).toBeNull();
    expect((root.querySelector('#ev-record-amount') as HTMLInputElement).value).toBe('12000');
    expect((root.querySelector('#ev-record-method') as HTMLSelectElement).value).toBe('UPI');
    expect((root.querySelector('#ev-record-kind') as HTMLSelectElement).value).toBe('INSTALMENT');
    expect(root.querySelector('#ev-record-reference-hint')!.textContent!.trim()).toBe(t('bookings.upi.referenceHint'));
    expect(document.activeElement).toBe(root.querySelector('#ev-record-reference'));

    const reference = root.querySelector('#ev-record-reference') as HTMLInputElement;
    reference.value = '412345678901';
    reference.dispatchEvent(new Event('input'));
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const req = http.expectOne({ method: 'POST', url: '/api/bookings/41/payments' });
    expect(req.request.body).toEqual({
      amount: 12_000,
      kind: 'INSTALMENT',
      method: 'UPI',
      reference: '412345678901',
      note: null,
    });
    req.flush(ok(testDetail({ paymentStatus: 'PENDING' }, PAYEE)));
  });

  it('offers what is left once a payment waits for the vendor', async () => {
    const detail = testDetail();
    const root = await render({ ...detail, payments: [recorded(10_000)] });

    expect((root.querySelector('#ev-upi-amount') as HTMLInputElement).value).toBe('30000');
    expect(root.querySelector('#ev-upi-amount-hint')!.textContent).toContain('₹30,000');
  });

  it('shows nothing to pay when the server sends no UPI ID, nothing can be recorded, or for the vendor', async () => {
    expect(panel(await render(testDetail({}, null)))).toBeNull();
    expect(panel(await render(testDetail({ actions: ['MESSAGE'] })))).toBeNull();
    expect(panel(await render({ ...testDetail(), payments: [recorded(40_000)] }))).toBeNull();
    expect(panel(await render(testDetail(), 'VENDOR'))).toBeNull();
  });

  it('tells the customer a demo vendor has nothing real to pay', async () => {
    const root = await render(testDetail({ vendor: { ...testBooking().vendor, demo: true } }, null));

    expect(panel(root)).toBeNull();
    expect(root.textContent).toContain(t('bookings.upi.demoVendor'));
  });

  it('points a vendor to their account page to add a UPI ID', async () => {
    const root = await render(testDetail({}, null), 'VENDOR');

    expect(root.textContent).toContain(t('bookings.upi.vendorHint'));
    const link = Array.from(root.querySelectorAll('a')).find((a) => a.textContent!.trim() === t('bookings.upi.vendorHintLink'));
    expect(link?.getAttribute('href')).toBe('/account');
  });
});
