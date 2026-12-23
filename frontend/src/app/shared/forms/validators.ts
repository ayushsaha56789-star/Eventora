import { AbstractControl, ValidationErrors } from '@angular/forms';
import { hasAtMostTwoDecimals } from '../../core/format/money';

/** Same rules as the backend request DTOs, so most mistakes are caught before sending. */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).+$/;
export const PHONE_PATTERN = /^[+0-9 ()-]{7,20}$/;
/** Profile updates accept an empty phone number, which clears it. */
export const PHONE_OR_EMPTY_PATTERN = /^$|^[+0-9 ()-]{7,20}$/;
/** A UPI ID (name@handle, such as asha.decor@okaxis), or empty to remove it. */
export const UPI_ID_OR_EMPTY_PATTERN = /^$|^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9]{2,32}$/;

/** Treats whitespace-only text as missing (Validators.required does not). */
export function notBlank(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = control.value ?? '';
  return value.length > 0 && value.trim().length === 0 ? { required: true } : null;
}

/** Whole numbers only, for guest counts. Empty passes (use `required` for that). */
export function wholeNumber(control: AbstractControl<number | null>): ValidationErrors | null {
  const v = control.value;
  return v === null || Number.isInteger(v) ? null : { integer: true };
}

/** Rupee amounts: at most two decimals (paise). Empty passes. */
export function twoDecimals(control: AbstractControl<number | null>): ValidationErrors | null {
  const v = control.value;
  return v === null || hasAtMostTwoDecimals(v) ? null : { decimals: true };
}

/** A field error as an i18n key and its parameters. */
export interface FieldMessage {
  key: string;
  params?: Record<string, unknown>;
}

/**
 * The message for the common validator errors. `requiredKey` names the "missing" message; `custom`
 * maps a page's own errors (or rewords built-in ones); anything else is `validation.invalid`.
 */
export function describeErrors(
  errors: ValidationErrors | null,
  requiredKey: string,
  custom: Record<string, FieldMessage> = {},
): FieldMessage | null {
  if (!errors) {
    return null;
  }
  if (errors['server']) {
    return { key: 'validation.server', params: { fallback: errors['server'] } };
  }
  // A page's own wording wins over the generic messages below.
  for (const name of Object.keys(errors)) {
    if (custom[name]) {
      return custom[name];
    }
  }
  if (errors['required']) {
    return { key: requiredKey };
  }
  if (errors['maxlength']) {
    return { key: 'validation.maxLength', params: { max: errors['maxlength'].requiredLength } };
  }
  if (errors['min']) {
    return { key: 'validation.min', params: { min: errors['min'].min } };
  }
  if (errors['max']) {
    return { key: 'validation.max', params: { max: errors['max'].max } };
  }
  if (errors['integer']) {
    return { key: 'validation.wholeNumber' };
  }
  if (errors['decimals']) {
    return { key: 'validation.twoDecimals' };
  }
  return { key: 'validation.invalid' };
}

/**
 * Puts the API's `fields` errors on the matching controls (`lineItems[0].label` finds the label
 * of the first line). Returns false when none matched, so the caller can show the error above
 * the form instead.
 */
export function applyServerErrors(form: AbstractControl, fields: Readonly<Record<string, string>>): boolean {
  let matched = false;
  for (const [path, message] of Object.entries(fields)) {
    const parts = path
      .replace(/\[(\d+)\]/g, '.$1')
      .split('.')
      .filter((p) => p.length > 0)
      .map((p) => (/^\d+$/.test(p) ? Number(p) : p));
    const control = form.get(parts);
    if (control) {
      control.setErrors({ server: message });
      control.markAsTouched();
      matched = true;
    }
  }
  return matched;
}
