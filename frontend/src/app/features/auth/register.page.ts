import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, startWith } from 'rxjs';
import { AccountType, Language, RegisterRequest } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CatalogApi } from '../../core/api/eventora-api';
import { CITY_SUGGESTIONS } from '../../core/cities';
import { AuthService } from '../../core/auth/auth.service';
import { LanguageService } from '../../core/i18n/language.service';
import { notBlank, PASSWORD_PATTERN, PHONE_PATTERN } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';
import { AuthShell, safeReturnUrl } from './auth-shell';

type FieldName =
  | 'fullName'
  | 'email'
  | 'password'
  | 'phone'
  | 'city'
  | 'businessName'
  | 'vendorCategory';

interface FieldMessage {
  key: string;
  params?: Record<string, unknown>;
}

@Component({
  selector: 'ev-register-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, LucideDynamicIcon, FormAlert, AuthShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.page.html',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(CatalogApi);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** `?as=vendor` (from "List your business" links) preselects the vendor form. */
  readonly as = input<string>();
  /** `?returnUrl=/join/…`: where to go after creating the account (same rules as on the login page). */
  readonly returnUrl = input<string>();
  /** Keeps the return address on the link to the login page. */
  protected readonly returnQuery = computed(() => {
    const url = safeReturnUrl(this.returnUrl());
    return url ? { returnUrl: url } : {};
  });

  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly vendorCategories = rxResource({ stream: () => this.catalog.vendorCategories() });

  protected readonly form = this.fb.group({
    accountType: this.fb.control<AccountType>('CUSTOMER'),
    fullName: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: [
      '',
      [Validators.required, Validators.minLength(8), Validators.maxLength(72), Validators.pattern(PASSWORD_PATTERN)],
    ],
    phone: ['', [Validators.pattern(PHONE_PATTERN)]],
    city: ['', [Validators.maxLength(80)]],
    preferredLanguage: this.fb.control<Language>(this.language.current()),
    businessName: ['', [Validators.maxLength(120)]],
    vendorCategory: [''],
  });

  protected readonly accountType = toSignal(this.form.controls.accountType.valueChanges, {
    initialValue: this.form.controls.accountType.value,
  });
  protected readonly isVendor = computed(() => this.accountType() === 'VENDOR');

  private readonly passwordValue = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  protected readonly passwordChecks = computed(() => {
    const value = this.passwordValue();
    return [
      { key: 'auth.password.length', met: value.length >= 8 && value.length <= 72 },
      { key: 'auth.password.letter', met: /[A-Za-z]/.test(value) },
      { key: 'auth.password.number', met: /\d/.test(value) },
    ];
  });

  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly showPassword = signal(false);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');

  constructor() {
    // Vendor accounts need a business name, a main service and a city.
    this.form.controls.accountType.valueChanges
      .pipe(startWith(this.form.controls.accountType.value), takeUntilDestroyed())
      .subscribe((type) => this.applyAccountTypeRules(type));

    effect(() => {
      const as = this.as();
      untracked(() => this.form.controls.accountType.setValue(as === 'vendor' ? 'VENDOR' : 'CUSTOMER'));
    });
  }

  protected chooseAccountType(type: AccountType): void {
    this.form.controls.accountType.setValue(type);
  }

  protected showError(name: FieldName): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  protected errorFor(name: FieldName): FieldMessage | null {
    const errors = this.form.controls[name].errors;
    if (!errors) {
      return null;
    }
    if (errors['server']) {
      return { key: 'validation.server', params: { fallback: errors['server'] } };
    }
    if (errors['taken']) {
      return { key: 'errors.EMAIL_TAKEN' };
    }
    if (errors['required']) {
      return { key: `validation.${name}Required` };
    }
    if (errors['maxlength']) {
      return { key: 'validation.maxLength', params: { max: errors['maxlength'].requiredLength } };
    }
    if (name === 'email' && errors['email']) {
      return { key: 'validation.email' };
    }
    if (name === 'password') {
      return { key: errors['minlength'] ? 'validation.passwordLength' : 'validation.passwordPattern' };
    }
    if (name === 'phone') {
      return { key: 'validation.phone' };
    }
    return { key: 'validation.invalid' };
  }

  protected describedBy(name: FieldName, hintId?: string): string | null {
    const ids = [hintId, this.showError(name) ? `reg-${name}-error` : null].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  }

  protected submit(): void {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('.ng-invalid:is(input, select)')?.focus();
      return;
    }
    if (this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    this.auth
      .register(this.buildRequest())
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (user) => {
          this.language.use(user.preferredLanguage).subscribe();
          void this.router.navigateByUrl(safeReturnUrl(this.returnUrl()) ?? this.auth.homeRoute());
        },
        error: (err: unknown) => this.handleError(toApiError(err)),
      });
  }

  private buildRequest(): RegisterRequest {
    const v = this.form.getRawValue();
    const optional = (value: string) => value.trim() || undefined;
    const request: RegisterRequest = {
      accountType: v.accountType,
      fullName: v.fullName.trim(),
      email: v.email.trim(),
      password: v.password,
      phone: optional(v.phone),
      city: optional(v.city),
      preferredLanguage: v.preferredLanguage,
    };
    if (v.accountType === 'VENDOR') {
      request.businessName = v.businessName.trim();
      request.vendorCategory = v.vendorCategory;
    }
    return request;
  }

  private handleError(error: ApiError): void {
    this.error.set(error);
    if (error.code === 'EMAIL_TAKEN') {
      this.form.controls.email.setErrors({ taken: true });
      this.form.controls.email.markAsTouched();
    }
    for (const [field, message] of Object.entries(error.fields)) {
      const control = this.form.get(field);
      if (control && field !== 'accountType' && field !== 'preferredLanguage') {
        control.setErrors({ server: message });
        control.markAsTouched();
      }
    }
    afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
  }

  private applyAccountTypeRules(type: AccountType): void {
    const { city, businessName, vendorCategory } = this.form.controls;
    if (type === 'VENDOR') {
      city.setValidators([Validators.required, notBlank, Validators.maxLength(80)]);
      businessName.setValidators([Validators.required, notBlank, Validators.maxLength(120)]);
      vendorCategory.setValidators([Validators.required]);
    } else {
      city.setValidators([Validators.maxLength(80)]);
      businessName.setValidators([Validators.maxLength(120)]);
      vendorCategory.setValidators([]);
    }
    for (const control of [city, businessName, vendorCategory]) {
      control.updateValueAndValidity({ emitEvent: false });
    }
  }
}
