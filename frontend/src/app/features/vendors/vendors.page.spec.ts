import { pageWindow, parsePageParam } from './vendors.page';

describe('parsePageParam', () => {
  it('reads a positive whole page number', () => {
    expect(parsePageParam('1')).toBe(1);
    expect(parsePageParam('12')).toBe(12);
  });

  it('falls back to page 1 for anything invalid', () => {
    for (const value of [undefined, null, '', '0', '-3', '2.5', 'abc', '99999999']) {
      expect(parsePageParam(value)).toBe(1);
    }
  });
});

describe('pageWindow', () => {
  it('lists every page when there are few', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageWindow(1, 0)).toEqual([]);
  });

  it('shows the first, last and neighbouring pages with gaps', () => {
    expect(pageWindow(1, 12)).toEqual([1, 2, null, 12]);
    expect(pageWindow(5, 12)).toEqual([1, null, 4, 5, 6, null, 12]);
    expect(pageWindow(12, 12)).toEqual([1, null, 11, 12]);
  });

  it('does not show a gap between adjacent pages', () => {
    expect(pageWindow(3, 12)).toEqual([1, 2, 3, 4, null, 12]);
  });
});
