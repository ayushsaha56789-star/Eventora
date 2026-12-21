import { formatGuestCount, guestsKey } from './guests';

describe('guestsKey', () => {
  it('picks the key for the limits a package has', () => {
    expect(guestsKey(50, 200)).toBe('package.guestsRange');
    expect(guestsKey(null, 200)).toBe('package.guestsUpTo');
    expect(guestsKey(50, undefined)).toBe('package.guestsFrom');
    expect(guestsKey(null, null)).toBeNull();
  });
});

describe('formatGuestCount', () => {
  it('groups digits the Indian way', () => {
    expect(formatGuestCount(40)).toBe('40');
    expect(formatGuestCount(1200)).toBe('1,200');
    expect(formatGuestCount(100000)).toBe('1,00,000');
  });
});
