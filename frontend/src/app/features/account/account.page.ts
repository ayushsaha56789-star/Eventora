import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { Language, UpdateProfileRequest, UserProfile } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { UserApi } from '../../core/api/eventora-api';
import { AuthService } from '../../core/auth/auth.service';
import { CITY_SUGGESTIONS } from '../../core/cities';
import { LanguageService } from '../../core/i18n/language.service';
import { notBlank, PHONE_OR_EMPTY_PATTERN, UPI_ID_OR_EMPTY_PATTERN } from '../../shared/forms/validators';
import { ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { PasswordForm } from './password-form';

type Field = 'fullName' | 'phone' | 'city' | 'upiId';

/** Spaces around a pasted UPI ID don't count; they're trimmed before saving. */
function upiId(control: AbstractControl<string>): ValidationErrors | null {
  return UPI_ID_OR_EMPTY_PATTERN.test(control.value.trim()) ? null : { upiId: true };
}

@Component({
  selector: 'ev-account-page',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, ErrorState, FormAlert, DashboardHeading, PasswordForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account.page.html',
})
export class AccountPage {
  private readonly users = inject(UserApi);
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly profile = rxResource({ stream: () => this.users.profile() });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.profile.error();
    return err ? toApiError(err) : null;
  });
  protected readonly isCustomer = computed(() => this.profile.hasValue() && this.profile.value().role === 'CUSTOMER');

  protected readonly form = this.fb.group({
    fullName: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
    phone: ['', [Validators.pattern(PHONE_OR_EMPTY_PATTERN)]],
    city: ['', [Validators.maxLength(80)]],
    preferredLanguage: this.fb.control<Language>('en'),
    emailNotifications: this.fb.control(true),
    /** Vendors only; locked for demo vendors, where anyone can sign in. */
    upiId: ['', [upiId, Validators.maxLength(100)]],
  });

  /** What the email switch does here: demo accounts get no emails, and a server may send none yet. */
  protected readonly emailHintKey = computed(() => {
    if (!this.profile.hasValue()) {
      return 'account.emailOnHint';
    }
    const p = this.profile.value();
    if (p.demo) {
      return 'account.emailDemo';
    }
    return p.emailAvailable ? 'account.emailOnHint' : 'account.emailNotSetUp';
  });

  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly saved = signal(false);
  protected readonly saveError = signal<ApiError | null>(null);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');

  constructor() {
    effect(() => {
      if (this.profile.hasValue()) {
        const p = this.profile.value();
        untracked(() => this.fill(p));
      }
    });
    // Editing again hides the "saved" message.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.saved.set(false));
  }

  protected showError(name: Field): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  protected errorKey(name: Field): { key: string; params?: Record<string, unknown> } | null {
    const errors = this.form.controls[name].errors;
    if (!errors) {
      return null;
    }
    if (errors['server']) {
      return { key: 'validation.server', params: { fallback: errors['server'] } };
    }
    if (errors['required']) {
      return { key: `validation.${name}Required` };
    }
    if (errors['maxlength']) {
      return { key: 'validation.maxLength', params: { max: errors['maxlength'].requiredLength } };
    }
    if (errors['upiId']) {
      return { key: 'validation.upiId' };
    }
    return { key: name === 'phone' ? 'validation.phone' : 'validation.invalid' };
  }

  protected reset(): void {
    if (this.profile.hasValue()) {
      this.fill(this.profile.value());
    }
    this.saveError.set(null);
    this.submitted.set(false);
  }

  protected save(): void {
    this.submitted.set(true);
    this.saved.set(false);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const changes: UpdateProfileRequest = {
      fullName: v.fullName.trim(),
      phone: v.phone.trim(),
      preferredLanguage: v.preferredLanguage,
    };
    if (this.isCustomer()) {
      changes.city = v.city.trim();
    }
    if (this.form.controls.emailNotifications.enabled) {
      changes.emailNotifications = v.emailNotifications;
    }
    if (this.profile.hasValue() && this.profile.value().vendor && this.form.controls.upiId.enabled) {
      changes.upiId = v.upiId.trim();
    }

    this.saving.set(true);
    this.saveError.set(null);
    this.users
      .update(changes)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (profile) => {
          this.profile.set(profile);
          this.auth.patchUser({ fullName: profile.fullName, preferredLanguage: profile.preferredLanguage });
          if (profile.preferredLanguage !== this.language.current()) {
            this.language.use(profile.preferredLanguage).subscribe();
          }
          this.saved.set(true);
          this.submitted.set(false);
          this.focusAlert();
        },
        error: (err: unknown) => {
          const error = toApiError(err);
          this.saveError.set(error);
          for (const [field, message] of Object.entries(error.fields)) {
            const control = this.form.get(field);
            if (control) {
              control.setErrors({ server: message });
              control.markAsTouched();
            }
          }
          this.focusAlert();
        },
      });
  }

  private fill(p: UserProfile): void {
    this.form.reset(
      {
        fullName: p.fullName,
        phone: p.phone ?? '',
        city: p.customer?.city ?? '',
        preferredLanguage: p.preferredLanguage,
        emailNotifications: p.emailNotifications,
        upiId: p.vendor?.upiId ?? '',
      },
      { emitEvent: false },
    );
    // A UPI ID on a demo vendor could send someone's real money to whoever signed in last.
    const upi = this.form.controls.upiId;
    if (p.demo || !p.vendor) {
      upi.disable({ emitEvent: false });
    } else {
      upi.enable({ emitEvent: false });
    }
    // Demo addresses aren't real, so there is nothing to choose.
    const email = this.form.controls.emailNotifications;
    if (p.demo) {
      email.disable({ emitEvent: false });
    } else {
      email.enable({ emitEvent: false });
    }
  }

  private focusAlert(): void {
    afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
  }
}
