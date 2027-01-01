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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking, BookingDetail, QuotationLineItem, QuotationRequest } from '../../core/api/api.models';
import { BookingApi } from '../../core/api/eventora-api';
import { addDays, indiaToday, isIsoDate } from '../../core/format/dates';
import { formatMoney, sumAmounts } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import {
  FieldMessage,
  applyServerErrors,
  describeErrors,
  notBlank,
  twoDecimals,
} from '../../shared/forms/validators';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { FormAlert } from '../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from './booking-action';

/** Same limits as the API. */
export const AMOUNT_MAX = 100_000_000;
export const QUOTATION_LINES_MAX = 20;
export const QUOTATION_VALID_DAYS_MAX = 365;
export const QUOTATION_VALID_DAYS_DEFAULT = 7;
export const QUOTATION_TERMS_MAX = 2000;

type LineGroup = FormGroup<{ label: FormControl<string>; amount: FormControl<number | null> }>;

/** The advance can't be more than the quoted amount. */
function advanceCheck(control: AbstractControl<number | null>): ValidationErrors | null {
  const advance = control.value;
  const amount = control.parent?.get('amount')?.value as number | null | undefined;
  return advance !== null && amount !== null && amount !== undefined && advance > amount ? { advanceTooBig: true } : null;
}

/**
 * The vendor's price for a request: optional line items (which then make up the amount), an
 * optional advance, how long the offer stands and any terms. Sending a new quotation replaces the
 * one the customer hasn't answered yet.
 */
@Component({
  selector: 'ev-quotation-form',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, MoneyPipe, FormAlert, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="flex flex-col gap-5" [attr.aria-labelledby]="headingId()">
      @if (replaces(); as version) {
        <ev-form-alert tone="info">{{ 'bookings.quotation.replaces' | translate: { version: version } }}</ev-form-alert>
      }
      @if (runner.error(); as err) {
        <div #alert tabindex="-1" class="outline-none">
          <ev-action-error [error]="err" [showServerMessage]="true" (refresh)="refresh.emit()" />
        </div>
      }

      <fieldset class="flex flex-col gap-3" formArrayName="lineItems">
        <legend class="field-label">
          {{ 'bookings.quotation.lines' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </legend>
        <p class="field-hint -mt-2">{{ 'bookings.quotation.linesHint' | translate: { max: linesMax } }}</p>
        @if (lines.length > 0) {
          <div class="hidden grid-cols-[1fr_9rem_2.5rem] gap-2 text-xs font-medium text-ink-mute sm:grid" aria-hidden="true">
            <span>{{ 'bookings.quotation.lineItem' | translate }}</span>
            <span>{{ 'bookings.quotation.lineAmount' | translate }}</span>
          </div>
        }
        @for (line of lines.controls; track line; let i = $index) {
          @let labelMsg = message(line.controls.label, 'validation.quotation.lineLabelRequired');
          @let lineAmountMsg = message(line.controls.amount, 'validation.quotation.lineAmountRequired');
          <div [formGroupName]="i" class="grid items-start gap-2 sm:grid-cols-[1fr_9rem_2.5rem]">
            <div>
              <label [for]="idPrefix() + '-line-' + i" class="sr-only">{{ 'bookings.quotation.lineItemN' | translate: { n: i + 1 } }}</label>
              <input
                [id]="idPrefix() + '-line-' + i"
                class="input"
                formControlName="label"
                maxlength="120"
                [placeholder]="'bookings.quotation.linePlaceholder' | translate"
                [attr.aria-invalid]="!!labelMsg"
                [attr.aria-describedby]="labelMsg ? idPrefix() + '-line-' + i + '-error' : null"
              />
              @if (labelMsg) {
                <p [id]="idPrefix() + '-line-' + i + '-error'" class="field-error">{{ labelMsg.key | translate: labelMsg.params }}</p>
              }
            </div>
            <div>
              <label [for]="idPrefix() + '-line-amount-' + i" class="sr-only">{{ 'bookings.quotation.lineAmountN' | translate: { n: i + 1 } }}</label>
              <input
                [id]="idPrefix() + '-line-amount-' + i"
                class="input"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.01"
                formControlName="amount"
                [attr.aria-invalid]="!!lineAmountMsg"
                [attr.aria-describedby]="lineAmountMsg ? idPrefix() + '-line-amount-' + i + '-error' : null"
              />
              @if (lineAmountMsg) {
                <p [id]="idPrefix() + '-line-amount-' + i + '-error'" class="field-error">{{ lineAmountMsg.key | translate: lineAmountMsg.params }}</p>
              }
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-icon"
              (click)="removeLine(i)"
              [attr.aria-label]="'bookings.quotation.removeLine' | translate: { n: i + 1 }"
            >
              <svg lucideIcon="trash-2" [size]="18"></svg>
            </button>
          </div>
        }
        @if (lines.length < linesMax) {
          <button type="button" class="btn btn-secondary btn-sm self-start" (click)="addLine()">
            <svg lucideIcon="plus" [size]="16"></svg>
            {{ 'bookings.quotation.addLine' | translate }}
          </button>
        }
      </fieldset>

      <div class="grid gap-4 sm:grid-cols-2">
        @let amountMsg = message(form.controls.amount, 'validation.quotation.amountRequired');
        <div>
          <label [for]="idPrefix() + '-amount'" class="field-label">{{ 'bookings.quotation.amount' | translate }}</label>
          <input
            [id]="idPrefix() + '-amount'"
            class="input"
            type="number"
            inputmode="decimal"
            min="0.01"
            [attr.max]="amountMax"
            step="0.01"
            formControlName="amount"
            [readonly]="hasLines()"
            [attr.aria-invalid]="!!amountMsg"
            [attr.aria-describedby]="idPrefix() + (amountMsg ? '-amount-error' : '-amount-hint')"
          />
          @if (amountMsg) {
            <p [id]="idPrefix() + '-amount-error'" class="field-error">{{ amountMsg.key | translate: amountMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-amount-hint'" class="field-hint">
              {{ (hasLines() ? 'bookings.quotation.amountFromLines' : 'bookings.quotation.amountHint') | translate }}
              @if (!hasLines() && booking().estimatedAmount !== null) {
                {{ 'bookings.quotation.estimateWas' | translate: { amount: (booking().estimatedAmount | money) } }}
              }
            </p>
          }
        </div>

        @let advanceMsg = message(form.controls.advanceAmount, '');
        <div>
          <label [for]="idPrefix() + '-advance'" class="field-label">
            {{ 'bookings.quotation.advance' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="idPrefix() + '-advance'"
            class="input"
            type="number"
            inputmode="decimal"
            min="0"
            step="0.01"
            formControlName="advanceAmount"
            [attr.aria-invalid]="!!advanceMsg"
            [attr.aria-describedby]="idPrefix() + (advanceMsg ? '-advance-error' : '-advance-hint')"
          />
          @if (advanceMsg) {
            <p [id]="idPrefix() + '-advance-error'" class="field-error">{{ advanceMsg.key | translate: advanceMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-advance-hint'" class="field-hint">{{ 'bookings.quotation.advanceHint' | translate }}</p>
          }
        </div>

        @let validMsg = message(form.controls.validUntil, 'validation.quotation.validUntilRequired');
        <div>
          <label [for]="idPrefix() + '-valid'" class="field-label">{{ 'bookings.quotation.validUntil' | translate }}</label>
          <input
            [id]="idPrefix() + '-valid'"
            class="input"
            type="date"
            [min]="today"
            [max]="validMax"
            formControlName="validUntil"
            [attr.aria-invalid]="!!validMsg"
            [attr.aria-describedby]="idPrefix() + (validMsg ? '-valid-error' : '-valid-hint')"
          />
          @if (validMsg) {
            <p [id]="idPrefix() + '-valid-error'" class="field-error">{{ validMsg.key | translate: validMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-valid-hint'" class="field-hint">{{ 'bookings.quotation.validUntilHint' | translate: { days: validDaysMax } }}</p>
          }
        </div>
      </div>

      @let termsMsg = message(form.controls.terms, '');
      <div>
        <label [for]="idPrefix() + '-terms'" class="field-label">
          {{ 'bookings.quotation.terms' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </label>
        <textarea
          [id]="idPrefix() + '-terms'"
          class="input min-h-24"
          rows="4"
          formControlName="terms"
          [attr.maxlength]="termsMax"
          [placeholder]="'bookings.quotation.termsPlaceholder' | translate"
          [attr.aria-invalid]="!!termsMsg"
          [attr.aria-describedby]="termsMsg ? idPrefix() + '-terms-error' : null"
        ></textarea>
        @if (termsMsg) {
          <p [id]="idPrefix() + '-terms-error'" class="field-error">{{ termsMsg.key | translate: termsMsg.params }}</p>
        }
      </div>

      <p class="flex items-start gap-2 text-xs text-ink-mute">
        <svg lucideIcon="info" [size]="16" class="mt-0.5 shrink-0"></svg>
        {{ 'bookings.quotation.sendNote' | translate }}
      </p>

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="runner.busy() !== null">
          @if (runner.busy()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
            {{ 'bookings.quotation.sending' | translate }}
          } @else {
            <svg lucideIcon="send" [size]="18"></svg>
            {{ 'bookings.quotation.send' | translate }}
          }
        </button>
        @if (cancellable()) {
          <button type="button" class="btn btn-ghost" [disabled]="runner.busy() !== null" (click)="cancelled.emit()">
            {{ 'bookings.detail.close' | translate }}
          </button>
        }
      </div>
    </form>
  `,
})
export class QuotationForm implements OnInit {
  private readonly api = inject(BookingApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly notices = inject(NoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly booking = input.required<Booking>();
  /** Version of the quotation this one replaces, if the customer hasn't answered it. */
  readonly replaces = input<number | null>(null);
  readonly cancellable = input(true);
  readonly idPrefix = input('ev-quote');
  readonly headingId = input<string | null>(null);
  readonly sent = output<BookingDetail>();
  readonly cancelled = output<void>();
  readonly refresh = output<void>();

  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  protected readonly today = indiaToday();
  protected readonly validMax = addDays(this.today, QUOTATION_VALID_DAYS_MAX);
  protected readonly validDaysMax = QUOTATION_VALID_DAYS_MAX;
  protected readonly linesMax = QUOTATION_LINES_MAX;
  protected readonly amountMax = AMOUNT_MAX;
  protected readonly termsMax = QUOTATION_TERMS_MAX;

  protected readonly form = this.fb.group({
    lineItems: this.fb.array<LineGroup>([]),
    amount: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      Validators.max(AMOUNT_MAX),
      twoDecimals,
    ]),
    advanceAmount: this.fb.control<number | null>(null, [Validators.min(0), twoDecimals, advanceCheck]),
    validUntil: [addDays(this.today, QUOTATION_VALID_DAYS_DEFAULT), [Validators.required, (c: AbstractControl<string>) => this.validUntilCheck(c)]],
    terms: ['', [Validators.maxLength(QUOTATION_TERMS_MAX)]],
  });
  protected readonly lines = this.form.controls.lineItems;
  private readonly lineCount = toSignal(this.lines.valueChanges, { initialValue: [] });
  protected readonly hasLines = computed(() => this.lineCount().length > 0);

  constructor() {
    // Lines make up the amount; a changed amount can make the advance too big (or fine again).
    this.lines.valueChanges.pipe(takeUntilDestroyed()).subscribe((items) => {
      if (items.length > 0) {
        this.form.controls.amount.setValue(sumAmounts(items.map((l) => l.amount ?? 0)));
      }
    });
    this.form.controls.amount.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.advanceAmount.updateValueAndValidity({ emitEvent: false }));
  }

  ngOnInit(): void {
    const b = this.booking();
    this.form.controls.amount.setValue(b.estimatedAmount);
    this.form.controls.advanceAmount.setValue(b.advanceAmount);
    this.form.markAsPristine();
  }

  protected message(control: AbstractControl, requiredKey: string): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    return describeErrors(control.errors, requiredKey, {
      advanceTooBig: { key: 'validation.quotation.advanceTooBig' },
      pastDate: { key: 'validation.quotation.validUntilPast' },
      tooFar: { key: 'validation.quotation.validUntilTooFar', params: { days: QUOTATION_VALID_DAYS_MAX } },
      max: { key: 'validation.max', params: { max: formatMoney(AMOUNT_MAX) } },
    });
  }

  protected addLine(): void {
    if (this.lines.length >= QUOTATION_LINES_MAX) {
      return;
    }
    // The first line starts with the amount so far, so adding it changes nothing.
    const first = this.lines.length === 0;
    const amount = first ? this.form.controls.amount.value : null;
    const label = first ? (this.booking().servicePackage?.name ?? '') : '';
    this.lines.push(this.line(label, amount));
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLInputElement>(`#${this.idPrefix()}-line-${this.lines.length - 1}`)?.focus(),
      { injector: this.injector },
    );
  }

  protected removeLine(index: number): void {
    this.lines.removeAt(index);
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, textarea.ng-invalid')?.focus();
      return;
    }
    const request = this.toRequest();
    this.runner.run(
      'send',
      this.api.sendQuotation(this.booking().id, request),
      (detail) => {
        this.notices.show({ tone: 'success', key: 'bookings.quotation.sentNotice', params: { amount: formatMoney(request.amount) } });
        this.sent.emit(detail);
      },
      (error) => {
        applyServerErrors(this.form, error.fields);
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[tabindex="-1"]')?.focus(), {
          injector: this.injector,
        });
      },
    );
  }

  private toRequest(): QuotationRequest {
    const v = this.form.getRawValue();
    const lineItems: QuotationLineItem[] = v.lineItems.map((l) => ({ label: l.label.trim(), amount: l.amount ?? 0 }));
    return {
      amount: lineItems.length > 0 ? sumAmounts(lineItems.map((l) => l.amount)) : (v.amount ?? 0),
      advanceAmount: v.advanceAmount,
      validUntil: v.validUntil,
      terms: v.terms.trim() || null,
      lineItems,
    };
  }

  private line(label: string, amount: number | null): LineGroup {
    return this.fb.group({
      label: [label, [Validators.required, notBlank, Validators.maxLength(120)]],
      amount: this.fb.control<number | null>(amount, [
        Validators.required,
        Validators.min(0),
        Validators.max(AMOUNT_MAX),
        twoDecimals,
      ]),
    });
  }

  private validUntilCheck(control: AbstractControl<string>): ValidationErrors | null {
    const value = control.value;
    if (!value) {
      return null;
    }
    if (!isIsoDate(value)) {
      return { invalid: true };
    }
    if (value < this.today) {
      return { pastDate: true };
    }
    return value > this.validMax ? { tooFar: true } : null;
  }
}
