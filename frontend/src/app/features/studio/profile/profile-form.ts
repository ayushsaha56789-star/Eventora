import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { LocationPrecision } from '../../../core/api/api.models';
import { VendorProfileForm, VendorProfileRequest } from '../../../core/api/studio.models';

/** Same minimums as the API (`businessName` 2–120, `city` 2–80). */
export const PROFILE_MIN = { businessName: 2, city: 2 } as const;
/** Each service area is a city name of at most 80 characters. */
export const AREA_MAX_LENGTH = 80;

/** What the form holds: plain strings (empty means "not set") and category codes. */
export interface ProfileValues {
  businessName: string;
  tagline: string;
  description: string;
  primaryCategory: string;
  /** Codes, including the primary one. */
  categories: string[];
  city: string;
  serviceAreas: string[];
  address: string;
  /** How the point looked up from the address shows on maps. */
  locationPrecision: LocationPrecision;
  phone: string;
  email: string;
  website: string;
  instagram: string;
  yearsInBusiness: number | null;
  cancellationPolicy: string;
}

/** An Indian mobile number: 10 digits starting with 6–9, after an optional +91 or 0. */
const INDIAN_MOBILE = /^(?:\+91|0)?([6-9]\d{9})$/;
/** Instagram handles use letters, numbers, dots and underscores. */
const INSTAGRAM_HANDLE = /^[A-Za-z0-9._]+$/;

/** `+91 98765 43210`, `098765 43210` and `9876543210` all become `9876543210`; anything else is kept as typed. */
export function normalizePhone(value: string): string | null {
  const compact = value.replace(/\s+/g, '');
  if (compact === '') {
    return null;
  }
  return INDIAN_MOBILE.exec(compact)?.[1] ?? compact;
}

/** `@beatbazaar` → `beatbazaar`. */
export function stripAt(value: string): string {
  return value.trim().replace(/^@+/, '');
}

/** Whitespace-only text counts as empty; otherwise the trimmed text must be at least `min` long. */
export function minTrimmed(min: number): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    const value = (control.value ?? '').trim();
    return value.length > 0 && value.length < min ? { minlength: { requiredLength: min, actualLength: value.length } } : null;
  };
}

/** Empty passes; otherwise an Indian mobile number (spaces allowed). */
export function indianMobile(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = (control.value ?? '').replace(/\s+/g, '');
  return value === '' || INDIAN_MOBILE.test(value) ? null : { mobile: true };
}

/** Empty passes; otherwise a full `https://` address with a host name. */
export function httpsUrl(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = (control.value ?? '').trim();
  if (value === '') {
    return null;
  }
  if (!/^https:\/\//i.test(value) || /\s/.test(value)) {
    return { https: true };
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.') ? null : { https: true };
  } catch {
    return { https: true };
  }
}

/** Empty passes; a leading @ is fine (it is removed before saving). */
export function instagramHandle(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = stripAt(control.value ?? '');
  return value === '' || INSTAGRAM_HANDLE.test(value) ? null : { instagram: true };
}

/** At most `max` items in a list control; the error is named `name`. */
export function maxItems(max: number, name: string): ValidatorFn {
  return (control: AbstractControl<readonly unknown[] | null>): ValidationErrors | null =>
    (control.value?.length ?? 0) > max ? { [name]: { max } } : null;
}

/** A service area can't be the base city (the `city` control next to it); the error names the area. */
export function areaNotBase(control: AbstractControl<readonly string[] | null>): ValidationErrors | null {
  const city = ((control.parent?.get('city')?.value as string | null | undefined) ?? '').trim().toLocaleLowerCase();
  const clash = city === '' ? undefined : (control.value ?? []).find((a) => a.trim().toLocaleLowerCase() === city);
  return clash === undefined ? null : { areaIsBase: { area: clash } };
}

/** The form's starting values for a loaded profile. */
export function valuesOf(p: VendorProfileForm): ProfileValues {
  const primary = p.primaryCategory.code;
  const codes = p.categories.map((c) => c.code);
  return {
    businessName: p.businessName,
    tagline: p.tagline ?? '',
    description: p.description ?? '',
    primaryCategory: primary,
    categories: codes.includes(primary) ? codes : [primary, ...codes],
    city: p.city,
    serviceAreas: [...p.serviceAreas],
    address: p.address ?? '',
    locationPrecision: p.locationPrecision ?? 'AREA',
    phone: p.phone ?? '',
    email: p.email ?? '',
    website: p.website ?? '',
    instagram: p.instagram ?? '',
    yearsInBusiness: p.yearsInBusiness,
    cancellationPolicy: p.cancellationPolicy ?? '',
  };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** The request body: trimmed text, empty → null, primary category first, phone and Instagram cleaned up. */
export function toRequest(v: ProfileValues, version: number): VendorProfileRequest {
  const primary = v.primaryCategory;
  return {
    businessName: v.businessName.trim(),
    tagline: textOrNull(v.tagline),
    description: textOrNull(v.description),
    city: v.city.trim(),
    address: textOrNull(v.address),
    locationPrecision: v.locationPrecision,
    phone: normalizePhone(v.phone),
    email: textOrNull(v.email),
    website: textOrNull(v.website),
    instagram: textOrNull(stripAt(v.instagram)),
    yearsInBusiness: v.yearsInBusiness,
    primaryCategory: primary,
    categories: [primary, ...v.categories.filter((c) => c !== primary)],
    serviceAreas: v.serviceAreas.map((a) => a.trim()).filter((a) => a !== ''),
    cancellationPolicy: textOrNull(v.cancellationPolicy),
    version,
  };
}

/** True when saving `a` would send the same profile as `b` (category order doesn't matter). */
export function sameProfile(a: ProfileValues, b: ProfileValues): boolean {
  const key = (v: ProfileValues): string => {
    const r = toRequest(v, 0);
    return JSON.stringify({ ...r, categories: [r.primaryCategory, ...r.categories.slice(1).sort()] });
  };
  return key(a) === key(b);
}

/**
 * The API names list items `serviceAreas[3]`; the form keeps each list in one control, so the
 * error goes on the list.
 */
export function listFieldErrors(fields: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, message] of Object.entries(fields)) {
    const key = path.replace(/\[\d+\].*$/, '');
    out[key] ??= message;
  }
  return out;
}
