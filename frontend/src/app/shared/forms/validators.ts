import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Same rules as the backend request DTOs, so most mistakes are caught before sending. */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).+$/;
export const PHONE_PATTERN = /^[+0-9 ()-]{7,20}$/;
/** Profile updates accept an empty phone number, which clears it. */
export const PHONE_OR_EMPTY_PATTERN = /^$|^[+0-9 ()-]{7,20}$/;

/** Treats whitespace-only text as missing (Validators.required does not). */
export function notBlank(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = control.value ?? '';
  return value.length > 0 && value.trim().length === 0 ? { required: true } : null;
}
