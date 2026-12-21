/**
 * i18n key describing a package's guest range (`package.guestsRange` and friends), or null when the
 * package has no limits. The key takes `{ min, max }` params.
 */
export function guestsKey(min: number | null | undefined, max: number | null | undefined): string | null {
  const hasMin = min !== null && min !== undefined;
  const hasMax = max !== null && max !== undefined;
  if (hasMin && hasMax) {
    return 'package.guestsRange';
  }
  if (hasMax) {
    return 'package.guestsUpTo';
  }
  if (hasMin) {
    return 'package.guestsFrom';
  }
  return null;
}

const grouping = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** A guest count with Indian digit grouping (1,00,000), for places where a label already says "Guests". */
export function formatGuestCount(count: number): string {
  return grouping.format(count);
}
