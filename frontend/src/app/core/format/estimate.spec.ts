import { EstimateInput, estimatePackage } from './estimate';

function input(changes: Partial<EstimateInput>): EstimateInput {
  return { price: 5000, priceUnit: 'FIXED', guests: null, startTime: null, endTime: null, ...changes };
}

describe('estimatePackage', () => {
  describe('FIXED and PER_DAY', () => {
    it('uses the price as it is, whatever the guests or times', () => {
      expect(estimatePackage(input({ price: 25_000, priceUnit: 'FIXED' }))).toBe(25_000);
      expect(
        estimatePackage(input({ price: 25_000, priceUnit: 'FIXED', guests: 300, startTime: '17:00', endTime: '23:00' })),
      ).toBe(25_000);
      expect(estimatePackage(input({ price: 40_000.5, priceUnit: 'PER_DAY' }))).toBe(40_000.5);
      expect(estimatePackage(input({ price: 40_000, priceUnit: 'PER_DAY', startTime: '10:00', endTime: '12:00' }))).toBe(
        40_000,
      );
    });

    it('keeps a zero price', () => {
      expect(estimatePackage(input({ price: 0, priceUnit: 'FIXED' }))).toBe(0);
    });
  });

  describe('PER_GUEST', () => {
    it('multiplies the price by the guests', () => {
      expect(estimatePackage(input({ price: 650, priceUnit: 'PER_GUEST', guests: 120 }))).toBe(78_000);
      expect(estimatePackage(input({ price: 650, priceUnit: 'PER_GUEST', guests: 1 }))).toBe(650);
    });

    it('rounds to paise', () => {
      expect(estimatePackage(input({ price: 333.33, priceUnit: 'PER_GUEST', guests: 3 }))).toBe(999.99);
      expect(estimatePackage(input({ price: 0.1, priceUnit: 'PER_GUEST', guests: 3 }))).toBe(0.3);
    });

    it('cannot be worked out without a guest count', () => {
      expect(estimatePackage(input({ price: 650, priceUnit: 'PER_GUEST', guests: null }))).toBeNull();
      expect(estimatePackage(input({ price: 650, priceUnit: 'PER_GUEST', guests: 0 }))).toBeNull();
    });
  });

  describe('PER_HOUR', () => {
    it('multiplies the price by the hours booked', () => {
      expect(estimatePackage(input({ price: 3000, priceUnit: 'PER_HOUR', startTime: '17:00', endTime: '22:00' }))).toBe(
        15_000,
      );
      expect(
        estimatePackage(input({ price: 3000, priceUnit: 'PER_HOUR', startTime: '17:00:00', endTime: '22:00:00' })),
      ).toBe(15_000);
    });

    it('counts every hour started', () => {
      expect(estimatePackage(input({ price: 3000, priceUnit: 'PER_HOUR', startTime: '17:00', endTime: '22:30' }))).toBe(
        18_000,
      );
      expect(estimatePackage(input({ price: 3000, priceUnit: 'PER_HOUR', startTime: '17:00', endTime: '17:01' }))).toBe(
        3000,
      );
      expect(estimatePackage(input({ price: 3000, priceUnit: 'PER_HOUR', startTime: '00:00', endTime: '23:59' }))).toBe(
        72_000,
      );
    });

    it('ignores seconds, as the backend works in whole minutes', () => {
      expect(
        estimatePackage(input({ price: 3000, priceUnit: 'PER_HOUR', startTime: '17:00:00', endTime: '18:00:59' })),
      ).toBe(3000);
    });

    it('rounds to paise', () => {
      expect(estimatePackage(input({ price: 1000.555, priceUnit: 'PER_HOUR', startTime: '10:00', endTime: '12:00' }))).toBe(
        2001.11,
      );
    });

    it('cannot be worked out without both times', () => {
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: null, endTime: null }))).toBeNull();
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: '17:00', endTime: null }))).toBeNull();
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: null, endTime: '22:00' }))).toBeNull();
    });

    it('cannot be worked out when the end is not after the start', () => {
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: '17:00', endTime: '17:00' }))).toBeNull();
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: '22:00', endTime: '17:00' }))).toBeNull();
      // Bookings are within one day, so an end past midnight is not treated as the next day.
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: '22:00', endTime: '02:00' }))).toBeNull();
    });

    it('cannot be worked out from unreadable times', () => {
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: '5 pm', endTime: '22:00' }))).toBeNull();
      expect(estimatePackage(input({ priceUnit: 'PER_HOUR', startTime: '17:00', endTime: '24:00' }))).toBeNull();
    });
  });

  it('gives null for a price unit it does not know', () => {
    expect(estimatePackage(input({ priceUnit: 'PER_PLATE' as EstimateInput['priceUnit'] }))).toBeNull();
  });
});
