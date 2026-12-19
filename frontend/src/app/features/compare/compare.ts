import { ComparedPackage } from '../../core/api/api.models';
import { COMPARE_LIMIT } from '../../core/compare/compare.store';

export interface ParsedCompareIds {
  /** Unique positive ids in the order given, at most {@link COMPARE_LIMIT}. */
  ids: number[];
  /** True when more ids were given than can be compared. */
  truncated: boolean;
}

/** Reads `?ids=12,13,14`, ignoring anything that is not a positive whole number. */
export function parseCompareIds(raw: string | null | undefined): ParsedCompareIds {
  const ids: number[] = [];
  for (const part of (raw ?? '').split(',')) {
    const text = part.trim();
    if (!/^\d{1,15}$/.test(text)) {
      continue;
    }
    const id = Number(text);
    if (id > 0 && Number.isSafeInteger(id) && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return { ids: ids.slice(0, COMPARE_LIMIT), truncated: ids.length > COMPARE_LIMIT };
}

/** Rows of the comparison table, in display order. */
export const COMPARE_ROWS = [
  'vendor',
  'service',
  'price',
  'guests',
  'duration',
  'inclusions',
  'extraCharges',
  'cancellation',
] as const;

export type CompareRow = (typeof COMPARE_ROWS)[number];

export interface Comparison {
  packages: ComparedPackage[];
  /** Rows whose values are not the same for every package (only with two or more packages). */
  differs: ReadonlySet<CompareRow>;
  /** Package ids with the lowest price, set only when prices share a unit and are not all equal. */
  lowest: ReadonlySet<number>;
  /** Per package id: the normalised inclusions no other compared package lists. */
  uniqueInclusions: ReadonlyMap<number, ReadonlySet<string>>;
}

/** Lower-case, single-spaced and without trailing punctuation, so "DJ console." matches "dj console". */
export function normaliseText(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!]+$/, '');
}

function signature(p: ComparedPackage, row: CompareRow): string {
  switch (row) {
    case 'vendor':
      return p.vendor.slug;
    case 'service':
      return `${p.category.code}|${normaliseText(p.serviceTitle)}`;
    case 'price':
      return `${p.price}|${p.priceUnit}`;
    case 'guests':
      return `${p.minGuests ?? ''}|${p.maxGuests ?? ''}`;
    case 'duration':
      return String(p.durationHours ?? '');
    case 'inclusions':
      return [...new Set(p.inclusions.map(normaliseText))].sort().join('\n');
    case 'extraCharges':
      return normaliseText(p.extraCharges);
    case 'cancellation':
      return normaliseText(p.cancellationPolicy);
  }
}

/** Works out which rows differ, the cheapest package and the inclusions only one package has. */
export function buildComparison(packages: ComparedPackage[]): Comparison {
  const several = packages.length >= 2;

  const differs = new Set<CompareRow>();
  if (several) {
    for (const row of COMPARE_ROWS) {
      if (new Set(packages.map((p) => signature(p, row))).size > 1) {
        differs.add(row);
      }
    }
  }

  // Prices in different units (per guest vs per event) cannot be ranked honestly.
  const lowest = new Set<number>();
  const sameUnit = several && packages.every((p) => p.priceUnit === packages[0].priceUnit);
  if (sameUnit) {
    const min = Math.min(...packages.map((p) => p.price));
    const cheapest = packages.filter((p) => p.price === min);
    if (cheapest.length < packages.length) {
      cheapest.forEach((p) => lowest.add(p.id));
    }
  }

  const uniqueInclusions = new Map<number, Set<string>>();
  for (const p of packages) {
    const own = new Set(p.inclusions.map(normaliseText).filter(Boolean));
    if (several) {
      for (const other of packages) {
        if (other.id !== p.id) {
          other.inclusions.forEach((i) => own.delete(normaliseText(i)));
        }
      }
    } else {
      own.clear();
    }
    uniqueInclusions.set(p.id, own);
  }

  return { packages, differs, lowest, uniqueInclusions };
}
