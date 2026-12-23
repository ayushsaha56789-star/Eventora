import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  isDevMode,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { LanguageService } from '../../core/i18n/language.service';
import { FormAlert } from '../../shared/ui/status-blocks';
import { AuthShell, safeReturnUrl } from './auth-shell';

/** Seeded DEMO DATA accounts, listed only in development builds. */
export const DEMO_ACCOUNTS = [
  { roleKey: 'roles.CUSTOMER', email: 'customer@eventora.test' },
  { roleKey: 'roles.VENDOR', email: 'vendor@eventora.test' },
  { roleKey: 'roles.ADMIN', email: 'admin@eventora.test' },
] as const;
const DEMO_PASSWORD = 'Demo@12345';

@Component({
  selector: 'ev-login-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, LucideDynamicIcon, FormAlert, AuthShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-auth-shell titleKey="auth.login.title" leadKey="auth.login.lead">
      @if (expired() && !error()) {
        <ev-form-alert tone="info" class="mb-6">{{ 'auth.login.expired' | translate }}</ev-form-alert>
      }
      @if (error(); as err) {
        <div #alert tabindex="-1" class="mb-6 outline-none">
          <ev-form-alert tone="danger">
            {{ err.i18nKey | translate: { fallback: err.message } }}
          </ev-form-alert>
        </div>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="flex flex-col gap-5">
        <div>
          <label for="login-email" class="field-label">{{ 'auth.fields.email' | translate }}</label>
          <div class="relative">
            <svg lucideIcon="mail" [size]="18" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-mute"></svg>
            <input
              id="login-email"
              type="email"
              class="input pl-10"
              formControlName="email"
              autocomplete="email"
              inputmode="email"
              maxlength="254"
              [attr.aria-invalid]="showError('email')"
              [attr.aria-describedby]="showError('email') ? 'login-email-error' : null"
            />
          </div>
          @if (showError('email')) {
            <p id="login-email-error" class="field-error">
              {{ (form.controls.email.hasError('required') ? 'validation.emailRequired' : 'validation.email') | translate }}
            </p>
          }
        </div>

        <div>
          <label for="login-password" class="field-label">{{ 'auth.fields.password' | translate }}</label>
          <div class="relative">
            <svg lucideIcon="lock" [size]="18" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-mute"></svg>
            <input
              id="login-password"
              class="input px-10"
              formControlName="password"
              autocomplete="current-password"
              maxlength="72"
              [type]="showPassword() ? 'text' : 'password'"
              [attr.aria-invalid]="showError('password')"
              [attr.aria-describedby]="showError('password') ? 'login-password-error' : null"
            />
            <button
              type="button"
              class="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-lavender"
              [attr.aria-label]="(showPassword() ? 'auth.hidePassword' : 'auth.showPassword') | translate"
              [attr.aria-pressed]="showPassword()"
              (click)="showPassword.set(!showPassword())"
            >
              <svg [lucideIcon]="showPassword() ? 'eye-off' : 'eye'" [size]="18"></svg>
            </button>
          </div>
          @if (showError('password')) {
            <p id="login-password-error" class="field-error">{{ 'validation.passwordRequired' | translate }}</p>
          }
        </div>

        <label class="flex items-start gap-3">
          <input
            id="login-remember"
            type="checkbox"
            class="mt-1 size-4 accent-brand-700"
            formControlName="rememberMe"
            aria-describedby="login-remember-hint"
          />
          <span>
            <span class="block text-sm font-semibold text-ink">{{ 'auth.login.remember' | translate }}</span>
            <span id="login-remember-hint" class="block text-sm text-ink-soft">{{ 'auth.login.rememberHint' | translate }}</span>
          </span>
        </label>

        <button type="submit" class="btn btn-primary btn-lg mt-2 w-full" [disabled]="submitting()">
          @if (submitting()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
            {{ 'auth.login.submitting' | translate }}
          } @else {
            <svg lucideIcon="log-in" [size]="18"></svg>
            {{ 'auth.login.submit' | translate }}
          }
        </button>
      </form>

      <p class="mt-6 text-center text-ink-soft">
        {{ 'auth.login.noAccount' | translate }}
        <a routerLink="/register" [queryParams]="returnQuery()" class="font-bold text-brand-700 underline-offset-4 hover:underline">{{
          'auth.login.createOne' | translate
        }}</a>
      </p>

      @if (showDemoAccounts) {
        <details class="mt-8 rounded-3xl border-2 border-dashed border-edge/40 bg-peach/50 p-5">
          <summary class="cursor-pointer font-bold text-ink">{{ 'auth.demo.title' | translate }}</summary>
          <p class="mt-2 text-sm text-ink-soft">{{ 'auth.demo.body' | translate }}</p>
          <ul class="mt-4 flex flex-col gap-2">
            @for (account of demoAccounts; track account.email) {
              <li class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface px-4 py-2.5">
                <span class="text-sm">
                  <span class="font-bold text-ink">{{ account.roleKey | translate }}</span>
                  <span class="block text-ink-mute">{{ account.email }}</span>
                </span>
                <button type="button" class="btn btn-sm btn-secondary" (click)="useDemo(account.email)">
                  {{ 'auth.demo.use' | translate }}
                </button>
              </li>
            }
          </ul>
        </details>
      }
    </ev-auth-shell>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Bound from the query string (`?returnUrl=/app&expired=1`). */
  readonly returnUrl = input<string>();
  /** Keeps the return address on the link to the register page. */
  protected readonly returnQuery = computed(() => {
    const url = safeReturnUrl(this.returnUrl());
    return url ? { returnUrl: url } : {};
  });
  readonly expiredParam = input<string>(undefined, { alias: 'expired' });
  protected readonly expired = computed(() => this.expiredParam() === '1');

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.maxLength(72)]],
    /** Off by default: a shared or family computer should not stay signed in. */
    rememberMe: [false],
  });

  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly showPassword = signal(false);

  protected readonly showDemoAccounts = isDevMode();
  protected readonly demoAccounts = DEMO_ACCOUNTS;

  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected showError(name: 'email' | 'password'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  protected useDemo(email: string): void {
    this.form.patchValue({ email, password: DEMO_PASSWORD });
    this.error.set(null);
  }

  protected submit(): void {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }
    if (this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    const { email, password, rememberMe } = this.form.getRawValue();

    this.auth
      .login({ email: email.trim(), password, rememberMe })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (user) => {
          this.language.use(user.preferredLanguage).subscribe();
          void this.router.navigateByUrl(safeReturnUrl(this.returnUrl()) ?? this.auth.homeRoute());
        },
        error: (err: unknown) => {
          this.error.set(toApiError(err));
          this.form.controls.password.reset('');
          afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
        },
      });
  }

  private focusFirstInvalid(): void {
    this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
  }
}
