import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { VendorCategory } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BudgetApi } from '../../core/api/planning-api';
import { BUDGET_AMOUNT_MAX, BUDGET_MAX_CATEGORIES, Budget, BudgetPlanRequest } from '../../core/api/planning.models';
import { sumAmounts } from '../../core/format/money';
import { FieldMessage, applyServerErrors, describeErrors, notBlank, twoDecimals } from '../../shared/forms/validators';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { FormAlert } from '../../shared/ui/status-blocks';
import { budgetNameKey, suggestedRows } from './budget-helpers';

type CategoryForm = FormGroup<{
  id: FormControl<number | null>;
  name: FormControl<string>;
  serviceCode: FormControl<string>;
  allocated: FormControl<number | null>;
}>;

/**
 * The budget plan: the total and how it is shared out between categories. A category linked to a
 * service type (for example caterers) counts that service's bookings. Saving replaces the plan;
 * expenses in a removed category stay, uncategorised.
 */
@Component({
  selector: 'ev-budget-plan-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, FormAlert, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-5">
      @if (error(); as err) {
        <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
      }

      <div class="max-w-xs">
        <label for="plan-total" class="field-label">{{ 'planning.budget.plan.total' | translate }}</label>
        <input
          id="plan-total"
          class="input"
          type="number"
          inputmode="decimal"
          min="0"
          step="1"
          formControlName="totalBudget"
          [attr.aria-describedby]="totalError() ? 'plan-total-hint plan-total-error' : 'plan-total-hint'"
          [attr.aria-invalid]="totalError() !== null"
        />
        <p id="plan-total-hint" class="field-hint">{{ 'planning.budget.plan.totalHint' | translate }}</p>
        @if (totalError(); as msg) {
          <p id="plan-total-error" class="field-error">{{ msg.key | translate: msg.params }}</p>
        }
      </div>

      <div class="flex flex-col gap-3 rounded-card border border-line bg-brand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-ink-soft">
          <span class="font-medium text-ink">{{ 'planning.budget.plan.suggestTitle' | translate }}</span>
          {{ 'planning.budget.plan.suggestBody' | translate }}
        </p>
        <button type="button" class="btn btn-secondary btn-sm shrink-0" (click)="useSuggestion()" [disabled]="suggesting()">
          @if (suggesting()) {
            <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
          } @else {
            <svg lucideIcon="wand-sparkles" [size]="16"></svg>
          }
          {{ 'planning.budget.plan.suggest' | translate }}
        </button>
      </div>
      @if (suggestionNote(); as note) {
        <ev-form-alert tone="info">{{ note | translate }}</ev-form-alert>
      }

      <fieldset>
        <legend class="field-label">{{ 'planning.budget.plan.categories' | translate }}</legend>
        @if (rows.length === 0) {
          <p class="rounded-card border border-dashed border-line p-4 text-sm text-ink-soft">
            {{ 'planning.budget.plan.noCategories' | translate }}
          </p>
        }
        <ul class="flex flex-col gap-3" formArrayName="categories">
          @for (row of rows.controls; track row; let i = $index) {
            <li [formGroupName]="i" class="grid gap-3 rounded-card border border-line p-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-start">
              <div>
                <label [for]="'cat-name-' + i" class="sr-only sm:not-sr-only sm:mb-1 sm:block sm:text-sm sm:font-medium sm:text-ink-mute">
                  {{ 'planning.budget.plan.name' | translate }}
                </label>
                <input
                  [id]="'cat-name-' + i"
                  class="input"
                  formControlName="name"
                  maxlength="80"
                  [attr.placeholder]="'planning.budget.plan.name' | translate"
                  [attr.aria-invalid]="rowError(i, 'name') !== null"
                  [attr.aria-describedby]="rowError(i, 'name') ? 'cat-name-error-' + i : null"
                />
                @if (rowError(i, 'name'); as msg) {
                  <p [id]="'cat-name-error-' + i" class="field-error">{{ msg.key | translate: msg.params }}</p>
                }
              </div>
              <div>
                <label [for]="'cat-service-' + i" class="sr-only sm:not-sr-only sm:mb-1 sm:block sm:text-sm sm:font-medium sm:text-ink-mute">
                  {{ 'planning.budget.plan.service' | translate }}
                </label>
                <select
                  [id]="'cat-service-' + i"
                  class="input"
                  formControlName="serviceCode"
                  [attr.aria-invalid]="rowError(i, 'serviceCode') !== null"
                  [attr.aria-describedby]="rowError(i, 'serviceCode') ? 'cat-service-error-' + i : null"
                >
                  <option value="">{{ 'planning.budget.plan.noService' | translate }}</option>
                  @for (s of services(); track s.code) {
                    <option [value]="s.code">{{ 'cat.vendor.' + s.code | translate: { fallback: s.name } }}</option>
                  }
                </select>
                @if (rowError(i, 'serviceCode'); as msg) {
                  <p [id]="'cat-service-error-' + i" class="field-error">{{ msg.key | translate: msg.params }}</p>
                }
              </div>
              <div>
                <label [for]="'cat-amount-' + i" class="sr-only sm:not-sr-only sm:mb-1 sm:block sm:text-sm sm:font-medium sm:text-ink-mute">
                  {{ 'planning.budget.plan.allocated' | translate }}
                </label>
                <input
                  [id]="'cat-amount-' + i"
                  class="input"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  step="1"
                  formControlName="allocated"
                  [attr.placeholder]="'planning.budget.plan.allocated' | translate"
                  [attr.aria-invalid]="rowError(i, 'allocated') !== null"
                  [attr.aria-describedby]="rowError(i, 'allocated') ? 'cat-amount-error-' + i : null"
                />
                @if (rowError(i, 'allocated'); as msg) {
                  <p [id]="'cat-amount-error-' + i" class="field-error">{{ msg.key | translate: msg.params }}</p>
                }
              </div>
              <button
                type="button"
                class="btn btn-ghost btn-icon btn-sm justify-self-end sm:mt-6"
                [attr.aria-label]="'planning.budget.plan.remove' | translate: { name: row.controls.name.value || (i + 1) }"
                (click)="removeRow(i)"
              >
                <svg lucideIcon="trash-2" [size]="16"></svg>
              </button>
            </li>
          }
        </ul>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
          <button type="button" class="btn btn-ghost btn-sm" (click)="addRow()" [disabled]="rows.length >= maxCategories">
            <svg lucideIcon="plus" [size]="16"></svg>
            {{ 'planning.budget.plan.addCategory' | translate }}
          </button>
          <p class="text-sm" [class]="overAllocated() ? 'font-medium text-danger' : 'text-ink-soft'" aria-live="polite">
            @if (total() !== null) {
              {{ 'planning.budget.plan.sharedOut' | translate: { allocated: (allocatedSum() | money), total: (total() | money) } }}
            } @else {
              {{ 'planning.budget.plan.sharedOutNoTotal' | translate: { allocated: (allocatedSum() | money) } }}
            }
          </p>
        </div>
        @if (rows.length >= maxCategories) {
          <p class="field-hint">{{ 'planning.budget.plan.maxCategories' | translate: { max: maxCategories } }}</p>
        }
      </fieldset>

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg lucideIcon="save" [size]="18"></svg>
          }
          {{ 'planning.budget.plan.save' | translate }}
        </button>
        <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">{{ 'planning.cancel' | translate }}</button>
      </div>
    </form>
  `,
})
export class BudgetPlanForm implements OnInit {
  private readonly budgetApi = inject(BudgetApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  /** Each service type's own name by code, from the plan, the sample split and the service list. */
  private readonly serviceNames = new Map<string, string>();

  readonly eventId = input.required<number>();
  readonly budget = input.required<Budget>();
  readonly services = input<VendorCategory[]>([]);
  readonly saved = output<Budget>();
  readonly cancelled = output<void>();

  protected readonly maxCategories = BUDGET_MAX_CATEGORIES;
  protected readonly saving = signal(false);
  protected readonly suggesting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly suggestionNote = signal<string | null>(null);

  protected readonly form = this.fb.group({
    totalBudget: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(BUDGET_AMOUNT_MAX), twoDecimals]),
    categories: this.fb.array<CategoryForm>([]),
  });
  protected get rows(): FormArray<CategoryForm> {
    return this.form.controls.categories;
  }

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly total = computed(() => {
    this.value();
    const t = this.form.controls.totalBudget.value;
    return t === null || !Number.isFinite(t) ? null : t;
  });
  /** Shown while typing; the server works out the saved figures. */
  protected readonly allocatedSum = computed(() => {
    this.value();
    return sumAmounts(this.rows.controls.map((r) => r.controls.allocated.value ?? 0).filter((n) => Number.isFinite(n)));
  });
  protected readonly overAllocated = computed(() => {
    const t = this.total();
    return t !== null && this.allocatedSum() > t;
  });

  ngOnInit(): void {
    const b = this.budget();
    this.form.controls.totalBudget.setValue(b.totals.totalBudget);
    for (const c of b.categories) {
      if (c.service) {
        this.serviceNames.set(c.service.code, c.service.name);
      }
      const key = budgetNameKey(c);
      const name = key ? (this.translate.instant(key, { fallback: c.name }) as string) : c.name;
      this.rows.push(this.row(c.id, name, c.service?.code ?? '', c.allocated));
    }
  }

  private row(id: number | null, name: string, serviceCode: string, allocated: number | null): CategoryForm {
    return this.fb.group({
      id: this.fb.control<number | null>(id),
      name: [name, [Validators.required, notBlank, Validators.maxLength(80)]],
      serviceCode: [serviceCode],
      allocated: this.fb.control<number | null>(allocated, [
        Validators.required,
        Validators.min(0),
        Validators.max(BUDGET_AMOUNT_MAX),
        twoDecimals,
      ]),
    });
  }

  protected addRow(): void {
    if (this.rows.length < BUDGET_MAX_CATEGORIES) {
      this.rows.push(this.row(null, '', '', null));
      queueMicrotask(() => this.host.nativeElement.querySelector<HTMLInputElement>(`#cat-name-${this.rows.length - 1}`)?.focus());
    }
  }

  protected removeRow(i: number): void {
    this.rows.removeAt(i);
  }

  protected totalError(): FieldMessage | null {
    const c = this.form.controls.totalBudget;
    return c.invalid && (c.touched || this.submitted()) ? describeErrors(c.errors, 'validation.invalid') : null;
  }

  protected rowError(i: number, field: 'name' | 'serviceCode' | 'allocated'): FieldMessage | null {
    const c = this.rows.at(i)?.controls[field];
    if (!c || !c.invalid || !(c.touched || this.submitted())) {
      return null;
    }
    return describeErrors(c.errors, `planning.budget.plan.${field}Required`, {
      duplicateName: { key: 'planning.budget.plan.duplicateName' },
      duplicateService: { key: 'planning.budget.plan.duplicateService' },
    });
  }

  /** Fills in the sample split for the event type, keeping rows already linked to a service. */
  protected useSuggestion(): void {
    if (this.suggesting()) {
      return;
    }
    this.suggesting.set(true);
    this.error.set(null);
    this.budgetApi
      .suggestion(this.eventId())
      .pipe(finalize(() => this.suggesting.set(false)))
      .subscribe({
        next: (s) => {
          for (const r of s.rows) {
            if (r.service) {
              this.serviceNames.set(r.service.code, r.service.name);
            }
          }
          const suggested = suggestedRows(s, this.total());
          for (const r of suggested) {
            const name = r.serviceCode ? this.localName(r.serviceCode, r.name) : r.name;
            const existing = this.rows.controls.find(
              (row) =>
                (r.serviceCode !== null && row.controls.serviceCode.value === r.serviceCode) ||
                [r.name.toLowerCase(), name.toLowerCase()].includes(row.controls.name.value.trim().toLowerCase()),
            );
            if (existing) {
              existing.controls.allocated.setValue(r.amount);
            } else if (this.rows.length < BUDGET_MAX_CATEGORIES) {
              this.rows.push(this.row(null, name, r.serviceCode ?? '', r.amount));
            }
          }
          this.form.markAsDirty();
          this.suggestionNote.set(
            suggested.length === 0
              ? 'planning.budget.plan.suggestEmpty'
              : this.total() === null
                ? 'planning.budget.plan.suggestNoTotal'
                : 'planning.budget.plan.suggestApplied',
          );
        },
        error: (err: unknown) => this.error.set(toApiError(err)),
      });
  }

  /** A service type's name in the reader's language ("डेकोरेटर" for "Decorators" in Hindi). */
  private localName(code: string, name: string): string {
    return this.translate.instant(`cat.vendor.${code}`, { fallback: name }) as string;
  }

  /**
   * The name to save. A row still showing its service type's name in the reader's language is
   * saved under the service's own name, so it keeps following the language (see `budgetNameKey`);
   * any other name is saved as typed.
   */
  private savedName(name: string, code: string): string {
    const own = code ? (this.serviceNames.get(code) ?? this.services().find((s) => s.code === code)?.name) : undefined;
    return own !== undefined && name === this.localName(code, own) ? own : name;
  }

  /** Two rows with the same name or the same service: the server would refuse the plan. */
  private markDuplicates(): boolean {
    const names = new Map<string, number>();
    const codes = new Map<string, number>();
    let found = false;
    this.rows.controls.forEach((row, i) => {
      const code = row.controls.serviceCode.value;
      const name = this.savedName(row.controls.name.value.trim(), code).toLowerCase();
      if (name && names.has(name)) {
        row.controls.name.setErrors({ duplicateName: true });
        found = true;
      } else if (name) {
        names.set(name, i);
      }
      if (code && codes.has(code)) {
        row.controls.serviceCode.setErrors({ duplicateService: true });
        found = true;
      } else if (code) {
        codes.set(code, i);
      }
    });
    return found;
  }

  protected save(): void {
    this.submitted.set(true);
    this.rows.controls.forEach((r) => r.controls.serviceCode.setErrors(null));
    this.rows.controls.forEach((r) => r.controls.name.updateValueAndValidity());
    const duplicates = this.markDuplicates();
    if (this.form.invalid || duplicates) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('.ng-invalid:not(form):not(fieldset):not(ul):not(li)')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const plan: BudgetPlanRequest = {
      totalBudget: v.totalBudget,
      categories: v.categories.map((c) => ({
        id: c.id,
        name: this.savedName(c.name.trim(), c.serviceCode),
        serviceCode: c.serviceCode || null,
        allocated: c.allocated ?? 0,
      })),
    };
    this.saving.set(true);
    this.error.set(null);
    this.budgetApi
      .savePlan(this.eventId(), plan)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (budget) => this.saved.emit(budget),
        error: (err: unknown) => {
          const e = toApiError(err);
          if (!applyServerErrors(this.form, e.fields)) {
            this.error.set(e);
          }
        },
      });
  }
}
