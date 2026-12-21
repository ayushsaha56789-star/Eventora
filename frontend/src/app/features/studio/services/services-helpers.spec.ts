import { FormControl, FormGroup } from '@angular/forms';
import { testCategory } from '../../../../testing/fixtures';
import { testMyPackage, testMyService, testVendorDashboard } from '../../../../testing/studio-fixtures';
import {
  guestsInOrder,
  halfHourSteps,
  inclusionsKey,
  ownCategories,
  packageCounts,
  packageRequestOf,
  serviceRequestOf,
  trimmedMinLength,
  withPackage,
  withService,
  withoutPackage,
  withoutService,
} from './services-helpers';

describe('services helpers', () => {
  describe('requests', () => {
    it('saves a service as it is, with the changes on top', () => {
      const service = testMyService(3, { title: 'Wedding DJ', description: 'Loud and proud.' });
      expect(serviceRequestOf(service, { active: false })).toEqual({
        title: 'Wedding DJ',
        description: 'Loud and proud.',
        categoryCode: 'djs',
        active: false,
      });
    });

    it('saves a package as it is, with the changes on top, without sharing its inclusions array', () => {
      const pkg = testMyPackage(31, { price: 40_000, priceUnit: 'PER_HOUR' });
      const request = packageRequestOf(3, pkg, { active: false });
      expect(request).toEqual({
        serviceId: 3,
        name: 'Package 31',
        description: null,
        price: 40_000,
        priceUnit: 'PER_HOUR',
        minGuests: 50,
        maxGuests: 300,
        durationHours: 5,
        inclusions: ['DJ console', 'Sound system'],
        extraCharges: null,
        cancellationPolicy: null,
        active: false,
      });
      expect(request.inclusions).not.toBe(pkg.inclusions);
    });
  });

  describe('list updates', () => {
    const list = [testMyService(1), testMyService(2)];

    it('replaces a saved service in place and adds a new one at the end', () => {
      const renamed = testMyService(1, { title: 'Renamed' });
      expect(withService(list, renamed).map((s) => s.title)).toEqual(['Renamed', 'Service 2']);
      expect(withService(list, testMyService(9)).map((s) => s.id)).toEqual([1, 2, 9]);
      expect(withoutService(list, 1).map((s) => s.id)).toEqual([2]);
    });

    it('replaces a saved package in its service, adds a new one at the end and removes one by id', () => {
      const changed = withPackage(list, 2, testMyPackage(21, { name: 'Changed' }));
      expect(changed[1].packages.map((p) => p.name)).toEqual(['Changed', 'Package 22']);
      expect(changed[0]).toBe(list[0]);

      const added = withPackage(list, 1, testMyPackage(99));
      expect(added[0].packages.map((p) => p.id)).toEqual([11, 12, 99]);

      const removed = withoutPackage(list, 12);
      expect(removed[0].packages.map((p) => p.id)).toEqual([11]);
      expect(removed[1]).toBe(list[1]);
    });
  });

  it('counts packages, and as bookable only active ones in active services', () => {
    const list = [
      testMyService(1, { packages: [testMyPackage(11), testMyPackage(12, { active: false })] }),
      testMyService(2, { active: false }),
    ];
    expect(packageCounts(list)).toEqual({ total: 4, live: 1 });
    expect(packageCounts([])).toEqual({ total: 0, live: 0 });
  });

  it("puts the vendor's main category first, once", () => {
    const dashboard = testVendorDashboard({
      primaryCategory: testCategory('lighting'),
      categories: [testCategory('djs'), testCategory('lighting'), testCategory('decor')],
    });
    expect(ownCategories(dashboard).map((c) => c.code)).toEqual(['lighting', 'djs', 'decor']);
    expect(ownCategories(null)).toEqual([]);
  });

  it('words the inclusions count, and says nothing for none', () => {
    expect(inclusionsKey(0)).toBeNull();
    expect(inclusionsKey(1)).toBe('studioServices.package.inclusionsOne');
    expect(inclusionsKey(4)).toBe('studioServices.package.inclusionsMany');
  });

  describe('validators', () => {
    it('measures length without the surrounding spaces, and lets empty through', () => {
      const min2 = trimmedMinLength(2);
      expect(min2(new FormControl(' a '))).toEqual({ minlength: { requiredLength: 2, actualLength: 1 } });
      expect(min2(new FormControl('ab'))).toBeNull();
      expect(min2(new FormControl(''))).toBeNull();
      expect(min2(new FormControl<string | null>(null))).toBeNull();
    });

    it('takes durations in half hours', () => {
      expect(halfHourSteps(new FormControl<number | null>(4))).toBeNull();
      expect(halfHourSteps(new FormControl<number | null>(4.5))).toBeNull();
      expect(halfHourSteps(new FormControl<number | null>(null))).toBeNull();
      expect(halfHourSteps(new FormControl<number | null>(4.25))).toEqual({ halfHour: true });
    });

    it('wants the most guests to be at least the fewest', () => {
      const group = new FormGroup({
        minGuests: new FormControl<number | null>(100),
        maxGuests: new FormControl<number | null>(50, [guestsInOrder]),
      });
      // A control validates before it has a parent, so check again once it sits in the group.
      group.controls.maxGuests.updateValueAndValidity();
      expect(group.controls.maxGuests.errors).toEqual({ guestsOrder: true });

      group.controls.maxGuests.setValue(100);
      expect(group.controls.maxGuests.errors).toBeNull();

      group.controls.minGuests.setValue(null);
      group.controls.maxGuests.setValue(10);
      expect(group.controls.maxGuests.errors).toBeNull();
    });
  });
});
