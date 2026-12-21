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
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, isEndpointPending } from '../../../core/api/api-error';
import { StudioApi } from '../../../core/api/studio-api';
import { REVIEW_LIMITS, Review } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, notBlank } from '../../../shared/forms/validators';
import { FormAlert } from '../../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from '../../bookings/booking-action';

/**
 * The vendor's public reply to one review: a "Reply" (or "Edit reply") button that opens a short
 * form. Saving replaces any earlier reply.
 */
@Component({
  selector: 'ev-review-reply',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, FormAlert, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let r = review();
    @if (!open()) {
      <button
        type="button"
        class="btn btn-sm"
        [class]="r.reply ? 'btn-ghost' : 'btn-secondary'"
        [attr.aria-label]="(r.reply ? 'reviews.reply.editFor' : 'reviews.reply.writeFor') | translate: { name: r.customerName }"
        (click)="start()"
      >
        <svg [lucideIcon]="r.reply ? 'pencil' : 'reply'" [size]="16"></svg>
        {{ (r.reply ? 'reviews.reply.edit' : 'reviews.reply.write') | translate }}
      </button>
    } @else {
      <form
        [formGroup]="form"
        (ngSubmit)="save()"
        novalidate
        class="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50/50 p-4"
      >
        @if (runner.error(); as err) {
          <div tabindex="-1" class="reply-alert outline-none">
            @if (isPending(err)) {
              <ev-form-alert tone="info">{{ 'pending.body' | translate }}</ev-form-alert>
            } @else {
              <ev-action-error [error]="err" [showServerMessage]="true" />
            }
          </div>
        }
        @let msg = message();
        <div>
          <label [for]="fieldId()" class="field-label">
            {{ 'reviews.reply.label' | translate: { name: r.customerName } }}
          </label>
          <textarea
            [id]="fieldId()"
            class="input min-h-24"
            rows="4"
            formControlName="body"
            [attr.maxlength]="max"
            [placeholder]="'reviews.reply.placeholder' | translate"
            [attr.aria-invalid]="!!msg"
            [attr.aria-describedby]="fieldId() + (msg ? '-error ' : '-hint ') + fieldId() + '-count'"
          ></textarea>
          <div class="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            @if (msg) {
              <p [id]="fieldId() + '-error'" class="field-error mt-0">{{ msg.key | translate: msg.params }}</p>
            } @else {
              <p [id]="fieldId() + '-hint'" class="field-hint mt-0">{{ 'reviews.reply.hint' | translate }}</p>
            }
            <p [id]="fieldId() + '-count'" class="ml-auto text-xs font-semibold text-ink-mute tabular-nums">
              {{ 'reviews.form.count' | translate: { count: length(), max: max } }}
            </p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="submit" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null">
            @if (runner.busy()) {
              <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
              {{ 'reviews.reply.saving' | translate }}
            } @else {
              <svg lucideIcon="send" [size]="16"></svg>
              {{ (r.reply ? 'reviews.reply.update' : 'reviews.reply.post') | translate }}
            }
          </button>
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="runner.busy() !== null" (click)="close()">
            {{ 'common.cancel' | translate }}
          </button>
        </div>
      </form>
    }
  `,
})
export class ReviewReply {
  private readonly api = inject(StudioApi);
  private readonly notices = inject(NoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly review = input.required<Review>();
  /** The review with the reply the server saved. */
  readonly saved = output<Review>();

  protected readonly max = REVIEW_LIMITS.reply;
  protected readonly runner = new ActionRunner();
  protected readonly open = signal(false);
  protected readonly tried = signal(false);
  protected readonly fieldId = computed(() => `ev-reply-${this.review().id}`);

  protected readonly form = inject(NonNullableFormBuilder).group({
    body: ['', [Validators.required, notBlank, Validators.maxLength(REVIEW_LIMITS.reply)]],
  });
  private readonly value = toSignal(this.form.controls.body.valueChanges, { initialValue: '' });
  protected readonly length = computed(() => this.value().length);

  protected isPending(error: ApiError): boolean {
    return isEndpointPending(error);
  }

  protected message(): FieldMessage | null {
    const c = this.form.controls.body;
    if (!(c.invalid && (c.touched || this.tried()))) {
      return null;
    }
    return describeErrors(c.errors, 'reviews.reply.required');
  }

  protected start(): void {
    this.runner.clear();
    this.tried.set(false);
    this.form.reset({ body: this.review().reply?.body ?? '' });
    this.open.set(true);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLTextAreaElement>('textarea')?.focus(), {
      injector: this.injector,
    });
  }

  protected close(): void {
    this.open.set(false);
    this.runner.clear();
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLButtonElement>('button')?.focus(), {
      injector: this.injector,
    });
  }

  protected save(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLTextAreaElement>('textarea')?.focus();
      return;
    }
    const hadReply = !!this.review().reply;
    this.runner.run(
      'reply',
      this.api.reply(this.review().id, this.form.controls.body.value.trim()),
      (review) => {
        this.notices.show({
          tone: 'success',
          key: hadReply ? 'reviews.reply.updatedNotice' : 'reviews.reply.postedNotice',
          params: { name: review.customerName },
        });
        this.open.set(false);
        this.saved.emit(review);
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLButtonElement>('button')?.focus(), {
          injector: this.injector,
        });
      },
      (error) => {
        if (applyServerErrors(this.form, error.fields)) {
          afterNextRender(() => this.host.nativeElement.querySelector<HTMLTextAreaElement>('textarea')?.focus(), {
            injector: this.injector,
          });
          return;
        }
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.reply-alert')?.focus(), {
          injector: this.injector,
        });
      },
    );
  }
}
