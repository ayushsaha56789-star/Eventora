import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { PASSWORD_PATTERN } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';

type Field = 'currentPassword' | 'newPassword';
const FIELDS: readonly Field[] = ['currentPassword', 'newPassword'];

interface FieldMessage {
  key: string;
  params?: Record<string, string>;
}

/**
 * Changing the password, on the account page. The new password follows the sign-up rules. The
 * server signs the account out everywhere else and keeps this device signed in.
 */
@Component({
  selector: 'ev-password-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './password-form.html',
})
export class PasswordForm {
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Demo accounts keep their published password, so anyone can try them. */
  readonly demo = input(false);

  protected readonly form = this.fb.group(
    {
      currentPassword: ['', [Validators.required, Validators.maxLength(72)]],
      newPassword: [
        '',
        [Validators.required, Validators.minLength(8), Validators.maxLength(72), Validators.pattern(PASSWORD_PATTERN)],
      ],
    },
    { validators: differentPasswords },
  );

  private readonly newValue = toSignal(this.form.controls.newPassword.valueChanges, { initialValue: '' });
  protected readonly checks = computed(() => {
    const value = this.newValue();
    return [
      { key: 'auth.password.length', met: value.length >= 8 && value.length <= 72 },
      { key: 'auth.password.letter', met: /[A-Za-z]/.test(value) },
      { key: 'auth.password.number', met: /\d/.test(value) },
    ];
  });

  protected readonly showCurrent = signal(false);
  protected readonly showNew = signal(false);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly changed = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');

  constructor() {
    // Typing again hides the last result.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.changed.set(false));
  }

  protected showError(name: Field): boolean {
    const control = this.form.controls[name];
    const sameAsCurrent = name === 'newPassword' && this.form.hasError('samePassword');
    return (control.invalid || sameAsCurrent) && (control.touched || this.submitted());
  }

  protected errorFor(name: Field): FieldMessage | null {
    const errors = this.form.controls[name].errors;
    if (errors?.['wrong']) {
      return { key: 'errors.WRONG_PASSWORD' };
    }
    if (errors?.['server']) {
      return { key: 'validation.server', params: { fallback: errors['server'] } };
    }
    if (errors?.['required']) {
      return { key: name === 'currentPassword' ? 'account.currentPasswordRequired' : 'account.newPasswordRequired' };
    }
    if (errors?.['maxlength'] || errors?.['minlength']) {
      return { key: 'validation.passwordLength' };
    }
    if (errors?.['pattern']) {
      return { key: 'validation.passwordPattern' };
    }
    if (name === 'newPassword' && this.form.hasError('samePassword')) {
      return { key: 'account.passwordSame' };
    }
    return errors ? { key: 'validation.invalid' } : null;
  }

  protected describedBy(name: Field, hintId?: string): string | null {
    const ids = [hintId, this.showError(name) ? `pw-${name}-error` : null].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  }

  protected submit(): void {
    this.submitted.set(true);
    this.changed.set(false);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const first = this.form.controls.currentPassword.invalid ? 'currentPassword' : 'newPassword';
      this.host.nativeElement.querySelector<HTMLElement>(`#pw-${first}`)?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.auth
      .changePassword(currentPassword, newPassword)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.form.reset({ currentPassword: '', newPassword: '' }, { emitEvent: false });
          this.showCurrent.set(false);
          this.showNew.set(false);
          this.submitted.set(false);
          this.changed.set(true);
          this.focusAlert();
        },
        error: (err: unknown) => {
          const error = toApiError(err);
          // A wrong current password, or a rule only the server checks: shown on the field, which gets focus.
          if (error.code === 'WRONG_PASSWORD') {
            this.showOnFields({ currentPassword: { wrong: true } });
            return;
          }
          const fields = FIELDS.filter((name) => error.fields[name]);
          if (error.code === 'VALIDATION_FAILED' && fields.length) {
            this.showOnFields(Object.fromEntries(fields.map((name) => [name, { server: error.fields[name] }])));
            return;
          }
          this.error.set(error);
          this.focusAlert();
        },
      });
  }

  /** The message for an error the fields don't show, translated where the app knows the code. */
  protected errorText(err: ApiError): string {
    return err.code === 'TOO_MANY_ATTEMPTS' ? 'account.passwordTooMany' : err.i18nKey;
  }

  private showOnFields(errors: Partial<Record<Field, ValidationErrors>>): void {
    const names = FIELDS.filter((name) => errors[name]);
    for (const name of names) {
      this.form.controls[name].setErrors(errors[name]!);
      this.form.controls[name].markAsTouched();
    }
    this.host.nativeElement.querySelector<HTMLElement>(`#pw-${names[0]}`)?.focus();
  }

  private focusAlert(): void {
    afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
  }
}

/** The new password has to differ from the current one (the server checks it too). */
function differentPasswords(group: AbstractControl): ValidationErrors | null {
  const current = group.get('currentPassword')?.value as string;
  const next = group.get('newPassword')?.value as string;
  return current && next && current === next ? { samePassword: true } : null;
}
