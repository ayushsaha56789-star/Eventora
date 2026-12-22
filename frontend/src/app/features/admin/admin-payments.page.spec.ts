import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminPaymentPage, AdminPaymentRow, AdminPaymentTotals } from '../../core/api/admin.models';
import { AdminPaymentsPage } from './admin-payments.page';
import { buttonNamed, pageOf, paymentRow, renderFixture, seedAdminSession, textOf } from './admin-testing';

const TOTALS: AdminPaymentTotals = { confirmed: 120_000, refunded: 2_000, awaitingConfirmation: 15_500 };

function paymentPage(rows: AdminPaymentRow[], changes = {}, totals = TOTALS): AdminPaymentPage {
  return { ...pageOf(rows, changes), totals };
}

describe('AdminPaymentsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminPaymentsPage>;

  function create(params: { status?: string; method?: string; page?: string } = {}): void {
    fixture = TestBed.createComponent(AdminPaymentsPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/payments');
  }

  async function load(rows: AdminPaymentRow[], changes = {}): Promise<HTMLElement> {
    expectList().flush(ok(paymentPage(rows, changes)));
    return renderFixture(fixture);
  }

  function row(root: HTMLElement, ref: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => textOf(el).includes(ref));
    if (!li) {
      throw new Error(`No row for ${ref}`);
    }
    return li as HTMLElement;
  }

  function currentChip(root: HTMLElement, navLabel: string): string {
    const nav = root.querySelector(`nav[aria-label="${navLabel}"]`);
    return textOf(nav?.querySelector('[aria-current="page"]') ?? null);
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminPaymentsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('says up front that Eventora moves no money', () => {
    create();
    const note = fixture.nativeElement.querySelector('[role="note"]') as HTMLElement;
    expect(textOf(note)).toContain("Eventora doesn't take, hold or send money.");
    expect(textOf(note)).toContain('records of payments made outside the app');
    expectList().flush(ok(paymentPage([])));
  });

  it('lists payment records with totals for the whole filter', async () => {
    create();
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('method')).toBe(false);
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    req.flush(
      ok(
        paymentPage([
          paymentRow(1, { reference: 'UPI-778899' }),
          paymentRow(2, { status: 'RECORDED', paidAt: null, method: 'CASH', kind: 'INSTALMENT', demo: true }),
        ]),
      ),
    );
    const root = await renderFixture(fixture);

    const totals = root.querySelector('section') as HTMLElement;
    expect(textOf(totals)).toContain('Confirmed ₹1,20,000');
    expect(textOf(totals)).toContain('Awaiting confirmation ₹15,500');
    expect(textOf(totals)).toContain('Refunded ₹2,000');
    expect(textOf(totals)).toContain('not money held by Eventora');

    expect(textOf(root)).toContain('2 payment records');
    const first = row(root, 'EV-2026-00051');
    expect(textOf(first)).toContain('Advance · UPI');
    expect(textOf(first)).toContain('Customer 1 → Studio 1');
    expect(textOf(first)).toContain('Paid 16 Dec 2026, 3:30 pm');
    expect(textOf(first)).toContain('Reference: UPI-778899');
    expect(textOf(first)).toContain('₹10,000');
    expect(textOf(first)).toContain('Confirmed');
    expect(textOf(first)).not.toContain('Demo data');

    const second = row(root, 'EV-2026-00052');
    expect(textOf(second)).toContain('Instalment · Cash');
    expect(textOf(second)).toContain('Recorded 16 Dec 2026, 3:30 pm');
    expect(textOf(second)).toContain('Awaiting confirmation');
    expect(textOf(second)).toContain('Demo data');

    expect(currentChip(root, 'Show payments by status')).toBe('All');
    expect(currentChip(root, 'Show payments by method')).toBe('All');
  });

  it('labels simulated payments and shows refunds as money going back', async () => {
    create();
    const root = await load([
      paymentRow(1, { method: 'SIMULATED' }),
      paymentRow(2, { kind: 'REFUND', amount: 2_000, method: 'BANK_TRANSFER' }),
    ]);

    const simulated = row(root, 'EV-2026-00051');
    expect(textOf(simulated)).toContain('Simulated – no money moved');
    const refund = row(root, 'EV-2026-00052');
    expect(textOf(refund)).toContain('Refund · Bank transfer');
    expect(textOf(refund)).toContain('−₹2,000');
    expect(textOf(refund)).not.toContain('Simulated');
  });

  it('is read-only: no actions on any payment', async () => {
    create();
    const root = await load([paymentRow(1), paymentRow(2, { status: 'RECORDED' })]);
    for (const li of Array.from(root.querySelectorAll('li'))) {
      if (textOf(li).includes('EV-2026-')) {
        expect(li.querySelector('button')).toBeNull();
      }
    }
  });

  it('sends the status, method and page from the address bar', async () => {
    create({ status: 'RECORDED', method: 'UPI', page: '2' });
    const req = expectList();
    expect(req.request.params.get('status')).toBe('RECORDED');
    expect(req.request.params.get('method')).toBe('UPI');
    expect(req.request.params.get('page')).toBe('1');
    req.flush(ok(paymentPage([paymentRow(1)], { page: 1, totalPages: 2, totalItems: 21 })));
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('Page 2 of 2');
    expect(currentChip(root, 'Show payments by status')).toBe('Awaiting confirmation');
    expect(currentChip(root, 'Show payments by method')).toBe('UPI');
  });

  it('ignores an unknown status or method', () => {
    create({ status: 'LOST', method: 'CHEQUE' });
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('method')).toBe(false);
    req.flush(ok(paymentPage([])));
  });

  it('says plainly when this server has no admin payments API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectList().flush(ok(paymentPage([paymentRow(1)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('EV-2026-00051');
  });

  it('offers a retry when the list fails to load', async () => {
    create();
    expectList().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectList().flush(ok(paymentPage([])));
  });

  it('shows one empty state with no records and another for filters', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No payments recorded yet');
    expect(root.querySelector('section')).toBeNull();

    fixture.componentRef.setInput('method', 'CARD');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No payments match these filters');
  });
});
