import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { GuestApi } from '../../core/api/planning-api';
import { DIETARY_CHOICES, Dietary, Guest, RSVP_RESPONSES, RsvpResponse } from '../../core/api/planning.models';
import { wholeNumber } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';

/**
 * The host records a guest's reply, for example after a phone call. "Not replied yet" clears it.
 * The server keeps the attendee count within the party size and fills it in when left empty.
 */
@Component({
  selector: 'ev-guest-reply-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-4">
      @if (error(); as err) {
        <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
      }
      <fieldset>
        <legend class="field-label">{{ 'planning.guests.reply.response' | translate }}</legend>
        <div class="flex flex-wrap gap-2">
          @for (r of responses; track r) {
            <label class="chip cursor-pointer has-[:checked]:bg-brand-600 has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600 has-[:focus-visible]:ring-offset-2">
              <input type="radio" class="sr-only" formControlName="response" [value]="r" />
              {{ 'planning.rsvpStatus.' + r | translate }}
            </label>
          }
        </div>
      </fieldset>

      @if (response() === 'ATTENDING') {
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label [for]="uid + '-count'" class="field-label">{{ 'planning.guests.reply.count' | translate }}</label>
            <input
              [id]="uid + '-count'"
              class="input"
              type="number"
              inputmode="numeric"
              min="1"
              [max]="guest().partySize"
              step="1"
              formControlName="attendeeCount"
              [attr.aria-describedby]="countError() ? uid + '-count-hint ' + uid + '-count-error' : uid + '-count-hint'"
              [attr.aria-invalid]="countError() || null"
            />
            <p [id]="uid + '-count-hint'" class="field-hint">
              {{ 'planning.guests.reply.countHint' | translate: { max: guest().partySize } }}
            </p>
            @if (countError()) {
              <p [id]="uid + '-count-error'" class="field-error">
                {{ 'planning.guests.reply.countRange' | translate: { max: guest().partySize } }}
              </p>
            }
          </div>
          <div>
            <label [for]="uid + '-diet'" class="field-label">{{ 'planning.dietary.label' | translate }}</label>
            <select [id]="uid + '-diet'" class="input" formControlName="dietary">
              <option value="">{{ 'planning.dietary.notSaid' | translate }}</option>
              @for (d of dietary; track d) {
                <option [value]="d">{{ 'planning.dietary.' + d | translate }}</option>
              }
            </select>
          </div>
        </div>
      }

      <div>
        <label [for]="uid + '-note'" class="field-label">
          {{ 'planning.guests.reply.note' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </label>
        <textarea [id]="uid + '-note'" class="input min-h-20" formControlName="note" maxlength="500"></textarea>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg lucideIcon="save" [size]="18"></svg>
          }
          {{ 'planning.guests.reply.save' | translate }}
        </button>
        <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">{{ 'planning.cancel' | translate }}</button>
      </div>
    </form>
  `,
})
export class GuestReplyForm implements OnInit {
  private static nextId = 0;
  private readonly guestsApi = inject(GuestApi);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly eventId = input.required<number>();
  readonly guest = input.required<Guest>();
  readonly saved = output<Guest>();
  readonly cancelled = output<void>();

  protected readonly uid = `ev-reply-${GuestReplyForm.nextId++}`;
  protected readonly responses = RSVP_RESPONSES;
  protected readonly dietary = DIETARY_CHOICES;
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly countError = signal(false);

  protected readonly form = this.fb.group({
    response: this.fb.control<RsvpResponse>('PENDING', Validators.required),
    attendeeCount: this.fb.control<number | null>(null, [Validators.min(1), wholeNumber]),
    dietary: this.fb.control<Dietary | ''>(''),
    note: ['', Validators.maxLength(500)],
  });

  protected readonly response = toSignal(this.form.controls.response.valueChanges, { initialValue: 'PENDING' });

  ngOnInit(): void {
    const g = this.guest();
    this.form.reset({
      response: g.response,
      attendeeCount: g.attendeeCount ?? g.partySize,
      dietary: g.dietary ?? '',
      note: g.rsvpNote ?? '',
    });
  }

  protected save(): void {
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const attending = v.response === 'ATTENDING';
    const count = v.attendeeCount;
    const max = this.guest().partySize;
    const badCount = attending && count !== null && (!Number.isInteger(count) || count < 1 || count > max);
    this.countError.set(badCount);
    if (badCount) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.guestsApi
      .recordReply(this.eventId(), this.guest().id, {
        response: v.response,
        attendeeCount: attending ? count : null,
        dietary: attending && v.dietary ? v.dietary : null,
        note: v.note.trim() || null,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (g) => this.saved.emit(g),
        error: (err: unknown) => this.error.set(toApiError(err)),
      });
  }
}
