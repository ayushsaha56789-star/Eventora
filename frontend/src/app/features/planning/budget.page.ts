import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, finalize, of, throwError } from 'rxjs';
import { BookingStatus } from '../../core/api/api.models';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { CatalogApi } from '../../core/api/eventora-api';
import { BudgetApi } from '../../core/api/planning-api';
import { Budget, BudgetCategory, Expense } from '../../core/api/planning.models';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDatePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BookingStatusBadge } from '../../shared/ui/booking-badges';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { BudgetPlanForm } from './budget-plan-form';
import { alertMessage, alertTone, barWidth, budgetNameKey, budgetSplit } from './budget-helpers';
import { ExpenseForm } from './expense-form';
import { PlanningHeader, parseEventId } from './planning-header';

/** Bar colour for a used percentage: over the limit, close to it (90%+), or fine. */
export function usageTone(usedPercent: number | null, over: boolean): 'over' | 'near' | 'ok' {
  if (over || (usedPercent !== null && usedPercent > 100)) {
    return 'over';
  }
  return usedPercent !== null && usedPercent >= 90 ? 'near' : 'ok';
}

const BAR_CLASSES: Record<ReturnType<typeof usageTone>, string> = {
  over: 'bg-danger-strong',
  near: 'bg-warning',
  ok: 'bg-brand-600',
};

type RowMode = 'edit' | 'delete';

/**
 * The event's budget (`/app/events/:id/budget`): the total, how it is shared out between
 * categories, what bookings and other expenses have committed and paid, and alerts when spending
 * gets close to or over a limit. Every figure comes from the server; this page only shows them.
 */
@Component({
  selector: 'ev-budget-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    MoneyPipe,
    BookingStatusBadge,
    DemoBadge,
    EmptyState,
    ErrorState,
    FormAlert,
    PendingFeature,
    PlanningHeader,
    BudgetPlanForm,
    ExpenseForm,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budget.page.html',
})
export class BudgetPage {
  private readonly budgetApi = inject(BudgetApi);
  private readonly notices = inject(NoticeService);

  /** Route parameter. */
  readonly id = input<string>();

  protected readonly eventId = computed(() => parseEventId(this.id()));

  protected readonly budget = rxResource({
    params: () => this.eventId(),
    stream: ({ params: id }) =>
      id === null ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.')) : this.budgetApi.get(id),
  });
  /** Service types for linking a category; the plan still works without them. */
  protected readonly services = toSignal(inject(CatalogApi).vendorCategories().pipe(catchError(() => of([]))), {
    initialValue: [],
  });

  /** The server has no budget endpoint yet (a backend without Phase 4): say so, not "event not found". */
  protected readonly pending = computed(() => isEndpointPending(this.budget.error() ? toApiError(this.budget.error()) : null));
  protected readonly loadError = computed(() =>
    this.budget.error() && !this.pending() ? toApiError(this.budget.error()) : null,
  );
  protected readonly data = computed<Budget | null>(() => (this.budget.hasValue() ? this.budget.value() : null));
  protected readonly canEdit = computed(() => this.data()?.canEdit ?? false);

  protected readonly alerts = computed(() => {
    const b = this.data();
    if (!b) {
      return [];
    }
    return b.alerts.map((a) => ({ ...alertMessage(a, b.categories), tone: alertTone(a), type: a.type }));
  });
  /** The plan's categories, then the uncategorised row when something is in it. */
  protected readonly categoryRows = computed<BudgetCategory[]>(() => {
    const b = this.data();
    if (!b) {
      return [];
    }
    const u = b.uncategorised;
    const showUncategorised = u.committed > 0 || u.bookingCount > 0 || u.expenseCount > 0;
    return showUncategorised ? [...b.categories, u] : b.categories;
  });
  protected readonly isEmpty = computed(() => {
    const b = this.data();
    return (
      !!b &&
      b.totals.totalBudget === null &&
      b.categories.length === 0 &&
      b.bookings.length === 0 &&
      b.expenses.length === 0
    );
  });

  protected readonly editingPlan = signal(false);
  protected readonly addingExpense = signal(false);
  protected readonly active = signal<{ id: number; mode: RowMode } | null>(null);
  protected readonly busy = signal<number | null>(null);
  protected readonly rowError = signal<{ id: number; error: ApiError } | null>(null);
  protected readonly exporting = signal(false);
  protected readonly pageError = signal<ApiError | null>(null);

  protected barWidth = barWidth;
  protected split = budgetSplit;
  protected budgetNameKey = budgetNameKey;

  protected barClass(usedPercent: number | null, over: boolean): string {
    return BAR_CLASSES[usageTone(usedPercent, over)];
  }

  protected asStatus(status: string): BookingStatus {
    return status as BookingStatus;
  }

  protected categoryOf(id: number | null): BudgetCategory | null {
    return id === null ? null : (this.data()?.categories.find((c) => c.id === id) ?? null);
  }

  protected trackCategory(c: BudgetCategory): string {
    return c.id === null ? 'none' : String(c.id);
  }

  protected isActive(e: Expense, mode: RowMode): boolean {
    const a = this.active();
    return a !== null && a.id === e.id && a.mode === mode;
  }

  protected open(e: Expense, mode: RowMode): void {
    this.rowError.set(null);
    this.active.set(this.isActive(e, mode) ? null : { id: e.id, mode });
  }

  protected closeRow(): void {
    this.active.set(null);
  }

  protected planSaved(b: Budget): void {
    this.budget.set(b);
    this.editingPlan.set(false);
    this.notices.show({ tone: 'success', key: 'planning.budget.plan.saved' });
  }

  protected expenseAdded(e: Expense): void {
    this.addingExpense.set(false);
    this.notices.show({ tone: 'success', key: 'planning.budget.expense.added', params: { title: e.title } });
    this.budget.reload();
  }

  protected expenseSaved(e: Expense): void {
    this.active.set(null);
    this.notices.show({ tone: 'success', key: 'planning.budget.expense.updated', params: { title: e.title } });
    this.budget.reload();
  }

  protected deleteExpense(e: Expense): void {
    const id = this.eventId();
    if (id === null || this.busy() !== null) {
      return;
    }
    this.busy.set(e.id);
    this.rowError.set(null);
    this.budgetApi
      .deleteExpense(id, e.id)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: () => {
          this.active.set(null);
          this.notices.show({ tone: 'success', key: 'planning.budget.expense.deleted', params: { title: e.title } });
          this.budget.reload();
        },
        error: (err: unknown) => this.rowError.set({ id: e.id, error: toApiError(err) }),
      });
  }

  protected exportCsv(): void {
    const id = this.eventId();
    if (id === null || this.exporting()) {
      return;
    }
    this.exporting.set(true);
    this.pageError.set(null);
    this.budgetApi
      .exportCsv(id)
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (name) => this.notices.show({ tone: 'success', key: 'planning.budget.exported', params: { name } }),
        error: (err: unknown) => this.pageError.set(toApiError(err)),
      });
  }
}
