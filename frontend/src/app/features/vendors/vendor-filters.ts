import { VENDOR_SORTS, VendorSort } from '../../core/api/api.models';

/** Limits enforced by GET /api/vendors. */
export const PRICE_MAX = 100_000_000;
export const GUESTS_MAX = 100_000;
/** Minimum-rating choices offered in the filter (stars). */
export const RATING_CHOICES: readonly number[] = [3, 4, 4.5];

/**
 * Reads a whole number typed by a person or found in the address bar. Spaces, commas and a rupee
 * sign are allowed ("₹1,50,000"). Returns undefined for an empty value and NaN for anything that
 * is not a whole number.
 */
export function readWholeNumber(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  const text = String(value).replace(/[\s,₹]/g, '');
  if (text === '') {
    return undefined;
  }
  return /^\d{1,12}$/.test(text) ? Number(text) : Number.NaN;
}

/** A whole number from the address bar within [min, max]; anything else is ignored. */
export function parseWholeParam(value: string | null | undefined, min: number, max: number): number | undefined {
  const n = readWholeNumber(value);
  return n !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
}

/** A minimum rating above 0 and at most 5 (one decimal place); anything else is ignored. */
export function parseRatingParam(value: string | null | undefined): number | undefined {
  if (value === null || value === undefined || value.trim() === '') {
    return undefined;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 5) {
    return undefined;
  }
  return Math.round(n * 10) / 10;
}

/** A known sort order other than the default; anything else means "recommended". */
export function parseSortParam(value: string | null | undefined): VendorSort | undefined {
  return value && value !== 'recommended' && (VENDOR_SORTS as readonly string[]).includes(value)
    ? (value as VendorSort)
    : undefined;
}

/** Puts a reversed range from the address bar the right way round (the API would refuse it). */
export function orderedRange(
  min: number | undefined,
  max: number | undefined,
): { min: number | undefined; max: number | undefined } {
  return min !== undefined && max !== undefined && min > max ? { min: max, max: min } : { min, max };
}

export interface RangeDraft {
  minPrice: string;
  maxPrice: string;
  guests: string;
}

export interface RangeValues {
  minPrice: number | undefined;
  maxPrice: number | undefined;
  guests: number | undefined;
}

/** i18n keys of the problems found, by field. */
export type RangeErrors = Partial<Record<keyof RangeDraft, string>>;

/** Checks the budget and guest boxes before they go into the address bar. */
export function validateRange(draft: RangeDraft): { values: RangeValues; errors: RangeErrors } {
  const errors: RangeErrors = {};
  const minPrice = readWholeNumber(draft.minPrice);
  const maxPrice = readWholeNumber(draft.maxPrice);
  const guests = readWholeNumber(draft.guests);

  if (minPrice !== undefined && !(minPrice >= 0 && minPrice <= PRICE_MAX)) {
    errors.minPrice = 'vendors.filters.errors.price';
  }
  if (maxPrice !== undefined && !(maxPrice >= 0 && maxPrice <= PRICE_MAX)) {
    errors.maxPrice = 'vendors.filters.errors.price';
  }
  if (!errors.minPrice && !errors.maxPrice && minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    errors.maxPrice = 'vendors.filters.errors.priceOrder';
  }
  if (guests !== undefined && !(guests >= 1 && guests <= GUESTS_MAX)) {
    errors.guests = 'vendors.filters.errors.guests';
  }
  return { values: { minPrice, maxPrice, guests }, errors };
}
