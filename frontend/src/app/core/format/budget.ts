import { SuggestedService, VendorCategory } from '../api/api.models';

/** Largest budget the estimators accept (matches the API's price ceiling). */
export const BUDGET_MAX = 100_000_000;

export interface BudgetRow {
  service: VendorCategory;
  essential: boolean;
  percent: number;
  /** Share of the total, rounded to the nearest ₹100. */
  amount: number;
}

/** Splits `total` across the suggested services by their default percentages. */
export function splitBudget(services: readonly SuggestedService[], total: number): BudgetRow[] {
  const safeTotal = Math.max(0, Number.isFinite(total) ? total : 0);
  return services.map((s) => ({
    service: s.vendorCategory,
    essential: s.essential,
    percent: s.defaultBudgetPercent,
    amount: Math.round((safeTotal * s.defaultBudgetPercent) / 100 / 100) * 100,
  }));
}

/** Reads a typed budget ("1,50,000", "₹ 50000" or a number) as whole rupees within 0–{@link BUDGET_MAX}. */
export function parseBudget(value: number | string | null | undefined): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^0-9]/g, ''));
  if (!Number.isFinite(n) || n < 0) {
    return 0;
  }
  return Math.min(Math.floor(n), BUDGET_MAX);
}
