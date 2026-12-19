import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { testComparedPackage, testVendorCard } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { CompareStore } from '../../core/compare/compare.store';
import { ComparePage } from './compare.page';

describe('ComparePage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  async function open(url: string): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    return harness.routeNativeElement as HTMLElement;
  }

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectCompare(ids: string): TestRequest {
    return http.expectOne((r) => r.url === '/api/packages/compare' && r.params.get('ids') === ids);
  }

  function rowLabels(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll('tbody th[scope="row"]')).map(
      (th) => th.firstChild?.textContent?.trim() ?? '',
    );
  }

  const dj = testComparedPackage(12, { name: 'Sangeet Starter', price: 25_000, inclusions: ['DJ console'] });
  const lights = testComparedPackage(13, {
    name: 'Glow Night',
    price: 40_000,
    inclusions: ['dj console', 'Fog machine'],
    vendor: testVendorCard('lumen-lights', { businessName: 'Lumen Lights' }),
  });

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'compare', component: ComparePage }], withComponentInputBinding()),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('shows an empty state without calling the API when there are no ids', async () => {
    const root = await open('/compare');
    http.expectNone(() => true);
    expect(root.textContent).toContain('Nothing to compare yet');
    expect(root.querySelector('table')).toBeNull();
  });

  it('compares the packages in the link and highlights what differs', async () => {
    await open('/compare?ids=12,13');
    expectCompare('12,13').flush(ok([dj, lights]));
    const root = await render();

    const headers = Array.from(root.querySelectorAll('thead th')).map((th) => th.textContent ?? '');
    expect(headers[0]).toContain('Sangeet Starter');
    expect(headers[1]).toContain('Glow Night');
    expect(root.textContent).toContain('Rows that differ: 3');
    expect(root.textContent).toContain('Lowest price');
    expect(root.textContent).toContain('Only here');

    // The link's packages become the visitor's picks when the tray is empty.
    expect(TestBed.inject(CompareStore).ids()).toEqual([12, 13]);
  });

  it('can hide the rows that match', async () => {
    await open('/compare?ids=12,13');
    expectCompare('12,13').flush(ok([dj, lights]));
    let root = await render();
    expect(rowLabels(root)).toHaveLength(8);

    const box = root.querySelector('input[type="checkbox"]') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    root = await render();

    expect(rowLabels(root)).toEqual(['Vendor', 'Price', "What's included"]);
  });

  it('says when only the first three ids in a long link are shown', async () => {
    await open('/compare?ids=1,2,3,4');
    expectCompare('1,2,3').flush(ok([testComparedPackage(1), testComparedPackage(2), testComparedPackage(3)]));
    const root = await render();
    expect(root.textContent).toContain('Only the first 3 packages in this link are shown.');
    expect(root.textContent).toContain('These packages match on every row.');
  });

  it('removes a package from the page and the tray', async () => {
    await open('/compare?ids=12,13');
    expectCompare('12,13').flush(ok([dj, lights]));
    const root = await render();
    const router = TestBed.inject(Router);

    (root.querySelector('button[aria-label="Remove Sangeet Starter from comparison"]') as HTMLButtonElement).click();
    await render();
    expectCompare('13').flush(ok([lights]));
    await render();

    expect(router.url).toBe('/compare?ids=13');
    expect(TestBed.inject(CompareStore).ids()).toEqual([13]);
  });

  it('explains when a package in the link is no longer available', async () => {
    await open('/compare?ids=12,999');
    expectCompare('12,999').flush(fail('NOT_FOUND', 'Package not found.'), { status: 404, statusText: 'Not Found' });
    const root = await render();
    expect(root.textContent).toContain("Some of these packages aren't available");
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});
