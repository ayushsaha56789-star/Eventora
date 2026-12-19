import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { EventCategoryDetail } from '../../core/api/api.models';
import { testCategory, testEventCategory, testVendorCard } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { EventGuidePage } from './event-guide.page';

function guide(changes: Partial<EventCategoryDetail> = {}): EventCategoryDetail {
  return {
    category: testEventCategory('sangeet', { name: 'Sangeet Night', trending: true }),
    suggestedServices: [
      { vendorCategory: testCategory('decorators', { name: 'Decorators' }), essential: false, defaultBudgetPercent: 25 },
      { vendorCategory: testCategory('djs', { name: 'DJs' }), essential: true, defaultBudgetPercent: 40 },
    ],
    budgetSplitIsEstimate: true,
    ...changes,
  };
}

function page<T>(items: T[]) {
  return { items, page: 0, size: 3, totalItems: items.length, totalPages: items.length ? 1 : 0 };
}

describe('EventGuidePage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  async function open(code = 'sangeet'): Promise<void> {
    harness = await RouterTestingHarness.create(`/events/${code}`);
  }

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function expectVendors(): TestRequest {
    return http.expectOne(
      (r) => r.url === '/api/vendors' && r.params.get('eventType') === 'sangeet' && r.params.get('size') === '3',
    );
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'events/:code', component: EventGuidePage }], withComponentInputBinding()),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('shows the services with essentials first, a sample budget split and the checklist', async () => {
    await open();
    http.expectOne('/api/categories/events/sangeet').flush(ok(guide()));
    await render();
    expectVendors().flush(ok(page([testVendorCard('beat-bazaar')])));
    const root = await render();

    expect(root.querySelector('h1')?.textContent).toContain('Sangeet Night');
    expect(document.title).toBe('Sangeet Night · Eventora');

    const services = root.querySelector('[aria-labelledby="guide-services-title"]') as HTMLElement;
    const serviceNames = Array.from(services.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(serviceNames).toEqual(['DJs', 'Decorators']);

    const budget = root.querySelector('#guide-budget') as HTMLElement;
    expect(budget.textContent).toContain('₹60,000');
    expect(budget.textContent).toContain('₹37,500');

    expect(root.textContent).toContain('Shortlist and compare DJs options');
    expect(root.textContent).not.toContain('Shortlist and compare Decorators options');
    expect(root.textContent).toContain('Beat Bazaar DJs');
  });

  it('recalculates the split from a preset', async () => {
    await open();
    http.expectOne('/api/categories/events/sangeet').flush(ok(guide()));
    await render();
    expectVendors().flush(ok(page([])));
    let root = await render();

    const preset = Array.from(root.querySelectorAll<HTMLButtonElement>('#guide-budget button')).find(
      (b) => b.textContent?.trim() === '₹50,000',
    );
    preset!.click();
    root = await render();

    expect(preset!.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('#guide-budget')?.textContent).toContain('₹20,000');
    expect(root.textContent).toContain('No vendors listed yet');
  });

  it('says when the event type does not exist, without loading vendors', async () => {
    await open('unknown');
    http
      .expectOne('/api/categories/events/unknown')
      .flush(fail('NOT_FOUND', 'Event category not found.'), { status: 404, statusText: 'Not Found' });
    const root = await render();

    expect(root.textContent).toContain("We couldn't find this event type");
    http.expectNone((r) => r.url === '/api/vendors');
  });
});
