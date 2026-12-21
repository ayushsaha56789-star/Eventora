import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VendorDashboard } from '../../../core/api/api.models';
import { MyService } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { testCategory, testVendorDetail } from '../../../../testing/fixtures';
import { testMyPackage, testMyService, testVendorDashboard } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { StudioServicesPage } from './studio-services.page';

const LIST = '/api/vendors/me/services';
const DASHBOARD = '/api/vendors/me';
const PENDING = fail('NOT_FOUND', 'No endpoint matches this path.');
const NOT_FOUND = { status: 404, statusText: 'Not Found' };

function services(): MyService[] {
  return [
    testMyService(1, { title: 'Wedding DJ' }),
    testMyService(2, { title: 'Sangeet lights', active: false, category: testCategory('lighting'), packages: [] }),
  ];
}

describe('StudioServicesPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<StudioServicesPage>;
  let root: HTMLElement;

  function el<T extends HTMLElement = HTMLElement>(selector: string): T {
    return root.querySelector(selector) as T;
  }

  function button(label: string, within: ParentNode = root): HTMLButtonElement {
    const found = Array.from(within.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(label));
    if (!found) {
      throw new Error(`No button "${label}"`);
    }
    return found;
  }

  /**
   * Lets responses land and the page render. Not `whenStable`: a resource still loading (a request
   * the test hasn't answered yet) keeps the app unstable on purpose.
   */
  async function settle(): Promise<void> {
    for (let i = 0; i < 2; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  }

  async function start(): Promise<void> {
    fixture = TestBed.createComponent(StudioServicesPage);
    root = fixture.nativeElement as HTMLElement;
    await settle();
  }

  async function click(target: HTMLElement): Promise<void> {
    target.click();
    await settle();
  }

  async function open(list: MyService[] = services(), dashboard: VendorDashboard = testVendorDashboard()): Promise<void> {
    await start();
    http.expectOne(LIST).flush(ok(list));
    http.expectOne(DASHBOARD).flush(ok(dashboard));
    await settle();
  }

  /** Every saved change fetches the dashboard again, for the starting price the server works out. */
  async function dashboardReload(dashboard: VendorDashboard = testVendorDashboard()): Promise<void> {
    http.expectOne(DASHBOARD).flush(ok(dashboard));
    await settle();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the services and their packages with the numbers worked out from them', async () => {
    await start();
    expect(el('[role="status"]').textContent).toContain('Loading your services and packages');
    http.expectOne(LIST).flush(ok(services()));
    http.expectOne(DASHBOARD).flush(ok(testVendorDashboard()));
    await settle();

    expect(el('#svc-1-title').textContent).toContain('Wedding DJ');
    expect(el('#pkg-11-name').textContent).toContain('Package 11');
    expect(el('#pkg-12-name').closest('article')?.textContent).toContain('₹40,000');
    expect(el('#svc-2-title').closest('article')?.textContent).toContain('Paused');
    expect(el('#svc-2-title').closest('article')?.textContent).toContain('No packages yet');

    const summary = el('[aria-labelledby="svc-summary"]').textContent ?? '';
    expect(summary).toContain('of 20');
    expect(summary).toContain('2 bookable right now');
    expect(summary).toContain('₹25,000');
    expect(root.querySelector('ev-demo-badge')).toBeNull();

    const switches = root.querySelectorAll<HTMLButtonElement>('button[role="switch"]');
    expect(switches[0].getAttribute('aria-checked')).toBe('true');
    expect(switches[0].textContent).toContain('Wedding DJ');
    expect(el<HTMLButtonElement>('#svc-add').disabled).toBe(false);
    expect(el('a[href="/vendors/beat-bazaar"]').textContent).toContain('See your public profile');
    expect(root.textContent).toContain('Bookings keep their price');
    expect(root.querySelector('ev-pending-feature')).toBeNull();
  });

  it('shows what customers see today while the editing endpoints are not live', async () => {
    await start();
    http.expectOne(LIST).flush(PENDING, NOT_FOUND);
    http.expectOne(DASHBOARD).flush(ok(testVendorDashboard({ serviceCount: 1, packageCount: 2, demo: true })));
    await settle();

    expect(root.querySelector('ev-pending-feature')?.textContent).toContain('Editing services arrives with the next server update');
    http.expectOne('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
    await settle();

    expect(el('#pub-svc-1').textContent).toContain('Wedding DJ');
    expect(el('#pub-pkg-12').textContent).toContain('Sangeet Starter');
    expect(el('#pub-pkg-13').closest('article')?.textContent).toContain('Sample price');
    expect(root.querySelector('ev-demo-badge')).not.toBeNull();
    expect(el('[aria-labelledby="svc-summary"]').textContent).toContain('(sample)');
    expect(root.querySelector('#svc-add')).toBeNull();
    expect(root.querySelector('button[role="switch"]')).toBeNull();
  });

  it("doesn't look up a public profile that isn't approved yet", async () => {
    await start();
    http.expectOne(LIST).flush(PENDING, NOT_FOUND);
    http.expectOne(DASHBOARD).flush(ok(testVendorDashboard({ verificationStatus: 'PENDING', startingPrice: null })));
    await settle();

    http.expectNone('/api/vendors/beat-bazaar');
    expect(root.textContent).toContain("Your profile isn't public yet");
    expect(el('[aria-labelledby="svc-summary"]').textContent).toContain('Not set yet');
    expect(root.querySelector('a[href="/vendors/beat-bazaar"]')).toBeNull();
  });

  it('says when loading fails, and tries again', async () => {
    await start();
    http.expectOne(LIST).flush(fail('INTERNAL_ERROR', 'Boom.'), { status: 500, statusText: 'Server Error' });
    http.expectOne(DASHBOARD).flush(ok(testVendorDashboard()));
    await settle();

    expect(root.textContent).toContain("We couldn't load this");
    expect(root.querySelector('#svc-add')).toBeNull();

    await click(button('Try again'));
    http.expectOne(LIST).flush(ok(services()));
    await settle();

    expect(root.textContent).not.toContain("We couldn't load this");
    expect(el('#svc-1-title').textContent).toContain('Wedding DJ');
  });

  it('pauses a service once the server saves it, then fetches the new starting price', async () => {
    await open();
    await click(root.querySelectorAll<HTMLButtonElement>('button[role="switch"]')[0]);

    const req = http.expectOne('/api/services/1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ title: 'Wedding DJ', description: null, categoryCode: 'djs', active: false });
    expect(TestBed.inject(NoticeService).current()).toBeNull();

    req.flush(ok(testMyService(1, { title: 'Wedding DJ', active: false })));
    await settle();
    expect(TestBed.inject(NoticeService).current()).toEqual(
      expect.objectContaining({ key: 'studioServices.notice.servicePaused', params: { title: 'Wedding DJ' } }),
    );
    expect(el('#svc-1-title').closest('article')?.textContent).toContain('Paused');

    await dashboardReload(testVendorDashboard({ startingPrice: null }));
    expect(el('[aria-labelledby="svc-summary"]').textContent).toContain('Not set yet');
  });

  it("doesn't claim a pause the server can't save yet", async () => {
    await open();
    await click(root.querySelectorAll<HTMLButtonElement>('button[role="switch"]')[0]);
    http.expectOne('/api/services/1').flush(PENDING, NOT_FOUND);
    await settle();

    const article = el('#svc-1-title').closest('article') as HTMLElement;
    expect(article.querySelector('[role="alert"]')?.textContent).toContain('Not saved yet.');
    expect(article.querySelector('button[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    http.expectNone(DASHBOARD);
  });

  it('asks before deleting, and offers to pause a package a booking still uses', async () => {
    await open();
    await click(el('#pkg-11-delete'));

    expect(el('#pkg-11-confirm').textContent).toContain('Delete the package “Package 11”? This can\'t be undone.');
    expect(document.activeElement).toBe(el('#pkg-11-confirm'));
    expect(el('#pkg-11-delete').getAttribute('aria-expanded')).toBe('true');

    await click(button('Yes, delete'));
    const del = http.expectOne('/api/packages/11');
    expect(del.request.method).toBe('DELETE');
    del.flush(fail('PACKAGE_IN_USE', 'Package is used by a booking.'), { status: 409, statusText: 'Conflict' });
    await settle();

    const confirm = el('ev-delete-confirm');
    expect(confirm.textContent).toContain("A booking uses this package, so it can't be deleted.");
    expect(() => button('Yes, delete', confirm)).toThrow();
    await click(button('Pause instead', confirm));

    const put = http.expectOne('/api/packages/11');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(expect.objectContaining({ serviceId: 1, name: 'Package 11', active: false }));
    put.flush(ok(testMyPackage(11, { active: false })));
    await settle();

    expect(root.querySelector('ev-delete-confirm')).toBeNull();
    expect(document.activeElement).toBe(el('#pkg-11-name'));
    expect(el('#pkg-11-name').closest('article')?.textContent).toContain('Paused');
    expect(TestBed.inject(NoticeService).current()).toEqual(
      expect.objectContaining({ key: 'studioServices.notice.packagePaused', params: { name: 'Package 11' } }),
    );
    await dashboardReload();
  });

  it('deletes a service once the server agrees, and keeps it on "No, keep it"', async () => {
    await open();
    await click(el('#svc-2-delete'));
    expect(el('#svc-2-confirm').textContent).toContain('Delete the service “Sangeet lights”?');
    await click(button('No, keep it'));
    expect(root.querySelector('ev-delete-confirm')).toBeNull();
    expect(document.activeElement).toBe(el('#svc-2-delete'));

    await click(el('#svc-1-delete'));
    expect(el('#svc-1-confirm').textContent).toContain('and the packages inside it (2)');
    await click(button('Yes, delete'));
    http.expectOne('/api/services/1').flush(ok(null));
    await settle();

    expect(root.querySelector('#svc-1-title')).toBeNull();
    expect(document.activeElement).toBe(el('#svc-add'));
    expect(TestBed.inject(NoticeService).current()).toEqual(
      expect.objectContaining({ key: 'studioServices.notice.serviceDeleted', params: { title: 'Wedding DJ' } }),
    );
    await dashboardReload();
  });

  it('adds a service and a package through their forms', async () => {
    await open();
    await click(el('#svc-add'));
    expect(document.activeElement).toBe(el('#svc-new-title'));

    const title = el<HTMLInputElement>('#svc-new-title');
    title.value = 'Haldi DJ';
    title.dispatchEvent(new Event('input'));
    await click(button('Add service'));
    const post = http.expectOne('/api/services');
    expect(post.request.body).toEqual(expect.objectContaining({ title: 'Haldi DJ', categoryCode: 'djs' }));
    post.flush(ok(testMyService(7, { title: 'Haldi DJ', packages: [] })));
    await settle();

    expect(root.querySelector('ev-service-form')).toBeNull();
    expect(document.activeElement).toBe(el('#svc-7-title'));
    await dashboardReload();

    await click(el('#svc-7-add-pkg'));
    const name = el<HTMLInputElement>('#svc-7-new-pkg-name');
    const price = el<HTMLInputElement>('#svc-7-new-pkg-price');
    name.value = 'Morning set';
    name.dispatchEvent(new Event('input'));
    price.value = '15000';
    price.dispatchEvent(new Event('input'));
    await click(button('Add package'));
    const pkgPost = http.expectOne('/api/packages');
    expect(pkgPost.request.body).toEqual(expect.objectContaining({ serviceId: 7, name: 'Morning set', price: 15_000 }));
    pkgPost.flush(ok(testMyPackage(70, { name: 'Morning set', price: 15_000 })));
    await settle();

    expect(document.activeElement).toBe(el('#pkg-70-name'));
    expect(el('#svc-7-title').closest('article')?.textContent).toContain('₹15,000');
    await dashboardReload();
  });

  it('stops adding at the limits and says why', async () => {
    const full = Array.from({ length: 20 }, (_, i) =>
      testMyService(i + 1, {
        packages: i === 0 ? Array.from({ length: 12 }, (_, j) => testMyPackage(1000 + j)) : [],
      }),
    );
    await open(full);

    const add = el<HTMLButtonElement>('#svc-add');
    expect(add.disabled).toBe(true);
    expect(add.getAttribute('aria-describedby')).toBe('svc-add-note');
    expect(el('#svc-add-note').textContent).toContain('You have 20 services');

    const addPkg = el<HTMLButtonElement>('#svc-1-add-pkg');
    expect(addPkg.disabled).toBe(true);
    expect(el('#svc-1-pkg-full').textContent).toContain('12 packages is the most one service can hold.');
    expect(el<HTMLButtonElement>('#svc-2-add-pkg').disabled).toBe(false);
  });
});
