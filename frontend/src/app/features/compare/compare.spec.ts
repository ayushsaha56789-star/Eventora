import { testComparedPackage, testVendorCard } from '../../../testing/fixtures';
import { buildComparison, normaliseText, parseCompareIds } from './compare';

describe('parseCompareIds', () => {
  it('reads unique positive ids in order', () => {
    expect(parseCompareIds('12, 13,12,14')).toEqual({ ids: [12, 13, 14], truncated: false });
  });

  it('skips anything that is not a positive whole number', () => {
    expect(parseCompareIds('0,-1,abc,2.5,,1e3, 7 ,9999999999999999')).toEqual({ ids: [7], truncated: false });
    expect(parseCompareIds(undefined)).toEqual({ ids: [], truncated: false });
    expect(parseCompareIds('')).toEqual({ ids: [], truncated: false });
  });

  it('keeps the first three and says when more were given', () => {
    expect(parseCompareIds('1,2,3,4')).toEqual({ ids: [1, 2, 3], truncated: true });
    expect(parseCompareIds('1,2,3,3,1')).toEqual({ ids: [1, 2, 3], truncated: false });
  });
});

describe('normaliseText', () => {
  it('ignores case, spacing and trailing punctuation', () => {
    expect(normaliseText('  DJ   Console. ')).toBe('dj console');
    expect(normaliseText('Free cancellation!!')).toBe('free cancellation');
    expect(normaliseText(null)).toBe('');
  });
});

describe('buildComparison', () => {
  it('reports nothing as different for a single package', () => {
    const c = buildComparison([testComparedPackage(1)]);
    expect([...c.differs]).toEqual([]);
    expect([...c.lowest]).toEqual([]);
    expect([...(c.uniqueInclusions.get(1) ?? [])]).toEqual([]);
  });

  it('finds the rows that differ, ignoring cosmetic text differences', () => {
    const a = testComparedPackage(1, { inclusions: ['DJ console', 'Sound system'], extraCharges: 'Travel extra.' });
    const b = testComparedPackage(2, {
      inclusions: ['sound  system', 'dj console.'],
      extraCharges: 'travel extra',
      price: 40_000,
      durationHours: 6,
      vendor: testVendorCard('lumen-lights'),
    });
    const c = buildComparison([a, b]);
    expect([...c.differs].sort()).toEqual(['duration', 'price', 'vendor']);
  });

  it('marks the cheapest package only when prices share a unit and are not all equal', () => {
    const cheap = testComparedPackage(1, { price: 20_000 });
    const dear = testComparedPackage(2, { price: 45_000 });
    expect([...buildComparison([cheap, dear]).lowest]).toEqual([1]);

    const tie = testComparedPackage(3, { price: 20_000 });
    expect([...buildComparison([cheap, tie]).lowest]).toEqual([]);
    expect([...buildComparison([cheap, dear, tie]).lowest].sort()).toEqual([1, 3]);

    const perGuest = testComparedPackage(4, { price: 900, priceUnit: 'PER_GUEST' });
    expect([...buildComparison([dear, perGuest]).lowest]).toEqual([]);
  });

  it('lists the inclusions only one package has', () => {
    const a = testComparedPackage(1, { inclusions: ['DJ console', 'Fog machine'] });
    const b = testComparedPackage(2, { inclusions: ['dj console', 'Dhol player', ''] });
    const c = buildComparison([a, b]);
    expect([...(c.uniqueInclusions.get(1) ?? [])]).toEqual(['fog machine']);
    expect([...(c.uniqueInclusions.get(2) ?? [])]).toEqual(['dhol player']);
    expect(c.differs.has('inclusions')).toBe(true);
  });
});
