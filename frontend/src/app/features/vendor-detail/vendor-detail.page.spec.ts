import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { testPackage, testVendorDetail } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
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
    const root = await render();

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
    const root = await render();

    expect(root.querySelector('a[target="_blank"]')).toBeNull();
    expect(root.innerHTML).not.toContain('javascript:');
  });

  it('adds a package to the comparison', async () => {
    await open();
    http
      .expectOne('/api/vendors/beat-bazaar')
      .flush(ok(testVendorDetail({ services: [{ ...testVendorDetail().services[0], packages: [testPackage(12)] }] })));
    const root = await render();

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
    expect((await render()).querySelector('h1')?.textContent).toContain('Beat Bazaar DJs');
  });
});
