import { ChangeDetectionStrategy, Component, ElementRef, OnInit, inject, input, output, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BudgetApi } from '../../core/api/planning-api';
import { BUDGET_AMOUNT_MAX, BudgetCategory, Expense, ExpenseRequest } from '../../core/api/planning.models';
import { isIsoDate } from '../../core/format/dates';
import { budgetNameKey } from './budget-helpers';
import { FieldMessage, applyServerErrors, describeErrors, notBlank, twoDecimals } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';

type Field = 'title' | 'amount' | 'paidAmount' | 'dueDate' | 'categoryId' | 'note';

function dateCheck(control: AbstractControl<string>): ValidationErrors | null {
  return control.value === '' || isIsoDate(control.value) ? null : { date: true };
}

/** Paid can't be more than the amount (the server checks the same). */
const paidWithinAmount: ValidatorFn = (group) => {
  const amount = group.get('amount')?.value as number | null;
  const paid = group.get('paidAmount')?.value as number | null;
  return amount !== null && paid !== null && paid > amount ? { paidOver: true } : null;
};

/**
 * Adds a cost that is not a booking (for example printing or gifts), or changes one. Pending is
 * worked out by the server from the amount and what was paid.
 */
@Component({
  selector: 'ev-expense-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-4">
      @if (error(); as err) {
        <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
      }
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="sm:col-span-2">
          <label [for]="uid + '-title'" class="field-label">{{ 'planning.budget.expense.title' | translate }}</label>
          <input
            [id]="uid + '-title'"
            class="input"
            formControlName="title"
            maxlength="120"
            autocomplete="off"
            [attr.placeholder]="'planning.budget.expense.titlePlaceholder' | translate"
            [attr.aria-invalid]="showError('title')"
            [attr.aria-describedby]="showError('title') ? uid + '-title-error' : null"
          />
          @if (showError('title') && message('title'); as msg) {
            <p [id]="uid + '-title-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-amount'" class="field-label">{{ 'planning.budget.expense.amount' | translate }}</label>
          <input
            [id]="uid + '-amount'"
            class="input"
            type="number"
            inputmode="decimal"
            min="0.01"
            step="0.01"
            formControlName="amount"
            [attr.aria-invalid]="showError('amount')"
            [attr.aria-describedby]="showError('amount') ? uid + '-amount-error' : null"
          />
          @if (showError('amount') && message('amount'); as msg) {
            <p [id]="uid + '-amount-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-paid'" class="field-label">
            {{ 'planning.budget.expense.paid' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="uid + '-paid'"
            class="input"
            type="number"
            inputmode="decimal"
            min="0"
            step="0.01"
            formControlName="paidAmount"
            [attr.aria-invalid]="showError('paidAmount') || paidOver()"
            [attr.aria-describedby]="showError('paidAmount') || paidOver() ? uid + '-paid-error' : null"
          />
          @if (showError('paidAmount') && message('paidAmount'); as msg) {
            <p [id]="uid + '-paid-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          } @else if (paidOver()) {
            <p [id]="uid + '-paid-error'" class="field-error">{{ 'planning.budget.expense.paidOver' | translate }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-category'" class="field-label">{{ 'planning.budget.expense.category' | translate }}</label>
          <select
            [id]="uid + '-category'"
            class="input"
            formControlName="categoryId"
            [attr.aria-invalid]="showError('categoryId')"
            [attr.aria-describedby]="showError('categoryId') ? uid + '-category-error' : null"
          >
            <option [ngValue]="null">{{ 'planning.budget.uncategorised' | translate }}</option>
            @for (c of categories(); track c.id) {
              @let nameKey = budgetNameKey(c);
              <option [ngValue]="c.id">{{ nameKey ? (nameKey | translate: { fallback: c.name }) : c.name }}</option>
            }
          </select>
          @if (showError('categoryId') && message('categoryId'); as msg) {
            <p [id]="uid + '-category-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-due'" class="field-label">
            {{ 'planning.budget.expense.dueDate' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <input
            [id]="uid + '-due'"
            class="input"
            type="date"
            formControlName="dueDate"
            [attr.aria-invalid]="showError('dueDate')"
            [attr.aria-describedby]="showError('dueDate') ? uid + '-due-error' : null"
          />
          @if (showError('dueDate') && message('dueDate'); as msg) {
            <p [id]="uid + '-due-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div class="sm:col-span-2">
          <label [for]="uid + '-note'" class="field-label">
            {{ 'planning.budget.expense.note' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <textarea [id]="uid + '-note'" class="input min-h-16" formControlName="note" maxlength="500"></textarea>
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg [lucideIcon]="expense() ? 'save' : 'plus'" [size]="18"></svg>
          }
          {{ (expense() ? 'planning.budget.expense.save' : 'planning.budget.expense.add') | translate }}
        </button>
        <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">{{ 'planning.cancel' | translate }}</button>
      </div>
    </form>
  `,
})
export class ExpenseForm implements OnInit {
  private static nextId = 0;
  private readonly budgetApi = inject(BudgetApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly eventId = input.required<number>();
  readonly expense = input<Expense | null>(null);
  /** The event's budget categories (not the uncategorised row). */
  readonly categories = input<BudgetCategory[]>([]);
  readonly saved = output<Expense>();
  readonly cancelled = output<void>();

  protected readonly uid = `ev-expense-${ExpenseForm.nextId++}`;
  protected readonly budgetNameKey = budgetNameKey;
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  protected readonly form = this.fb.group(
    {
      title: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
      amount: this.fb.control<number | null>(null, [
        Validators.required,
        Validators.min(0.01),
        Validators.max(BUDGET_AMOUNT_MAX),
        twoDecimals,
      ]),
      paidAmount: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(BUDGET_AMOUNT_MAX), twoDecimals]),
      dueDate: ['', dateCheck],
      categoryId: this.fb.control<number | null>(null),
      note: ['', Validators.maxLength(500)],
    },
    { validators: paidWithinAmount },
  );

  ngOnInit(): void {
    const e = this.expense();
    if (e) {
      this.form.reset({
        title: e.title,
        amount: e.amount,
        paidAmount: e.paidAmount || null,
        dueDate: e.dueDate ?? '',
        categoryId: e.categoryId,
        note: e.note ?? '',
      });
    }
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus());
  }

  protected paidOver(): boolean {
    return this.form.hasError('paidOver') && (this.form.controls.paidAmount.touched || this.submitted());
  }

  protected showError(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected message(name: Field): FieldMessage | null {
    return describeErrors(this.form.controls[name].errors, `planning.budget.expense.${name}Required`, {
      date: { key: 'planning.invalidDate' },
    });
  }

  protected save(): void {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('.ng-invalid:not(form)')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const request: ExpenseRequest = {
      title: v.title.trim(),
      amount: v.amount!,
      paidAmount: v.paidAmount,
      dueDate: v.dueDate || null,
      note: v.note.trim() || null,
      categoryId: v.categoryId,
    };
    const existing = this.expense();
    const call = existing
      ? this.budgetApi.updateExpense(this.eventId(), existing.id, request)
      : this.budgetApi.addExpense(this.eventId(), request);
    this.saving.set(true);
    this.error.set(null);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (expense) => this.saved.emit(expense),
      error: (err: unknown) => {
        const e = toApiError(err);
        if (!applyServerErrors(this.form, e.fields)) {
          this.error.set(e);
        }
      },
    });
  }
}
