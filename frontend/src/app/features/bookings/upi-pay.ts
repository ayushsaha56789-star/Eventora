import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import type qrcode from 'qrcode-generator';
import { map } from 'rxjs';
import { BookingDetail, UpiPayee } from '../../core/api/api.models';
import { formatMoney, toPaise } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import { FieldMessage, describeErrors, twoDecimals } from '../../shared/forms/validators';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { recordableAmount, suggestedPayment } from './payment-form';

type QrFactory = typeof qrcode;

/** A QR code as an SVG path: one unit per module, without the quiet zone. */
export interface QrDrawing {
  size: number;
  path: string;
}

/** Modules of blank border around the code, as scanners expect. */
export const QR_QUIET_ZONE = 4;

/**
 * The link that opens a UPI app with the payment filled in (NPCI's `upi://pay`). The UPI ID and the
 * amount are URL-safe as they are; the name and the note are encoded. Nothing here is a merchant
 * field: this is a payment from one person to another, straight to the vendor's bank.
 */
export function upiPayLink(payee: UpiPayee, amount: number, bookingRef: string): string {
  const am = (toPaise(amount) / 100).toFixed(2);
  return (
    `upi://pay?pa=${payee.upiId}&pn=${encodeURIComponent(payee.payeeName)}` +
    `&am=${am}&cu=INR&tn=${encodeURIComponent(`Eventora ${bookingRef}`)}`
  );
}

/** Draws `text` as a QR code (medium error correction), one path for all the dark modules. */
export function drawQr(factory: QrFactory, text: string): QrDrawing {
  const qr = factory(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  const parts: string[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; ) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      // One rectangle for each run of dark modules in the row keeps the path short.
      let run = 1;
      while (col + run < size && qr.isDark(row, col + run)) {
        run++;
      }
      parts.push(`M${col} ${row}h${run}v1h-${run}z`);
      col += run;
    }
  }
  return { size, path: parts.join('') };
}

/**
 * Pay the vendor by UPI: a button that opens the customer's UPI app (on a phone) and a QR code to
 * scan with one (on a computer), with the vendor's UPI ID, the amount and the booking reference
 * filled in. The money goes straight to the vendor; Eventora never sees it, so afterwards the
 * customer records the payment and the vendor confirms it reached them.
 */
@Component({
  selector: 'ev-upi-pay',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = payee();
    @let link = payLink();
    @let amountMsg = message();
    <section class="mt-5 rounded-card border border-brand-200 bg-brand-50/40 p-4 sm:p-5" aria-labelledby="ev-upi-title">
      <h3 id="ev-upi-title" class="flex items-center gap-2 font-medium text-ink">
        <svg lucideIcon="badge-indian-rupee" [size]="18" class="text-ink-mute"></svg>
        {{ 'bookings.upi.title' | translate }}
      </h3>
      <p class="mt-1 text-sm text-ink-soft">{{ 'bookings.upi.lead' | translate: { name: p.payeeName } }}</p>

      <div class="mt-4 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <div class="flex min-w-0 flex-col gap-4">
          <div>
            <label for="ev-upi-amount" class="field-label">{{ 'bookings.payments.amount' | translate }}</label>
            <input
              id="ev-upi-amount"
              class="input"
              type="number"
              inputmode="decimal"
              min="0.01"
              [attr.max]="room()"
              step="0.01"
              [formControl]="amount"
              [attr.aria-invalid]="!!amountMsg"
              [attr.aria-describedby]="amountMsg ? 'ev-upi-amount-error' : 'ev-upi-amount-hint'"
            />
            @if (amountMsg) {
              <p id="ev-upi-amount-error" class="field-error">{{ amountMsg.key | translate: amountMsg.params }}</p>
            } @else {
              <p id="ev-upi-amount-hint" class="field-hint">{{ 'bookings.upi.amountHint' | translate: { amount: (room() | money) } }}</p>
            }
          </div>

          <div>
            <p class="text-xs text-ink-mute">{{ 'bookings.upi.upiId' | translate }}</p>
            <div class="mt-0.5 flex flex-wrap items-center gap-2">
              <span class="font-mono text-sm break-all text-ink select-all" data-upi-id>{{ p.upiId }}</span>
              <button type="button" class="btn btn-ghost btn-sm" (click)="copyId()">
                <svg lucideIcon="copy" [size]="16"></svg>
                {{ 'bookings.upi.copy' | translate }}
              </button>
            </div>
          </div>

          <div class="flex flex-wrap gap-2">
            @if (link) {
              <a class="btn btn-primary btn-sm" [href]="link" data-upi-link>
                <svg lucideIcon="external-link" [size]="16"></svg>
                {{ 'bookings.upi.open' | translate: { amount: (payable() | money) } }}
              </a>
            } @else {
              <button type="button" class="btn btn-primary btn-sm" disabled>
                <svg lucideIcon="external-link" [size]="16"></svg>
                {{ 'bookings.upi.openNoAmount' | translate }}
              </button>
            }
            <button type="button" class="btn btn-secondary btn-sm" [disabled]="!link" (click)="markPaid()">
              <svg lucideIcon="receipt" [size]="16"></svg>
              {{ 'bookings.upi.paid' | translate }}
            </button>
          </div>
          <p class="text-xs text-ink-soft">{{ 'bookings.upi.howTo' | translate }}</p>
        </div>

        <figure class="mx-auto flex w-44 flex-col items-center gap-2 sm:mx-0">
          @if (qr(); as code) {
            <svg
              role="img"
              class="h-44 w-44 rounded-control border border-line"
              shape-rendering="crispEdges"
              [attr.viewBox]="'0 0 ' + (code.size + quiet * 2) + ' ' + (code.size + quiet * 2)"
              [attr.aria-label]="'bookings.upi.qrLabel' | translate: { name: p.payeeName, amount: (payable() | money) }"
            >
              <!-- Always dark on white, also in dark mode: scanners need it. -->
              <rect [attr.width]="code.size + quiet * 2" [attr.height]="code.size + quiet * 2" fill="#ffffff" />
              <path [attr.d]="code.path" [attr.transform]="'translate(' + quiet + ' ' + quiet + ')'" fill="#000000" />
            </svg>
          } @else {
            <div class="flex h-44 w-44 items-center justify-center rounded-control border border-dashed border-line bg-surface p-3 text-center text-xs text-ink-mute">
              {{ (!link ? 'bookings.upi.qrNeedsAmount' : qrFailed() ? 'bookings.upi.qrFailed' : 'bookings.upi.qrLoading') | translate }}
            </div>
          }
          <figcaption class="text-center text-xs text-ink-mute">{{ 'bookings.upi.scan' | translate }}</figcaption>
        </figure>
      </div>

      <p class="mt-4 flex items-start gap-2 rounded-card bg-warning-soft px-3 py-2 text-xs text-ink">
        <svg lucideIcon="circle-exclamation-point" [size]="16" class="mt-0.5 shrink-0 text-warning"></svg>
        {{ 'bookings.upi.checkName' | translate: { name: p.payeeName } }}
      </p>
      <p class="mt-2 flex items-start gap-2 rounded-card bg-cream px-3 py-2 text-xs text-ink-soft">
        <svg lucideIcon="info" [size]="16" class="mt-0.5 shrink-0"></svg>
        {{ 'bookings.upi.honest' | translate }}
      </p>
    </section>
  `,
})
export class UpiPay {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly notices = inject(NoticeService);

  readonly detail = input.required<BookingDetail>();
  readonly payee = input.required<UpiPayee>();
  /** "I've paid": the amount, for the record form. */
  readonly paid = output<number>();

  protected readonly quiet = QR_QUIET_ZONE;
  /** The most the customer can still record, and so pay from here. */
  protected readonly room = computed(() => recordableAmount(this.detail().booking, this.detail().payments));
  private readonly suggested = computed(() => suggestedPayment(this.detail().booking, this.room()).amount);

  protected readonly amount = this.fb.control<number | null>(null, [
    Validators.required,
    Validators.min(0.01),
    twoDecimals,
    (c: AbstractControl<number | null>) => this.limitCheck(c),
  ]);
  /** The amount while it is valid, otherwise null. */
  protected readonly payable = toSignal(
    this.amount.valueChanges.pipe(map(() => (this.amount.valid ? this.amount.value : null))),
    { initialValue: null },
  );
  private readonly factory = signal<QrFactory | null>(null);
  protected readonly qrFailed = signal(false);

  protected readonly payLink = computed(() => {
    const amount = this.payable();
    return amount === null ? null : upiPayLink(this.payee(), amount, this.detail().booking.bookingRef);
  });
  protected readonly qr = computed(() => {
    const factory = this.factory();
    const link = this.payLink();
    return factory && link ? drawQr(factory, link) : null;
  });

  constructor() {
    // Starts from what is most likely due next, and again whenever the booking changes.
    effect(() => {
      const amount = this.suggested();
      untracked(() => this.amount.setValue(amount > 0 ? amount : null));
    });
    // The QR library loads only for customers who get this far.
    afterNextRender(() => {
      import('qrcode-generator')
        .then((m) => this.factory.set(m.default))
        .catch(() => this.qrFailed.set(true));
    });
  }

  protected message(): FieldMessage | null {
    if (this.amount.valid) {
      return null;
    }
    return describeErrors(this.amount.errors, 'validation.payment.amountRequired', {
      tooMuch: { key: 'validation.payment.tooMuch', params: { max: formatMoney(this.room()) } },
      min: { key: 'validation.payment.amountRequired' },
    });
  }

  protected async copyId(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.payee().upiId);
      this.notices.show({ tone: 'success', key: 'bookings.upi.copied' });
    } catch {
      // Clipboard access can be refused; the ID is on screen to copy by hand.
      this.notices.show({ tone: 'info', key: 'bookings.upi.copyFailed' });
    }
  }

  protected markPaid(): void {
    const amount = this.payable();
    if (amount !== null) {
      this.paid.emit(amount);
    }
  }

  private limitCheck(control: AbstractControl<number | null>): ValidationErrors | null {
    const v = control.value;
    return v !== null && toPaise(v) > toPaise(this.room()) ? { tooMuch: true } : null;
  }
}
