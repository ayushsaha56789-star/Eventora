import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EventCategory, HomeFeed, VendorCategory } from '../../core/api/api.models';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { HomePage } from './home.page';

const decor: VendorCategory = {
  code: 'decorators',
  name: 'Decorators',
  description: 'Themes, flowers and stage décor.',
  icon: 'sparkles',
  imageUrl: null,
};

const sangeet: EventCategory = {
  code: 'sangeet',
  group: 'WEDDING',
  name: 'Sangeet',
  description: 'Music and dance night.',
  icon: 'eighth-notes',
  imageUrl: null,
  trending: true,
};

function feed(changes: Partial<HomeFeed> = {}): HomeFeed {
  return {
    stats: { approvedVendors: 11, cities: 6, eventCategories: 35, vendorCategories: 16, packages: 24 },
    eventCategories: [sangeet],
    trendingEvents: [sangeet],
    vendorCategories: [decor],
    featuredVendors: [],
    budgetPackages: [],
    demoDataPresent: true,
    ...changes,
  };
}

describe('HomePage', () => {
  let fixture: ComponentFixture<HomePage>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
      // The card lists are built as they near the screen; jsdom has no screen, so tests build them.
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HomePage);
    // Render once; whenStable() would wait for the open requests below.
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function flushBudget(): void {
    http
      .expectOne('/api/categories/events/sangeet')
      .flush(ok({ category: sangeet, suggestedServices: [], budgetSplitIsEstimate: true }));
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows live numbers from GET /api/home and labels demo data', async () => {
    http.expectOne('/api/home').flush(ok(feed()));
    flushBudget();
    await fixture.whenStable();

    const stats = fixture.nativeElement.querySelector('[aria-label="Eventora in numbers"]') as HTMLElement;
    expect(stats).not.toBeNull();
    const numbers = Array.from(stats.querySelectorAll('.sr-only')).map((el) => el.textContent?.trim());
    expect(numbers).toEqual(['11', '6', '35', '16', '24']);
    expect(text()).toContain('Approved vendors');
    expect(text()).toContain("You're looking at demo data");
    expect(text()).toContain('Sangeet');
  });

  it('builds the card lists only when asked (as they near the screen), skeletons until then', async () => {
    http.expectOne('/api/home').flush(ok(feed()));
    flushBudget();
    await fixture.whenStable();

    const blocks = await fixture.getDeferBlocks();
    expect(blocks.length).toBe(4);
    expect(text()).not.toContain('Decorators');
    expect(fixture.nativeElement.querySelectorAll('#services .skeleton').length).toBe(8);

    for (const block of blocks) {
      await block.render(DeferBlockState.Complete);
    }
    expect(text()).toContain('Decorators');
    expect(fixture.nativeElement.querySelector('#services .skeleton')).toBeNull();
    expect(fixture.nativeElement.querySelector('#events ev-event-card')).not.toBeNull();
  });

  it('does not show the demo notice when the data is real', async () => {
    http.expectOne('/api/home').flush(ok(feed({ demoDataPresent: false })));
    flushBudget();
    await fixture.whenStable();

    expect(text()).not.toContain("You're looking at demo data");
  });

  it('shows an error with a retry when the home feed fails', async () => {
    http
      .expectOne('/api/home')
      .flush(fail('INTERNAL_ERROR', 'Something broke.'), { status: 500, statusText: 'Server Error' });
    flushBudget();
    await fixture.whenStable();

    const alert = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement;
    expect(alert?.textContent).toContain("We couldn't load the home page");
    expect(fixture.nativeElement.querySelector('[aria-label="Eventora in numbers"]')).toBeNull();

    const retry = Array.from(alert.querySelectorAll('button')).at(-1) as HTMLButtonElement;
    retry.click();
    fixture.detectChanges();
    http.expectOne('/api/home').flush(ok(feed()));
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(text()).toContain('Approved vendors');
  });

  it('explains a network failure', async () => {
    http.expectOne('/api/home').error(new ProgressEvent('error'), { status: 0, statusText: '' });
    flushBudget();
    await fixture.whenStable();

    expect(text()).toContain("We can't reach Eventora right now");
  });

});
