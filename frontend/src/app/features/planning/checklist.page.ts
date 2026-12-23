import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, catchError, finalize, of, throwError } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { CatalogApi } from '../../core/api/eventora-api';
import { ChecklistApi } from '../../core/api/planning-api';
import { Checklist, ChecklistTask } from '../../core/api/planning.models';
import { daysBetween, indiaToday } from '../../core/format/dates';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDatePipe, EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { PlanningHeader, parseEventId } from './planning-header';
import { TaskForm } from './task-form';

export type TaskFilter = 'ALL' | 'OPEN' | 'OVERDUE' | 'WEEK' | 'DONE';
export const TASK_FILTERS: readonly TaskFilter[] = ['ALL', 'OPEN', 'OVERDUE', 'WEEK', 'DONE'];

/** Same rule as the server's "due this week": open, not overdue, due within the next 7 days. */
export function dueThisWeek(t: ChecklistTask, today: string): boolean {
  if (t.done || t.overdue || t.dueDate === null) {
    return false;
  }
  const days = daysBetween(today, t.dueDate);
  return days >= 0 && days < 7;
}

export function filterTasks(tasks: readonly ChecklistTask[], filter: TaskFilter, today: string): ChecklistTask[] {
  switch (filter) {
    case 'OPEN':
      return tasks.filter((t) => !t.done);
    case 'OVERDUE':
      return tasks.filter((t) => t.overdue);
    case 'WEEK':
      return tasks.filter((t) => dueThisWeek(t, today));
    case 'DONE':
      return tasks.filter((t) => t.done);
    default:
      return [...tasks];
  }
}

type RowMode = 'edit' | 'delete';

/**
 * The event's to-do list (`/app/events/:id/checklist`): the usual tasks for the event type can be
 * added in one go, with due dates counted back from the event day. Open tasks with due dates (and
 * confirmed bookings) can be saved to any calendar app as an .ics file.
 */
@Component({
  selector: 'ev-checklist-page',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, CountKeyPipe, EvDatePipe, EvDateTimePipe, EmptyState, ErrorState, FormAlert, PendingFeature, PlanningHeader, TaskForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checklist.page.html',
})
export class ChecklistPage {
  private readonly checklistApi = inject(ChecklistApi);
  private readonly notices = inject(NoticeService);

  /** Route parameter. */
  readonly id = input<string>();

  protected readonly eventId = computed(() => parseEventId(this.id()));
  protected readonly filters = TASK_FILTERS;
  protected readonly today = indiaToday();

  protected readonly list = rxResource({
    params: () => this.eventId(),
    stream: ({ params: id }) =>
      id === null ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.')) : this.checklistApi.list(id),
  });
  /** Service types for linking a task; the form still works without them. */
  protected readonly services = toSignal(inject(CatalogApi).vendorCategories().pipe(catchError(() => of([]))), {
    initialValue: [],
  });

  /** The server has no checklist endpoint yet (a backend without Phase 4): say so, not "event not found". */
  protected readonly pending = computed(() => isEndpointPending(this.list.error() ? toApiError(this.list.error()) : null));
  protected readonly loadError = computed(() =>
    this.list.error() && !this.pending() ? toApiError(this.list.error()) : null,
  );
  protected readonly data = computed<Checklist | null>(() => (this.list.hasValue() ? this.list.value() : null));
  protected readonly canEdit = computed(() => this.data()?.canEdit ?? false);

  protected readonly filter = signal<TaskFilter>('ALL');
  protected readonly visible = computed(() => filterTasks(this.data()?.tasks ?? [], this.filter(), this.today));
  protected readonly counts = computed<Record<TaskFilter, number>>(() => {
    const tasks = this.data()?.tasks ?? [];
    const result = {} as Record<TaskFilter, number>;
    for (const f of TASK_FILTERS) {
      result[f] = filterTasks(tasks, f, this.today).length;
    }
    return result;
  });

  protected readonly adding = signal(false);
  protected readonly active = signal<{ id: number; mode: RowMode } | null>(null);
  protected readonly busy = signal<number | null>(null);
  protected readonly rowError = signal<{ id: number; error: ApiError } | null>(null);
  protected readonly suggesting = signal(false);
  protected readonly downloading = signal(false);
  protected readonly pageError = signal<ApiError | null>(null);

  protected isActive(t: ChecklistTask, mode: RowMode): boolean {
    const a = this.active();
    return a !== null && a.id === t.id && a.mode === mode;
  }

  protected open(t: ChecklistTask, mode: RowMode): void {
    this.rowError.set(null);
    this.active.set(this.isActive(t, mode) ? null : { id: t.id, mode });
  }

  protected closeRow(): void {
    this.active.set(null);
  }

  /** Days until (positive) or since (negative) the due date. */
  protected daysLeft(t: ChecklistTask): number | null {
    return t.dueDate ? daysBetween(this.today, t.dueDate) : null;
  }

  protected taskAdded(t: ChecklistTask): void {
    this.notices.show({ tone: 'success', key: 'planning.checklist.added', params: { title: t.title } });
    this.list.reload();
  }

  protected taskSaved(t: ChecklistTask): void {
    this.active.set(null);
    this.notices.show({ tone: 'success', key: 'planning.checklist.updated', params: { title: t.title } });
    this.list.reload();
  }

  protected toggleDone(t: ChecklistTask): void {
    this.run(t, this.checklistApi.setDone(this.eventId()!, t.id, !t.done), () => undefined);
  }

  protected deleteTask(t: ChecklistTask): void {
    this.run(t, this.checklistApi.delete(this.eventId()!, t.id), () => {
      this.active.set(null);
      this.notices.show({ tone: 'success', key: 'planning.checklist.deleted', params: { title: t.title } });
    });
  }

  private run(t: ChecklistTask, call: Observable<unknown>, done: () => void): void {
    if (this.busy() !== null) {
      return;
    }
    this.busy.set(t.id);
    this.rowError.set(null);
    call.pipe(finalize(() => this.busy.set(null))).subscribe({
      next: () => {
        done();
        this.list.reload();
      },
      error: (err: unknown) => this.rowError.set({ id: t.id, error: toApiError(err) }),
    });
  }

  protected addSuggested(): void {
    const id = this.eventId();
    if (id === null || this.suggesting()) {
      return;
    }
    this.suggesting.set(true);
    this.pageError.set(null);
    this.checklistApi
      .addSuggested(id)
      .pipe(finalize(() => this.suggesting.set(false)))
      .subscribe({
        next: (result) => {
          this.list.set(result.checklist);
          this.notices.show({
            tone: result.added > 0 ? 'success' : 'info',
            key: result.added > 0 ? 'planning.checklist.suggestedAdded' : 'planning.checklist.suggestedNone',
            params: { count: result.added },
          });
        },
        error: (err: unknown) => this.pageError.set(toApiError(err)),
      });
  }

  protected downloadCalendar(): void {
    const id = this.eventId();
    if (id === null || this.downloading()) {
      return;
    }
    this.downloading.set(true);
    this.pageError.set(null);
    this.checklistApi
      .downloadCalendar(id)
      .pipe(finalize(() => this.downloading.set(false)))
      .subscribe({
        next: (name) => this.notices.show({ tone: 'success', key: 'planning.checklist.calendarSaved', params: { name } }),
        error: (err: unknown) => this.pageError.set(toApiError(err)),
      });
  }
}
