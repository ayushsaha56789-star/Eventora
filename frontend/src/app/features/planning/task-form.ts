import { ChangeDetectionStrategy, Component, ElementRef, OnInit, inject, input, output, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { VendorCategory } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { ChecklistApi } from '../../core/api/planning-api';
import { ChecklistTask, TASK_PRIORITIES, TaskPriority, TaskRequest } from '../../core/api/planning.models';
import { isIsoDate } from '../../core/format/dates';
import { FieldMessage, applyServerErrors, describeErrors, notBlank } from '../../shared/forms/validators';
import { FormAlert } from '../../shared/ui/status-blocks';

type Field = 'title' | 'dueDate' | 'note' | 'serviceCode';

function dateCheck(control: AbstractControl<string>): ValidationErrors | null {
  return control.value === '' || isIsoDate(control.value) ? null : { date: true };
}

/** Adds a checklist task, or changes one (`task` set). Emits the task the server saved. */
@Component({
  selector: 'ev-task-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-4">
      @if (error(); as err) {
        <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
      }
      <div>
        <label [for]="uid + '-title'" class="field-label">{{ 'planning.checklist.fields.title' | translate }}</label>
        <input
          [id]="uid + '-title'"
          class="input"
          formControlName="title"
          maxlength="160"
          autocomplete="off"
          [attr.placeholder]="'planning.checklist.fields.titlePlaceholder' | translate"
          [attr.aria-invalid]="showError('title')"
          [attr.aria-describedby]="showError('title') ? uid + '-title-error' : null"
        />
        @if (showError('title') && message('title'); as msg) {
          <p [id]="uid + '-title-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
        }
      </div>

      <div class="grid gap-4 sm:grid-cols-3">
        <div>
          <label [for]="uid + '-due'" class="field-label">
            {{ 'planning.checklist.fields.dueDate' | translate }}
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
        <div>
          <label [for]="uid + '-priority'" class="field-label">{{ 'planning.checklist.fields.priority' | translate }}</label>
          <select [id]="uid + '-priority'" class="input" formControlName="priority">
            @for (p of priorities; track p) {
              <option [value]="p">{{ 'planning.checklist.priority.' + p | translate }}</option>
            }
          </select>
        </div>
        <div>
          <label [for]="uid + '-service'" class="field-label">
            {{ 'planning.checklist.fields.service' | translate }}
            <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
          </label>
          <select
            [id]="uid + '-service'"
            class="input"
            formControlName="serviceCode"
            [attr.aria-invalid]="showError('serviceCode')"
            [attr.aria-describedby]="showError('serviceCode') ? uid + '-service-error' : null"
          >
            <option value="">{{ 'planning.checklist.fields.noService' | translate }}</option>
            @for (s of services(); track s.code) {
              <option [value]="s.code">{{ 'cat.vendor.' + s.code | translate: { fallback: s.name } }}</option>
            }
          </select>
          @if (showError('serviceCode') && message('serviceCode'); as msg) {
            <p [id]="uid + '-service-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
      </div>

      <div>
        <label [for]="uid + '-note'" class="field-label">
          {{ 'planning.checklist.fields.note' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </label>
        <textarea
          [id]="uid + '-note'"
          class="input min-h-20"
          formControlName="note"
          maxlength="500"
          [attr.aria-invalid]="showError('note')"
          [attr.aria-describedby]="showError('note') ? uid + '-note-error' : null"
        ></textarea>
        @if (showError('note') && message('note'); as msg) {
          <p [id]="uid + '-note-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
        }
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg [lucideIcon]="task() ? 'save' : 'plus'" [size]="18"></svg>
          }
          {{ (task() ? 'planning.checklist.save' : 'planning.checklist.add') | translate }}
        </button>
        <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">{{ 'planning.cancel' | translate }}</button>
      </div>
    </form>
  `,
})
export class TaskForm implements OnInit {
  private static nextId = 0;
  private readonly checklistApi = inject(ChecklistApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly eventId = input.required<number>();
  readonly task = input<ChecklistTask | null>(null);
  /** Vendor service types a task can be linked to. */
  readonly services = input<VendorCategory[]>([]);
  readonly saved = output<ChecklistTask>();
  readonly cancelled = output<void>();

  protected readonly uid = `ev-task-${TaskForm.nextId++}`;
  protected readonly priorities = TASK_PRIORITIES;
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, notBlank, Validators.maxLength(160)]],
    dueDate: ['', dateCheck],
    priority: this.fb.control<TaskPriority>('MEDIUM'),
    serviceCode: [''],
    note: ['', Validators.maxLength(500)],
  });

  ngOnInit(): void {
    const t = this.task();
    if (t) {
      this.form.reset({
        title: t.title,
        dueDate: t.dueDate ?? '',
        priority: t.priority,
        serviceCode: t.service?.code ?? '',
        note: t.note ?? '',
      });
    }
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus());
  }

  protected showError(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected message(name: Field): FieldMessage | null {
    return describeErrors(this.form.controls[name].errors, 'planning.checklist.fields.titleRequired', {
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
    const existing = this.task();
    const request: TaskRequest = {
      title: v.title.trim(),
      note: v.note.trim() || null,
      dueDate: v.dueDate || null,
      priority: v.priority,
      serviceCode: v.serviceCode || null,
      // The server treats a missing flag as "not done", so an edit keeps the current state.
      done: existing?.done ?? false,
    };
    const call = existing
      ? this.checklistApi.update(this.eventId(), existing.id, request)
      : this.checklistApi.add(this.eventId(), request);
    this.saving.set(true);
    this.error.set(null);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (task) => {
        this.saved.emit(task);
        if (!existing) {
          this.submitted.set(false);
          this.form.reset({ title: '', dueDate: '', priority: v.priority, serviceCode: '', note: '' });
          this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus();
        }
      },
      error: (err: unknown) => {
        const e = toApiError(err);
        if (!applyServerErrors(this.form, e.fields)) {
          this.error.set(e);
        }
      },
    });
  }
}
