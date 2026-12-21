import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { GuestApi } from '../../core/api/planning-api';
import { Guest, GuestRequest, PARTY_SIZE_MAX } from '../../core/api/planning.models';
import { FieldMessage, applyServerErrors, describeErrors, notBlank, wholeNumber } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';
import { displayPhone, normalisePhone } from './guest-helpers';

type Field = 'name' | 'phone' | 'email' | 'groupLabel' | 'partySize';

function phoneCheck(control: AbstractControl<string>): ValidationErrors | null {
  return normalisePhone(control.value) === null ? { phone: true } : null;
}

/** Adds one guest, or changes one (`guest` set). Emits the saved guest from the server. */
@Component({
  selector: 'ev-guest-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-4">
      @if (error(); as err) {
        <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
      }
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="sm:col-span-2">
          <label [for]="uid + '-name'" class="field-label">{{ 'planning.guests.fields.name' | translate }}</label>
          <input
            [id]="uid + '-name'"
            class="input"
            formControlName="name"
            maxlength="120"
            autocomplete="off"
            [attr.placeholder]="'planning.guests.fields.namePlaceholder' | translate"
            [attr.aria-invalid]="showError('name')"
            [attr.aria-describedby]="showError('name') ? uid + '-name-error' : null"
          />
          @if (showError('name') && message('name'); as msg) {
            <p [id]="uid + '-name-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-phone'" class="field-label">
            {{ 'planning.guests.fields.phone' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="uid + '-phone'"
            class="input"
            type="tel"
            inputmode="tel"
            formControlName="phone"
            maxlength="25"
            autocomplete="off"
            placeholder="98765 43210"
            [attr.aria-invalid]="showError('phone')"
            [attr.aria-describedby]="uid + '-phone-hint' + (showError('phone') ? ' ' + uid + '-phone-error' : '')"
          />
          @if (showError('phone') && message('phone'); as msg) {
            <p [id]="uid + '-phone-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
          <p [id]="uid + '-phone-hint'" class="field-hint">
            @if (phonePreview(); as p) {
              {{ 'planning.guests.fields.phoneSavedAs' | translate: { phone: p } }}
            } @else {
              {{ 'planning.guests.fields.phoneHint' | translate }}
            }
          </p>
        </div>
        <div>
          <label [for]="uid + '-email'" class="field-label">
            {{ 'planning.guests.fields.email' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="uid + '-email'"
            class="input"
            type="email"
            formControlName="email"
            maxlength="254"
            autocomplete="off"
            [attr.aria-invalid]="showError('email')"
            [attr.aria-describedby]="showError('email') ? uid + '-email-error' : null"
          />
          @if (showError('email') && message('email'); as msg) {
            <p [id]="uid + '-email-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-group'" class="field-label">
            {{ 'planning.guests.fields.group' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="uid + '-group'"
            class="input"
            formControlName="groupLabel"
            maxlength="60"
            [attr.list]="uid + '-groups'"
            [attr.placeholder]="'planning.guests.fields.groupPlaceholder' | translate"
            [attr.aria-invalid]="showError('groupLabel')"
            [attr.aria-describedby]="showError('groupLabel') ? uid + '-group-error' : null"
          />
          <datalist [id]="uid + '-groups'">
            @for (g of groups(); track g) {
              <option [value]="g"></option>
            }
          </datalist>
          @if (showError('groupLabel') && message('groupLabel'); as msg) {
            <p [id]="uid + '-group-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-size'" class="field-label">{{ 'planning.guests.fields.partySize' | translate }}</label>
          <input
            [id]="uid + '-size'"
            class="input"
            type="number"
            inputmode="numeric"
            min="1"
            [max]="partyMax"
            step="1"
            formControlName="partySize"
            [attr.aria-invalid]="showError('partySize')"
            [attr.aria-describedby]="uid + '-size-hint' + (showError('partySize') ? ' ' + uid + '-size-error' : '')"
          />
          @if (showError('partySize') && message('partySize'); as msg) {
            <p [id]="uid + '-size-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
          <p [id]="uid + '-size-hint'" class="field-hint">{{ 'planning.guests.fields.partySizeHint' | translate }}</p>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg [lucideIcon]="guest() ? 'save' : 'user-plus'" [size]="18"></svg>
          }
          {{ (guest() ? 'planning.guests.save' : 'planning.guests.add') | translate }}
        </button>
        <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">{{ 'planning.cancel' | translate }}</button>
      </div>
    </form>
  `,
})
export class GuestForm implements OnInit {
  private static nextId = 0;
  private readonly guestsApi = inject(GuestApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly eventId = input.required<number>();
  readonly guest = input<Guest | null>(null);
  /** Group names already used, offered as suggestions. */
  readonly groups = input<string[]>([]);
  readonly saved = output<Guest>();
  readonly cancelled = output<void>();

  protected readonly uid = `ev-guest-${GuestForm.nextId++}`;
  protected readonly partyMax = PARTY_SIZE_MAX;
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
    phone: ['', [Validators.maxLength(25), phoneCheck]],
    email: ['', [Validators.email, Validators.maxLength(254)]],
    groupLabel: ['', [Validators.maxLength(60)]],
    partySize: this.fb.control<number | null>(1, [
      Validators.required,
      Validators.min(1),
      Validators.max(PARTY_SIZE_MAX),
      wholeNumber,
    ]),
  });

  private readonly phoneValue = toSignal(this.form.controls.phone.valueChanges, { initialValue: '' });
  /** How the number will be stored, so a missing country code is obvious before saving. */
  protected readonly phonePreview = computed(() => {
    const digits = normalisePhone(this.phoneValue());
    return digits ? displayPhone(digits) : null;
  });

  ngOnInit(): void {
    const g = this.guest();
    if (g) {
      this.form.reset({
        name: g.name,
        phone: g.phone ? displayPhone(g.phone) : '',
        email: g.email ?? '',
        groupLabel: g.groupLabel ?? '',
        partySize: g.partySize,
      });
    }
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus());
  }

  protected showError(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected message(name: Field): FieldMessage | null {
    return describeErrors(this.form.controls[name].errors, `planning.guests.fields.${name}Required`, {
      phone: { key: 'planning.guests.fields.phoneInvalid' },
      email: { key: 'validation.email' },
    });
  }

  protected save(): void {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const request: GuestRequest = {
      name: v.name.trim(),
      phone: v.phone.trim() || null,
      email: v.email.trim() || null,
      groupLabel: v.groupLabel.trim() || null,
      partySize: v.partySize ?? 1,
    };
    const g = this.guest();
    const call = g
      ? this.guestsApi.update(this.eventId(), g.id, request)
      : this.guestsApi.add(this.eventId(), request);
    this.saving.set(true);
    this.error.set(null);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (saved) => {
        this.saved.emit(saved);
        if (!g) {
          // Ready for the next guest; the group is kept as people are often added family by family.
          this.form.reset({ name: '', phone: '', email: '', groupLabel: v.groupLabel, partySize: 1 });
          this.submitted.set(false);
          this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus();
        }
      },
      error: (err: unknown) => {
        const e = toApiError(err);
        // Field errors go next to their fields; anything else above the form.
        if (!applyServerErrors(this.form, e.fields)) {
          this.error.set(e);
        }
      },
    });
  }
}
