import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { ok, provideTestUi } from '../../../testing/test-providers';
import { VendorCategory } from '../../core/api/api.models';
import { Budget, BudgetCategory, BudgetPlanRequest, PlanningService } from '../../core/api/planning.models';
import { BudgetPlanForm } from './budget-plan-form';

const DECOR: PlanningService = { code: 'decorators', name: 'Decorators', icon: 'flower-2' };
const BAKERS: PlanningService = { code: 'bakers', name: 'Bakers', icon: 'cake-slice' };
const CATERERS: PlanningService = { code: 'caterers', name: 'Caterers', icon: 'utensils-crossed' };

function serviceType(s: PlanningService): VendorCategory {
  return { code: s.code, name: s.name, description: '', icon: s.icon ?? 'shapes', imageUrl: null };
}

function category(id: number | null, name: string, service: PlanningService | null, allocated: number | null): BudgetCategory {
  return {
    id,
    name,
    service,
    allocated,
    committed: 0,
    paid: 0,
    pending: 0,
    remaining: allocated,
    usedPercent: allocated === null ? null : 0,
    over: false,
    bookingCount: 0,
    expenseCount: 0,
  };
}

function testBudget(categories: BudgetCategory[]): Budget {
  return {
    eventId: 1,
    canEdit: true,
    categories,
    uncategorised: category(null, '', null, null),
    totals: {
      totalBudget: 100_000,
      allocated: 50_000,
      unallocated: 50_000,
      committed: 0,
      paid: 0,
      pending: 0,
      remaining: 100_000,
      usedPercent: 0,
      guestCount: 40,
      budgetPerGuest: 2_500,
      committedPerGuest: 0,
      openEstimates: 0,
    },
    alerts: [],
    bookings: [],
    expenses: [],
  };
}

describe('BudgetPlanForm in Hindi', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
  });

  afterEach(() => http.verify());

  async function render(categories: BudgetCategory[]) {
    const fixture = TestBed.createComponent(BudgetPlanForm);
    fixture.componentRef.setInput('eventId', 1);
    fixture.componentRef.setInput('budget', testBudget(categories));
    fixture.componentRef.setInput('services', [DECOR, BAKERS, CATERERS].map(serviceType));
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const nameInput = (i: number) => root.querySelector<HTMLInputElement>(`#cat-name-${i}`)!;
    const submit = async () => {
      root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      await fixture.whenStable();
    };
    return { fixture, root, nameInput, submit };
  }

  function savedPlan(): BudgetPlanRequest {
    const req = http.expectOne({ method: 'PUT', url: '/api/events/1/budget' });
    const body = req.request.body as BudgetPlanRequest;
    req.flush(ok(testBudget([])));
    return body;
  }

  it('shows a default name in Hindi and keeps a typed name as typed', async () => {
    const { nameInput } = await render([
      category(5, 'Decorators', DECOR, 30_000),
      category(6, 'Cake for Ananya', BAKERS, 5_000),
    ]);
    expect(nameInput(0).value).toBe('डेकोरेटर');
    expect(nameInput(1).value).toBe('Cake for Ananya');
  });

  it('lists the service types in Hindi', async () => {
    const { root } = await render([category(5, 'Decorators', DECOR, 30_000)]);
    const options = [...root.querySelectorAll<HTMLOptionElement>('#cat-service-0 option')].map((o) => o.textContent?.trim());
    expect(options).toContain('डेकोरेटर');
    expect(options).toContain('बेकर');
    expect(options).toContain('कैटरर');
    expect(options).not.toContain('Decorators');
  });

  it("saves an unchanged default name as the service's own name, so it keeps following the language", async () => {
    const { submit } = await render([
      category(5, 'Decorators', DECOR, 30_000),
      category(6, 'Cake for Ananya', BAKERS, 5_000),
    ]);
    await submit();
    expect(savedPlan().categories.map((c) => c.name)).toEqual(['Decorators', 'Cake for Ananya']);
  });

  it('saves a renamed default as typed', async () => {
    const { fixture, nameInput, submit } = await render([category(5, 'Decorators', DECOR, 30_000)]);
    nameInput(0).value = 'मंडप की सजावट';
    nameInput(0).dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await submit();
    expect(savedPlan().categories[0].name).toBe('मंडप की सजावट');
  });

  it('fills suggested rows in Hindi and saves them by their service names', async () => {
    const { fixture, root, nameInput, submit } = await render([]);
    const suggest = [...root.querySelectorAll<HTMLButtonElement>('button[type="button"]')].find((b) =>
      b.textContent?.includes(TestBed.inject(TranslateService).instant('planning.budget.plan.suggest') as string),
    )!;
    suggest.click();
    http.expectOne('/api/events/1/budget/suggestion').flush(
      ok({
        totalBudget: 100_000,
        sample: true,
        rows: [
          { name: 'Caterers', service: CATERERS, percent: 60, amount: 60_000, essential: true },
          { name: 'Decorators', service: DECOR, percent: 40, amount: 40_000, essential: false },
        ],
      }),
    );
    await fixture.whenStable();
    expect(nameInput(0).value).toBe('कैटरर');
    expect(nameInput(1).value).toBe('डेकोरेटर');
    await submit();
    expect(savedPlan().categories.map((c) => [c.name, c.serviceCode])).toEqual([
      ['Caterers', 'caterers'],
      ['Decorators', 'decorators'],
    ]);
  });

  it('flags a typed name that matches a default name once saved', async () => {
    const { root, submit } = await render([
      category(5, 'Decorators', DECOR, 30_000),
      category(6, 'Decorators', null, 5_000),
    ]);
    await submit();
    http.expectNone({ method: 'PUT', url: '/api/events/1/budget' });
    expect(root.querySelector('#cat-name-error-1')?.textContent).toContain(
      TestBed.inject(TranslateService).instant('planning.budget.plan.duplicateName') as string,
    );
  });
});
