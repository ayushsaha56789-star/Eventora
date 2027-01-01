import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BookingApi } from '../../core/api/eventora-api';
import { notBlank } from '../../shared/forms/validators';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { ErrorState } from '../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from './booking-action';

export const MESSAGE_MAX = 2000;

/**
 * The conversation between customer and vendor about one booking, oldest first. Opening it marks
 * the other side's messages as read. Neither side sees the other's phone or email, so this is
 * where they talk.
 */
@Component({
  selector: 'ev-booking-messages',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, EvDateTimePipe, ErrorState, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-card border border-line bg-surface p-6" aria-labelledby="ev-messages-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="ev-messages-title" class="flex items-center gap-2 text-lg font-medium text-ink">
          <svg lucideIcon="message-square" [size]="18" class="text-ink-mute"></svg>
          {{ 'bookings.messages.title' | translate }}
        </h2>
        <button type="button" class="btn btn-ghost btn-sm" [disabled]="messages.isLoading()" (click)="messages.reload()">
          <svg lucideIcon="refresh-cw" [size]="16" [class]="messages.isLoading() ? 'animate-spin' : ''"></svg>
          {{ 'common.refresh' | translate }}
        </button>
      </div>

      @if (loadError(); as err) {
        <div class="mt-4"><ev-error-state [error]="err" (retry)="messages.reload()" /></div>
      } @else if (messages.hasValue()) {
        @if (messages.value().length === 0) {
          <p class="mt-4 text-sm text-ink-soft">
            {{ 'bookings.messages.empty' | translate: { name: otherName() } }}
          </p>
        } @else {
          <ol #thread class="mt-4 flex max-h-[28rem] flex-col gap-3 overflow-y-auto pr-1" [attr.aria-label]="'bookings.messages.thread' | translate">
            @for (m of messages.value(); track m.id) {
              <li class="flex flex-col" [class]="m.mine ? 'items-end' : 'items-start'">
                <div
                  class="max-w-[85%] rounded-card px-4 py-2.5 text-sm break-words whitespace-pre-line"
                  [class]="m.mine ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-cream text-ink'"
                >
                  {{ m.body }}
                </div>
                <p class="mt-1 px-1 text-xs text-ink-mute">
                  <span class="font-medium">{{ m.mine ? ('bookings.messages.you' | translate) : m.senderName }}</span>
                  · {{ m.createdAt | evDateTime }}
                </p>
              </li>
            }
          </ol>
        }
      } @else {
        <div class="mt-4 flex flex-col gap-3" role="status" [attr.aria-label]="'bookings.messages.loading' | translate">
          <div class="skeleton h-12 w-2/3"></div>
          <div class="skeleton h-12 w-1/2 self-end"></div>
        </div>
      }

      @if (canSend()) {
        <form [formGroup]="form" (ngSubmit)="send()" novalidate class="mt-5 flex flex-col gap-2 border-t border-line pt-5">
          @if (runner.error(); as err) {
            <ev-action-error [error]="err" (refresh)="messages.reload()" />
          }
          <label for="ev-message-body" class="field-label">{{ 'bookings.messages.label' | translate }}</label>
          <textarea
            id="ev-message-body"
            class="input min-h-20"
            rows="3"
            formControlName="body"
            [attr.maxlength]="max"
            [attr.aria-invalid]="showError()"
            aria-describedby="ev-message-hint"
            (keydown.control.enter)="send()"
            (keydown.meta.enter)="send()"
          ></textarea>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <p id="ev-message-hint" class="text-xs" [class]="showError() ? 'font-medium text-danger' : 'text-ink-mute'">
              @if (showError()) {
                {{ 'validation.messageRequired' | translate }}
              } @else {
                {{ 'bookings.messages.hint' | translate: { count: length(), max: max } }}
              }
            </p>
            <button type="submit" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null">
              @if (runner.busy()) {
                <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
              } @else {
                <svg lucideIcon="send" [size]="16"></svg>
              }
              {{ 'bookings.messages.send' | translate }}
            </button>
          </div>
        </form>
      }
    </section>
  `,
})
export class BookingMessages {
  private readonly api = inject(BookingApi);

  readonly bookingId = input.required<number>();
  /** The other side's name, for the empty thread. */
  readonly otherName = input.required<string>();
  readonly canSend = input(true);

  protected readonly max = MESSAGE_MAX;
  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    body: ['', [Validators.required, notBlank, Validators.maxLength(MESSAGE_MAX)]],
  });
  private readonly bodyValue = signal('');
  protected readonly length = computed(() => this.bodyValue().length);

  protected readonly messages = rxResource({
    params: () => ({ id: this.bookingId() }),
    stream: ({ params }) => this.api.messages(params.id),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.messages.error();
    return err ? toApiError(err) : null;
  });

  private readonly thread = viewChild<ElementRef<HTMLElement>>('thread');

  constructor() {
    this.form.controls.body.valueChanges.subscribe((v) => this.bodyValue.set(v));
    // Keep the newest message in view.
    afterRenderEffect(() => {
      const list = this.messages.hasValue() ? this.messages.value() : [];
      const el = this.thread()?.nativeElement;
      if (el && list.length > 0) {
        el.scrollTop = el.scrollHeight;
      }
    });
  }

  protected showError(): boolean {
    return this.tried() && this.form.invalid;
  }

  protected send(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      return;
    }
    const body = this.form.controls.body.value.trim();
    this.runner.run('send', this.api.sendMessage(this.bookingId(), body), (message) => {
      this.messages.update((list) => [...(list ?? []), message]);
      this.form.reset();
      this.tried.set(false);
    });
  }
}
