import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminBookingRow } from '../../core/api/admin.models';
import { AdminBookingsPage } from './admin-bookings.page';
import { bookingRow, buttonNamed, pageOf, renderFixture, seedAdminSession, textOf } from './admin-testing';

describe('AdminBookingsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminBookingsPage>;

  function create(params: { status?: string; q?: string; page?: string } = {}): void {
    fixture = TestBed.createComponent(AdminBookingsPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/bookings');
  }

  async function load(rows: AdminBookingRow[], changes = {}): Promise<HTMLElement> {
    expectList().flush(ok(pageOf(rows, changes)));
    return renderFixture(fixture);
  }

  function row(root: HTMLElement, ref: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => textOf(el).includes(ref));
    if (!li) {
      throw new Error(`No row for ${ref}`);
    }
    return li as HTMLElement;
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminBookingsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lists every booking by default, with its parties, date and money', async () => {
    create();
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('q')).toBe(false);
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    req.flush(
      ok(
        pageOf([
          bookingRow(1),
          bookingRow(2, {
            status: 'CONFIRMED',
            paymentStatus: 'ADVANCE_PAID',
            allDay: true,
            startAt: '2027-02-01T18:30:00Z',
            packageName: null,
            estimatedAmount: null,
            agreedAmount: 55_000,
            amountPaid: 10_000,
            demo: true,
          }),
        ]),
      ),
    );
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('2 bookings');
    const first = row(root, 'EV-2026-00001');
    expect(textOf(first)).toContain('Requested');
    expect(textOf(first)).toContain('Not paid yet');
    expect(textOf(first)).toContain('Event 1 · Full day');
    expect(textOf(first)).toContain('Customer: Customer 1 · customer1@example.com');
    expect(textOf(first)).toContain('Vendor: Studio 1');
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/vendors/studio-1');
    expect(textOf(first)).toContain('15 Jan 2027, 10:00 am');
    expect(textOf(first)).toContain('Requested 15 Dec 2026');
    expect(textOf(first)).toContain('Estimate ₹40,000');
    expect(textOf(first)).toContain('Agreed price —');
    expect(textOf(first)).toContain('Paid ₹0');
    expect(textOf(first)).not.toContain('Demo data');

    const second = row(root, 'EV-2026-00002');
    expect(textOf(second)).toContain('Confirmed');
    expect(textOf(second)).toContain('Advance paid');
    // 18:30 UTC is midnight on 2 February in India.
    expect(textOf(second)).toContain('2 Feb 2027 · All day');
    expect(textOf(second)).toContain('Estimate —');
    expect(textOf(second)).toContain('Agreed price ₹55,000');
    expect(textOf(second)).toContain('Paid ₹10,000');
    expect(textOf(second)).toContain('Demo data');

    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('All');
  });

  it('counts one booking in the singular', async () => {
    create();
    const root = await load([bookingRow(1)]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('1 booking');
  });

  it('keeps the hint inside the search box short, and the full text as its label', async () => {
    create();
    let root = await load([]);
    const input = root.querySelector('input[type="search"]') as HTMLInputElement;
    expect(input.placeholder).toBe('Reference, customer or vendor');
    expect(textOf(root.querySelector(`label[for="${input.id}"]`))).toBe('Booking reference, customer or vendor');

    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
    root = await renderFixture(fixture);
    expect(input.placeholder).toBe('रेफ़रेंस, ग्राहक या वेंडर');
    expect(textOf(root.querySelector(`label[for="${input.id}"]`))).toBe('बुकिंग रेफ़रेंस, ग्राहक या वेंडर');
  });

  it('is read-only: no actions on any booking', async () => {
    create();
    const root = await load([bookingRow(1), bookingRow(2, { status: 'CONFIRMED' })]);

    for (const li of Array.from(root.querySelectorAll('ul li'))) {
      if (textOf(li).includes('EV-2026-')) {
        expect(li.querySelector('button')).toBeNull();
      }
    }
    expect(textOf(root)).toContain("admins can't change them here");
  });

  it('sends the status, search and page from the address bar', async () => {
    create({ status: 'CONFIRMED', q: '  EV-2026 ', page: '2' });
    const req = expectList();
    expect(req.request.params.get('status')).toBe('CONFIRMED');
    expect(req.request.params.get('q')).toBe('EV-2026');
    expect(req.request.params.get('page')).toBe('1');
    req.flush(ok(pageOf([bookingRow(1)], { page: 1, totalPages: 3, totalItems: 45 })));
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('Page 2 of 3');
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Confirmed');
    expect((root.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('EV-2026');
  });

  it('ignores an unknown status', () => {
    create({ status: 'NOPE' });
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    req.flush(ok(pageOf([])));
  });

  it('says plainly when this server has no admin bookings API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([bookingRow(1)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('EV-2026-00001');
  });

  it('offers a retry when the list fails to load', async () => {
    create();
    expectList().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(textOf(root)).not.toContain("isn't available on this server");
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('shows a different empty state for no bookings, a status and a search', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No bookings yet');

    fixture.componentRef.setInput('status', 'CANCELLED');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No bookings with this status');

    fixture.componentRef.setInput('q', 'zzz');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No bookings match your search');
  });
});
