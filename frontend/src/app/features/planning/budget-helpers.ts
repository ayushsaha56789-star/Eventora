import { BudgetAlert, BudgetCategory, BudgetSuggestion, BudgetTotals, PlanningService } from '../../core/api/planning.models';
import { formatMoney } from '../../core/format/money';

/**
 * Splits `total` by percentages the way the server does (BudgetCalculator.split): every share but
 * the last is rounded down to the nearest ₹100 and the last takes what is left, so the shares add
 * up to the total exactly. Used only to preview the sample split for a total typed but not yet
 * saved; the saved plan is always checked and worked out by the server.
 */
export function splitTotal(total: number, percents: readonly number[]): number[] {
  if (percents.length === 0) {
    return [];
  }
  const exact = Math.round(Math.max(0, total) * 100);
  const sum = percents.reduce((a, b) => a + b, 0);
  const shares: number[] = [];
  let used = 0;
  for (let i = 0; i < percents.length - 1; i++) {
    const paise = sum <= 0 ? 0 : Math.floor((exact * percents[i]) / sum);
    const rounded = Math.floor(paise / 10_000) * 10_000;
    shares.push(rounded);
    used += rounded;
  }
  shares.push(exact - used);
  return shares.map((p) => p / 100);
}

export interface SuggestedRow {
  name: string;
  serviceCode: string | null;
  amount: number;
}

/**
 * The sample split for `total`: the server's own amounts when it is the saved total, otherwise the
 * same rule applied to the new total. Rows have no amount when there is no total.
 */
export function suggestedRows(suggestion: BudgetSuggestion, total: number | null): SuggestedRow[] {
  const rows = suggestion.rows;
  const amounts =
    total === null
      ? rows.map(() => 0)
      : total === suggestion.totalBudget && rows.every((r) => r.amount !== null)
        ? rows.map((r) => r.amount ?? 0)
        : splitTotal(total, rows.map((r) => r.percent));
  return rows.map((r, i) => ({ name: r.name, serviceCode: r.service?.code ?? null, amount: amounts[i] }));
}

/** Width of a usage bar in percent (0–100); a category over its allocation shows full. */
export function barWidth(usedPercent: number | null): number {
  return usedPercent === null ? 0 : Math.min(100, Math.max(0, usedPercent));
}

/** Segment widths (percent of the bar) for the stacked budget bar. `over` is the part past the total. */
export interface BudgetSplit {
  paid: number;
  pending: number;
  over: number;
}

/**
 * Splits the budget bar into what is paid and what is still to pay, against the total budget. Once
 * more is committed than the total, the bar stands for everything committed instead and `over` is
 * the share beyond the total, so the bar never runs off its end. Null without a total.
 */
export function budgetSplit(totals: Pick<BudgetTotals, 'totalBudget' | 'paid' | 'pending'>): BudgetSplit | null {
  if (totals.totalBudget === null) {
    return null;
  }
  const paid = Math.max(0, totals.paid);
  const pending = Math.max(0, totals.pending);
  const scale = Math.max(totals.totalBudget, paid + pending);
  if (scale <= 0) {
    return { paid: 0, pending: 0, over: 0 };
  }
  const percent = (n: number) => Math.round((n / scale) * 1000) / 10;
  const over = paid + pending > totals.totalBudget ? percent(paid + pending - Math.max(0, totals.totalBudget)) : 0;
  return { paid: percent(paid), pending: percent(pending), over };
}

/**
 * The translation key for a budget category's name, or null to show the name as it is. The sample
 * split names a category after its service type ("Decorators"); while it keeps that name it is
 * shown in the reader's language, like the service. A name the planner chose is shown as typed.
 */
export function budgetNameKey(category: { name: string; service: PlanningService | null } | null | undefined): string | null {
  return category?.service && category.name === category.service.name ? `cat.vendor.${category.service.code}` : null;
}

/**
 * The i18n key and parameters for a budget alert. `params.category` is the name as saved;
 * `categoryKey` is set when that name should be shown translated (see `budgetNameKey`).
 */
export function alertMessage(
  alert: BudgetAlert,
  categories: readonly BudgetCategory[],
): { key: string; params: Record<string, string>; categoryKey: string | null } {
  const category = alert.categoryId === null ? undefined : categories.find((c) => c.id === alert.categoryId);
  return {
    key: `planning.budget.alert.${alert.type}`,
    params: { amount: formatMoney(alert.amount), category: category?.name ?? '' },
    categoryKey: budgetNameKey(category),
  };
}

/** Alerts that need action are shown as warnings; the rest as information. */
export function alertTone(alert: BudgetAlert): 'danger' | 'info' {
  return alert.type === 'OVER_BUDGET' || alert.type === 'CATEGORY_OVER' ? 'danger' : 'info';
}
