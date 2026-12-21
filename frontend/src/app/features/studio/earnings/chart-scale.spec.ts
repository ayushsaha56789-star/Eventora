import { barOf, chartScale, niceStep, positionOf } from './chart-scale';

describe('chart scale', () => {
  it('rounds a step up to 1, 2, 2.5 or 5 times a power of ten', () => {
    expect(niceStep(1)).toBe(1);
    expect(niceStep(3)).toBe(5);
    expect(niceStep(7)).toBe(10);
    expect(niceStep(120)).toBe(200);
    expect(niceStep(22_500)).toBe(25_000);
    expect(niceStep(0)).toBe(1);
    expect(niceStep(Number.NaN)).toBe(1);
  });

  it('covers every value with round ticks from zero', () => {
    expect(chartScale([0, 90_000, 30_000])).toEqual({ top: 100_000, bottom: 0, ticks: [0, 25_000, 50_000, 75_000, 100_000] });
  });

  it('adds steps below zero for a negative month', () => {
    expect(chartScale([10_000, -5_000])).toEqual({ top: 10_000, bottom: -5_000, ticks: [-5_000, 0, 5_000, 10_000] });
  });

  it('is just the zero line when there is nothing to show', () => {
    expect(chartScale([0, 0, 0])).toEqual({ top: 1, bottom: 0, ticks: [0] });
    expect(chartScale([])).toEqual({ top: 1, bottom: 0, ticks: [0] });
  });

  it('places values and bars from the top of the plot', () => {
    const scale = chartScale([90_000]);
    expect(positionOf(scale, 100_000)).toBe(0);
    expect(positionOf(scale, 25_000)).toBe(75);
    expect(positionOf(scale, 0)).toBe(100);
    expect(barOf(scale, 90_000)).toEqual({ top: 10, height: 90, negative: false });
    expect(barOf(scale, 0)).toEqual({ top: 100, height: 0, negative: false });
  });

  it('hangs a negative bar below the zero line', () => {
    const scale = chartScale([10_000, -5_000]);
    const bar = barOf(scale, -5_000);
    expect(bar.negative).toBe(true);
    expect(bar.top).toBeCloseTo(66.667, 2);
    expect(bar.height).toBeCloseTo(33.333, 2);
  });
});
