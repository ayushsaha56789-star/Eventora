import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  afterNextRender,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, Subscription, finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { LanguageService } from '../../core/i18n/language.service';
import { notBlank } from '../../shared/forms/validators';

/**
 * Errors that mean the page is showing an old state (someone else acted first). The answer is to
 * load the booking again, so these show a refresh button.
 */
export const STALE_CODES: ReadonlySet<string> = new Set([
  'CONCURRENT_UPDATE',
  'DATA_CONFLICT',
  'INVALID_STATUS_TRANSITION',
  'QUOTATION_NOT_OPEN',
  'QUOTATION_PENDING',
  'PAYMENT_NOT_PENDING',
  'NOT_REFUNDABLE',
  'PAYMENTS_NOT_OPEN',
]);

/** Reason limits for rejecting, cancelling and declining (same as the API). */
export const REASON_MIN = 3;
export const REASON_MAX = 500;

/**
 * Runs one booking call at a time for a panel, tracking which button is busy and the last error.
 * The call is dropped if the panel goes away.
 */
export class ActionRunner {
  readonly busy = signal<string | null>(null);
  readonly error = signal<ApiError | null>(null);
  private sub: Subscription | undefined;

  constructor(destroyRef: DestroyRef = inject(DestroyRef)) {
    destroyRef.onDestroy(() => this.sub?.unsubscribe());
  }

  run<T>(key: string, call: Observable<T>, done: (value: T) => void, failed?: (error: ApiError) => void): void {
    if (this.busy() !== null) {
      return;
    }
    this.busy.set(key);
    this.error.set(null);
    this.sub = call.pipe(finalize(() => this.busy.set(null))).subscribe({
      next: done,
      error: (err: unknown) => {
        const error = toApiError(err);
        this.error.set(error);
        failed?.(error);
      },
    });
  }

  clear(): void {
    this.error.set(null);
  }
}

/** A failed booking call, with "Refresh" when the page is out of date. */
@Component({
  selector: 'ev-action-error',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let err = error();
    <div role="alert" class="flex flex-wrap items-start gap-3 rounded-card border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">
      <svg lucideIcon="circle-exclamation-point" [size]="18" class="mt-0.5 shrink-0"></svg>
      <p class="min-w-0 flex-1 font-medium">
        {{ err.i18nKey | translate: { fallback: err.message } }}
        @if (showServerMessage() && english() && err.code !== 'VALIDATION_FAILED' && err.code !== 'NETWORK') {
          <span class="mt-1 block text-xs font-normal text-ink-soft">{{ err.message }}</span>
        }
      </p>
      @if (stale()) {
        <button type="button" class="btn btn-secondary btn-sm" (click)="refresh.emit()">
          <svg lucideIcon="refresh-cw" [size]="16"></svg>
          {{ 'bookings.detail.refresh' | translate }}
        </button>
      }
    </div>
  `,
})
export class ActionErrorAlert {
  readonly error = input.required<ApiError>();
  /**
   * Also show the server's explanation, for errors that carry amounts or dates. It is written in
   * English, so only English pages show it; the forms show their limits in the page's language.
   */
  readonly showServerMessage = input(false);
  readonly refresh = output<void>();

  private readonly language = inject(LanguageService);
  protected readonly english = computed(() => this.language.current() === 'en');

  protected stale(): boolean {
    return STALE_CODES.has(this.error().code);
  }
}

/** A short required reason (3–500 characters), for rejecting, cancelling or declining. */
@Component({
  selector: 'ev-reason-form',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="flex flex-col gap-3">
      <div>
        <label [for]="fieldId()" class="field-label">{{ labelKey() | translate }}</label>
        <textarea
          #reason
          [id]="fieldId()"
          class="input min-h-20"
          formControlName="reason"
          rows="3"
          [attr.maxlength]="max"
          [attr.aria-invalid]="showError()"
          [attr.aria-describedby]="fieldId() + (showError() ? '-error' : '-hint')"
        ></textarea>
        @if (showError()) {
          <p [id]="fieldId() + '-error'" class="field-error">
            {{ 'validation.reasonLength' | translate: { min: min, max: max } }}
          </p>
        } @else {
          <p [id]="fieldId() + '-hint'" class="field-hint">{{ hintKey() | translate }}</p>
        }
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-sm" [class]="danger() ? 'bg-danger-strong text-white' : 'btn-primary'" [disabled]="busy()">
          @if (busy()) {
            <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
          }
          {{ submitKey() | translate }}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="cancelled.emit()">
          {{ 'bookings.detail.keep' | translate }}
        </button>
      </div>
    </form>
  `,
})
export class ReasonForm {
  private readonly injector = inject(Injector);

  readonly fieldId = input.required<string>();
  readonly labelKey = input.required<string>();
  readonly hintKey = input('bookings.detail.reasonHint');
  readonly submitKey = input.required<string>();
  readonly busy = input(false);
  readonly danger = input(true);
  readonly submitted = output<string>();
  readonly cancelled = output<void>();

  protected readonly min = REASON_MIN;
  protected readonly max = REASON_MAX;
  protected readonly tried = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    reason: ['', [Validators.required, notBlank, Validators.minLength(REASON_MIN), Validators.maxLength(REASON_MAX)]],
  });
  private readonly reasonField = viewChild<ElementRef<HTMLTextAreaElement>>('reason');

  constructor() {
    afterNextRender(() => this.reasonField()?.nativeElement.focus(), { injector: this.injector });
  }

  protected showError(): boolean {
    const c = this.form.controls.reason;
    return c.invalid && (c.touched || this.tried());
  }

  protected submit(): void {
    this.tried.set(true);
    const reason = this.form.controls.reason.value.trim();
    if (this.form.invalid || reason.length < REASON_MIN) {
      this.form.controls.reason.setErrors({ minlength: true });
      this.reasonField()?.nativeElement.focus();
      return;
    }
    this.submitted.emit(reason);
  }
}
