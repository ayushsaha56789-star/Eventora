import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BookingDetail, Party, PaymentRecord, PaymentRecordStatus } from '../../core/api/api.models';
import { BookingApi } from '../../core/api/eventora-api';
import { formatMoney } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { ActionErrorAlert, ActionRunner } from './booking-action';
import { PaymentForm, PaymentPreset, recordableAmount } from './payment-form';
import { UpiPay } from './upi-pay';

const RECORD_TONES: Record<PaymentRecordStatus, string> = {
  RECORDED: 'bg-warning-soft text-warning',
  CONFIRMED: 'bg-success-soft text-success',
  FAILED: 'bg-danger-soft text-danger',
};

/**
 * Which form is open: recording a payment (filled in after paying by UPI here), refunding one, or
 * rejecting one (by payment id).
 */
type OpenForm = { kind: 'record'; preset?: PaymentPreset } | { kind: 'refund'; paymentId: number } | { kind: 'reject'; paymentId: number } | null;

/**
 * Payment records for a booking. Eventora never takes or sends money: either side records a
 * payment made outside the app, and the vendor confirms the customer's records. Only confirmed
 * records count towards what has been paid.
 */
@Component({
  selector: 'ev-booking-payments',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, MoneyPipe, EvDateTimePipe, DemoBadge, ActionErrorAlert, PaymentForm, UpiPay],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let d = detail();
    @let vendor = viewer() === 'VENDOR';
    @let open = openForm();
    <section class="rounded-card border border-line bg-surface p-6" aria-labelledby="ev-payments-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="ev-payments-title" class="flex items-center gap-2 text-lg font-medium text-ink">
          <svg lucideIcon="wallet" [size]="18" class="text-ink-mute"></svg>
          {{ 'bookings.payments.title' | translate }}
        </h2>
        @if (canRecord() && open?.kind !== 'record') {
          <button type="button" class="btn btn-secondary btn-sm" (click)="openForm.set({ kind: 'record' })">
            <svg lucideIcon="plus" [size]="16"></svg>
            {{ 'bookings.payments.record' | translate }}
          </button>
        }
      </div>
      <p class="mt-2 flex items-start gap-2 text-sm text-ink-soft">
        <svg lucideIcon="shield-check" [size]="16" class="mt-0.5 shrink-0 text-brand-700"></svg>
        {{ (vendor ? 'bookings.payments.introVendor' : 'bookings.payments.introCustomer') | translate }}
      </p>
      @if (vendor && canRecord() && !d.booking.vendor.demo) {
        <p class="mt-2 flex items-start gap-2 text-sm text-ink-soft">
          <svg lucideIcon="badge-indian-rupee" [size]="16" class="mt-0.5 shrink-0 text-brand-700"></svg>
          <span>
            {{ 'bookings.upi.vendorHint' | translate }}
            <a routerLink="/account" class="font-medium text-brand-700 underline">{{ 'bookings.upi.vendorHintLink' | translate }}</a>
          </span>
        </p>
      }

      @if (payee(); as upi) {
        @if (open?.kind !== 'record') {
          <ev-upi-pay [detail]="d" [payee]="upi" (paid)="openForm.set({ kind: 'record', preset: { amount: $event, method: 'UPI' } })" />
        }
      } @else if (!vendor && canRecord() && d.booking.vendor.demo && room() > 0) {
        <p class="mt-3 flex items-start gap-2 rounded-card bg-cream px-3 py-2 text-sm text-ink-soft">
          <svg lucideIcon="info" [size]="16" class="mt-0.5 shrink-0"></svg>
          {{ 'bookings.upi.demoVendor' | translate }}
        </p>
      }

      @if (open?.kind === 'record') {
        <div class="mt-5 rounded-card border border-brand-200 bg-brand-50/40 p-4 sm:p-5">
          <h3 class="mb-4 font-medium text-ink">{{ 'bookings.payments.recordTitle' | translate }}</h3>
          <ev-payment-form
            mode="record"
            idPrefix="ev-record"
            [viewer]="viewer()"
            [detail]="d"
            [preset]="open.preset ?? null"
            (saved)="openForm.set(null); updated.emit($event)"
            (cancelled)="openForm.set(null)"
            (refresh)="refresh.emit()"
          />
        </div>
      }

      @if (runner.error(); as err) {
        <div class="mt-4"><ev-action-error [error]="err" (refresh)="refresh.emit()" /></div>
      }

      @if (rows().length === 0) {
        <p class="mt-4 text-sm text-ink-soft">{{ 'bookings.payments.none' | translate }}</p>
      } @else {
        <ul class="mt-5 flex flex-col gap-3">
          @for (p of rows(); track p.id) {
            @let isRefund = p.kind === 'REFUND';
            <li class="rounded-card border border-line p-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="font-medium text-ink">
                    {{ 'bookings.payments.kind.' + p.kind | translate }}
                    <span class="font-normal text-ink-soft">· {{ 'bookings.payments.method.' + p.method | translate }}</span>
                  </p>
                  <p class="mt-0.5 text-xs text-ink-mute">
                    {{ 'bookings.payments.recordedBy.' + recordedBy(p) | translate }} · {{ p.createdAt | evDateTime }}
                  </p>
                </div>
                <div class="flex flex-col items-end gap-1.5">
                  <p class="font-display text-xl font-semibold tabular-nums" [class]="isRefund ? 'text-danger' : 'text-ink'">
                    {{ isRefund ? '−' : '' }}{{ p.amount | money }}
                  </p>
                  <div class="flex flex-wrap justify-end gap-1.5">
                    <span class="badge" [class]="tone(p.status)">{{ 'bookings.payments.status.' + p.status | translate }}</span>
                    @if (p.demo) {
                      <ev-demo-badge />
                    }
                  </div>
                </div>
              </div>

              @if (p.reference || p.note) {
                <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  @if (p.reference) {
                    <div>
                      <dt class="text-xs text-ink-mute">{{ 'bookings.payments.reference' | translate }}</dt>
                      <dd class="break-words text-ink">{{ p.reference }}</dd>
                    </div>
                  }
                  @if (p.note) {
                    <div>
                      <dt class="text-xs text-ink-mute">{{ 'bookings.payments.note' | translate }}</dt>
                      <dd class="break-words whitespace-pre-line text-ink">{{ p.note }}</dd>
                    </div>
                  }
                </dl>
              }

              @if (vendor && p.status === 'RECORDED' && !isRefund) {
                @if (open?.kind === 'reject' && open.paymentId === p.id) {
                  <form class="mt-4 flex flex-col gap-3 border-t border-line pt-4" (submit)="$event.preventDefault(); reject(p, rejectNote.value)">
                    <div>
                      <label [for]="'ev-reject-note-' + p.id" class="field-label">
                        {{ 'bookings.payments.rejectNote' | translate }}
                        <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
                      </label>
                      <textarea #rejectNote [id]="'ev-reject-note-' + p.id" class="input min-h-16" rows="2" maxlength="300"></textarea>
                      <p class="field-hint">{{ 'bookings.payments.rejectHint' | translate }}</p>
                    </div>
                    <div class="flex flex-wrap gap-2">
                      <button type="submit" class="btn btn-sm bg-danger-strong text-white" [disabled]="runner.busy() !== null">
                        @if (runner.busy() === 'reject-' + p.id) {
                          <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                        }
                        {{ 'bookings.payments.rejectSubmit' | translate }}
                      </button>
                      <button type="button" class="btn btn-ghost btn-sm" [disabled]="runner.busy() !== null" (click)="openForm.set(null)">
                        {{ 'bookings.detail.keep' | translate }}
                      </button>
                    </div>
                  </form>
                } @else {
                  <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                    <p class="mr-auto text-sm text-ink-soft">{{ 'bookings.payments.checkFirst' | translate }}</p>
                    <button type="button" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null" (click)="confirm(p)">
                      @if (runner.busy() === 'confirm-' + p.id) {
                        <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                      } @else {
                        <svg lucideIcon="check" [size]="16"></svg>
                      }
                      {{ 'bookings.payments.confirm' | translate }}
                    </button>
                    <button type="button" class="btn btn-secondary btn-sm" [disabled]="runner.busy() !== null" (click)="runner.clear(); openForm.set({ kind: 'reject', paymentId: p.id })">
                      <svg lucideIcon="x" [size]="16"></svg>
                      {{ 'bookings.payments.reject' | translate }}
                    </button>
                  </div>
                }
              }

              @if (vendor && canRefund() && p.status === 'CONFIRMED' && !isRefund && p.refundable > 0) {
                @if (open?.kind === 'refund' && open.paymentId === p.id) {
                  <div class="mt-4 border-t border-line pt-4">
                    <h3 class="mb-3 font-medium text-ink">{{ 'bookings.payments.refundTitle' | translate: { amount: (p.amount | money) } }}</h3>
                    <ev-payment-form
                      mode="refund"
                      [idPrefix]="'ev-refund-' + p.id"
                      [viewer]="viewer()"
                      [detail]="d"
                      [payment]="p"
                      (saved)="openForm.set(null); updated.emit($event)"
                      (cancelled)="openForm.set(null)"
                      (refresh)="refresh.emit()"
                    />
                  </div>
                } @else {
                  <div class="mt-3 flex justify-end">
                    <button type="button" class="btn btn-ghost btn-sm" (click)="runner.clear(); openForm.set({ kind: 'refund', paymentId: p.id })">
                      <svg lucideIcon="undo-2" [size]="16"></svg>
                      {{ 'bookings.payments.refund' | translate }}
                    </button>
                  </div>
                }
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class BookingPayments {
  private readonly api = inject(BookingApi);
  private readonly notices = inject(NoticeService);

  readonly detail = input.required<BookingDetail>();
  readonly viewer = input.required<Party>();
  readonly updated = output<BookingDetail>();
  readonly refresh = output<void>();

  protected readonly runner = new ActionRunner();
  protected readonly canRecord = computed(() => this.detail().booking.actions.includes('RECORD_PAYMENT'));
  protected readonly canRefund = computed(() => this.detail().booking.actions.includes('REFUND'));
  protected readonly room = computed(() => recordableAmount(this.detail().booking, this.detail().payments));
  /**
   * Where the customer can pay by UPI from here. The server sends it only to the booking's
   * customer while a payment is due; nothing is offered when nothing can be recorded.
   */
  protected readonly payee = computed(() => {
    const d = this.detail();
    return this.viewer() === 'CUSTOMER' && d.upi && this.canRecord() && this.room() > 0 ? d.upi : null;
  });
  /** Closes whatever form was open when the booking changes. */
  protected readonly openForm = linkedSignal<BookingDetail, OpenForm>({ source: this.detail, computation: () => null });

  /** Newest first. */
  protected readonly rows = computed(() => [...this.detail().payments].sort((a, b) => b.id - a.id));

  protected tone(status: PaymentRecordStatus): string {
    return RECORD_TONES[status] ?? 'bg-cream text-ink';
  }

  /** "you", "the customer", "the vendor" or (for a deleted account) "someone". */
  protected recordedBy(p: PaymentRecord): string {
    if (p.recordedBy === null) {
      return 'unknown';
    }
    return p.recordedBy === this.viewer() ? 'you' : p.recordedBy;
  }

  protected confirm(p: PaymentRecord): void {
    this.runner.run(`confirm-${p.id}`, this.api.confirmPayment(p.id), (detail) => {
      this.notices.show({ tone: 'success', key: 'bookings.payments.confirmedNotice', params: { amount: formatMoney(p.amount) } });
      this.updated.emit(detail);
    });
  }

  protected reject(p: PaymentRecord, note: string): void {
    this.runner.run(`reject-${p.id}`, this.api.rejectPayment(p.id, note.trim() || null), (detail) => {
      this.notices.show({ tone: 'info', key: 'bookings.payments.rejectedNotice', params: { amount: formatMoney(p.amount) } });
      this.updated.emit(detail);
    });
  }
}
