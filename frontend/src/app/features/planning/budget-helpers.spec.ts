import { BudgetSuggestion } from '../../core/api/planning.models';
import { alertMessage, alertTone, barWidth, budgetNameKey, budgetSplit, splitTotal, suggestedRows } from './budget-helpers';

describe('splitTotal', () => {
  it('rounds every share but the last down to ₹100 and keeps the exact total', () => {
    const shares = splitTotal(100_050, [40, 35, 25]);
    expect(shares).toEqual([40_000, 35_000, 25_050]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100_050);
  });

  it('scales percentages that do not add up to 100', () => {
    expect(splitTotal(10_000, [1, 1])).toEqual([5_000, 5_000]);
  });

  it('keeps paise on the last share', () => {
    expect(splitTotal(1_234.56, [50, 50])).toEqual([600, 634.56]);
  });

  it('handles no rows and zero percentages', () => {
    expect(splitTotal(5_000, [])).toEqual([]);
    expect(splitTotal(5_000, [0, 0])).toEqual([0, 5_000]);
  });
});

describe('suggestedRows', () => {
  const suggestion: BudgetSuggestion = {
    totalBudget: 200_000,
    sample: true,
    rows: [
      { name: 'Caterers', service: { code: 'caterers', name: 'Caterers', icon: null }, percent: 60, amount: 120_000, essential: true },
      { name: 'Decorators', service: { code: 'decorators', name: 'Decorators', icon: null }, percent: 40, amount: 80_000, essential: false },
    ],
  };

  it("uses the server's amounts for the saved total", () => {
    expect(suggestedRows(suggestion, 200_000).map((r) => r.amount)).toEqual([120_000, 80_000]);
  });

  it('splits a new total by the same shares', () => {
    expect(suggestedRows(suggestion, 50_000).map((r) => r.amount)).toEqual([30_000, 20_000]);
  });

  it('gives zero amounts without a total and keeps the service codes', () => {
    const rows = suggestedRows(suggestion, null);
    expect(rows).toEqual([
      { name: 'Caterers', serviceCode: 'caterers', amount: 0 },
      { name: 'Decorators', serviceCode: 'decorators', amount: 0 },
    ]);
  });
});

describe('budget display helpers', () => {
  it('caps bar widths to 0–100', () => {
    expect(barWidth(null)).toBe(0);
    expect(barWidth(45)).toBe(45);
    expect(barWidth(180)).toBe(100);
  });

  it('names the category in a category alert', () => {
    const msg = alertMessage({ type: 'CATEGORY_OVER', categoryId: 3, amount: 2_500 }, [
      { id: 3, name: 'Food' } as never,
    ]);
    expect(msg.key).toBe('planning.budget.alert.CATEGORY_OVER');
    expect(msg.params['category']).toBe('Food');
    expect(msg.params['amount']).toContain('2,500');
    expect(msg.categoryKey).toBeNull();
  });

  it("gives a category alert the service's translation key when the category keeps its default name", () => {
    const msg = alertMessage({ type: 'CATEGORY_OVER', categoryId: 4, amount: 900 }, [
      { id: 4, name: 'Caterers', service: { code: 'caterers', name: 'Caterers', icon: null } } as never,
    ]);
    expect(msg.params['category']).toBe('Caterers');
    expect(msg.categoryKey).toBe('cat.vendor.caterers');
  });

  it('marks overspending as a warning', () => {
    expect(alertTone({ type: 'OVER_BUDGET', categoryId: null, amount: 1 })).toBe('danger');
    expect(alertTone({ type: 'NO_TOTAL', categoryId: null, amount: null })).toBe('info');
  });
});

describe('budgetNameKey', () => {
  const decor = { code: 'decorators', name: 'Decorators', icon: 'flower-2' };

  it("translates a category still called by its service type's own name", () => {
    expect(budgetNameKey({ name: 'Decorators', service: decor })).toBe('cat.vendor.decorators');
  });

  it('keeps a name the planner typed, with or without a service', () => {
    expect(budgetNameKey({ name: 'Stage flowers', service: decor })).toBeNull();
    expect(budgetNameKey({ name: 'decorators', service: decor })).toBeNull();
    expect(budgetNameKey({ name: 'Decorators', service: null })).toBeNull();
  });

  it('has nothing to translate without a category', () => {
    expect(budgetNameKey(null)).toBeNull();
    expect(budgetNameKey(undefined)).toBeNull();
  });
});

describe('budgetSplit', () => {
  it('shows paid and pending as shares of the total budget', () => {
    expect(budgetSplit({ totalBudget: 400_000, paid: 100_000, pending: 50_000 })).toEqual({ paid: 25, pending: 12.5, over: 0 });
  });

  it('measures against everything committed once it passes the total, marking the part over', () => {
    expect(budgetSplit({ totalBudget: 300_000, paid: 200_000, pending: 200_000 })).toEqual({ paid: 50, pending: 50, over: 25 });
  });

  it('has no bar without a total, and an empty one for a zero budget with nothing spent', () => {
    expect(budgetSplit({ totalBudget: null, paid: 10, pending: 0 })).toBeNull();
    expect(budgetSplit({ totalBudget: 0, paid: 0, pending: 0 })).toEqual({ paid: 0, pending: 0, over: 0 });
  });

  it('treats everything as over for a zero budget with spending', () => {
    expect(budgetSplit({ totalBudget: 0, paid: 5_000, pending: 5_000 })).toEqual({ paid: 50, pending: 50, over: 100 });
  });
});
