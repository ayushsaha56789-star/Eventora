import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AiMessage, AiResult } from '../../core/api/ai.models';
import { VendorCard } from '../../core/api/api.models';
import { BudgetTotals } from '../../core/api/planning.models';
import { formatMoney } from '../../core/format/money';
import { AssistantResult } from './assistant-result';

function vendor(slug: string, businessName: string): VendorCard {
  return {
    slug,
    businessName,
    tagline: null,
    city: 'Pune',
    primaryCategory: { code: 'photography', name: 'Photography', description: '', icon: 'camera', imageUrl: null },
    startingPrice: 25_000,
    startingPriceUnit: 'FIXED',
    featured: false,
    ratingAvg: null,
    reviewCount: 0,
    coverImageUrl: null,
    demo: true,
  };
}

function totals(changes: Partial<BudgetTotals> = {}): BudgetTotals {
  return {
    totalBudget: 500_000,
    allocated: 400_000,
    unallocated: 100_000,
    committed: 320_000,
    paid: 120_000,
    pending: 200_000,
    remaining: 180_000,
    usedPercent: 64,
    guestCount: 150,
    budgetPerGuest: 3_333,
    committedPerGuest: 2_133,
    openEstimates: 0,
    ...changes,
  };
}

const CHECKLIST: AiResult = {
  kind: 'CHECKLIST',
  items: [
    { title: 'Book the venue', note: 'Ask about parking', daysBefore: 90, priority: 'HIGH', service: null },
    { title: 'Confirm the caterer', note: null, daysBefore: 0, priority: 'MEDIUM', service: null },
  ],
  appliedAt: null,
};

describe('AssistantResult', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AssistantResult>;

  function render(result: AiResult, inputs: { eventId?: number | null; city?: string | null; canEdit?: boolean } = {}) {
    fixture.componentRef.setInput('result', result);
    fixture.componentRef.setInput('messageId', 42);
    fixture.componentRef.setInput('eventId', inputs.eventId === undefined ? 7 : inputs.eventId);
    fixture.componentRef.setInput('city', inputs.city === undefined ? 'Pune' : inputs.city);
    fixture.componentRef.setInput('canEdit', inputs.canEdit ?? true);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Visible text with one space between elements (the compiler drops whitespace-only nodes). */
  const text = (el: Element | null): string => {
    if (!el) {
      return '';
    }
    const parts: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      parts.push(node.textContent ?? '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };
  const hrefs = (root: HTMLElement) => Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'));

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AssistantResult],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AssistantResult);
  });

  afterEach(() => http.verify());

  it('shows a plan as numbered steps with timing and vendor links', () => {
    const root = render({
      kind: 'PLAN',
      summary: 'Start with the venue.',
      steps: [
        { title: 'Book the venue', detail: 'Good venues go early.', weeksBefore: 12, service: { code: 'venue', name: 'Venues', icon: null } },
        { title: 'Final headcount', detail: null, weeksBefore: 0, service: null },
      ],
    });

    expect(root.textContent).toContain('Start with the venue.');
    const steps = Array.from(root.querySelectorAll('ol > li')).map(text);
    expect(steps[0]).toContain('1 Book the venue Good venues go early. Weeks before: 12 Browse Venues');
    expect(steps[1]).toContain('2 Final headcount Event week');
    expect(hrefs(root)).toEqual(['/vendors?category=venue&city=Pune']);
  });

  it('leaves the city out of vendor links when the event has none', () => {
    const root = render(
      { kind: 'PLAN', summary: null, steps: [{ title: 'Decor', detail: null, weeksBefore: null, service: { code: 'decor', name: 'Decor', icon: null } }] },
      { city: null },
    );
    expect(hrefs(root)).toEqual(['/vendors?category=decor']);
  });

  it('shows a budget split as a sample with the total and a link to the planner', () => {
    const root = render({
      kind: 'BUDGET',
      suggestion: {
        totalBudget: 500_000,
        sample: true,
        rows: [
          { name: 'Venue', service: null, percent: 40, amount: 200_000, essential: true },
          { name: 'Decor', service: null, percent: 10, amount: 50_000, essential: false },
        ],
      },
      notes: ['Book the venue first.'],
    });

    expect(root.textContent).toContain('Sample split based on usual shares. Not a quote.');
    const rows = Array.from(root.querySelectorAll('tbody tr')).map(text);
    expect(rows).toEqual([`Venue Essential 40% ${formatMoney(200_000)}`, `Decor 10% ${formatMoney(50_000)}`]);
    expect(text(root.querySelector('tfoot'))).toBe(`Total budget ${formatMoney(500_000)}`);
    expect(root.textContent).toContain('Book the venue first.');
    expect(hrefs(root)).toEqual(['/app/events/7/budget']);
  });

  it('asks for a total budget when the event has none', () => {
    const root = render({
      kind: 'BUDGET',
      suggestion: { totalBudget: null, sample: true, rows: [{ name: 'Venue', service: null, percent: 40, amount: null, essential: true }] },
      notes: [],
    });
    expect(root.querySelector('tfoot')).toBeNull();
    expect(text(root.querySelector('tbody tr'))).toBe('Venue Essential 40% –');
    expect(root.textContent).toContain('Add a total budget to your event to see amounts.');
  });

  it('shows vendor picks as vendor cards with the reason', () => {
    const root = render({
      kind: 'VENDORS',
      city: 'Pune',
      serviceCode: 'photography',
      picks: [
        { vendor: vendor('lens-and-light', 'Lens and Light'), reason: 'Fits your budget.' },
        { vendor: vendor('pixel-pune', 'Pixel Pune'), reason: null },
      ],
    });

    expect(root.querySelectorAll('ev-vendor-card').length).toBe(2);
    expect(root.textContent).toContain('Lens and Light');
    expect(root.textContent).toContain('Why it fits: Fits your budget.');
    expect(hrefs(root)).toContain('/vendors?city=Pune&category=photography');
    expect(root.textContent).toContain('See all vendors in Pune');
  });

  it('says so when no listed vendor matches', () => {
    const root = render({ kind: 'VENDORS', city: 'Nashik', serviceCode: null, picks: [] });
    expect(root.textContent).toContain('No matching vendors are listed in Nashik yet.');
    expect(hrefs(root)).toEqual(['/vendors?city=Nashik']);
  });

  it('shows themes with their colours and ideas', () => {
    const root = render({
      kind: 'THEMES',
      themes: [{ name: 'Marigold glow', description: 'Warm and festive.', colours: ['Marigold', 'Ivory'], ideas: ['Flower rangoli'] }],
    });
    const card = text(root.querySelector('li'));
    expect(card).toContain('Marigold glow Warm and festive.');
    expect(text(root.querySelector('[aria-label="Colours"]'))).toBe('Marigold Ivory');
    expect(card).toContain('Flower rangoli');
  });

  it('adds checklist tasks once and reports the new message', () => {
    const root = render(CHECKLIST);
    const items = Array.from(root.querySelectorAll('ul > li')).map(text);
    expect(items[0]).toBe('Book the venue Ask about parking High priority Days before: 90');
    expect(items[1]).toBe('Confirm the caterer Medium priority On the day');

    const updated: AiMessage[] = [];
    const added: number[] = [];
    fixture.componentInstance.updated.subscribe((m) => updated.push(m));
    fixture.componentInstance.added.subscribe((n) => added.push(n));

    const button = root.querySelector('button') as HTMLButtonElement;
    expect(text(button)).toBe('Add to my checklist (2)');
    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);

    const req = http.expectOne('/api/ai/messages/42/apply');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    const message: AiMessage = {
      id: 42,
      role: 'ASSISTANT',
      content: '',
      action: 'create-checklist',
      result: { ...CHECKLIST, appliedAt: '2026-12-21T10:00:00Z' },
      source: 'FALLBACK',
      createdAt: '2026-12-21T09:59:00Z',
    };
    req.flush(ok({ added: 2, message }));

    expect(updated).toEqual([message]);
    expect(added).toEqual([2]);
  });

  it('shows why adding the tasks failed and lets the user try again', () => {
    const root = render(CHECKLIST);
    (root.querySelector('button') as HTMLButtonElement).click();
    http
      .expectOne('/api/ai/messages/42/apply')
      .flush(fail('AI_ALREADY_APPLIED', 'Already applied'), { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(root.textContent).toContain('These tasks are already on your checklist.');
    expect((root.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('links to the checklist once the tasks are added', () => {
    const root = render({ ...CHECKLIST, appliedAt: '2026-12-21T10:00:00Z' });
    expect(root.querySelector('button')).toBeNull();
    expect(root.textContent).toContain('Added to your checklist.');
    expect(hrefs(root)).toEqual(['/app/events/7/checklist']);
  });

  it('does not offer to add tasks to a viewer', () => {
    const root = render(CHECKLIST, { canEdit: false });
    expect(root.querySelector('button')).toBeNull();
    expect(root.textContent).toContain('You can view this event but not change its checklist.');
  });

  it('explains the budget with the figures from the server', () => {
    const root = render({ kind: 'BUDGET_EXPLANATION', totals: totals({ remaining: -20_000 }), points: ['Decor is over its share.'] });
    const tiles = Array.from(root.querySelectorAll('dl > div')).map(text);
    expect(tiles).toEqual([
      `Total budget ${formatMoney(500_000)}`,
      `Committed ${formatMoney(320_000)}`,
      `Paid ${formatMoney(120_000)}`,
      `Remaining ${formatMoney(-20_000)}`,
    ]);
    expect(root.querySelectorAll('dd')[3].classList).toContain('text-danger');
    expect(root.textContent).toContain('Decor is over its share.');
    expect(hrefs(root)).toEqual(['/app/events/7/budget']);
  });

  it('shows dashes when the event has no total budget', () => {
    const root = render({
      kind: 'BUDGET_EXPLANATION',
      totals: totals({ totalBudget: null, remaining: null }),
      points: [],
    });
    const values = Array.from(root.querySelectorAll('dd')).map(text);
    expect(values[0]).toBe('–');
    expect(values[3]).toBe('–');
    expect(root.querySelectorAll('dd')[3].classList).not.toContain('text-danger');
  });
});
