import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { testVendorCard } from '../../../testing/fixtures';
import { ok, provideTestUi } from '../../../testing/test-providers';
import { MAP_CONSENT_KEY } from '../../core/geo/map-config';
import { VendorsPage, pageWindow, parsePageParam } from './vendors.page';

describe('parsePageParam', () => {
  it('reads a positive whole page number', () => {
    expect(parsePageParam('1')).toBe(1);
    expect(parsePageParam('12')).toBe(12);
  });

  it('falls back to page 1 for anything invalid', () => {
    for (const value of [undefined, null, '', '0', '-3', '2.5', 'abc', '99999999']) {
      expect(parsePageParam(value)).toBe(1);
    }
  });
});

describe('pageWindow', () => {
  it('lists every page when there are few', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageWindow(1, 0)).toEqual([]);
  });

  it('shows the first, last and neighbouring pages with gaps', () => {
    expect(pageWindow(1, 12)).toEqual([1, 2, null, 12]);
    expect(pageWindow(5, 12)).toEqual([1, null, 4, 5, 6, null, 12]);
    expect(pageWindow(12, 12)).toEqual([1, null, 11, 12]);
  });

  it('does not show a gap between adjacent pages', () => {
    expect(pageWindow(3, 12)).toEqual([1, 2, 3, 4, null, 12]);
  });
});

describe('VendorsPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  async function open(url: string): Promise<void> {
    harness = await RouterTestingHarness.create(url);
    http.expectOne('/api/categories/vendors').flush(ok([]));
    http.expectOne('/api/categories/events').flush(ok([]));
  }

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectSearch(): TestRequest {
    return http.expectOne((r) => r.url === '/api/vendors');
  }

  function empty() {
    return ok({ items: [], page: 0, size: 12, totalItems: 0, totalPages: 0 });
  }

  function type(root: HTMLElement, selector: string, value: string): void {
    const input = root.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'vendors', component: VendorsPage }], withComponentInputBinding()),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends only valid filters from the address bar to the API', async () => {
    await open('/vendors?q=%20dj%20&minPrice=90000&maxPrice=10000&guests=0&rating=4.5&sort=bogus&page=2');
    const req = expectSearch();
    const params = Object.fromEntries(req.request.params.keys().map((k) => [k, req.request.params.get(k)]));
    expect(params).toEqual({ q: 'dj', minPrice: '10000', maxPrice: '90000', rating: '4.5', page: '1', size: '12' });
    req.flush(empty());
  });

  it('explains that the rating filter hides vendors without reviews', async () => {
    await open('/vendors?rating=4');
    expectSearch().flush(empty());
    const root = await render();
    expect(root.textContent).toContain('No vendor has reviews yet, so the rating filter hides everyone.');
  });

  it('stops a reversed budget before it reaches the address bar', async () => {
    await open('/vendors');
    expectSearch().flush(empty());
    let root = await render();
    const router = TestBed.inject(Router);

    type(root, '#vf-min', '90000');
    type(root, '#vf-max', '10000');
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    root = await render();

    expect(root.querySelector('#vf-max-error')?.textContent).toContain('Max budget must be at least the min budget.');
    expect(router.url).toBe('/vendors');
    http.expectNone((r) => r.url === '/api/vendors');
  });

  it('applies a valid budget and starts again from page 1', async () => {
    await open('/vendors?page=3');
    expectSearch().flush(empty());
    const root = await render();
    const router = TestBed.inject(Router);

    type(root, '#vf-min', '₹10,000');
    type(root, '#vf-guests', '150');
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await render();

    expect(router.url).toBe('/vendors?minPrice=10000&guests=150');
    const req = expectSearch();
    expect(req.request.params.get('minPrice')).toBe('10000');
    expect(req.request.params.get('guests')).toBe('150');
    expect(req.request.params.get('page')).toBe('0');
    req.flush(empty());
  });

  it('switches to a map of the results by city, filters from it and switches back', async () => {
    localStorage.removeItem(MAP_CONSENT_KEY);
    await open('/vendors?page=2');
    expectSearch().flush(
      ok({
        items: [testVendorCard('a', { city: 'Pune' }), testVendorCard('b', { city: 'Delhi' })],
        page: 1,
        size: 12,
        totalItems: 14,
        totalPages: 2,
      }),
    );
    let root = await render();
    const router = TestBed.inject(Router);
    const viewButton = (name: string) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('[role="group"] button')).find(
        (b) => b.textContent?.trim() === name,
      )!;
    expect(viewButton('List').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[data-testid="results-map"]')).toBeNull();

    root.querySelector<HTMLButtonElement>('[data-testid="view-map"]')!.click();
    root = await render();
    // Only the view changed, so the same page of results stays and isn't fetched again. The map
    // asks for vendor pins around each city on the page, with the same filters (none here).
    expect(router.url).toBe('/vendors?page=2&view=map');
    const pinRequests = http.match((r) => r.url === '/api/vendors/map');
    expect(pinRequests.map((r) => r.request.params.keys())).toEqual([['bbox'], ['bbox']]);
    expect(pinRequests.map((r) => r.request.params.get('bbox'))).toEqual([
      '76.7100,28.1100,77.7100,29.1100',
      '73.3600,18.0200,74.3600,19.0200',
    ]);
    // A failed area leaves its cities without pins; the rest still show.
    pinRequests[0].flush(null, { status: 500, statusText: 'Server Error' });
    pinRequests[1].flush(
      ok({
        pins: [
          {
            slug: 'a',
            businessName: 'Pune Beats',
            primaryCategory: testVendorCard('a').primaryCategory,
            city: 'Pune',
            location: { latitude: 18.52, longitude: 73.86, precision: 'AREA' },
            demo: false,
          },
        ],
        truncated: false,
      }),
    );
    root = await render();
    expect(root.querySelector('[data-testid="results-map-located"]')?.textContent).toContain(
      '1 of these vendors shows where they are.',
    );
    expect(viewButton('Map').getAttribute('aria-pressed')).toBe('true');
    const map = root.querySelector('[data-testid="results-map"]')!;
    expect(map.querySelector('[data-testid="map-consent"]')).not.toBeNull();
    expect(root.querySelectorAll('ev-vendor-card').length).toBeGreaterThan(0);

    const delhi = Array.from(map.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')).find((b) =>
      b.textContent?.includes('Delhi'),
    )!;
    delhi.click();
    root = await render();
    expect(router.url).toBe('/vendors?view=map&city=Delhi');
    const req = expectSearch();
    expect(req.request.params.get('city')).toBe('Delhi');
    req.flush(empty());

    root = await render();
    viewButton('List').click();
    await render();
    expect(router.url).toBe('/vendors?city=Delhi');
  });
});
