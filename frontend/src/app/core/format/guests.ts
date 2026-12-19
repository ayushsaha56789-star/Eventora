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
