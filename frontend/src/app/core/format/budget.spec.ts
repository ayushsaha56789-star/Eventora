import { SuggestedService, VendorCategory } from '../api/api.models';
import { BUDGET_MAX, parseBudget, splitBudget } from './budget';

function category(code: string): VendorCategory {
  return { code, name: code, description: '', icon: 'sparkles', imageUrl: null };
}

const services: SuggestedService[] = [
  { vendorCategory: category('caterers'), essential: true, defaultBudgetPercent: 45 },
  { vendorCategory: category('decorators'), essential: false, defaultBudgetPercent: 33 },
];

describe('splitBudget', () => {
  it('splits the total by percentage, rounded to the nearest ₹100', () => {
    const rows = splitBudget(services, 150_250);
    expect(rows.map((r) => [r.service.code, r.essential, r.percent, r.amount])).toEqual([
      ['caterers', true, 45, 67_600],
      ['decorators', false, 33, 49_600],
    ]);
  });

  it('treats a negative or invalid total as zero', () => {
    expect(splitBudget(services, -500).map((r) => r.amount)).toEqual([0, 0]);
    expect(splitBudget(services, Number.NaN).map((r) => r.amount)).toEqual([0, 0]);
  });

  it('returns no rows when there are no services', () => {
    expect(splitBudget([], 100_000)).toEqual([]);
  });
});

describe('parseBudget', () => {
  it('reads typed and formatted amounts as whole rupees', () => {
    expect(parseBudget('1,50,000')).toBe(150_000);
    expect(parseBudget('₹ 50000')).toBe(50_000);
    expect(parseBudget(2500.9)).toBe(2500);
  });

  it('clamps to the allowed range', () => {
    expect(parseBudget(BUDGET_MAX * 10)).toBe(BUDGET_MAX);
    expect(parseBudget(-10)).toBe(0);
  });

  it('treats empty or unreadable input as zero', () => {
    for (const value of [null, undefined, '', 'lots', Number.NaN]) {
      expect(parseBudget(value)).toBe(0);
    }
  });
});
