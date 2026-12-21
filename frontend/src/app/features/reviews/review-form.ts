import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking } from '../../core/api/api.models';
import { ApiError, isEndpointPending } from '../../core/api/api-error';
import { ReviewApi } from '../../core/api/studio-api';
import { REVIEW_LIMITS, Review, ReviewRequest } from '../../core/api/studio.models';
import { NoticeService } from '../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, notBlank } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from '../bookings/booking-action';
import { StarInput } from './star-input';

/** Errors that mean the booking on screen is out of date: reload it and the form goes away. */
const REVIEW_STALE_CODES: ReadonlySet<string> = new Set(['REVIEW_NOT_ALLOWED', 'ALREADY_REVIEWED']);

/** At least `min` characters once the spaces around the text are trimmed (as the server counts). */
export function trimmedMinLength(min: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const length = (control.value ?? '').trim().length;
    return length > 0 && length < min ? { tooShort: { min, length } } : null;
  };
}

/**
 * The customer's review of a completed booking: stars (required), an optional title and the
 * story (20–2000 characters). It is public on the vendor's profile with the customer's first name
 * and initial, and marked as a verified booking.
 */
@Component({
  selector: 'ev-review-form',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, FormAlert, ActionErrorAlert, StarInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section
      class="relative overflow-hidden rounded-3xl border border-brand-200 bg-surface p-5 shadow-card sm:p-6"
      [attr.aria-labelledby]="idPrefix() + '-title'"
    >
      <div
        class="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-linear-to-br from-lavender via-blush to-peach opacity-70 blur-2xl"
        aria-hidden="true"
      ></div>
      <div class="relative">
        <p class="eyebrow">{{ 'reviews.form.eyebrow' | translate }}</p>
        <h2 [id]="idPrefix() + '-title'" class="mt-1 flex items-center gap-2 font-display text-2xl font-semibold text-ink">
          <svg lucideIcon="sparkles" [size]="22" class="shrink-0 text-brand-700"></svg>
          {{ 'reviews.form.title' | translate: { vendor: booking().vendor.businessName } }}
        </h2>
        <p class="mt-1 text-sm text-ink-soft">{{ 'reviews.form.lead' | translate }}</p>

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="mt-5 flex flex-col gap-5">
          @if (runner.error(); as err) {
            <div #alert tabindex="-1" class="flex flex-col gap-2 outline-none">
              @if (isPending(err)) {
                <ev-form-alert tone="info">{{ 'pending.body' | translate }}</ev-form-alert>
              } @else {
                <ev-action-error [error]="err" [showServerMessage]="err.code !== 'REVIEW_NOT_ALLOWED' && err.code !== 'ALREADY_REVIEWED'" />
                @if (isStale(err)) {
                  <button type="button" class="btn btn-secondary btn-sm self-start" (click)="refresh.emit()">
                    <svg lucideIcon="refresh-cw" [size]="16"></svg>
                    {{ 'common.refresh' | translate }}
                  </button>
                }
              }
            </div>
          }

          @let ratingMsg = message(form.controls.rating, 'reviews.form.ratingRequired');
          <div>
            <p [id]="idPrefix() + '-rating-label'" class="field-label">{{ 'reviews.form.rating' | translate }}</p>
            <ev-star-input
              formControlName="rating"
              [name]="idPrefix() + '-rating'"
              [labelledBy]="idPrefix() + '-rating-label'"
              [describedBy]="ratingMsg ? idPrefix() + '-rating-error' : null"
              [invalid]="!!ratingMsg"
            />
            @if (ratingMsg) {
              <p [id]="idPrefix() + '-rating-error'" class="field-error">{{ ratingMsg.key | translate: ratingMsg.params }}</p>
            }
          </div>

          @let titleMsg = message(form.controls.title, '');
          <div>
            <label [for]="idPrefix() + '-headline'" class="field-label">
              {{ 'reviews.form.headline' | translate }}
              <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
            </label>
            <input
              [id]="idPrefix() + '-headline'"
              class="input"
              formControlName="title"
              [attr.maxlength]="limits.title"
              [placeholder]="'reviews.form.headlinePlaceholder' | translate"
              [attr.aria-invalid]="!!titleMsg"
              [attr.aria-describedby]="titleMsg ? idPrefix() + '-headline-error' : null"
            />
            @if (titleMsg) {
              <p [id]="idPrefix() + '-headline-error'" class="field-error">{{ titleMsg.key | translate: titleMsg.params }}</p>
            }
          </div>

          @let bodyMsg = message(form.controls.body, 'reviews.form.bodyRequired');
          <div>
            <label [for]="idPrefix() + '-body'" class="field-label">{{ 'reviews.form.body' | translate }}</label>
            <textarea
              [id]="idPrefix() + '-body'"
              class="input min-h-32"
              rows="5"
              formControlName="body"
              [attr.maxlength]="limits.bodyMax"
              [placeholder]="'reviews.form.bodyPlaceholder' | translate"
              [attr.aria-invalid]="!!bodyMsg"
              [attr.aria-describedby]="idPrefix() + (bodyMsg ? '-body-error ' : '-body-hint ') + idPrefix() + '-body-count'"
            ></textarea>
            <div class="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              @if (bodyMsg) {
                <p [id]="idPrefix() + '-body-error'" class="field-error mt-0">{{ bodyMsg.key | translate: bodyMsg.params }}</p>
              } @else {
                <p [id]="idPrefix() + '-body-hint'" class="field-hint mt-0">
                  {{ 'reviews.form.bodyHint' | translate: { min: limits.bodyMin, max: limits.bodyMax } }}
                </p>
              }
              <p
                [id]="idPrefix() + '-body-count'"
                class="ml-auto text-xs font-semibold tabular-nums"
                [class]="bodyShort() ? 'text-warning' : 'text-ink-mute'"
              >
                {{ 'reviews.form.count' | translate: { count: bodyLength(), max: limits.bodyMax } }}
              </p>
            </div>
          </div>

          <p class="flex items-start gap-2 text-xs text-ink-mute">
            <svg lucideIcon="eye" [size]="14" class="mt-0.5 shrink-0"></svg>
            {{ 'reviews.form.publicNote' | translate }}
          </p>

          <div>
            <button type="submit" class="btn btn-primary" [disabled]="runner.busy() !== null">
              @if (runner.busy()) {
                <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
                {{ 'reviews.form.sending' | translate }}
              } @else {
                <svg lucideIcon="send" [size]="18"></svg>
                {{ 'reviews.form.submit' | translate }}
              }
            </button>
          </div>
        </form>
      </div>
    </section>
  `,
})
export class ReviewForm {
  private readonly api = inject(ReviewApi);
  private readonly notices = inject(NoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly booking = input.required<Booking>();
  readonly idPrefix = input('ev-review');
  /** The review the server saved. */
  readonly reviewed = output<Review>();
  /** The booking on screen is out of date (already reviewed, or not reviewable any more). */
  readonly refresh = output<void>();

  protected readonly limits = REVIEW_LIMITS;
  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  private readonly stars = viewChild.required(StarInput);

  protected readonly form = this.fb.group({
    rating: this.fb.control<number | null>(null, [Validators.required, Validators.min(1), Validators.max(5)]),
    title: ['', [Validators.maxLength(REVIEW_LIMITS.title)]],
    body: [
      '',
      [Validators.required, notBlank, trimmedMinLength(REVIEW_LIMITS.bodyMin), Validators.maxLength(REVIEW_LIMITS.bodyMax)],
    ],
  });
  private readonly bodyValue = toSignal(this.form.controls.body.valueChanges, { initialValue: '' });
  protected readonly bodyLength = computed(() => this.bodyValue().length);
  /** Some text, but not enough yet (counted without the spaces around it). */
  protected readonly bodyShort = computed(() => {
    const n = this.bodyValue().trim().length;
    return n > 0 && n < REVIEW_LIMITS.bodyMin;
  });

  protected isPending(error: ApiError): boolean {
    return isEndpointPending(error);
  }

  protected isStale(error: ApiError): boolean {
    return REVIEW_STALE_CODES.has(error.code);
  }

  protected message(control: AbstractControl, requiredKey: string): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    return describeErrors(control.errors, requiredKey, {
      tooShort: { key: 'reviews.form.bodyTooShort', params: { min: REVIEW_LIMITS.bodyMin } },
      min: { key: 'reviews.form.ratingRequired' },
      max: { key: 'reviews.form.ratingRequired' },
    });
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    const request: ReviewRequest = {
      bookingId: this.booking().id,
      rating: v.rating ?? 0,
      title: v.title.trim() || null,
      body: v.body.trim(),
    };
    this.runner.run(
      'review',
      this.api.create(request),
      (review) => {
        this.notices.show({ tone: 'success', key: 'reviews.form.thanksNotice', params: { vendor: this.booking().vendor.businessName } });
        this.reviewed.emit(review);
      },
      (error) => {
        if (applyServerErrors(this.form, error.fields)) {
          afterNextRender(() => this.focusFirstInvalid(), { injector: this.injector });
          return;
        }
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[tabindex="-1"]')?.focus(), {
          injector: this.injector,
        });
      },
    );
  }

  private focusFirstInvalid(): void {
    if (this.form.controls.rating.invalid) {
      this.stars().focus();
      return;
    }
    this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, textarea.ng-invalid')?.focus();
  }
}
