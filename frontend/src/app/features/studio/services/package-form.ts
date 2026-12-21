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
import { AbstractControl, FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { PriceUnit } from '../../../core/api/api.models';
import { isEndpointPending } from '../../../core/api/api-error';
import { OfferingApi } from '../../../core/api/studio-api';
import { MyPackage, PACKAGE_LIMITS, PRICE_UNITS, PackageRequest } from '../../../core/api/studio.models';
import { formatInr } from '../../../core/format/price';
import { NoticeService } from '../../../core/notice/notice.service';
import {
  FieldMessage,
  applyServerErrors,
  describeErrors,
  notBlank,
  twoDecimals,
  wholeNumber,
} from '../../../shared/forms/validators';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { FormAlert } from '../../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from '../../bookings/booking-action';
import { guestsInOrder, halfHourSteps, trimmedMinLength } from './services-helpers';

export const PACKAGE_NAME_MIN = 2;
const GUESTS_MAX_LABEL = new Intl.NumberFormat('en-IN').format(PACKAGE_LIMITS.guestsMax);

/**
 * Adds a package to a service, or edits one: name, description, the price and what it is per,
 * guests, duration, what's included (a list of up to 20), extra charges, a cancellation policy
 * and whether customers can book it. Saves through the API; nothing is shown as saved before the
 * server says so.
 */
@Component({
  selector: 'ev-package-form',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, PricePipe, FormAlert, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form
      [formGroup]="form"
      (ngSubmit)="submit()"
      (keydown.escape)="cancel()"
      novalidate
      class="flex flex-col gap-6 rounded-4xl border-2 border-brand-300 bg-surface p-5 shadow-pop-sm motion-safe:animate-pop-in sm:p-6"
      [attr.aria-labelledby]="idPrefix() + '-heading'"
    >
      <div class="flex items-start gap-3">
        <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-135 from-brand-600 to-accent-600 text-white shadow-glow" aria-hidden="true">
          <svg [lucideIcon]="pkg() ? 'pencil' : 'package'" [size]="20"></svg>
        </span>
        <div class="min-w-0">
          <p role="heading" [attr.aria-level]="headingLevel()" [id]="idPrefix() + '-heading'" class="font-display text-xl font-semibold text-ink">
            {{ (pkg() ? 'studioServices.packageForm.editTitle' : 'studioServices.packageForm.newTitle') | translate }}
          </p>
          @if (serviceTitle()) {
            <p class="mt-0.5 text-sm text-ink-soft">{{ 'studioServices.packageForm.inService' | translate: { title: serviceTitle() } }}</p>
          }
        </div>
      </div>

      @if (runner.error(); as err) {
        <div tabindex="-1" class="outline-none" data-form-alert>
          @if (pendingSave()) {
            <ev-form-alert tone="info">
              <span class="block font-bold">{{ 'studioServices.form.notSaved' | translate }}</span>
              {{ 'pending.body' | translate }}
            </ev-form-alert>
          } @else {
            <ev-action-error [error]="err" (refresh)="refresh.emit()" />
          }
        </div>
      }

      <!-- What it is -->
      <fieldset class="flex flex-col gap-4">
        <legend class="sr-only">{{ 'studioServices.packageForm.basics' | translate }}</legend>
        @let nameMsg = message(form.controls.name, 'studioServices.packageForm.nameRequired');
        <div>
          <label [for]="idPrefix() + '-name'" class="field-label">{{ 'studioServices.packageForm.name' | translate }}</label>
          <input
            [id]="idPrefix() + '-name'"
            class="input"
            formControlName="name"
            autocomplete="off"
            [attr.maxlength]="limits.name"
            [placeholder]="'studioServices.packageForm.namePlaceholder' | translate"
            [attr.aria-invalid]="!!nameMsg"
            [attr.aria-describedby]="nameMsg ? idPrefix() + '-name-error' : null"
          />
          @if (nameMsg) {
            <p [id]="idPrefix() + '-name-error'" class="field-error">{{ nameMsg.key | translate: nameMsg.params }}</p>
          }
        </div>

        @let descriptionMsg = message(form.controls.description, '');
        <div>
          <label [for]="idPrefix() + '-description'" class="field-label">
            {{ 'studioServices.packageForm.description' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <textarea
            [id]="idPrefix() + '-description'"
            class="input min-h-24"
            rows="3"
            formControlName="description"
            [attr.maxlength]="limits.description"
            [placeholder]="'studioServices.packageForm.descriptionPlaceholder' | translate"
            [attr.aria-invalid]="!!descriptionMsg"
            [attr.aria-describedby]="idPrefix() + (descriptionMsg ? '-description-error' : '-description-count')"
          ></textarea>
          @if (descriptionMsg) {
            <p [id]="idPrefix() + '-description-error'" class="field-error">{{ descriptionMsg.key | translate: descriptionMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-description-count'" class="field-hint text-right tabular-nums">
              {{ 'studioServices.form.count' | translate: { count: values().description.length, max: limits.description } }}
            </p>
          }
        </div>
      </fieldset>

      <!-- Price -->
      <fieldset class="flex flex-col gap-3 rounded-3xl bg-cream/70 p-4">
        <legend class="float-left mb-1 flex items-center gap-2 text-sm font-bold text-ink">
          <svg lucideIcon="indian-rupee" [size]="16" class="text-brand-600" aria-hidden="true"></svg>
          {{ 'studioServices.packageForm.priceGroup' | translate }}
        </legend>
        <div class="clear-left grid gap-4 sm:grid-cols-2">
          @let priceMsg = message(form.controls.price, 'studioServices.packageForm.priceRequired');
          <div>
            <label [for]="idPrefix() + '-price'" class="field-label">{{ 'studioServices.packageForm.price' | translate }}</label>
            <div class="relative">
              <span class="pointer-events-none absolute inset-y-0 left-4 flex items-center font-semibold text-ink-mute" aria-hidden="true">₹</span>
              <input
                [id]="idPrefix() + '-price'"
                class="input pl-9"
                type="number"
                inputmode="decimal"
                [attr.min]="limits.priceMin"
                [attr.max]="limits.priceMax"
                step="0.01"
                formControlName="price"
                [attr.aria-invalid]="!!priceMsg"
                [attr.aria-describedby]="priceMsg ? idPrefix() + '-price-error' : null"
              />
            </div>
            @if (priceMsg) {
              <p [id]="idPrefix() + '-price-error'" class="field-error">{{ priceMsg.key | translate: priceMsg.params }}</p>
            }
          </div>
          <div>
            <label [for]="idPrefix() + '-unit'" class="field-label">{{ 'studioServices.packageForm.unit' | translate }}</label>
            <select [id]="idPrefix() + '-unit'" class="input" formControlName="priceUnit" [attr.aria-describedby]="idPrefix() + '-unit-hint'">
              @for (u of units; track u) {
                <option [value]="u">{{ 'studioServices.unit.' + u | translate }}</option>
              }
            </select>
            <p [id]="idPrefix() + '-unit-hint'" class="field-hint">{{ 'studioServices.unitHint.' + values().priceUnit | translate }}</p>
          </div>
        </div>
        @if (preview(); as p) {
          <p class="flex flex-wrap items-center gap-2 text-sm text-ink-soft" aria-live="polite">
            <svg lucideIcon="eye" [size]="16" class="text-brand-600" aria-hidden="true"></svg>
            {{ 'studioServices.packageForm.preview' | translate }}
            <span class="badge bg-surface font-display text-base text-brand-700 shadow-card">{{ p.price | price: p.unit }}</span>
          </p>
        }
      </fieldset>

      <!-- Guests and duration -->
      <fieldset class="flex flex-col gap-3">
        <legend class="float-left mb-1 flex items-center gap-2 text-sm font-bold text-ink">
          <svg lucideIcon="users-round" [size]="16" class="text-brand-600" aria-hidden="true"></svg>
          {{ 'studioServices.packageForm.sizeGroup' | translate }}
        </legend>
        <p class="clear-left field-hint -mt-1">{{ 'studioServices.packageForm.sizeHint' | translate }}</p>
        <div class="grid gap-4 sm:grid-cols-3">
          @let minMsg = message(form.controls.minGuests, '');
          <div>
            <label [for]="idPrefix() + '-min-guests'" class="field-label">
              {{ 'studioServices.packageForm.minGuests' | translate }}
              <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
            </label>
            <input
              [id]="idPrefix() + '-min-guests'"
              class="input"
              type="number"
              inputmode="numeric"
              min="1"
              [attr.max]="limits.guestsMax"
              step="1"
              formControlName="minGuests"
              [attr.aria-invalid]="!!minMsg"
              [attr.aria-describedby]="minMsg ? idPrefix() + '-min-guests-error' : null"
            />
            @if (minMsg) {
              <p [id]="idPrefix() + '-min-guests-error'" class="field-error">{{ minMsg.key | translate: minMsg.params }}</p>
            }
          </div>
          @let maxMsg = message(form.controls.maxGuests, '');
          <div>
            <label [for]="idPrefix() + '-max-guests'" class="field-label">
              {{ 'studioServices.packageForm.maxGuests' | translate }}
              <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
            </label>
            <input
              [id]="idPrefix() + '-max-guests'"
              class="input"
              type="number"
              inputmode="numeric"
              min="1"
              [attr.max]="limits.guestsMax"
              step="1"
              formControlName="maxGuests"
              [attr.aria-invalid]="!!maxMsg"
              [attr.aria-describedby]="maxMsg ? idPrefix() + '-max-guests-error' : null"
            />
            @if (maxMsg) {
              <p [id]="idPrefix() + '-max-guests-error'" class="field-error">{{ maxMsg.key | translate: maxMsg.params }}</p>
            }
          </div>
          @let durationMsg = message(form.controls.durationHours, '');
          <div>
            <label [for]="idPrefix() + '-duration'" class="field-label">
              {{ 'studioServices.packageForm.duration' | translate }}
              <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
            </label>
            <input
              [id]="idPrefix() + '-duration'"
              class="input"
              type="number"
              inputmode="decimal"
              [attr.min]="limits.durationMin"
              [attr.max]="limits.durationMax"
              step="0.5"
              formControlName="durationHours"
              [attr.aria-invalid]="!!durationMsg"
              [attr.aria-describedby]="idPrefix() + (durationMsg ? '-duration-error' : '-duration-hint')"
            />
            @if (durationMsg) {
              <p [id]="idPrefix() + '-duration-error'" class="field-error">{{ durationMsg.key | translate: durationMsg.params }}</p>
            } @else {
              <p [id]="idPrefix() + '-duration-hint'" class="field-hint">{{ 'studioServices.packageForm.durationHint' | translate }}</p>
            }
          </div>
        </div>
      </fieldset>

      <!-- What's included -->
      <fieldset class="flex flex-col gap-3" formArrayName="inclusions">
        <legend class="float-left mb-1 flex items-center gap-2 text-sm font-bold text-ink">
          <svg lucideIcon="list-checks" [size]="16" class="text-brand-600" aria-hidden="true"></svg>
          {{ 'package.inclusions' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </legend>
        <p class="clear-left field-hint -mt-1" [id]="idPrefix() + '-inclusions-hint'">
          {{ 'studioServices.packageForm.inclusionsHint' | translate: { max: limits.inclusions } }}
        </p>
        @if (inclusions.length > 0) {
          <ul class="flex flex-col gap-2">
            @for (item of inclusions.controls; track item; let i = $index) {
              @let itemMsg = message(item, '');
              <li class="flex items-start gap-2">
                <span class="mt-3 grid size-6 shrink-0 place-items-center rounded-full bg-success-soft text-success" aria-hidden="true">
                  <svg lucideIcon="check" [size]="14"></svg>
                </span>
                <div class="min-w-0 flex-1">
                  <label [for]="idPrefix() + '-inclusion-' + i" class="sr-only">
                    {{ 'studioServices.packageForm.inclusionN' | translate: { n: i + 1 } }}
                  </label>
                  <input
                    [id]="idPrefix() + '-inclusion-' + i"
                    class="input"
                    [formControlName]="i"
                    autocomplete="off"
                    [attr.maxlength]="limits.inclusionLength"
                    [placeholder]="'studioServices.packageForm.inclusionPlaceholder' | translate"
                    [attr.aria-invalid]="!!itemMsg"
                    [attr.aria-describedby]="itemMsg ? idPrefix() + '-inclusion-' + i + '-error' : idPrefix() + '-inclusions-hint'"
                    (keydown.enter)="addInclusionAfter(i, $event)"
                  />
                  @if (itemMsg) {
                    <p [id]="idPrefix() + '-inclusion-' + i + '-error'" class="field-error">{{ itemMsg.key | translate: itemMsg.params }}</p>
                  }
                </div>
                <button
                  type="button"
                  class="btn btn-ghost btn-icon shrink-0"
                  (click)="removeInclusion(i)"
                  [attr.aria-label]="'studioServices.packageForm.removeInclusion' | translate: { n: i + 1 }"
                >
                  <svg lucideIcon="x" [size]="18"></svg>
                </button>
              </li>
            }
          </ul>
        }
        @if (inclusions.length < limits.inclusions) {
          <button type="button" class="btn btn-secondary btn-sm self-start" [id]="idPrefix() + '-add-inclusion'" (click)="addInclusionAfter(inclusions.length - 1)">
            <svg lucideIcon="plus" [size]="16"></svg>
            {{ 'studioServices.packageForm.addInclusion' | translate }}
          </button>
        } @else {
          <p class="field-hint" role="status">{{ 'studioServices.packageForm.inclusionsFull' | translate: { max: limits.inclusions } }}</p>
        }
      </fieldset>

      <!-- Fine print -->
      <fieldset class="grid gap-4 sm:grid-cols-2">
        <legend class="sr-only">{{ 'studioServices.packageForm.finePrint' | translate }}</legend>
        @let extrasMsg = message(form.controls.extraCharges, '');
        <div>
          <label [for]="idPrefix() + '-extras'" class="field-label">
            {{ 'package.extraCharges' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <textarea
            [id]="idPrefix() + '-extras'"
            class="input min-h-24"
            rows="3"
            formControlName="extraCharges"
            [attr.maxlength]="limits.extraCharges"
            [placeholder]="'studioServices.packageForm.extrasPlaceholder' | translate"
            [attr.aria-invalid]="!!extrasMsg"
            [attr.aria-describedby]="idPrefix() + (extrasMsg ? '-extras-error' : '-extras-count')"
          ></textarea>
          @if (extrasMsg) {
            <p [id]="idPrefix() + '-extras-error'" class="field-error">{{ extrasMsg.key | translate: extrasMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-extras-count'" class="field-hint text-right tabular-nums">
              {{ 'studioServices.form.count' | translate: { count: values().extraCharges.length, max: limits.extraCharges } }}
            </p>
          }
        </div>
        @let policyMsg = message(form.controls.cancellationPolicy, '');
        <div>
          <label [for]="idPrefix() + '-policy'" class="field-label">
            {{ 'studioServices.packageForm.policy' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <textarea
            [id]="idPrefix() + '-policy'"
            class="input min-h-24"
            rows="3"
            formControlName="cancellationPolicy"
            [attr.maxlength]="limits.cancellationPolicy"
            [placeholder]="'studioServices.packageForm.policyPlaceholder' | translate"
            [attr.aria-invalid]="!!policyMsg"
            [attr.aria-describedby]="idPrefix() + (policyMsg ? '-policy-error' : '-policy-count')"
          ></textarea>
          @if (policyMsg) {
            <p [id]="idPrefix() + '-policy-error'" class="field-error">{{ policyMsg.key | translate: policyMsg.params }}</p>
          } @else {
            <p [id]="idPrefix() + '-policy-count'" class="field-hint text-right tabular-nums">
              {{ 'studioServices.form.count' | translate: { count: values().cancellationPolicy.length, max: limits.cancellationPolicy } }}
            </p>
          }
        </div>
      </fieldset>

      <div>
        <label
          [for]="idPrefix() + '-active'"
          class="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-cream/60 p-4 transition-colors hover:border-brand-300 motion-reduce:transition-none"
        >
          <input
            type="checkbox"
            role="switch"
            [id]="idPrefix() + '-active'"
            formControlName="active"
            class="peer sr-only"
            [attr.aria-describedby]="idPrefix() + '-active-hint'"
          />
          <span
            class="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500 motion-reduce:transition-none"
            [class]="values().active ? 'border-success-strong bg-success-strong' : 'border-edge/40 bg-line'"
            aria-hidden="true"
          >
            <span
              class="size-4.5 rounded-full bg-surface shadow-card transition-transform duration-200 motion-reduce:transition-none"
              [class]="values().active ? 'translate-x-5' : 'translate-x-0.5'"
            ></span>
          </span>
          <span class="min-w-0">
            <span class="block text-sm font-bold text-ink">{{ 'studioServices.packageForm.active' | translate }}</span>
            <span [id]="idPrefix() + '-active-hint'" class="mt-0.5 block text-sm text-ink-soft">
              {{ (values().active ? 'studioServices.packageForm.activeOn' : 'studioServices.packageForm.activeOff') | translate }}
            </span>
          </span>
        </label>
      </div>

      @if (pkg()) {
        <p class="flex items-start gap-2 rounded-2xl bg-lavender/60 px-4 py-3 text-sm text-ink-soft">
          <svg lucideIcon="history" [size]="16" class="mt-0.5 shrink-0 text-brand-700" aria-hidden="true"></svg>
          {{ 'studioServices.packageForm.snapshotNote' | translate }}
        </p>
      }

      <div class="flex flex-wrap items-center gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="runner.busy() !== null || (!!pkg() && !form.dirty)">
          @if (runner.busy()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
            {{ 'studioServices.form.saving' | translate }}
          } @else {
            <svg [lucideIcon]="pkg() ? 'save' : 'plus'" [size]="18"></svg>
            {{ (pkg() ? 'studioServices.form.saveChanges' : 'studioServices.packageForm.create') | translate }}
          }
        </button>
        <button type="button" class="btn btn-ghost" [disabled]="runner.busy() !== null" (click)="cancel()">
          {{ 'common.cancel' | translate }}
        </button>
      </div>
    </form>
  `,
})
export class PackageForm implements OnInit {
  private readonly api = inject(OfferingApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly notices = inject(NoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly serviceId = input.required<number>();
  /** Shown under the heading so the vendor knows where the package goes. */
  readonly serviceTitle = input('');
  /** The package to edit, or null to add a new one. */
  readonly pkg = input<MyPackage | null>(null);
  readonly idPrefix = input('ev-package-form');
  readonly headingLevel = input(3);
  readonly saved = output<MyPackage>();
  readonly cancelled = output<void>();
  readonly refresh = output<void>();

  protected readonly limits = PACKAGE_LIMITS;
  protected readonly units = PRICE_UNITS;
  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  protected readonly pendingSave = computed(() => isEndpointPending(this.runner.error()));

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, notBlank, trimmedMinLength(PACKAGE_NAME_MIN), Validators.maxLength(PACKAGE_LIMITS.name)]],
    description: ['', [Validators.maxLength(PACKAGE_LIMITS.description)]],
    price: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(PACKAGE_LIMITS.priceMin),
      Validators.max(PACKAGE_LIMITS.priceMax),
      twoDecimals,
    ]),
    priceUnit: this.fb.control<PriceUnit>('FIXED', [Validators.required]),
    minGuests: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(PACKAGE_LIMITS.guestsMax), wholeNumber]),
    maxGuests: this.fb.control<number | null>(null, [
      Validators.min(1),
      Validators.max(PACKAGE_LIMITS.guestsMax),
      wholeNumber,
      guestsInOrder,
    ]),
    durationHours: this.fb.control<number | null>(null, [
      Validators.min(PACKAGE_LIMITS.durationMin),
      Validators.max(PACKAGE_LIMITS.durationMax),
      halfHourSteps,
    ]),
    inclusions: this.fb.array<FormControl<string>>([]),
    extraCharges: ['', [Validators.maxLength(PACKAGE_LIMITS.extraCharges)]],
    cancellationPolicy: ['', [Validators.maxLength(PACKAGE_LIMITS.cancellationPolicy)]],
    active: [true],
  });
  protected readonly inclusions = this.form.controls.inclusions;

  /** The form's values as a signal, for the counters, the unit hint and the price preview. */
  protected readonly values = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  /** "Customers see ₹25,000 / guest": this package's own price, once it is a valid one. */
  protected readonly preview = computed(() => {
    const v = this.values();
    return v.price !== null && this.form.controls.price.valid ? { price: v.price, unit: v.priceUnit } : null;
  });

  constructor() {
    // A changed minimum can put the maximum out of order (or back in order).
    this.form.controls.minGuests.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.maxGuests.updateValueAndValidity({ emitEvent: false }));
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus(), {
      injector: this.injector,
    });
  }

  ngOnInit(): void {
    const p = this.pkg();
    for (const item of p?.inclusions ?? []) {
      this.inclusions.push(this.inclusion(item), { emitEvent: false });
    }
    this.form.reset({
      name: p?.name ?? '',
      description: p?.description ?? '',
      price: p?.price ?? null,
      priceUnit: p?.priceUnit ?? 'FIXED',
      minGuests: p?.minGuests ?? null,
      maxGuests: p?.maxGuests ?? null,
      durationHours: p?.durationHours ?? null,
      inclusions: p?.inclusions ?? [],
      extraCharges: p?.extraCharges ?? '',
      cancellationPolicy: p?.cancellationPolicy ?? '',
      active: p?.active ?? true,
    });
  }

  protected message(control: AbstractControl, requiredKey: string): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    const custom: Record<string, FieldMessage> = {
      minlength: { key: 'studioServices.form.minLength', params: { min: PACKAGE_NAME_MIN } },
      guestsOrder: { key: 'studioServices.packageForm.guestsOrder' },
      halfHour: { key: 'studioServices.packageForm.halfHour' },
    };
    // Limits read better as "₹10,00,00,000" and "1,00,000" than as raw numbers.
    if (control === this.form.controls.price) {
      custom['min'] = { key: 'validation.min', params: { min: formatInr(PACKAGE_LIMITS.priceMin) } };
      custom['max'] = { key: 'validation.max', params: { max: formatInr(PACKAGE_LIMITS.priceMax) } };
    } else if (control === this.form.controls.minGuests || control === this.form.controls.maxGuests) {
      custom['max'] = { key: 'validation.max', params: { max: GUESTS_MAX_LABEL } };
    }
    return describeErrors(control.errors, requiredKey, custom);
  }

  /** Adds an empty line after `index` (or first, for -1) and moves the cursor there. Enter in a line does the same. */
  protected addInclusionAfter(index: number, event?: Event): void {
    event?.preventDefault();
    if (this.inclusions.length >= PACKAGE_LIMITS.inclusions) {
      return;
    }
    const at = index + 1;
    this.inclusions.insert(at, this.inclusion(''));
    this.inclusions.markAsDirty();
    this.focusLater(`#${this.idPrefix()}-inclusion-${at}`);
  }

  protected removeInclusion(index: number): void {
    this.inclusions.removeAt(index);
    this.inclusions.markAsDirty();
    // Keep the cursor nearby: the line that took its place, the one before, or the add button.
    const next = Math.min(index, this.inclusions.length - 1);
    this.focusLater(next >= 0 ? `#${this.idPrefix()}-inclusion-${next}` : `#${this.idPrefix()}-add-inclusion`);
  }

  protected cancel(): void {
    if (this.runner.busy() === null) {
      this.cancelled.emit();
    }
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid')?.focus();
      return;
    }
    // Empty lines are dropped, so the server's field paths (inclusions[2]) match the lines on screen.
    for (let i = this.inclusions.length - 1; i >= 0; i--) {
      if (this.inclusions.at(i).value.trim().length === 0) {
        this.inclusions.removeAt(i);
      }
    }
    const existing = this.pkg();
    const request = this.toRequest();
    this.runner.run(
      'save',
      existing ? this.api.updatePackage(existing.id, request) : this.api.createPackage(request),
      (saved) => {
        this.notices.show({
          tone: 'success',
          key: existing ? 'studioServices.notice.packageUpdated' : 'studioServices.notice.packageAdded',
          params: { name: saved.name },
        });
        this.saved.emit(saved);
      },
      (error) => {
        if (!isEndpointPending(error)) {
          applyServerErrors(this.form, error.fields);
        }
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-form-alert]')?.focus(), {
          injector: this.injector,
        });
      },
    );
  }

  private toRequest(): PackageRequest {
    const v = this.form.getRawValue();
    return {
      serviceId: this.serviceId(),
      name: v.name.trim(),
      description: v.description.trim() || null,
      price: v.price ?? 0,
      priceUnit: v.priceUnit,
      minGuests: v.minGuests,
      maxGuests: v.maxGuests,
      durationHours: v.durationHours,
      inclusions: v.inclusions.map((item) => item.trim()).filter((item) => item.length > 0),
      extraCharges: v.extraCharges.trim() || null,
      cancellationPolicy: v.cancellationPolicy.trim() || null,
      active: v.active,
    };
  }

  private inclusion(value: string): FormControl<string> {
    return this.fb.control(value, [Validators.maxLength(PACKAGE_LIMITS.inclusionLength)]);
  }

  private focusLater(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
