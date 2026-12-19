import { toBars } from './admin-dashboard.page';

describe('toBars', () => {
  it('turns counts into rounded percentages, keeping the key order', () => {
    const rows = toBars(['CUSTOMER', 'VENDOR', 'ADMIN'] as const, { CUSTOMER: 2, VENDOR: 1 }, () => 'bg-x');
    expect(rows).toEqual([
      { key: 'CUSTOMER', count: 2, percent: 67, barClass: 'bg-x' },
      { key: 'VENDOR', count: 1, percent: 33, barClass: 'bg-x' },
      { key: 'ADMIN', count: 0, percent: 0, barClass: 'bg-x' },
    ]);
  });

  it('handles an empty total without dividing by zero', () => {
    expect(toBars(['A', 'B'] as const, {}, (k) => `bar-${k}`).map((r) => [r.percent, r.barClass])).toEqual([
      [0, 'bar-A'],
      [0, 'bar-B'],
    ]);
  });
});
