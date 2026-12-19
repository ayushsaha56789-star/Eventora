import {
  GUESTS_MAX,
  PRICE_MAX,
  orderedRange,
  parseRatingParam,
  parseSortParam,
  parseWholeParam,
  readWholeNumber,
  validateRange,
} from './vendor-filters';

describe('readWholeNumber', () => {
  it('reads plain and formatted whole numbers', () => {
    expect(readWholeNumber('50000')).toBe(50000);
    expect(readWholeNumber('₹1,50,000')).toBe(150000);
    expect(readWholeNumber(' 2 000 ')).toBe(2000);
    expect(readWholeNumber(75)).toBe(75);
  });

  it('returns undefined for an empty value', () => {
    for (const value of [undefined, null, '', '   ', '₹']) {
      expect(readWholeNumber(value)).toBeUndefined();
    }
  });

  it('returns NaN for anything that is not a whole number', () => {
    for (const value of ['abc', '-5', '2.5', '1e5', '1234567890123']) {
      expect(readWholeNumber(value)).toBeNaN();
    }
  });
});

describe('parseWholeParam', () => {
  it('keeps values inside the range', () => {
    expect(parseWholeParam('0', 0, PRICE_MAX)).toBe(0);
    expect(parseWholeParam(String(PRICE_MAX), 0, PRICE_MAX)).toBe(PRICE_MAX);
    expect(parseWholeParam('250', 1, GUESTS_MAX)).toBe(250);
  });

  it('ignores values outside the range or malformed', () => {
    expect(parseWholeParam('0', 1, GUESTS_MAX)).toBeUndefined();
    expect(parseWholeParam(String(GUESTS_MAX + 1), 1, GUESTS_MAX)).toBeUndefined();
    expect(parseWholeParam('lots', 0, PRICE_MAX)).toBeUndefined();
    expect(parseWholeParam(undefined, 0, PRICE_MAX)).toBeUndefined();
  });
});

describe('parseRatingParam', () => {
  it('accepts ratings above 0 up to 5, rounded to one decimal', () => {
    expect(parseRatingParam('4')).toBe(4);
    expect(parseRatingParam('4.5')).toBe(4.5);
    expect(parseRatingParam('4.46')).toBe(4.5);
    expect(parseRatingParam('5')).toBe(5);
  });

  it('ignores anything else', () => {
    for (const value of [undefined, null, '', ' ', '0', '-1', '5.1', 'great', 'Infinity']) {
      expect(parseRatingParam(value)).toBeUndefined();
    }
  });
});

describe('parseSortParam', () => {
  it('accepts known sorts other than the default', () => {
    expect(parseSortParam('price_asc')).toBe('price_asc');
    expect(parseSortParam('newest')).toBe('newest');
  });

  it('treats the default and unknown values as "recommended"', () => {
    for (const value of [undefined, null, '', 'recommended', 'cheapest', 'PRICE_ASC']) {
      expect(parseSortParam(value)).toBeUndefined();
    }
  });
});

describe('orderedRange', () => {
  it('swaps a reversed range and leaves others alone', () => {
    expect(orderedRange(9000, 1000)).toEqual({ min: 1000, max: 9000 });
    expect(orderedRange(1000, 9000)).toEqual({ min: 1000, max: 9000 });
    expect(orderedRange(undefined, 500)).toEqual({ min: undefined, max: 500 });
    expect(orderedRange(500, undefined)).toEqual({ min: 500, max: undefined });
  });
});

describe('validateRange', () => {
  it('reads valid boxes, treating empty ones as unset', () => {
    expect(validateRange({ minPrice: '₹10,000', maxPrice: '', guests: '150' })).toEqual({
      values: { minPrice: 10000, maxPrice: undefined, guests: 150 },
      errors: {},
    });
  });

  it('flags malformed and out-of-range values by field', () => {
    const { errors } = validateRange({ minPrice: 'cheap', maxPrice: String(PRICE_MAX + 1), guests: '0' });
    expect(errors).toEqual({
      minPrice: 'vendors.filters.errors.price',
      maxPrice: 'vendors.filters.errors.price',
      guests: 'vendors.filters.errors.guests',
    });
  });

  it('asks for the budget the right way round', () => {
    expect(validateRange({ minPrice: '90000', maxPrice: '10000', guests: '' }).errors).toEqual({
      maxPrice: 'vendors.filters.errors.priceOrder',
    });
  });

  it('allows an equal minimum and maximum', () => {
    expect(validateRange({ minPrice: '5000', maxPrice: '5000', guests: '' }).errors).toEqual({});
  });
});
