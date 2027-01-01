import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BookingDetail, Party, Quotation, QuotationStatus } from '../../core/api/api.models';
import { BookingApi } from '../../core/api/eventora-api';
import { formatMoney } from '../../core/format/money';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDatePipe, EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { ActionErrorAlert, ActionRunner, ReasonForm } from './booking-action';
import { QuotationForm } from './quotation-form';

const QUOTATION_TONES: Record<QuotationStatus, string> = {
  SENT: 'bg-warning-soft text-warning',
  ACCEPTED: 'bg-success-soft text-success',
  DECLINED: 'bg-danger-soft text-danger',
  SUPERSEDED: 'bg-cream text-ink-mute ring-1 ring-line',
  EXPIRED: 'bg-cream text-ink-mute ring-1 ring-line',
  WITHDRAWN: 'bg-cream text-ink-mute ring-1 ring-line',
};

/** The quotation the customer still has to answer, if any. */
export function waitingQuotation(detail: BookingDetail): Quotation | null {
  if (detail.booking.status !== 'QUOTATION_SENT') {
    return null;
  }
  return detail.quotations.find((q) => q.status === 'SENT' || q.status === 'EXPIRED') ?? null;
}

/**
 * Quotations on a booking, newest first. The customer accepts or declines the one waiting for
 * them; the vendor sends a new one (which replaces an unanswered one).
 */
@Component({
  selector: 'ev-booking-quotations',
  imports: [LucideDynamicIcon, TranslatePipe, MoneyPipe, EvDatePipe, EvDateTimePipe, ActionErrorAlert, ReasonForm, QuotationForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let d = detail();
    @let b = d.booking;
    @let vendor = viewer() === 'VENDOR';
    <section class="rounded-card border border-line bg-surface p-6" aria-labelledby="ev-quotes-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="ev-quotes-title" class="flex items-center gap-2 text-lg font-medium text-ink">
          <svg lucideIcon="file-text" [size]="18" class="text-ink-mute"></svg>
          {{ 'bookings.quotation.title' | translate }}
        </h2>
        @if (canSend() && !formOpen()) {
          <button type="button" class="btn btn-secondary btn-sm" (click)="formOpen.set(true)">
            <svg lucideIcon="send" [size]="16"></svg>
            {{ (d.quotations.length > 0 ? 'bookings.quotation.sendNew' : 'bookings.quotation.sendFirst') | translate }}
          </button>
        }
      </div>

      @if (canSend() && formOpen()) {
        <div class="mt-5 rounded-card border border-brand-200 bg-brand-50/40 p-4 sm:p-5">
          <h3 class="mb-4 font-medium text-ink">{{ 'bookings.quotation.formTitle' | translate }}</h3>
          <ev-quotation-form
            [booking]="b"
            [replaces]="waiting()?.versionNo ?? null"
            (sent)="formOpen.set(false); updated.emit($event)"
            (cancelled)="formOpen.set(false)"
            (refresh)="refresh.emit()"
          />
        </div>
      }

      @if (runner.error(); as err) {
        <div class="mt-4"><ev-action-error [error]="err" [showServerMessage]="true" (refresh)="refresh.emit()" /></div>
      }

      @if (d.quotations.length === 0) {
        <p class="mt-4 text-sm text-ink-soft">
          {{ (vendor ? 'bookings.quotation.noneVendor' : 'bookings.quotation.noneCustomer') | translate: { vendor: b.vendor.businessName } }}
        </p>
      } @else {
        <ol class="mt-5 flex flex-col gap-4">
          @for (q of d.quotations; track q.id) {
            @let isWaiting = q.id === waiting()?.id;
            <li class="rounded-card border p-4 sm:p-5" [class]="isWaiting ? 'border-brand-300 bg-surface shadow-sm' : 'border-line bg-cream/40'">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p class="text-sm font-medium text-ink-mute">
                    {{ 'bookings.quotation.version' | translate: { version: q.versionNo } }}
                  </p>
                  <p class="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{{ q.amount | money }}</p>
                </div>
                <span class="badge" [class]="tone(q.status)">{{ 'bookings.quotationStatus.' + q.status | translate }}</span>
              </div>

              <dl class="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div>
                  <dt class="text-ink-mute">{{ 'bookings.quotation.advance' | translate }}</dt>
                  <dd class="font-medium tabular-nums text-ink">
                    {{ q.advanceAmount !== null && q.advanceAmount > 0 ? (q.advanceAmount | money) : ('bookings.quotation.noAdvance' | translate) }}
                  </dd>
                </div>
                <div>
                  <dt class="text-ink-mute">{{ 'bookings.quotation.validUntil' | translate }}</dt>
                  <dd class="font-medium text-ink">{{ q.validUntil | evDate: 'long' }}</dd>
                </div>
              </dl>

              @if (q.lineItems.length > 0) {
                <table class="mt-4 w-full text-sm">
                  <caption class="sr-only">{{ 'bookings.quotation.linesCaption' | translate: { version: q.versionNo } }}</caption>
                  <thead class="sr-only">
                    <tr>
                      <th scope="col">{{ 'bookings.quotation.lineItem' | translate }}</th>
                      <th scope="col">{{ 'bookings.quotation.lineAmount' | translate }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (line of q.lineItems; track $index) {
                      <tr class="border-t border-line">
                        <td class="py-2 pr-3 text-ink">{{ line.label }}</td>
                        <td class="py-2 text-right font-medium tabular-nums whitespace-nowrap text-ink">{{ line.amount | money }}</td>
                      </tr>
                    }
                  </tbody>
                  <tfoot>
                    <tr class="border-t-2 border-edge/20">
                      <th scope="row" class="py-2 pr-3 text-left font-medium text-ink">{{ 'bookings.quotation.total' | translate }}</th>
                      <td class="py-2 text-right font-medium tabular-nums whitespace-nowrap text-ink">{{ q.amount | money }}</td>
                    </tr>
                  </tfoot>
                </table>
              }

              @if (q.terms) {
                <div class="mt-4">
                  <p class="text-xs font-medium text-ink-mute">{{ 'bookings.quotation.terms' | translate }}</p>
                  <p class="mt-1 text-sm whitespace-pre-line text-ink-soft">{{ q.terms }}</p>
                </div>
              }
              <p class="mt-3 text-xs text-ink-mute">{{ 'bookings.quotation.sentOn' | translate: { when: (q.createdAt | evDateTime) } }}</p>

              @if (isWaiting && !vendor) {
                <div class="mt-4 border-t border-line pt-4">
                  @if (q.status === 'EXPIRED' || !canAccept()) {
                    <p class="mb-3 flex items-start gap-2 text-sm text-warning">
                      <svg lucideIcon="hourglass" [size]="16" class="mt-0.5 shrink-0"></svg>
                      {{ 'bookings.quotation.expiredNote' | translate }}
                    </p>
                  }
                  @if (declining()) {
                    <ev-reason-form
                      fieldId="ev-decline-reason"
                      labelKey="bookings.quotation.declineReason"
                      submitKey="bookings.quotation.declineSubmit"
                      [busy]="runner.busy() === 'decline'"
                      (submitted)="decline(q, $event)"
                      (cancelled)="declining.set(false)"
                    />
                  } @else if (confirmingAccept()) {
                    <div class="rounded-card bg-success-soft/60 p-4" role="group" [attr.aria-label]="'bookings.quotation.acceptConfirmTitle' | translate">
                      <p class="text-sm font-medium text-ink">{{ 'bookings.quotation.acceptConfirm' | translate: { amount: (q.amount | money) } }}</p>
                      <p class="mt-1 text-xs text-ink-soft">{{ 'bookings.quotation.acceptConfirmBody' | translate }}</p>
                      <div class="mt-3 flex flex-wrap gap-2">
                        <button type="button" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null" (click)="accept(q)">
                          @if (runner.busy() === 'accept') {
                            <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                          } @else {
                            <svg lucideIcon="check" [size]="16"></svg>
                          }
                          {{ 'bookings.quotation.acceptYes' | translate }}
                        </button>
                        <button type="button" class="btn btn-ghost btn-sm" [disabled]="runner.busy() !== null" (click)="confirmingAccept.set(false)">
                          {{ 'bookings.detail.keep' | translate }}
                        </button>
                      </div>
                    </div>
                  } @else {
                    <div class="flex flex-wrap gap-2">
                      @if (canAccept() && q.status === 'SENT') {
                        <button type="button" class="btn btn-primary btn-sm" (click)="runner.clear(); confirmingAccept.set(true)">
                          <svg lucideIcon="check" [size]="16"></svg>
                          {{ 'bookings.quotation.accept' | translate: { amount: (q.amount | money) } }}
                        </button>
                      }
                      @if (canDecline()) {
                        <button type="button" class="btn btn-secondary btn-sm" (click)="runner.clear(); declining.set(true)">
                          <svg lucideIcon="x" [size]="16"></svg>
                          {{ 'bookings.quotation.decline' | translate }}
                        </button>
                      }
                    </div>
                  }
                </div>
              }
            </li>
          }
        </ol>
      }
    </section>
  `,
})
export class BookingQuotations {
  private readonly api = inject(BookingApi);
  private readonly notices = inject(NoticeService);

  readonly detail = input.required<BookingDetail>();
  readonly viewer = input.required<Party>();
  readonly updated = output<BookingDetail>();
  readonly refresh = output<void>();

  protected readonly runner = new ActionRunner();
  protected readonly waiting = computed(() => waitingQuotation(this.detail()));
  protected readonly canSend = computed(() => this.detail().booking.actions.includes('SEND_QUOTATION'));
  protected readonly canAccept = computed(() => this.detail().booking.actions.includes('ACCEPT_QUOTATION'));
  protected readonly canDecline = computed(() => this.detail().booking.actions.includes('DECLINE_QUOTATION'));

  /** Opens by itself for a request with no price to accept, which needs a quotation. */
  protected readonly formOpen = linkedSignal(() => {
    const b = this.detail().booking;
    return this.canSend() && b.status === 'REQUESTED' && b.estimatedAmount === null;
  });
  protected readonly confirmingAccept = linkedSignal({ source: this.detail, computation: () => false });
  protected readonly declining = linkedSignal({ source: this.detail, computation: () => false });

  protected tone(status: QuotationStatus): string {
    return QUOTATION_TONES[status] ?? 'bg-cream text-ink';
  }

  protected accept(q: Quotation): void {
    this.runner.run('accept', this.api.acceptQuotation(q.id), (detail) => {
      this.notices.show({ tone: 'success', key: 'bookings.quotation.acceptedNotice', params: { amount: formatMoney(q.amount) } });
      this.updated.emit(detail);
    });
  }

  protected decline(q: Quotation, reason: string): void {
    this.runner.run('decline', this.api.declineQuotation(q.id, reason), (detail) => {
      this.notices.show({ tone: 'info', key: 'bookings.quotation.declinedNotice' });
      this.updated.emit(detail);
    });
  }
}
