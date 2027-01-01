import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import {
  Booking,
  BookingDetail,
  PAYMENT_KINDS,
  PAYMENT_METHODS,
  Party,
  PaymentKind,
  PaymentMethod,
  PaymentRecord,
} from '../../core/api/api.models';
import { BookingApi } from '../../core/api/eventora-api';
import { formatMoney, sumAmounts, toPaise } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, twoDecimals } from '../../shared/forms/validators';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { ActionErrorAlert, ActionRunner } from './booking-action';

export const PAYMENT_REFERENCE_MAX = 100;
export const PAYMENT_NOTE_MAX = 300;

/** What the record form starts from after paying by UPI on the booking page. */
export interface PaymentPreset {
  amount: number;
  method: PaymentMethod;
}

/**
 * The most that can be recorded now, as the API works it out: the agreed amount less confirmed and
 * waiting payments, plus confirmed refunds. Never below zero.
 */
export function recordableAmount(booking: Booking, payments: readonly PaymentRecord[]): number {
  if (booking.agreedAmount === null) {
    return 0;
  }
  const committed = payments.map((p) => {
    if (p.kind === 'REFUND') {
      return p.status === 'CONFIRMED' ? -p.amount : 0;
    }
    return p.status === 'CONFIRMED' || p.status === 'RECORDED' ? p.amount : 0;
  });
  return Math.max(0, (toPaise(booking.agreedAmount) - toPaise(sumAmounts(committed))) / 100);
}

/**
 * What kind of payment is most likely next: the advance first, the final one when it settles up.
 * The advance is suggested only while nothing is recorded or confirmed, so a recorded advance
 * still waiting for the vendor isn't suggested a second time.
 */
export function suggestedPayment(booking: Booking, room: number): { amount: number; kind: PaymentKind } {
  const advance = booking.advanceAmount ?? 0;
  const nothingCommitted = booking.agreedAmount !== null && toPaise(room) >= toPaise(booking.agreedAmount);
  if (booking.amountPaid === 0 && nothingCommitted && advance > 0 && advance <= room) {
    return { amount: advance, kind: 'ADVANCE' };
  }
  return { amount: room, kind: room > 0 && room === (booking.balanceDue ?? room) ? 'FINAL' : 'INSTALMENT' };
}

/** The likely kind for an amount the customer chose: the suggestion's, the final one when it settles up. */
export function kindForAmount(booking: Booking, room: number, amount: number): PaymentKind {
  const suggestion = suggestedPayment(booking, room);
  if (toPaise(amount) === toPaise(suggestion.amount)) {
    return suggestion.kind;
  }
  return toPaise(amount) === toPaise(room) && room === (booking.balanceDue ?? room) ? 'FINAL' : 'INSTALMENT';
}

/**
 * Records a payment that happened outside Eventora (`mode="record"`), or a vendor's refund of a
 * confirmed payment (`mode="refund"`). No money moves through the app: these are records.
 */
@Component({
  selector: 'ev-payment-form',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, MoneyPipe, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let refund = mode() === 'refund';
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="flex flex-col gap-4">
      @if (runner.error(); as err) {
        <div tabindex="-1" class="outline-none" data-alert>
          <ev-action-error [error]="err" [showServerMessage]="true" (refresh)="refresh.emit()" />
        </div>
      }

      <div class="grid gap-4 sm:grid-cols-2">
        @let amountMsg = message(form.controls.amount, 'validation.payment.amountRequired');
        <div>
          <label [for]="idPrefix() + '-amount'" class="field-label">{{ 'bookings.payments.amount' | translate }}</label>
          <input
            [id]="idPrefix() + '-amount'"
            class="input"
            type="number"
            inputmode="decimal"
            min="0.01"
            [attr.max]="limit()"
            step="0.01"
            formControlName="amount"
            [attr.aria-invalid]="!!amountMsg"
            [attr.aria-describedby]="idPrefix() + (amountMsg ? '-amount-error' : '-amount-hint')"
          />
          @if (amountMsg) {
            <p [id]="idPrefix() + '-amount-error'" class="field-error">{{ amountMsg.key | translate: amountMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-amount-hint'" class="field-hint">
              {{ (refund ? 'bookings.payments.refundLimit' : 'bookings.payments.recordLimit') | translate: { amount: (limit() | money) } }}
            </p>
          }
        </div>

        @if (!refund) {
          <div>
            <label [for]="idPrefix() + '-kind'" class="field-label">{{ 'bookings.payments.kindLabel' | translate }}</label>
            <select [id]="idPrefix() + '-kind'" class="input" formControlName="kind">
              @for (k of kinds; track k) {
                <option [value]="k">{{ 'bookings.payments.kind.' + k | translate }}</option>
              }
            </select>
          </div>
        }

        <div>
          <label [for]="idPrefix() + '-method'" class="field-label">{{ 'bookings.payments.methodLabel' | translate }}</label>
          <select
            [id]="idPrefix() + '-method'"
            class="input"
            formControlName="method"
            [attr.aria-describedby]="form.controls.method.value === 'SIMULATED' ? idPrefix() + '-method-hint' : null"
          >
            @for (m of methods; track m) {
              <option [value]="m">{{ 'bookings.payments.method.' + m | translate }}</option>
            }
          </select>
          @if (form.controls.method.value === 'SIMULATED') {
            <p [id]="idPrefix() + '-method-hint'" class="field-hint">{{ 'bookings.payments.simulatedHint' | translate }}</p>
          }
        </div>

        @let referenceMsg = message(form.controls.reference, '');
        <div>
          <label [for]="idPrefix() + '-reference'" class="field-label">
            {{ 'bookings.payments.reference' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="idPrefix() + '-reference'"
            class="input"
            formControlName="reference"
            [attr.maxlength]="referenceMax"
            autocomplete="off"
            [attr.aria-invalid]="!!referenceMsg"
            [attr.aria-describedby]="idPrefix() + (referenceMsg ? '-reference-error' : '-reference-hint')"
          />
          @if (referenceMsg) {
            <p [id]="idPrefix() + '-reference-error'" class="field-error">{{ referenceMsg.key | translate: referenceMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-reference-hint'" class="field-hint">
              {{ (preset()?.method === 'UPI' && form.controls.method.value === 'UPI' ? 'bookings.upi.referenceHint' : 'bookings.payments.referenceHint') | translate }}
            </p>
          }
        </div>
      </div>

      @let noteMsg = message(form.controls.note, '');
      <div>
        <label [for]="idPrefix() + '-note'" class="field-label">
          {{ 'bookings.payments.note' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </label>
        <textarea
          [id]="idPrefix() + '-note'"
          class="input min-h-16"
          rows="2"
          formControlName="note"
          [attr.maxlength]="noteMax"
          [attr.aria-invalid]="!!noteMsg"
          [attr.aria-describedby]="noteMsg ? idPrefix() + '-note-error' : null"
        ></textarea>
        @if (noteMsg) {
          <p [id]="idPrefix() + '-note-error'" class="field-error">{{ noteMsg.key | translate: noteMsg.params }}</p>
        }
      </div>

      <p class="flex items-start gap-2 rounded-card bg-cream px-3 py-2 text-xs text-ink-soft">
        <svg lucideIcon="info" [size]="16" class="mt-0.5 shrink-0"></svg>
        {{ (refund ? 'bookings.payments.refundNote' : viewer() === 'VENDOR' ? 'bookings.payments.vendorRecordNote' : 'bookings.payments.customerRecordNote') | translate }}
      </p>

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null || limit() <= 0">
          @if (runner.busy()) {
            <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
            {{ 'bookings.payments.saving' | translate }}
          } @else {
            <svg [lucideIcon]="refund ? 'undo-2' : 'receipt'" [size]="16"></svg>
            {{ (refund ? 'bookings.payments.refundSubmit' : 'bookings.payments.recordSubmit') | translate }}
          }
        </button>
        <button type="button" class="btn btn-ghost btn-sm" [disabled]="runner.busy() !== null" (click)="cancelled.emit()">
          {{ 'bookings.detail.close' | translate }}
        </button>
      </div>
    </form>
  `,
})
export class PaymentForm implements OnInit {
  private readonly api = inject(BookingApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly notices = inject(NoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly mode = input<'record' | 'refund'>('record');
  readonly viewer = input.required<Party>();
  readonly detail = input.required<BookingDetail>();
  /** The payment to refund (refund mode only). */
  readonly payment = input<PaymentRecord | null>(null);
  /** Record mode: the amount and method just paid (by UPI on the booking page), instead of the suggestion. */
  readonly preset = input<PaymentPreset | null>(null);
  readonly idPrefix = input('ev-pay');
  readonly saved = output<BookingDetail>();
  readonly cancelled = output<void>();
  readonly refresh = output<void>();

  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  protected readonly kinds = PAYMENT_KINDS;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly referenceMax = PAYMENT_REFERENCE_MAX;
  protected readonly noteMax = PAYMENT_NOTE_MAX;

  /** Largest amount the API will take for this form. */
  protected readonly limit = computed(() => {
    if (this.mode() === 'refund') {
      return this.payment()?.refundable ?? 0;
    }
    const d = this.detail();
    return recordableAmount(d.booking, d.payments);
  });

  protected readonly form = this.fb.group({
    amount: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      twoDecimals,
      (c: AbstractControl<number | null>) => this.limitCheck(c),
    ]),
    kind: this.fb.control<PaymentKind>('ADVANCE'),
    method: this.fb.control<PaymentMethod>('UPI'),
    reference: ['', [Validators.maxLength(PAYMENT_REFERENCE_MAX)]],
    note: ['', [Validators.maxLength(PAYMENT_NOTE_MAX)]],
  });

  ngOnInit(): void {
    if (this.mode() === 'refund') {
      const p = this.payment();
      this.form.patchValue({ amount: p?.refundable ?? null, method: p?.method ?? 'UPI' });
    } else if (this.preset()) {
      const { amount, method } = this.preset()!;
      this.form.patchValue({ amount, method, kind: kindForAmount(this.detail().booking, this.limit(), amount) });
      // The amount is filled in already; the transaction ID from the UPI app is what's left to type.
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`#${this.idPrefix()}-reference`)?.focus(), {
        injector: this.injector,
      });
    } else {
      const suggestion = suggestedPayment(this.detail().booking, this.limit());
      this.form.patchValue({ amount: suggestion.amount > 0 ? suggestion.amount : null, kind: suggestion.kind });
    }
    this.form.markAsPristine();
  }

  protected message(control: AbstractControl, requiredKey: string): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    return describeErrors(control.errors, requiredKey, {
      tooMuch: {
        key: this.mode() === 'refund' ? 'validation.payment.refundTooMuch' : 'validation.payment.tooMuch',
        params: { max: formatMoney(this.limit()) },
      },
      min: { key: 'validation.payment.amountRequired' },
    });
  }

  protected submit(): void {
    this.tried.set(true);
    this.form.controls.amount.updateValueAndValidity();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid')?.focus();
      return;
    }
    const v = this.form.getRawValue();
    const amount = v.amount ?? 0;
    const reference = v.reference.trim() || null;
    const note = v.note.trim() || null;
    const refundOf = this.payment();

    const call =
      this.mode() === 'refund' && refundOf
        ? this.api.refund(refundOf.id, { amount, method: v.method, reference, note })
        : this.api.recordPayment(this.detail().booking.id, { amount, kind: v.kind, method: v.method, reference, note });
    const noticeKey =
      this.mode() === 'refund'
        ? 'bookings.payments.refundedNotice'
        : this.viewer() === 'VENDOR'
          ? 'bookings.payments.recordedConfirmedNotice'
          : 'bookings.payments.recordedWaitingNotice';

    this.runner.run(
      'save',
      call,
      (detail) => {
        this.notices.show({ tone: 'success', key: noticeKey, params: { amount: formatMoney(amount) } });
        this.saved.emit(detail);
      },
      (error) => {
        applyServerErrors(this.form, error.fields);
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-alert]')?.focus(), {
          injector: this.injector,
        });
      },
    );
  }

  private limitCheck(control: AbstractControl<number | null>): ValidationErrors | null {
    const v = control.value;
    return v !== null && toPaise(v) > toPaise(this.limit()) ? { tooMuch: true } : null;
  }
}
