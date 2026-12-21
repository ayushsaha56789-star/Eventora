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
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { VendorCategory } from '../../../core/api/api.models';
import { isEndpointPending } from '../../../core/api/api-error';
import { OfferingApi } from '../../../core/api/studio-api';
import { MyService, SERVICE_LIMITS, ServiceRequest } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, notBlank } from '../../../shared/forms/validators';
import { FormAlert } from '../../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from '../../bookings/booking-action';
import { trimmedMinLength } from './services-helpers';

export const SERVICE_TITLE_MIN = 2;

/**
 * Adds a service, or edits one: its title, which of the vendor's own categories it belongs to, a
 * description and whether customers can book it. Saves through the API and hands back the
 * service as the server stored it; nothing is shown as saved before that.
 */
@Component({
  selector: 'ev-service-form',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, FormAlert, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form
      [formGroup]="form"
      (ngSubmit)="submit()"
      (keydown.escape)="cancel()"
      novalidate
      class="flex flex-col gap-5 rounded-4xl border-2 border-brand-300 bg-surface p-5 shadow-pop-sm motion-safe:animate-pop-in sm:p-6"
      [attr.aria-labelledby]="idPrefix() + '-heading'"
    >
      <div class="flex items-start gap-3">
        <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-135 from-brand-600 to-accent-600 text-white shadow-glow" aria-hidden="true">
          <svg [lucideIcon]="service() ? 'pencil' : 'sparkles'" [size]="20"></svg>
        </span>
        <div class="min-w-0">
          <p role="heading" [attr.aria-level]="headingLevel()" [id]="idPrefix() + '-heading'" class="font-display text-xl font-semibold text-ink">
            {{ (service() ? 'studioServices.serviceForm.editTitle' : 'studioServices.serviceForm.newTitle') | translate }}
          </p>
          <p class="mt-0.5 text-sm text-ink-soft">{{ 'studioServices.serviceForm.lead' | translate }}</p>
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

      @let titleMsg = message(form.controls.title, 'studioServices.serviceForm.titleRequired');
      <div>
        <label [for]="idPrefix() + '-title'" class="field-label">{{ 'studioServices.serviceForm.title' | translate }}</label>
        <input
          [id]="idPrefix() + '-title'"
          class="input"
          formControlName="title"
          autocomplete="off"
          [attr.maxlength]="limits.title"
          [placeholder]="'studioServices.serviceForm.titlePlaceholder' | translate"
          [attr.aria-invalid]="!!titleMsg"
          [attr.aria-describedby]="idPrefix() + (titleMsg ? '-title-error' : '-title-hint')"
        />
        @if (titleMsg) {
          <p [id]="idPrefix() + '-title-error'" class="field-error">{{ titleMsg.key | translate: titleMsg.params }}</p>
        } @else {
          <p [id]="idPrefix() + '-title-hint'" class="field-hint">{{ 'studioServices.serviceForm.titleHint' | translate }}</p>
        }
      </div>

      @let categoryMsg = message(form.controls.categoryCode, 'studioServices.serviceForm.categoryRequired');
      <div>
        <label [for]="idPrefix() + '-category'" class="field-label">{{ 'studioServices.serviceForm.category' | translate }}</label>
        <select
          [id]="idPrefix() + '-category'"
          class="input"
          formControlName="categoryCode"
          [attr.aria-invalid]="!!categoryMsg"
          [attr.aria-describedby]="idPrefix() + (categoryMsg ? '-category-error' : '-category-hint')"
        >
          @if (staleCategory(); as gone) {
            <option [value]="gone.code">{{ 'cat.vendor.' + gone.code | translate: { fallback: gone.name } }}</option>
          }
          @for (c of categories(); track c.code) {
            <option [value]="c.code">{{ 'cat.vendor.' + c.code | translate: { fallback: c.name } }}</option>
          }
        </select>
        @if (categoryMsg) {
          <p [id]="idPrefix() + '-category-error'" class="field-error">{{ categoryMsg.key | translate: categoryMsg.params }}</p>
        } @else {
          <p [id]="idPrefix() + '-category-hint'" class="field-hint">{{ 'studioServices.serviceForm.categoryHint' | translate }}</p>
        }
      </div>

      @let descriptionMsg = message(form.controls.description, '');
      <div>
        <label [for]="idPrefix() + '-description'" class="field-label">
          {{ 'studioServices.serviceForm.description' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </label>
        <textarea
          [id]="idPrefix() + '-description'"
          class="input min-h-28"
          rows="4"
          formControlName="description"
          [attr.maxlength]="limits.description"
          [placeholder]="'studioServices.serviceForm.descriptionPlaceholder' | translate"
          [attr.aria-invalid]="!!descriptionMsg"
          [attr.aria-describedby]="idPrefix() + (descriptionMsg ? '-description-error' : '-description-count')"
        ></textarea>
        @if (descriptionMsg) {
          <p [id]="idPrefix() + '-description-error'" class="field-error">{{ descriptionMsg.key | translate: descriptionMsg.params }}</p>
        } @else {
          <p [id]="idPrefix() + '-description-count'" class="field-hint text-right tabular-nums">
            {{ 'studioServices.form.count' | translate: { count: descriptionLength(), max: limits.description } }}
          </p>
        }
      </div>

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
            [class]="active() ? 'border-success-strong bg-success-strong' : 'border-edge/40 bg-line'"
            aria-hidden="true"
          >
            <span
              class="size-4.5 rounded-full bg-surface shadow-card transition-transform duration-200 motion-reduce:transition-none"
              [class]="active() ? 'translate-x-5' : 'translate-x-0.5'"
            ></span>
          </span>
          <span class="min-w-0">
            <span class="block text-sm font-bold text-ink">{{ 'studioServices.serviceForm.active' | translate }}</span>
            <span [id]="idPrefix() + '-active-hint'" class="mt-0.5 block text-sm text-ink-soft">
              {{ (active() ? 'studioServices.serviceForm.activeOn' : 'studioServices.serviceForm.activeOff') | translate }}
            </span>
          </span>
        </label>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="runner.busy() !== null || (!!service() && !form.dirty)">
          @if (runner.busy()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
            {{ 'studioServices.form.saving' | translate }}
          } @else {
            <svg [lucideIcon]="service() ? 'save' : 'plus'" [size]="18"></svg>
            {{ (service() ? 'studioServices.form.saveChanges' : 'studioServices.serviceForm.create') | translate }}
          }
        </button>
        <button type="button" class="btn btn-ghost" [disabled]="runner.busy() !== null" (click)="cancel()">
          {{ 'common.cancel' | translate }}
        </button>
      </div>
    </form>
  `,
})
export class ServiceForm implements OnInit {
  private readonly api = inject(OfferingApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly notices = inject(NoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The service to edit, or null to add a new one. */
  readonly service = input<MyService | null>(null);
  /** The vendor's own categories (main one first). */
  readonly categories = input.required<readonly VendorCategory[]>();
  readonly idPrefix = input('ev-service-form');
  readonly headingLevel = input(2);
  readonly saved = output<MyService>();
  readonly cancelled = output<void>();
  readonly refresh = output<void>();

  protected readonly limits = SERVICE_LIMITS;
  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  protected readonly pendingSave = computed(() => isEndpointPending(this.runner.error()));

  protected readonly form = this.fb.group({
    title: [
      '',
      [Validators.required, notBlank, trimmedMinLength(SERVICE_TITLE_MIN), Validators.maxLength(SERVICE_LIMITS.title)],
    ],
    categoryCode: ['', [Validators.required, (c: AbstractControl<string>) => this.ownCategory(c)]],
    description: ['', [Validators.maxLength(SERVICE_LIMITS.description)]],
    active: [true],
  });

  protected readonly active = toSignal(this.form.controls.active.valueChanges, { initialValue: true });
  protected readonly descriptionLength = toSignal(
    this.form.controls.description.valueChanges.pipe(map((v) => v.length)),
    { initialValue: 0 },
  );

  /** The service's category when it is no longer one of the vendor's own (it must be changed to save). */
  protected readonly staleCategory = computed<VendorCategory | null>(() => {
    const s = this.service();
    return s && !this.categories().some((c) => c.code === s.category.code) ? s.category : null;
  });

  constructor() {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus(), {
      injector: this.injector,
    });
  }

  ngOnInit(): void {
    const s = this.service();
    this.form.reset({
      title: s?.title ?? '',
      categoryCode: s?.category.code ?? this.categories()[0]?.code ?? '',
      description: s?.description ?? '',
      active: s?.active ?? true,
    });
    if (this.staleCategory()) {
      // Say straight away why this one can't be saved as it is.
      this.form.controls.categoryCode.markAsTouched();
    }
  }

  protected message(control: AbstractControl, requiredKey: string): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    return describeErrors(control.errors, requiredKey, {
      minlength: { key: 'studioServices.form.minLength', params: { min: SERVICE_TITLE_MIN } },
      notOwn: { key: 'studioServices.serviceForm.categoryGone' },
    });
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
    const existing = this.service();
    const request = this.toRequest();
    this.runner.run(
      'save',
      existing ? this.api.updateService(existing.id, request) : this.api.createService(request),
      (saved) => {
        this.notices.show({
          tone: 'success',
          key: existing ? 'studioServices.notice.serviceUpdated' : 'studioServices.notice.serviceAdded',
          params: { title: saved.title },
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

  private toRequest(): ServiceRequest {
    const v = this.form.getRawValue();
    return {
      title: v.title.trim(),
      description: v.description.trim() || null,
      categoryCode: v.categoryCode,
      active: v.active,
    };
  }

  private ownCategory(control: AbstractControl<string>): ValidationErrors | null {
    const code = control.value;
    return !code || this.categories().some((c) => c.code === code) ? null : { notOwn: true };
  }
}
