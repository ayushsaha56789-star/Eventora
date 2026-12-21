/** The value axis of a bar chart: round tick values from `bottom` (0 or below) to `top`. */
export interface ChartScale {
  top: number;
  bottom: number;
  ticks: number[];
}

/** The nearest "round" step at or above `raw`: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) {
    return 1;
  }
  const power = 10 ** Math.floor(Math.log10(raw));
  const f = raw / power;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * power;
}

/**
 * An axis that always includes zero and covers every value with about `intervals` round steps
 * (90,000 → 0, 25K, 50K, 75K, 1L). Negative values (a month with more refunds than payments)
 * get steps below zero. With nothing but zeros the axis is just the zero line.
 */
export function chartScale(values: readonly number[], intervals = 4): ChartScale {
  const finite = values.filter((v) => Number.isFinite(v));
  const max = Math.max(0, ...finite);
  const min = Math.min(0, ...finite);
  if (max - min <= 0) {
    return { top: 1, bottom: 0, ticks: [0] };
  }
  const step = niceStep((max - min) / intervals);
  const top = Math.ceil(max / step) * step || 0;
  const bottom = Math.floor(min / step) * step || 0;
  const ticks: number[] = [];
  for (let i = 0; bottom + i * step <= top + step / 2; i++) {
    ticks.push(Math.round((bottom + i * step) * 100) / 100 || 0);
  }
  return { top, bottom, ticks };
}

/** Where `value` sits on the axis, as a percentage from the top of the plot. */
export function positionOf(scale: ChartScale, value: number): number {
  const span = scale.top - scale.bottom;
  return span > 0 ? ((scale.top - value) / span) * 100 : 100;
}

/** A bar from the zero line to `value`: its top edge and height, in percent of the plot. */
export interface BarGeometry {
  top: number;
  height: number;
  negative: boolean;
}

export function barOf(scale: ChartScale, value: number): BarGeometry {
  const zero = positionOf(scale, 0);
  const end = positionOf(scale, value);
  return value < 0 ? { top: zero, height: end - zero, negative: true } : { top: end, height: zero - end, negative: false };
}
