import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';

/** The most packages the API compares at once (GET /api/packages/compare). */
export const COMPARE_LIMIT = 3;
export const COMPARE_STORAGE_KEY = 'ev.compare';

/** Enough about a package to list it in the compare tray before the full details are loaded. */
export interface CompareItem {
  id: number;
  name: string;
  vendorName: string;
  vendorSlug: string;
  demo: boolean;
}

export type CompareAddResult = 'added' | 'present' | 'full';

/**
 * Packages the visitor has picked to compare, kept in localStorage so the picks survive a reload
 * and stay in step across tabs. The compare page itself reads its ids from the address bar, so a
 * shared link always shows the same packages.
 */
@Injectable({ providedIn: 'root' })
export class CompareStore {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly _items = signal<CompareItem[]>(parseCompareItems(this.read()));

  readonly items = this._items.asReadonly();
  readonly ids = computed(() => this._items().map((i) => i.id));
  readonly count = computed(() => this._items().length);
  readonly isFull = computed(() => this._items().length >= COMPARE_LIMIT);

  constructor() {
    this.window?.addEventListener('storage', (event) => {
      if (event.key === COMPARE_STORAGE_KEY) {
        this._items.set(parseCompareItems(event.newValue));
      }
    });
  }

  has(id: number): boolean {
    return this._items().some((i) => i.id === id);
  }

  add(item: CompareItem): CompareAddResult {
    if (this.has(item.id)) {
      return 'present';
    }
    if (this.isFull()) {
      return 'full';
    }
    this.save([...this._items(), item]);
    return 'added';
  }

  remove(id: number): void {
    if (this.has(id)) {
      this.save(this._items().filter((i) => i.id !== id));
    }
  }

  clear(): void {
    this.save([]);
  }

  private save(items: CompareItem[]): void {
    this._items.set(items);
    try {
      if (items.length) {
        this.window?.localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(items));
      } else {
        this.window?.localStorage.removeItem(COMPARE_STORAGE_KEY);
      }
    } catch {
      // Storage can be full or blocked (private browsing); the picks still work for this visit.
    }
  }

  private read(): string | null {
    try {
      return this.window?.localStorage.getItem(COMPARE_STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }
}

/** Reads stored picks defensively: anything malformed is dropped, duplicates removed, at most 3 kept. */
export function parseCompareItems(raw: string | null | undefined): CompareItem[] {
  if (!raw) {
    return [];
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) {
    return [];
  }
  const out: CompareItem[] = [];
  for (const entry of data) {
    if (!isCompareItem(entry) || out.some((i) => i.id === entry.id)) {
      continue;
    }
    out.push({
      id: entry.id,
      name: entry.name,
      vendorName: entry.vendorName,
      vendorSlug: entry.vendorSlug,
      demo: entry.demo === true,
    });
    if (out.length === COMPARE_LIMIT) {
      break;
    }
  }
  return out;
}

function isCompareItem(value: unknown): value is CompareItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v['id'] === 'number' &&
    Number.isSafeInteger(v['id']) &&
    (v['id'] as number) > 0 &&
    typeof v['name'] === 'string' &&
    typeof v['vendorName'] === 'string' &&
    typeof v['vendorSlug'] === 'string'
  );
}
