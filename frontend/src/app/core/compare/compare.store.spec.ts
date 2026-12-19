import { TestBed } from '@angular/core/testing';
import { COMPARE_LIMIT, COMPARE_STORAGE_KEY, CompareItem, CompareStore, parseCompareItems } from './compare.store';

function item(id: number, changes: Partial<CompareItem> = {}): CompareItem {
  return { id, name: `Package ${id}`, vendorName: 'Beat Bazaar', vendorSlug: 'beat-bazaar', demo: true, ...changes };
}

describe('parseCompareItems', () => {
  it('reads stored picks', () => {
    expect(parseCompareItems(JSON.stringify([item(12), item(13)]))).toEqual([item(12), item(13)]);
  });

  it('drops malformed entries and duplicates and keeps at most the limit', () => {
    const raw = JSON.stringify([
      item(1),
      { id: '2', name: 'x', vendorName: 'y', vendorSlug: 'z' },
      { id: -3, name: 'x', vendorName: 'y', vendorSlug: 'z' },
      { id: 4.5, name: 'x', vendorName: 'y', vendorSlug: 'z' },
      { id: 5, name: 'x' },
      null,
      item(1, { name: 'duplicate' }),
      item(6, { demo: 'yes' as unknown as boolean }),
      item(7),
      item(8),
    ]);
    const parsed = parseCompareItems(raw);
    expect(parsed.map((i) => i.id)).toEqual([1, 6, 7]);
    expect(parsed[1].demo).toBe(false);
    expect(parsed).toHaveLength(COMPARE_LIMIT);
  });

  it('ignores anything that is not a JSON list', () => {
    for (const raw of [null, undefined, '', 'not json', '{"id":1}', '42']) {
      expect(parseCompareItems(raw)).toEqual([]);
    }
  });
});

describe('CompareStore', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('adds up to three picks and saves them', () => {
    const store = TestBed.inject(CompareStore);
    expect(store.add(item(1))).toBe('added');
    expect(store.add(item(1))).toBe('present');
    expect(store.add(item(2))).toBe('added');
    expect(store.add(item(3))).toBe('added');
    expect(store.isFull()).toBe(true);
    expect(store.add(item(4))).toBe('full');

    expect(store.ids()).toEqual([1, 2, 3]);
    expect(parseCompareItems(localStorage.getItem(COMPARE_STORAGE_KEY))).toEqual([item(1), item(2), item(3)]);
  });

  it('removes picks and clears storage when the last one goes', () => {
    const store = TestBed.inject(CompareStore);
    store.add(item(1));
    store.add(item(2));

    store.remove(1);
    expect(store.ids()).toEqual([2]);
    store.remove(99);
    expect(store.count()).toBe(1);
    store.clear();
    expect(store.count()).toBe(0);
    expect(localStorage.getItem(COMPARE_STORAGE_KEY)).toBeNull();
  });

  it('restores picks saved earlier', () => {
    localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify([item(12), item(13)]));
    const store = TestBed.inject(CompareStore);
    expect(store.ids()).toEqual([12, 13]);
    expect(store.has(13)).toBe(true);
  });

  it('follows changes made in another tab', () => {
    const store = TestBed.inject(CompareStore);
    window.dispatchEvent(
      new StorageEvent('storage', { key: COMPARE_STORAGE_KEY, newValue: JSON.stringify([item(5)]) }),
    );
    expect(store.ids()).toEqual([5]);

    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: '[]' }));
    expect(store.ids()).toEqual([5]);
  });
});
