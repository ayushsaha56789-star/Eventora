import { formatMoney, hasAtMostTwoDecimals, sumAmounts, toPaise } from './money';

describe('formatMoney', () => {
  it('shows whole rupees without paise, grouped the Indian way', () => {
    expect(formatMoney(13_500)).toBe('₹13,500');
    expect(formatMoney(150_000)).toBe('₹1,50,000');
    expect(formatMoney(0)).toBe('₹0');
  });

  it('shows paise with two digits when there are any', () => {
    expect(formatMoney(1250.5)).toBe('₹1,250.50');
    expect(formatMoney(0.3)).toBe('₹0.30');
    expect(formatMoney(0.1 + 0.2)).toBe('₹0.30');
  });

  it('rounds to the nearest paisa first', () => {
    expect(formatMoney(1234.567)).toBe('₹1,234.57');
    expect(formatMoney(1234.994)).toBe('₹1,234.99');
    // Rounds up to a whole rupee, so no ".00" is shown.
    expect(formatMoney(1234.999)).toBe('₹1,235');
  });

  it('keeps the sign of a negative amount', () => {
    expect(formatMoney(-500)).toBe('-₹500');
    expect(formatMoney(-1250.5)).toBe('-₹1,250.50');
  });

  it('is empty for a missing amount', () => {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(formatMoney(value)).toBe('');
    }
  });
});

describe('toPaise', () => {
  it('converts rupees to whole paise', () => {
    expect(toPaise(0)).toBe(0);
    expect(toPaise(1250.5)).toBe(125_050);
    expect(toPaise(0.29)).toBe(29);
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise(99_999_999.99)).toBe(9_999_999_999);
  });
});

describe('sumAmounts', () => {
  it('adds decimal amounts exactly', () => {
    expect(sumAmounts([0.1, 0.2])).toBe(0.3);
    expect(sumAmounts([1250.5, 249.5])).toBe(1500);
    expect(sumAmounts([100, -40.25])).toBe(59.75);
    expect(sumAmounts([19.99, 19.99, 19.99])).toBe(59.97);
  });

  it('is zero for no amounts', () => {
    expect(sumAmounts([])).toBe(0);
  });
});

describe('hasAtMostTwoDecimals', () => {
  it('accepts rupees and paise', () => {
    for (const value of [0, 10, 10.5, 10.25, 0.29, 0.1 + 0.2, 99_999_999.99, 100_000_000]) {
      expect(hasAtMostTwoDecimals(value)).toBe(true);
    }
  });

  it('rejects fractions of a paisa', () => {
    for (const value of [10.255, 1.005, 0.001, 1234.5678]) {
      expect(hasAtMostTwoDecimals(value)).toBe(false);
    }
  });

  it('rejects values that are not numbers', () => {
    expect(hasAtMostTwoDecimals(Number.NaN)).toBe(false);
    expect(hasAtMostTwoDecimals(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
