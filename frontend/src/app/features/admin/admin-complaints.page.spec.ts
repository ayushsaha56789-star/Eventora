import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminComplaint } from '../../core/api/admin.models';
import { NoticeService } from '../../core/notice/notice.service';
import { AdminComplaintsPage } from './admin-complaints.page';
import {
  buttonNamed,
  complaint,
  hasButton,
  pageOf,
  renderFixture,
  seedAdminSession,
  textOf,
  typeInto,
} from './admin-testing';

describe('AdminComplaintsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminComplaintsPage>;

  function create(params: { status?: string; page?: string; q?: string } = {}): void {
    fixture = TestBed.createComponent(AdminComplaintsPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/complaints');
  }

  async function load(rows: AdminComplaint[], changes = {}): Promise<HTMLElement> {
    expectList().flush(ok(pageOf(rows, changes)));
    return renderFixture(fixture);
  }

  function row(root: HTMLElement, subject: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => textOf(el).includes(subject));
    if (!li) {
      throw new Error(`No row for ${subject}`);
    }
    return li as HTMLElement;
  }

  function confirmButton(panel: HTMLElement, label: string): HTMLButtonElement {
    const buttons = Array.from(panel.querySelectorAll('button')).filter((b) => textOf(b) === label);
    return buttons[buttons.length - 1];
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminComplaintsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('opens on open complaints and shows who raised each one and about what', async () => {
    create();
    const req = expectList();
    expect(req.request.params.get('status')).toBe('OPEN');
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    req.flush(
      ok(
        pageOf([
          complaint(1),
          complaint(2, {
            raisedBy: { id: 31, fullName: 'Studio Owner', email: 'owner@example.com', role: 'VENDOR' },
            bookingId: null,
            bookingRef: null,
            vendorName: null,
            vendorSlug: null,
          }),
        ]),
      ),
    );
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('2 complaints');
    const first = row(root, 'Complaint 1');
    expect(textOf(first)).toContain('Open');
    expect(textOf(first)).toContain('The vendor has not replied for a week.');
    expect(textOf(first)).toContain('Raised by Customer 1 (Customer) · customer1@example.com');
    expect(textOf(first)).toContain('EV-2026-00071');
    expect(textOf(first)).toContain('Studio 1');
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/vendors/studio-1');
    expect(textOf(first)).toContain('Not taken yet');
    expect(textOf(first)).toContain('Raised 19 Dec 2026');
    expect(textOf(first)).not.toContain('Updated');

    const second = row(root, 'Complaint 2');
    expect(textOf(second)).toContain('Raised by Studio Owner (Vendor)');
    expect(textOf(second)).not.toContain('EV-2026');
    expect(second.querySelector('a')).toBeNull();

    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Open');
  });

  it('counts one complaint in the singular, in English and Hindi', async () => {
    create();
    let root = await load([complaint(1)]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('1 complaint');

    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
    root = await renderFixture(fixture);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('1 शिकायत');

    fixture.componentRef.setInput('q', 'studio');
    fixture.detectChanges();
    root = await load([complaint(1), complaint(2)]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('2 शिकायतें');
  });

  it('keeps the hint inside the search box short, and the full text as its label', async () => {
    create();
    const root = await load([]);
    const input = root.querySelector('input[type="search"]') as HTMLInputElement;
    expect(input.placeholder).toBe('Subject, reference or name');
    expect(textOf(root.querySelector(`label[for="${input.id}"]`))).toBe('Subject, booking reference or name');
  });

  it('shows who is handling a complaint, its resolution and when it changed', async () => {
    create({ status: 'RESOLVED' });
    const root = await load([
      complaint(1, {
        status: 'RESOLVED',
        assignedAdmin: { id: 1, fullName: 'Meera Admin' },
        resolution: 'Vendor called the customer and agreed a new date.',
        updatedAt: '2026-12-20T10:00:00Z',
        actions: ['CLOSE', 'REOPEN'],
      }),
    ]);

    const item = row(root, 'Complaint 1');
    expect(textOf(item)).toContain('Resolved');
    expect(textOf(item)).toContain('Handled by Meera Admin');
    expect(textOf(item)).toContain('Resolution Vendor called the customer and agreed a new date.');
    expect(textOf(item)).toContain('Updated');
    expect(hasButton(item, 'Close')).toBe(true);
    expect(hasButton(item, 'Reopen')).toBe(true);
    expect(hasButton(item, 'Take it')).toBe(false);
    expect(hasButton(item, 'Resolve')).toBe(false);
  });

  it('shows all statuses on the All tab and ignores an unknown one', async () => {
    create({ status: 'ALL', page: '3' });
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.get('page')).toBe('2');
    req.flush(ok(pageOf([complaint(1)], { page: 2, totalPages: 3, totalItems: 41 })));
    const root = await renderFixture(fixture);
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('All complaints');
    expect(textOf(root)).toContain('Page 3 of 3');

    fixture.componentRef.setInput('status', 'LOST');
    fixture.componentRef.setInput('page', undefined);
    fixture.detectChanges();
    const again = expectList();
    expect(again.request.params.get('status')).toBe('OPEN');
    again.flush(ok(pageOf([])));
  });

  it('says plainly when this server has no admin complaints API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([complaint(1)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Complaint 1');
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
    expect(textOf(root)).toContain('No open complaints');

    fixture.componentRef.setInput('status', 'CLOSED');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No closed complaints');
  });

  it('sends the search from the address bar, and says when nothing matches', async () => {
    create({ q: '  jaipur ' });
    const req = expectList();
    expect(req.request.params.get('q')).toBe('jaipur');
    expect(req.request.params.get('status')).toBe('OPEN');
    req.flush(ok(pageOf([complaint(1)])));
    let root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Complaint 1');
    expect((root.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('jaipur');
    expect(textOf(root)).toContain('Subject, booking reference or name');

    fixture.componentRef.setInput('q', 'zzz');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No complaints match your search');
  });

  it('takes a complaint after confirming, then reloads', async () => {
    create();
    let root = await load([complaint(1)]);
    const notices = TestBed.inject(NoticeService);

    expect(hasButton(row(root, 'Complaint 1'), 'Resolve')).toBe(false);
    buttonNamed(row(root, 'Complaint 1'), 'Take it').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'Complaint 1');
    expect(textOf(panel)).toContain('Take "Complaint 1"? It moves to In review, with you as the admin handling it.');
    expect(panel.querySelector('textarea')).toBeNull();

    confirmButton(panel, 'Take it').click();
    const patch = http.expectOne('/api/admin/complaints/1');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ action: 'TAKE', note: null });
    patch.flush(ok(complaint(1, { status: 'IN_REVIEW', actions: ['RESOLVE', 'CLOSE'] })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.complaints.done.TAKE');
    expectList().flush(ok(pageOf([])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('No open complaints');
  });

  it('closes a complaint without a note', async () => {
    create();
    let root = await load([complaint(1)]);

    buttonNamed(row(root, 'Complaint 1'), 'Close').click();
    root = await renderFixture(fixture);
    expect(row(root, 'Complaint 1').querySelector('textarea')).toBeNull();
    confirmButton(row(root, 'Complaint 1'), 'Close').click();
    const patch = http.expectOne('/api/admin/complaints/1');
    expect(patch.request.body).toEqual({ action: 'CLOSE', note: null });
    patch.flush(ok(complaint(1, { status: 'CLOSED', actions: ['REOPEN'] })));
    fixture.detectChanges();
    expect(TestBed.inject(NoticeService).current()?.key).toBe('admin.complaints.done.CLOSE');
    expectList().flush(ok(pageOf([])));
  });

  it('needs the resolution to resolve a complaint, and sends it', async () => {
    create({ status: 'IN_REVIEW' });
    let root = await load([
      complaint(1, { status: 'IN_REVIEW', assignedAdmin: { id: 1, fullName: 'Meera Admin' }, actions: ['RESOLVE', 'CLOSE'] }),
    ]);

    buttonNamed(row(root, 'Complaint 1'), 'Resolve').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'Complaint 1');
    expect(textOf(panel)).toContain('Resolve "Complaint 1"? Write down what was done.');
    expect(textOf(panel)).toContain('Say what was done to sort it out.');
    const form = panel.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'Complaint 1'))).toContain('Write a reason of 3 to 500 characters.');

    typeInto(row(root, 'Complaint 1').querySelector('textarea')!, '  Vendor replied and fixed the date.  ');
    form.dispatchEvent(new Event('submit'));
    const patch = http.expectOne('/api/admin/complaints/1');
    expect(patch.request.body).toEqual({ action: 'RESOLVE', note: 'Vendor replied and fixed the date.' });
    patch.flush(ok(complaint(1, { status: 'RESOLVED', actions: ['CLOSE', 'REOPEN'] })));
    fixture.detectChanges();
    expect(TestBed.inject(NoticeService).current()?.key).toBe('admin.complaints.done.RESOLVE');
    expectList().flush(ok(pageOf([])));
  });

  it('explains when the complaint already moved on and offers a refresh', async () => {
    create();
    let root = await load([complaint(1)]);

    buttonNamed(row(root, 'Complaint 1'), 'Take it').click();
    root = await renderFixture(fixture);
    confirmButton(row(root, 'Complaint 1'), 'Take it').click();
    http
      .expectOne('/api/admin/complaints/1')
      .flush(fail('INVALID_COMPLAINT_TRANSITION', 'Already taken.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const alert = row(root, 'Complaint 1').querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain('That complaint has already changed.');
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('cancels without sending anything', async () => {
    create({ status: 'IN_REVIEW' });
    let root = await load([complaint(1, { status: 'IN_REVIEW', actions: ['RESOLVE'] })]);

    buttonNamed(row(root, 'Complaint 1'), 'Resolve').click();
    root = await renderFixture(fixture);
    buttonNamed(row(root, 'Complaint 1'), 'Go back').click();
    root = await renderFixture(fixture);
    expect(row(root, 'Complaint 1').querySelector('form')).toBeNull();
  });
});
