import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminVendorRow } from '../../core/api/admin.models';
import { NoticeService } from '../../core/notice/notice.service';
import {
  buttonNamed,
  hasButton,
  pageOf,
  renderFixture,
  seedAdminSession,
  textOf,
  typeInto,
  vendorDetail,
  vendorRow,
} from './admin-testing';
import { AdminVendorsPage } from './admin-vendors.page';

describe('AdminVendorsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminVendorsPage>;

  function create(params: { status?: string; q?: string; page?: string } = {}): void {
    fixture = TestBed.createComponent(AdminVendorsPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/vendors');
  }

  async function load(rows: AdminVendorRow[], changes = {}): Promise<HTMLElement> {
    expectList().flush(ok(pageOf(rows, changes)));
    return renderFixture(fixture);
  }

  function row(root: HTMLElement, name: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => textOf(el).includes(name));
    if (!li) {
      throw new Error(`No row for ${name}`);
    }
    return li as HTMLElement;
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminVendorsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('opens on the pending queue and lists each vendor with its details', async () => {
    create();
    const req = expectList();
    expect(req.request.params.get('status')).toBe('PENDING');
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    expect(req.request.params.has('q')).toBe(false);
    req.flush(ok(pageOf([vendorRow(1), vendorRow(2, { demo: true, phone: null, accountStatus: 'SUSPENDED' })])));
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('2 vendors');
    const first = row(root, 'Studio 1');
    expect(textOf(first)).toContain('Pending review');
    expect(textOf(first)).toContain('Owner 1 · owner1@example.com · +91 98765 43210');
    expect(textOf(first)).toContain('Photography');
    expect(textOf(first)).toContain('2 services · 3 packages');
    expect(textOf(first)).toContain('Joined 10 Dec 2026');
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/admin/vendors/1');
    const second = row(root, 'Studio 2');
    expect(textOf(second)).toContain('Demo data');
    expect(textOf(second)).toContain('Account suspended');
    expect(textOf(second)).not.toContain('+91');

    const current = root.querySelector('[aria-current="page"]');
    expect(textOf(current)).toBe('Waiting for review');
  });

  it('counts one vendor in the singular', async () => {
    create();
    const root = await load([vendorRow(1)]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('1 vendor');
  });

  it('sends the tab, search and page from the address bar', async () => {
    create({ status: 'ALL', q: '  jaipur ', page: '3' });
    const req = expectList();
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.get('q')).toBe('jaipur');
    expect(req.request.params.get('page')).toBe('2');
    req.flush(ok(pageOf([vendorRow(1)], { page: 2, totalPages: 4, totalItems: 61 })));
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('Page 3 of 4');
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('All vendors');
    expect((root.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('jaipur');
  });

  it('ignores an unknown tab and falls back to the pending queue', () => {
    create({ status: 'NOPE' });
    const req = expectList();
    expect(req.request.params.get('status')).toBe('PENDING');
    req.flush(ok(pageOf([])));
  });

  it('says plainly when this server has no admin vendor API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([vendorRow(1)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Studio 1');
  });

  it('offers a retry when the queue fails to load', async () => {
    create();
    expectList().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(textOf(root)).not.toContain("isn't available on this server");
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('shows an empty state for the tab, and a different one for a search', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No vendors are waiting for review');

    fixture.componentRef.setInput('q', 'zzz');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No vendors match your search');
  });

  it('shows only the actions the server allows for each vendor', async () => {
    create({ status: 'ALL' });
    const root = await load([
      vendorRow(1, { verificationStatus: 'SUSPENDED', actions: ['REINSTATE'] }),
      vendorRow(2, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] }),
    ]);

    const suspended = row(root, 'Studio 1');
    expect(hasButton(suspended, 'Reinstate')).toBe(true);
    expect(hasButton(suspended, 'Approve')).toBe(false);
    expect(textOf(suspended)).toContain('Suspended');
    const approved = row(root, 'Studio 2');
    expect(hasButton(approved, 'Suspend')).toBe(true);
    expect(hasButton(approved, 'Reject')).toBe(false);
  });

  it('approves after confirming, then reloads the queue', async () => {
    create();
    let root = await load([vendorRow(1)]);
    const notices = TestBed.inject(NoticeService);

    buttonNamed(row(root, 'Studio 1'), 'Approve').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'Studio 1');
    expect(textOf(panel)).toContain('Approve Studio 1? Their profile and packages will appear in the marketplace.');
    expect(panel.querySelector('textarea')).toBeNull();

    const buttons = Array.from(panel.querySelectorAll('button')).filter((b) => textOf(b) === 'Approve');
    buttons[buttons.length - 1].click();
    const post = http.expectOne('/api/admin/vendors/1/approve');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ reason: null });
    post.flush(ok(vendorDetail(1, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.vendors.done.APPROVE');
    expectList().flush(ok(pageOf([])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('No vendors are waiting for review');
  });

  it('needs a reason to reject, and sends it', async () => {
    create();
    let root = await load([vendorRow(1)]);

    buttonNamed(row(root, 'Studio 1'), 'Reject').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'Studio 1');
    expect(textOf(panel)).toContain('Reason (the vendor will see this)');
    const form = panel.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'Studio 1'))).toContain('Write a reason of 3 to 500 characters.');

    typeInto(row(root, 'Studio 1').querySelector('textarea')!, '  Add photos of past work  ');
    form.dispatchEvent(new Event('submit'));
    const post = http.expectOne('/api/admin/vendors/1/reject');
    expect(post.request.body).toEqual({ reason: 'Add photos of past work' });
    post.flush(ok(vendorDetail(1, { verificationStatus: 'REJECTED', actions: ['APPROVE'] })));
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('explains a clash with another admin and offers a refresh', async () => {
    create();
    let root = await load([vendorRow(1)]);

    buttonNamed(row(root, 'Studio 1'), 'Approve').click();
    root = await renderFixture(fixture);
    const confirm = Array.from(row(root, 'Studio 1').querySelectorAll('button')).filter((b) => textOf(b) === 'Approve');
    confirm[confirm.length - 1].click();
    http
      .expectOne('/api/admin/vendors/1/approve')
      .flush(fail('INVALID_VERIFICATION_TRANSITION', 'Already approved.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const alert = row(root, 'Studio 1').querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain("That vendor's status has already changed.");
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([])));
  });

  it('cancels without sending anything', async () => {
    create();
    let root = await load([vendorRow(1)]);

    buttonNamed(row(root, 'Studio 1'), 'Reject').click();
    root = await renderFixture(fixture);
    buttonNamed(row(root, 'Studio 1'), 'Go back').click();
    root = await renderFixture(fixture);
    expect(row(root, 'Studio 1').querySelector('form')).toBeNull();
  });
});
