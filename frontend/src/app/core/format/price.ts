import { PriceUnit } from '../api/api.models';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** Formats rupees the Indian way: 150000 → "₹1,50,000". */
export function formatInr(amount: number): string {
  return inr.format(amount);
}

/** i18n key for the unit suffix, or null for a fixed price. */
export function priceUnitKey(unit: PriceUnit | null | undefined): string | null {
  switch (unit) {
    case 'PER_GUEST':
      return 'price.perGuest';
    case 'PER_HOUR':
      return 'price.perHour';
    case 'PER_DAY':
      return 'price.perDay';
    default:
      return null;
  }
}
