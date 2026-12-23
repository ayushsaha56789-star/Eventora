import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminUser } from '../../core/api/admin.models';
import { NoticeService } from '../../core/notice/notice.service';
import { adminUser, buttonNamed, hasButton, pageOf, renderFixture, seedAdminSession, textOf, typeInto } from './admin-testing';
import { AdminUsersPage } from './admin-users.page';

describe('AdminUsersPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminUsersPage>;

  function create(params: { role?: string; status?: string; q?: string; page?: string } = {}): void {
    fixture = TestBed.createComponent(AdminUsersPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/users');
  }

  async function load(rows: AdminUser[], changes = {}): Promise<HTMLElement> {
    expectList().flush(ok(pageOf(rows, changes)));
    return renderFixture(fixture);
  }

  function row(root: HTMLElement, name: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => el.querySelector('span')?.textContent?.trim() === name);
    if (!li) {
      throw new Error(`No row for ${name}`);
    }
    return li as HTMLElement;
  }

  function currentChoice(root: HTMLElement, navLabel: string): string {
    const nav = root.querySelector(`nav[aria-label="${navLabel}"]`);
    return textOf(nav?.querySelector('[aria-current="page"]') ?? null);
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminUsersPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lists every account on the first page with its details', async () => {
    create();
    const req = expectList();
    expect(req.request.params.has('role')).toBe(false);
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('q')).toBe(false);
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    req.flush(
      ok(
        pageOf([
          adminUser(2, { phone: '+91 90000 00002', bookingCount: 3 }),
          adminUser(3, {
            role: 'VENDOR',
            vendorProfileId: 9,
            businessName: 'Studio Nine',
            city: 'Jaipur',
            bookingCount: 7,
            lastLoginAt: null,
            demo: true,
          }),
        ]),
      ),
    );
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('2 users');
    const customer = row(root, 'User 2');
    expect(textOf(customer)).toContain('Customer');
    expect(textOf(customer)).toContain('Active');
    expect(textOf(customer)).toContain('user2@example.com · +91 90000 00002');
    expect(textOf(customer)).toContain('Pune');
    expect(textOf(customer)).toContain('3 bookings made');
    expect(textOf(customer)).toContain('Last sign-in');
    expect(textOf(customer)).toContain('Joined 1 Nov 2026');
    expect(hasButton(customer, 'Suspend')).toBe(true);

    const vendor = row(root, 'User 3');
    expect(textOf(vendor)).toContain('Vendor');
    expect(textOf(vendor)).toContain('Demo data');
    expect(textOf(vendor)).toContain('7 bookings received');
    expect(textOf(vendor)).toContain('Never signed in');
    const business = Array.from(vendor.querySelectorAll('a')).find((a) => textOf(a) === 'Business: Studio Nine');
    expect(business?.getAttribute('href')).toBe('/admin/vendors/9');

    expect(currentChoice(root, 'Show users by role')).toBe('All');
    expect(currentChoice(root, 'Show users by account status')).toBe('All');
  });

  it('words a count of one in the singular and two in the plural', async () => {
    create();
    let root = await load([adminUser(2, { bookingCount: 1 })]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('1 user');
    expect(textOf(row(root, 'User 2'))).toContain('1 booking made');
    expect(textOf(row(root, 'User 2'))).not.toContain('1 bookings');

    fixture.componentRef.setInput('role', 'VENDOR');
    fixture.detectChanges();
    root = await load([
      adminUser(3, { role: 'VENDOR', vendorProfileId: 9, bookingCount: 1 }),
      adminUser(4, { role: 'VENDOR', vendorProfileId: 10, bookingCount: 2 }),
    ]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('2 users');
    expect(textOf(row(root, 'User 3'))).toContain('1 booking received');
    expect(textOf(row(root, 'User 3'))).not.toContain('1 bookings');
    expect(textOf(row(root, 'User 4'))).toContain('2 bookings received');
  });

  it('uses the Hindi singular for one booking', async () => {
    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
    create();
    const root = await load([
      adminUser(2, { bookingCount: 1 }),
      adminUser(3, { bookingCount: 2 }),
      adminUser(4, { role: 'VENDOR', vendorProfileId: 9, bookingCount: 1 }),
      adminUser(5, { role: 'VENDOR', vendorProfileId: 10, bookingCount: 2 }),
    ]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('4 यूज़र');
    expect(textOf(row(root, 'User 2'))).toContain('1 बुकिंग की');
    expect(textOf(row(root, 'User 2'))).not.toContain('1 बुकिंग कीं');
    expect(textOf(row(root, 'User 3'))).toContain('2 बुकिंग कीं');
    expect(textOf(row(root, 'User 4'))).toContain('1 बुकिंग मिली');
    expect(textOf(row(root, 'User 4'))).not.toContain('1 बुकिंग मिलीं');
    expect(textOf(row(root, 'User 5'))).toContain('2 बुकिंग मिलीं');
  });

  it('sends the role, status, search and page from the address bar', async () => {
    create({ role: 'VENDOR', status: 'SUSPENDED', q: '  meera ', page: '2' });
    const req = expectList();
    expect(req.request.params.get('role')).toBe('VENDOR');
    expect(req.request.params.get('status')).toBe('SUSPENDED');
    expect(req.request.params.get('q')).toBe('meera');
    expect(req.request.params.get('page')).toBe('1');
    req.flush(ok(pageOf([adminUser(4, { role: 'VENDOR', status: 'SUSPENDED' })], { page: 1, totalPages: 3, totalItems: 41 })));
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('Page 2 of 3');
    expect(currentChoice(root, 'Show users by role')).toBe('Vendor');
    expect(currentChoice(root, 'Show users by account status')).toBe('Suspended');
    expect((root.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('meera');
  });

  it('ignores unknown filters', () => {
    create({ role: 'ROOT', status: 'BANNED' });
    const req = expectList();
    expect(req.request.params.has('role')).toBe(false);
    expect(req.request.params.has('status')).toBe(false);
    req.flush(ok(pageOf([])));
  });

  it('says plainly when this server has no admin users API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([adminUser(2)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('User 2');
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

  it('words the empty state for no users, filters and a search', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No users yet');

    fixture.componentRef.setInput('role', 'ADMIN');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No users with these filters');

    fixture.componentRef.setInput('q', 'zzz');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No users match your search');
  });

  it('never offers actions on the signed-in admin', async () => {
    create();
    const root = await load([adminUser(1, { fullName: 'Meera Admin', role: 'ADMIN' }), adminUser(5, { role: 'ADMIN' })]);

    const self = row(root, 'Meera Admin');
    expect(textOf(self)).toContain('This is you');
    expect(textOf(self)).toContain("You can't change your own account here.");
    expect(self.querySelector('button')).toBeNull();
    expect(textOf(self)).not.toContain('bookings made');
    expect(hasButton(row(root, 'User 5'), 'Suspend')).toBe(true);
  });

  it('needs a reason to suspend, then sends it and reloads', async () => {
    create();
    let root = await load([adminUser(2)]);
    const notices = TestBed.inject(NoticeService);

    buttonNamed(row(root, 'User 2'), 'Suspend').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'User 2');
    expect(textOf(panel)).toContain("Suspend User 2? They won't be able to sign in");
    expect(textOf(panel)).toContain('Reason for suspending');
    const form = panel.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'User 2'))).toContain('Write a reason of 3 to 500 characters.');

    typeInto(row(root, 'User 2').querySelector('textarea')!, '  Fake account  ');
    form.dispatchEvent(new Event('submit'));
    const patch = http.expectOne('/api/admin/users/2/status');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ status: 'SUSPENDED', reason: 'Fake account' });
    patch.flush(ok(adminUser(2, { status: 'SUSPENDED' })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.users.done.SUSPENDED');
    expectList().flush(ok(pageOf([adminUser(2, { status: 'SUSPENDED' })])));
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'User 2'))).toContain('Suspended');
    expect(row(root, 'User 2').querySelector('form')).toBeNull();
  });

  it('reactivates without a reason', async () => {
    create();
    let root = await load([adminUser(2, { status: 'SUSPENDED' })]);
    const notices = TestBed.inject(NoticeService);

    expect(hasButton(row(root, 'User 2'), 'Suspend')).toBe(false);
    buttonNamed(row(root, 'User 2'), 'Reactivate').click();
    root = await renderFixture(fixture);
    const panel = row(root, 'User 2');
    expect(textOf(panel)).toContain('Reactivate User 2? They can sign in again.');
    expect(panel.querySelector('textarea')).toBeNull();

    const confirm = Array.from(panel.querySelectorAll('button')).filter((b) => textOf(b) === 'Reactivate');
    confirm[confirm.length - 1].click();
    const patch = http.expectOne('/api/admin/users/2/status');
    expect(patch.request.body).toEqual({ status: 'ACTIVE', reason: null });
    patch.flush(ok(adminUser(2)));
    fixture.detectChanges();
    expect(notices.current()?.key).toBe('admin.users.done.ACTIVE');
    expectList().flush(ok(pageOf([adminUser(2)])));
  });

  it("explains when the server refuses to change the admin's own account", async () => {
    create();
    let root = await load([adminUser(2, { status: 'SUSPENDED' })]);

    buttonNamed(row(root, 'User 2'), 'Reactivate').click();
    root = await renderFixture(fixture);
    const confirm = Array.from(row(root, 'User 2').querySelectorAll('button')).filter((b) => textOf(b) === 'Reactivate');
    confirm[confirm.length - 1].click();
    http
      .expectOne('/api/admin/users/2/status')
      .flush(fail('CANNOT_CHANGE_SELF', 'Admins cannot change their own status.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const alert = row(root, 'User 2').querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain("You can't change your own account here.");
    expect(hasButton(alert, 'Refresh')).toBe(false);
  });

  it('offers a refresh when the user has already changed', async () => {
    create();
    let root = await load([adminUser(2)]);

    buttonNamed(row(root, 'User 2'), 'Suspend').click();
    root = await renderFixture(fixture);
    typeInto(row(root, 'User 2').querySelector('textarea')!, 'Spam');
    (row(root, 'User 2').querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    http
      .expectOne('/api/admin/users/2/status')
      .flush(fail('CONCURRENT_UPDATE', 'Changed by someone else.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const alert = row(root, 'User 2').querySelector('[role="alert"]') as HTMLElement;
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    expectList().flush(ok(pageOf([adminUser(2)])));
    root = await renderFixture(fixture);
    expect(row(root, 'User 2').querySelector('form')).toBeNull();
  });

  it('closes the panel without sending anything', async () => {
    create();
    let root = await load([adminUser(2)]);

    buttonNamed(row(root, 'User 2'), 'Suspend').click();
    root = await renderFixture(fixture);
    buttonNamed(row(root, 'User 2'), 'Go back').click();
    root = await renderFixture(fixture);
    expect(row(root, 'User 2').querySelector('form')).toBeNull();
  });
});
