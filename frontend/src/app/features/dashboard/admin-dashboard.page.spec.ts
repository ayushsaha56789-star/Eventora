import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ok, provideTestUi } from '../../../testing/test-providers';
import { AdminStats } from '../../core/api/api.models';
import { renderFixture, seedAdminSession, textOf } from '../admin/admin-testing';
import { ADMIN_TOOLS, AdminDashboardPage, toBars } from './admin-dashboard.page';

describe('toBars', () => {
  it('turns counts into rounded percentages, keeping the key order', () => {
    const rows = toBars(['CUSTOMER', 'VENDOR', 'ADMIN'] as const, { CUSTOMER: 2, VENDOR: 1 }, () => 'bg-x');
    expect(rows).toEqual([
      { key: 'CUSTOMER', count: 2, percent: 67, barClass: 'bg-x' },
      { key: 'VENDOR', count: 1, percent: 33, barClass: 'bg-x' },
      { key: 'ADMIN', count: 0, percent: 0, barClass: 'bg-x' },
    ]);
  });

  it('handles an empty total without dividing by zero', () => {
    expect(toBars(['A', 'B'] as const, {}, (k) => `bar-${k}`).map((r) => [r.percent, r.barClass])).toEqual([
      [0, 'bar-A'],
      [0, 'bar-B'],
    ]);
  });
});

describe('AdminDashboardPage', () => {
  const stats: AdminStats = {
    totalUsers: 12,
    usersByRole: { CUSTOMER: 8, VENDOR: 3, ADMIN: 1 },
    vendorsByStatus: { PENDING: 2, APPROVED: 1 },
    eventCategories: 9,
    vendorCategories: 14,
    demoUsers: 0,
  };

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminDashboardPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  async function render(value: AdminStats): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(AdminDashboardPage);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/admin/stats').flush(ok(value));
    return renderFixture(fixture);
  }

  it('links the pending-vendor note to the verification queue', async () => {
    const root = await render(stats);

    expect(textOf(root)).toContain('Vendors waiting for review: 2.');
    const link = Array.from(root.querySelectorAll('a')).find((a) => textOf(a) === 'Review them');
    expect(link?.getAttribute('href')).toBe('/admin/vendors');
    expect(textOf(root)).not.toContain('coming soon');
  });

  it('hides the note when nobody is waiting', async () => {
    const root = await render({ ...stats, vendorsByStatus: { APPROVED: 3 } });
    expect(textOf(root)).not.toContain('Vendors waiting for review');
  });

  it('offers a shortcut to every admin tool', async () => {
    const root = await render(stats);

    const section = root.querySelector('[aria-labelledby="ad-tools"]') as HTMLElement;
    const hrefs = Array.from(section.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(ADMIN_TOOLS.map((t) => t.link));
    expect(textOf(section)).toContain('Vendor approvals');
    expect(textOf(section)).toContain('Activity log');
  });
});
