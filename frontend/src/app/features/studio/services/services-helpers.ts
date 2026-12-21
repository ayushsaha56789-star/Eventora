import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { VendorCategory, VendorDashboard } from '../../../core/api/api.models';
import { MyPackage, MyService, PackageRequest, ServiceRequest } from '../../../core/api/studio.models';

/** Error codes that refuse a delete because a booking still points at the item. */
export const IN_USE_CODES: ReadonlySet<string> = new Set(['SERVICE_IN_USE', 'PACKAGE_IN_USE']);

/** The request that saves `service` as it is, with `changes` on top (for example `{ active: false }`). */
export function serviceRequestOf(service: MyService, changes: Partial<ServiceRequest> = {}): ServiceRequest {
  return {
    title: service.title,
    description: service.description,
    categoryCode: service.category.code,
    active: service.active,
    ...changes,
  };
}

/** The request that saves `pkg` as it is, with `changes` on top. */
export function packageRequestOf(serviceId: number, pkg: MyPackage, changes: Partial<PackageRequest> = {}): PackageRequest {
  return {
    serviceId,
    name: pkg.name,
    description: pkg.description,
    price: pkg.price,
    priceUnit: pkg.priceUnit,
    minGuests: pkg.minGuests,
    maxGuests: pkg.maxGuests,
    durationHours: pkg.durationHours,
    inclusions: [...pkg.inclusions],
    extraCharges: pkg.extraCharges,
    cancellationPolicy: pkg.cancellationPolicy,
    active: pkg.active,
    ...changes,
  };
}

/** The list with `service` (as the server returned it) in place of the old one, or added at the end. */
export function withService(list: readonly MyService[], service: MyService): MyService[] {
  return list.some((s) => s.id === service.id)
    ? list.map((s) => (s.id === service.id ? service : s))
    : [...list, service];
}

export function withoutService(list: readonly MyService[], serviceId: number): MyService[] {
  return list.filter((s) => s.id !== serviceId);
}

/** The list with `pkg` saved inside its service: replaced if it was there, added at the end if new. */
export function withPackage(list: readonly MyService[], serviceId: number, pkg: MyPackage): MyService[] {
  return list.map((s) => {
    if (s.id !== serviceId) {
      return s;
    }
    const packages = s.packages.some((p) => p.id === pkg.id)
      ? s.packages.map((p) => (p.id === pkg.id ? pkg : p))
      : [...s.packages, pkg];
    return { ...s, packages };
  });
}

export function withoutPackage(list: readonly MyService[], packageId: number): MyService[] {
  return list.map((s) =>
    s.packages.some((p) => p.id === packageId) ? { ...s, packages: s.packages.filter((p) => p.id !== packageId) } : s,
  );
}

/** How many packages there are, and how many of them customers can book (active, in an active service). */
export function packageCounts(list: readonly MyService[]): { total: number; live: number } {
  let total = 0;
  let live = 0;
  for (const s of list) {
    total += s.packages.length;
    if (s.active) {
      live += s.packages.filter((p) => p.active).length;
    }
  }
  return { total, live };
}

/** The vendor's own categories, main one first: a service must use one of them. */
export function ownCategories(dashboard: VendorDashboard | null | undefined): VendorCategory[] {
  if (!dashboard) {
    return [];
  }
  const primary = dashboard.primaryCategory;
  return [primary, ...dashboard.categories.filter((c) => c.code !== primary.code)];
}

/** i18n key for "N things included", or null for none. */
export function inclusionsKey(count: number): string | null {
  if (count <= 0) {
    return null;
  }
  return count === 1 ? 'studioServices.package.inclusionsOne' : 'studioServices.package.inclusionsMany';
}

/** At least `min` characters once surrounding spaces are ignored. Empty passes (use `required`). */
export function trimmedMinLength(min: number): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    const value = (control.value ?? '').trim();
    return value.length > 0 && value.length < min ? { minlength: { requiredLength: min, actualLength: value.length } } : null;
  };
}

/** Durations go in half hours: 4 and 4.5 pass, 4.25 doesn't. Empty passes. */
export function halfHourSteps(control: AbstractControl<number | null>): ValidationErrors | null {
  const v = control.value;
  return v === null || Number.isInteger(v * 2) ? null : { halfHour: true };
}

/** On the maximum guests control: it can't be below the minimum (a sibling control named `minGuests`). */
export function guestsInOrder(control: AbstractControl<number | null>): ValidationErrors | null {
  const max = control.value;
  const min = control.parent?.get('minGuests')?.value as number | null | undefined;
  return max !== null && min !== null && min !== undefined && min > max ? { guestsOrder: true } : null;
}
