import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminVendorDetail } from '../../core/api/admin.models';
import { NoticeService } from '../../core/notice/notice.service';
import { activity, buttonNamed, hasButton, renderFixture, seedAdminSession, textOf, typeInto, vendorDetail } from './admin-testing';
import { AdminVendorDetailPage } from './admin-vendor-detail.page';

describe('AdminVendorDetailPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminVendorDetailPage>;

  function create(id: string | undefined): void {
    fixture = TestBed.createComponent(AdminVendorDetailPage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
  }

  function expectVendor(id = 5): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === `/api/admin/vendors/${id}`);
  }

  async function load(vendor: AdminVendorDetail = vendorDetail(5)): Promise<HTMLElement> {
    expectVendor(vendor.id).flush(ok(vendor));
    return renderFixture(fixture);
  }

  /** The card whose heading reads `title`. */
  function section(root: HTMLElement, title: string): HTMLElement {
    const found = Array.from(root.querySelectorAll('section')).find((s) => textOf(s.querySelector('h2')) === title);
    if (!found) {
      throw new Error(`No section titled ${title}`);
    }
    return found as HTMLElement;
  }

  /** The last button with this label: the confirm button sits below the action buttons. */
  function confirmButton(root: HTMLElement, label: string): HTMLButtonElement {
    const buttons = Array.from(root.querySelectorAll('button')).filter((b) => textOf(b) === label);
    return buttons[buttons.length - 1] as HTMLButtonElement;
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminVendorDetailPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('loads the vendor from the address and shows the whole profile', async () => {
    create('5');
    const root = await load();

    expect(root.querySelector('a')?.getAttribute('href')).toBe('/admin/vendors');
    expect(textOf(root.querySelector('h1'))).toBe('Studio 5');
    expect(textOf(root)).toContain('Candid wedding stories');
    expect(textOf(root)).toContain('Pending review');
    expect(textOf(root)).not.toContain('Account suspended');
    expect(textOf(root)).not.toContain('Featured');
    expect(textOf(root)).not.toContain('Demo data');
    expect(textOf(root)).toContain('2 services · 3 packages');
    expect(textOf(root)).toContain('Joined 10 Dec 2026');

    const contact = section(root, 'Owner and contact');
    expect(textOf(contact)).toContain('Owner 5');
    expect(contact.querySelector('a[href="mailto:owner5@example.com"]')).not.toBeNull();
    expect(contact.querySelector('a[href="tel:+919876543210"]')).not.toBeNull();
    expect(textOf(contact)).toContain('12 MI Road, Jaipur');

    const business = section(root, 'Business details');
    expect(textOf(business)).toContain('Photography');
    expect(textOf(business)).toContain('₹25,000');
    expect(textOf(business)).toContain('6');
    expect(textOf(business)).toContain('Jaipur');
    expect(textOf(business)).toContain('Udaipur');
    expect(textOf(business)).toContain('Advance refundable up to 30 days before.');
    expect(textOf(section(root, 'About'))).toContain('We photograph weddings and family events across Rajasthan.');

    const links = Array.from(section(root, 'Online').querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com/', 'https://www.instagram.com/studio.example/']);
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')?.split(' ')).toContain('noopener');
    }
    expect(textOf(links[0])).toContain('example.com');
    expect(textOf(links[1])).toContain('@studio.example');

    expect(textOf(section(root, 'Rating'))).toContain('No reviews yet');
    expect(textOf(section(root, 'Bookings by status'))).toContain('No bookings yet.');
    expect(textOf(section(root, 'Decision history'))).toContain('No decisions recorded yet.');
  });

  it('shows ratings, bookings by status and the decision history', async () => {
    create('5');
    const root = await load(
      vendorDetail(5, {
        demo: true,
        featured: true,
        accountStatus: 'SUSPENDED',
        verificationStatus: 'APPROVED',
        verifiedAt: '2026-12-12T09:00:00Z',
        ratingAvg: 4.66,
        reviewCount: 12,
        startingPrice: 650,
        startingPriceUnit: 'PER_GUEST',
        website: 'javascript:alert(1)',
        instagram: null,
        bookingsByStatus: { COMPLETED: 4, REQUESTED: 2, CANCELLED: 0 },
        history: [
          activity(2, { action: 'VENDOR_SUSPENDED', admin: null, details: { reason: 'Fake reviews' } }),
          activity(1, { action: 'SOMETHING_NEW' }),
        ],
      }),
    );

    expect(textOf(root)).toContain('Approved');
    expect(textOf(root)).toContain('Account suspended');
    expect(textOf(root)).toContain('Featured');
    expect(textOf(root)).toContain('Demo data');
    expect(textOf(root)).toContain('Verified 12 Dec 2026');
    expect(textOf(section(root, 'Business details'))).toContain('₹650 / guest');
    expect(textOf(section(root, 'Rating'))).toContain('4.7 out of 5 from 12 reviews');

    const online = section(root, 'Online');
    expect(online.querySelector('a')).toBeNull();
    expect(textOf(online)).toContain('No website or Instagram');

    const rows = Array.from(section(root, 'Bookings by status').querySelectorAll('dl > div')).map((d) => textOf(d));
    expect(rows).toEqual(['Requested 2', 'Completed 4']);

    const entries = Array.from(section(root, 'Decision history').querySelectorAll('li')).map((li) => textOf(li));
    expect(entries.length).toBe(2);
    expect(entries[0]).toContain('Suspended');
    expect(entries[0]).toContain('An admin ·');
    expect(entries[0]).toContain('Reason: Fake reviews');
    expect(entries[1]).toContain('SOMETHING_NEW');
    expect(entries[1]).toContain('Meera Admin ·');
    expect(entries[1]).not.toContain('Reason:');
  });

  it('words a rating from one review in the singular', async () => {
    create('5');
    const root = await load(vendorDetail(5, { ratingAvg: 4, reviewCount: 1 }));
    expect(textOf(section(root, 'Rating'))).toContain('4.0 out of 5 from 1 review');
    expect(textOf(section(root, 'Rating'))).not.toContain('1 reviews');
  });

  it('shows the not-found panel for an address without a usable id, and sends nothing', async () => {
    for (const id of ['abc', '0', '-3', '2.5', undefined]) {
      create(id);
      const root = await renderFixture(fixture);
      expect(textOf(root)).toContain("This vendor wasn't found, or this server doesn't have the admin vendor API yet");
      expect(hasButton(root, 'Check again')).toBe(false);
      const back = Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'));
      expect(back.every((href) => href === '/admin/vendors')).toBe(true);
      fixture.destroy();
    }
  });

  it('says plainly when the vendor or the admin vendor API is missing, and can check again', async () => {
    create('5');
    expectVendor().flush(fail('NOT_FOUND', 'No vendor with id 5.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This vendor wasn't found, or this server doesn't have the admin vendor API yet");
    expect(root.querySelector('[role="alert"]')).toBeNull();
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    root = await load();
    expect(textOf(root.querySelector('h1'))).toBe('Studio 5');
  });

  it('offers a retry when loading fails for another reason', async () => {
    create('5');
    expectVendor().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(textOf(root)).not.toContain("wasn't found");
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    await load();
  });

  it('shows only the actions the server allows', async () => {
    create('5');
    let root = await load(vendorDetail(5, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] }));
    let decision = section(root, 'Decision');
    expect(hasButton(decision, 'Suspend')).toBe(true);
    expect(hasButton(decision, 'Approve')).toBe(false);
    expect(hasButton(decision, 'Reject')).toBe(false);
    expect(hasButton(decision, 'Reinstate')).toBe(false);

    fixture.destroy();
    create('6');
    root = await load(vendorDetail(6, { actions: [] }));
    decision = section(root, 'Decision');
    expect(decision.querySelector('button')).toBeNull();
    expect(textOf(decision)).toContain("There's nothing to decide for this vendor right now.");
  });

  it('approves after confirming, then reloads the vendor', async () => {
    create('5');
    let root = await load();
    const notices = TestBed.inject(NoticeService);

    buttonNamed(section(root, 'Decision'), 'Approve').click();
    root = await renderFixture(fixture);
    const decision = section(root, 'Decision');
    expect(textOf(decision)).toContain('Approve Studio 5? Their profile and packages will appear in the marketplace.');
    expect(decision.querySelector('textarea')).toBeNull();

    confirmButton(decision, 'Approve').click();
    const post = http.expectOne('/api/admin/vendors/5/approve');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ reason: null });
    post.flush(ok(vendorDetail(5, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.vendors.done.APPROVE');
    expect(notices.current()?.params).toEqual({ name: 'Studio 5' });
    root = await load(vendorDetail(5, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] }));
    expect(textOf(root)).toContain('Approved');
    expect(section(root, 'Decision').querySelector('form')).toBeNull();
  });

  it('needs a reason to suspend, and sends it', async () => {
    create('5');
    let root = await load(vendorDetail(5, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] }));

    buttonNamed(section(root, 'Decision'), 'Suspend').click();
    root = await renderFixture(fixture);
    const form = section(root, 'Decision').querySelector('form') as HTMLFormElement;
    expect(textOf(section(root, 'Decision'))).toContain('Reason (the vendor will see this)');
    form.dispatchEvent(new Event('submit'));
    root = await renderFixture(fixture);
    expect(textOf(section(root, 'Decision'))).toContain('Write a reason of 3 to 500 characters.');

    typeInto(section(root, 'Decision').querySelector('textarea')!, '  Several fake reviews  ');
    form.dispatchEvent(new Event('submit'));
    const post = http.expectOne('/api/admin/vendors/5/suspend');
    expect(post.request.body).toEqual({ reason: 'Several fake reviews' });
    post.flush(ok(vendorDetail(5, { verificationStatus: 'SUSPENDED', actions: ['REINSTATE'] })));
    fixture.detectChanges();
    await load(vendorDetail(5, { verificationStatus: 'SUSPENDED', actions: ['REINSTATE'] }));
  });

  it('explains a clash with another admin and offers a refresh', async () => {
    create('5');
    let root = await load();

    buttonNamed(section(root, 'Decision'), 'Approve').click();
    root = await renderFixture(fixture);
    confirmButton(section(root, 'Decision'), 'Approve').click();
    http
      .expectOne('/api/admin/vendors/5/approve')
      .flush(fail('INVALID_VERIFICATION_TRANSITION', 'Already approved.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const alert = section(root, 'Decision').querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain("That vendor's status has already changed.");
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    root = await load(vendorDetail(5, { verificationStatus: 'APPROVED', actions: ['SUSPEND'] }));
    expect(section(root, 'Decision').querySelector('[role="alert"]')).toBeNull();
  });

  it('cancels without sending anything', async () => {
    create('5');
    let root = await load();

    buttonNamed(section(root, 'Decision'), 'Reject').click();
    root = await renderFixture(fixture);
    expect(section(root, 'Decision').querySelector('form')).not.toBeNull();
    buttonNamed(section(root, 'Decision'), 'Go back').click();
    root = await renderFixture(fixture);
    expect(section(root, 'Decision').querySelector('form')).toBeNull();
  });
});
