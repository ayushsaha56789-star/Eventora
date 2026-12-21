const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const paise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Booking amounts can carry paise: 13500 → "₹13,500", 1250.5 → "₹1,250.50". Empty for a missing
 * amount, so templates can decide what to show instead.
 */
export function formatMoney(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '';
  }
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? whole.format(rounded) : paise.format(rounded);
}

/** Rounds to paise, so sums of decimal amounts compare exactly (0.1 + 0.2 → 0.3). */
export function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

export function sumAmounts(amounts: readonly number[]): number {
  return amounts.reduce((total, a) => total + toPaise(a), 0) / 100;
}

/** True when the amount has at most two decimals, as the API accepts. The sign isn't checked here. */
export function hasAtMostTwoDecimals(amount: number): boolean {
  return Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6;
}
