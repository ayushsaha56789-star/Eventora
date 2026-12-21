import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { testCategory } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { VendorDashboard } from '../../core/api/api.models';
import { VendorDashboardPage } from './vendor-dashboard.page';

function dashboard(changes: Partial<VendorDashboard> = {}): VendorDashboard {
  return {
    businessName: 'Beat Bazaar DJs',
    slug: 'beat-bazaar',
    tagline: 'Dance floors that never empty',
    city: 'Jaipur',
    verificationStatus: 'APPROVED',
    primaryCategory: testCategory('djs', { name: 'DJs' }),
    categories: [testCategory('djs', { name: 'DJs' })],
    serviceAreas: ['Jaipur'],
    startingPrice: 25_000,
    startingPriceUnit: 'FIXED',
    serviceCount: 2,
    packageCount: 5,
    demo: false,
    ...changes,
  };
}

describe('VendorDashboardPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<VendorDashboardPage>;

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function expectRequestedCount(): TestRequest {
    return http.expectOne(
      (r) => r.url === '/api/bookings' && r.params.get('status') === 'REQUESTED' && r.params.get('size') === '1',
    );
  }

  function newRequestsLink(root: HTMLElement): HTMLAnchorElement | undefined {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('New booking requests'),
    );
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [VendorDashboardPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VendorDashboardPage);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('counts new booking requests and links to them', async () => {
    http.expectOne('/api/vendors/me').flush(ok(dashboard()));
    expectRequestedCount().flush(ok({ items: [], page: 0, size: 1, totalItems: 4, totalPages: 4 }));
    const root = await render();

    const link = newRequestsLink(root);
    expect(link?.getAttribute('href')).toBe('/vendor/bookings?status=REQUESTED');
    expect(link?.textContent).toContain('4');
  });

  it('links every vendor tool and marks none as soon', async () => {
    http.expectOne('/api/vendors/me').flush(ok(dashboard()));
    expectRequestedCount().flush(ok({ items: [], page: 0, size: 1, totalItems: 0, totalPages: 0 }));
    const root = await render();

    const reply = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Reply to booking requests'),
    );
    expect(reply?.getAttribute('href')).toBe('/vendor/bookings');
    expect(root.textContent).toContain('Your tools');
    const hrefs = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).map((a) => a.getAttribute('href'));
    for (const path of ['/vendor/messages', '/vendor/profile', '/vendor/photos', '/vendor/services', '/vendor/calendar', '/vendor/earnings', '/vendor/reviews']) {
      expect(hrefs).toContain(path);
    }
    const soon = Array.from(root.querySelectorAll('.badge')).filter((b) => b.textContent?.trim() === 'Soon');
    expect(soon.length).toBe(0);
  });

  it('still shows the dashboard when the request count cannot be loaded', async () => {
    http.expectOne('/api/vendors/me').flush(ok(dashboard()));
    expectRequestedCount().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await render();

    expect(root.textContent).toContain('Beat Bazaar DJs');
    const link = newRequestsLink(root);
    expect(link?.textContent).toContain('–');
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});
