import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { testPackage, testVendorDetail } from '../../../testing/fixtures';
import { fail, ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { BusyDay, Role } from '../../core/api/api.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { CompareStore } from '../../core/compare/compare.store';
import { VendorDetailPage } from './vendor-detail.page';

describe('VendorDetailPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  async function open(slug = 'beat-bazaar'): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(`/vendors/${slug}`);
    return harness.routeNativeElement as HTMLElement;
  }

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  /** Answers the busy-days calendar's request for the month it shows. */
  async function flushAvailability(days: BusyDay[] = []): Promise<HTMLElement> {
    const req = http.expectOne((r) => r.url === '/api/vendors/beat-bazaar/availability');
    const params = req.request.params;
    req.flush(ok({ vendorSlug: 'beat-bazaar', from: params.get('from'), to: params.get('to'), days }));
    return render();
  }

  function signInAs(role: Role): void {
    const res = testAuthResponse({ role });
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
    );
  }

  function bookingLinks(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href*="/book"]')).map(
      (a) => a.getAttribute('href') ?? '',
    );
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'vendors/:slug', component: VendorDetailPage }], withComponentInputBinding()),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('shows the profile, its packages and safe links, and names the tab', async () => {
    await open();
    http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
    await render();
    const root = await flushAvailability();

    expect(root.querySelector('h1')?.textContent).toContain('Beat Bazaar DJs');
    expect(root.textContent).toContain('Sangeet Starter');
    expect(root.textContent).toContain('Full Night');
    expect(root.textContent).toContain('Full refund up to 30 days before.');
    expect(document.title).toBe('Beat Bazaar DJs · Eventora');

    const hrefs = Array.from(root.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['https://beatbazaar.example/', 'https://www.instagram.com/beatbazaar/']);
    for (const a of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'))) {
      expect(a.rel).toContain('noopener');
    }
  });

  it('does not link an unsafe website', async () => {
    await open();
    http
      .expectOne('/api/vendors/beat-bazaar')
      .flush(ok(testVendorDetail({ website: 'javascript:alert(1)', instagram: null })));
    await render();
    const root = await flushAvailability();

    expect(root.querySelector('a[target="_blank"]')).toBeNull();
    expect(root.innerHTML).not.toContain('javascript:');
  });

  it('adds a package to the comparison', async () => {
    await open();
    http
      .expectOne('/api/vendors/beat-bazaar')
      .flush(ok(testVendorDetail({ services: [{ ...testVendorDetail().services[0], packages: [testPackage(12)] }] })));
    await render();
    const root = await flushAvailability();

    const toggle = root.querySelector<HTMLButtonElement>('button[aria-label="Compare Package 12"]');
    expect(toggle).not.toBeNull();
    toggle!.click();
    await render();

    expect(TestBed.inject(CompareStore).items()).toEqual([
      { id: 12, name: 'Package 12', vendorName: 'Beat Bazaar DJs', vendorSlug: 'beat-bazaar', demo: true },
    ]);
    expect(toggle!.getAttribute('aria-pressed')).toBe('true');
  });

  it('says when the vendor does not exist', async () => {
    await open('nobody');
    http
      .expectOne('/api/vendors/nobody')
      .flush(fail('NOT_FOUND', 'Vendor not found.'), { status: 404, statusText: 'Not Found' });
    const root = await render();

    expect(root.textContent).toContain("We couldn't find this vendor");
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('offers a retry when the server cannot be reached', async () => {
    await open();
    http.expectOne('/api/vendors/beat-bazaar').error(new ProgressEvent('error'), { status: 0, statusText: '' });
    const root = await render();

    const alert = root.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain("We can't reach Eventora right now");
    (Array.from(alert.querySelectorAll('button')).at(-1) as HTMLButtonElement).click();
    await render();

    http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
    await render();
    expect((await flushAvailability()).querySelector('h1')?.textContent).toContain('Beat Bazaar DJs');
  });

  it('lets a guest start a booking request, for the vendor or for one package', async () => {
    await open();
    http
      .expectOne('/api/vendors/beat-bazaar')
      .flush(ok(testVendorDetail({ services: [{ ...testVendorDetail().services[0], packages: [testPackage(12)] }] })));
    await render();
    const root = await flushAvailability();

    const links = bookingLinks(root);
    expect(links).toContain('/vendors/beat-bazaar/book');
    expect(links).toContain('/vendors/beat-bazaar/book?package=12');
    expect(root.querySelector('a[aria-label="Request a booking for Package 12"]')).not.toBeNull();
    expect(root.textContent).toContain('Sign in or create a free customer account');
  });

  it('lets a signed-in customer request a booking', async () => {
    signInAs('CUSTOMER');
    await open();
    http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
    await render();
    // The favourite button loads the customer's saved vendors.
    http.match('/api/favourites').forEach((r) => r.flush(ok([])));
    const root = await flushAvailability();

    expect(bookingLinks(root)).toContain('/vendors/beat-bazaar/book');
    expect(root.textContent).toContain('nothing is booked until they accept');
  });

  it('does not offer booking to a vendor account', async () => {
    signInAs('VENDOR');
    await open();
    http
      .expectOne('/api/vendors/beat-bazaar')
      .flush(ok(testVendorDetail({ services: [{ ...testVendorDetail().services[0], packages: [testPackage(12)] }] })));
    await render();
    const root = await flushAvailability();

    expect(bookingLinks(root)).toEqual([]);
    expect(root.textContent).toContain('Only customer accounts can request bookings.');
  });

  it("shows the vendor's busy days for this month", async () => {
    await open();
    http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
    await render();
    const req = http.expectOne((r) => r.url === '/api/vendors/beat-bazaar/availability');
    const from = req.request.params.get('from')!;
    expect(from).toMatch(/^\d{4}-\d{2}-01$/);
    req.flush(
      ok({
        vendorSlug: 'beat-bazaar',
        from,
        to: req.request.params.get('to'),
        days: [{ date: from, blocked: true, booked: [] }],
      }),
    );
    const root = await render();

    const section = root.querySelector('#availability') as HTMLElement;
    expect(section.querySelector('h2')?.textContent).toContain("When they're busy");
    expect(section.textContent).toContain("isn't a guarantee");
  });
});
