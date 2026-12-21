import { FormArray, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import {
  PASSWORD_PATTERN,
  PHONE_OR_EMPTY_PATTERN,
  PHONE_PATTERN,
  applyServerErrors,
  describeErrors,
  notBlank,
  twoDecimals,
  wholeNumber,
} from './validators';

describe('notBlank', () => {
  it('treats whitespace-only text as missing', () => {
    expect(notBlank(new FormControl('   '))).toEqual({ required: true });
    expect(notBlank(new FormControl('\t\n'))).toEqual({ required: true });
  });

  it('passes real text, and leaves empty values to Validators.required', () => {
    expect(notBlank(new FormControl(' Asha '))).toBeNull();
    expect(notBlank(new FormControl(''))).toBeNull();
    expect(notBlank(new FormControl<string | null>(null))).toBeNull();
  });
});

describe('wholeNumber', () => {
  it('passes whole numbers and empty values', () => {
    for (const value of [0, 1, 250, -3, null]) {
      expect(wholeNumber(new FormControl<number | null>(value))).toBeNull();
    }
  });

  it('rejects fractions', () => {
    expect(wholeNumber(new FormControl<number | null>(12.5))).toEqual({ integer: true });
    expect(wholeNumber(new FormControl<number | null>(Number.NaN))).toEqual({ integer: true });
  });
});

describe('twoDecimals', () => {
  it('passes rupees, paise and empty values', () => {
    for (const value of [0, 13_500, 1250.5, 10.25, 0.1 + 0.2, null]) {
      expect(twoDecimals(new FormControl<number | null>(value))).toBeNull();
    }
  });

  it('rejects fractions of a paisa', () => {
    expect(twoDecimals(new FormControl<number | null>(10.255))).toEqual({ decimals: true });
    expect(twoDecimals(new FormControl<number | null>(0.001))).toEqual({ decimals: true });
  });
});

describe('patterns', () => {
  it('needs a letter and a digit in a password', () => {
    expect(PASSWORD_PATTERN.test('chai4two')).toBe(true);
    expect(PASSWORD_PATTERN.test('onlyletters')).toBe(false);
    expect(PASSWORD_PATTERN.test('12345678')).toBe(false);
  });

  it('accepts common phone formats', () => {
    expect(PHONE_PATTERN.test('+91 98765 43210')).toBe(true);
    expect(PHONE_PATTERN.test('(011) 2345-6789')).toBe(true);
    expect(PHONE_PATTERN.test('12345')).toBe(false);
    expect(PHONE_PATTERN.test('98765abcde')).toBe(false);
    expect(PHONE_PATTERN.test('')).toBe(false);
  });

  it('lets a profile clear its phone number', () => {
    expect(PHONE_OR_EMPTY_PATTERN.test('')).toBe(true);
    expect(PHONE_OR_EMPTY_PATTERN.test('+91 98765 43210')).toBe(true);
    expect(PHONE_OR_EMPTY_PATTERN.test('12345')).toBe(false);
  });
});

describe('describeErrors', () => {
  /** The errors Angular's own validators produce for `value`. */
  function errorsOf(value: unknown, ...validators: ValidatorFn[]): ValidationErrors | null {
    return new FormControl(value, validators).errors;
  }

  it('is null when there are no errors', () => {
    expect(describeErrors(null, 'validation.emailRequired')).toBeNull();
    expect(describeErrors(errorsOf('ok', Validators.required), 'validation.emailRequired')).toBeNull();
  });

  it('describes each built-in error with its parameters', () => {
    expect(describeErrors(errorsOf('', Validators.required), 'validation.emailRequired')).toEqual({
      key: 'validation.emailRequired',
    });
    expect(describeErrors(errorsOf('abcdef', Validators.maxLength(5)), 'x')).toEqual({
      key: 'validation.maxLength',
      params: { max: 5 },
    });
    expect(describeErrors(errorsOf(0, Validators.min(1)), 'x')).toEqual({ key: 'validation.min', params: { min: 1 } });
    expect(describeErrors(errorsOf(101, Validators.max(100)), 'x')).toEqual({
      key: 'validation.max',
      params: { max: 100 },
    });
    expect(describeErrors(errorsOf(2.5, wholeNumber), 'x')).toEqual({ key: 'validation.wholeNumber' });
    expect(describeErrors(errorsOf(2.555, twoDecimals), 'x')).toEqual({ key: 'validation.twoDecimals' });
  });

  it('falls back to a generic message for other errors', () => {
    expect(describeErrors(errorsOf('not-an-email', Validators.email), 'x')).toEqual({ key: 'validation.invalid' });
    expect(describeErrors(errorsOf('abc', Validators.pattern(/^\d+$/)), 'x')).toEqual({ key: 'validation.invalid' });
    expect(describeErrors({ somethingElse: true }, 'x')).toEqual({ key: 'validation.invalid' });
  });

  it('puts a server message before everything else', () => {
    expect(
      describeErrors({ required: true, tooMuch: true, server: 'That email is taken.' }, 'x', {
        tooMuch: { key: 'custom.tooMuch' },
      }),
    ).toEqual({ key: 'validation.server', params: { fallback: 'That email is taken.' } });
  });

  it("lets a page's own wording win over the generic messages, in the order the errors came", () => {
    const custom = { min: { key: 'validation.payment.amountRequired' }, tooMuch: { key: 'custom.tooMuch' } };
    expect(describeErrors({ required: true, min: { min: 0.01, actual: 0 } }, 'x', custom)).toEqual({
      key: 'validation.payment.amountRequired',
    });
    expect(describeErrors({ tooMuch: true, min: { min: 0.01, actual: 0 } }, 'x', custom)).toEqual({
      key: 'custom.tooMuch',
    });
    // Custom messages for errors the control doesn't have are ignored.
    expect(describeErrors({ required: true }, 'validation.required', custom)).toEqual({ key: 'validation.required' });
  });

  it('keeps the custom message parameters', () => {
    expect(
      describeErrors({ tooFar: true }, 'x', { tooFar: { key: 'validation.quotation.validUntilTooFar', params: { days: 365 } } }),
    ).toEqual({ key: 'validation.quotation.validUntilTooFar', params: { days: 365 } });
  });

  it('picks the generic messages in a fixed order', () => {
    const all: ValidationErrors = {
      decimals: true,
      integer: true,
      max: { max: 100, actual: 200 },
      min: { min: 1, actual: 0 },
      maxlength: { requiredLength: 5, actualLength: 9 },
      required: true,
    };
    const order: string[] = [];
    const remaining = { ...all };
    while (Object.keys(remaining).length > 0) {
      const message = describeErrors(remaining, 'missing')!;
      order.push(message.key);
      const name = {
        missing: 'required',
        'validation.maxLength': 'maxlength',
        'validation.min': 'min',
        'validation.max': 'max',
        'validation.wholeNumber': 'integer',
        'validation.twoDecimals': 'decimals',
      }[message.key]!;
      delete remaining[name];
    }
    expect(order).toEqual([
      'missing',
      'validation.maxLength',
      'validation.min',
      'validation.max',
      'validation.wholeNumber',
      'validation.twoDecimals',
    ]);
  });
});

describe('applyServerErrors', () => {
  function quotationForm() {
    return new FormGroup({
      amount: new FormControl<number | null>(5000),
      lineItems: new FormArray([
        new FormGroup({ label: new FormControl('Sound'), amount: new FormControl<number | null>(3000) }),
        new FormGroup({ label: new FormControl('Lights'), amount: new FormControl<number | null>(2000) }),
      ]),
      event: new FormGroup({ title: new FormControl('Sangeet') }),
    });
  }

  it('puts each message on its control and marks it touched', () => {
    const form = quotationForm();
    const matched = applyServerErrors(form, {
      amount: 'Must equal the sum of the lines.',
      'lineItems[1].label': 'Enter a label.',
      'lineItems.0.amount': 'Too much.',
      'event.title': 'Too long.',
    });

    expect(matched).toBe(true);
    expect(form.get('amount')?.errors).toEqual({ server: 'Must equal the sum of the lines.' });
    expect(form.get('amount')?.touched).toBe(true);
    expect(form.get(['lineItems', 1, 'label'])?.errors).toEqual({ server: 'Enter a label.' });
    expect(form.get(['lineItems', 0, 'amount'])?.errors).toEqual({ server: 'Too much.' });
    expect(form.get(['event', 'title'])?.errors).toEqual({ server: 'Too long.' });
    expect(form.get(['lineItems', 0, 'label'])?.errors).toBeNull();
    expect(form.get(['lineItems', 0, 'label'])?.touched).toBe(false);
    expect(form.invalid).toBe(true);
  });

  it('turns the error into a message that shows the server text', () => {
    const form = quotationForm();
    applyServerErrors(form, { amount: 'Must equal the sum of the lines.' });
    expect(describeErrors(form.get('amount')!.errors, 'x')).toEqual({
      key: 'validation.server',
      params: { fallback: 'Must equal the sum of the lines.' },
    });
  });

  it('skips fields the form does not have', () => {
    const form = quotationForm();
    expect(applyServerErrors(form, { amount: 'Bad.', 'lineItems[5].label': 'Missing.', vendorSlug: 'Unknown.' })).toBe(true);
    expect(form.get('amount')?.errors).toEqual({ server: 'Bad.' });
  });

  it('returns false when nothing matched, so the caller shows the error above the form', () => {
    const form = quotationForm();
    expect(applyServerErrors(form, { vendorSlug: 'Unknown.', 'lineItems[9].amount': 'Bad.' })).toBe(false);
    expect(applyServerErrors(form, {})).toBe(false);
    expect(form.valid).toBe(true);
    expect(form.touched).toBe(false);
  });

  it('clears the server error once the value changes', () => {
    const form = quotationForm();
    applyServerErrors(form, { amount: 'Bad.' });
    form.get('amount')!.setValue(6000);
    expect(form.get('amount')?.errors).toBeNull();
  });
});
