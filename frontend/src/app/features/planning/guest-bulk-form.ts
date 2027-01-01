import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { GuestApi } from '../../core/api/planning-api';
import { GUESTS_BULK_MAX, GuestList } from '../../core/api/planning.models';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { FormAlert } from '../../shared/ui/status-blocks';
import { parseGuestLines } from './guest-helpers';

interface LineProblem {
  line: number;
  keys: string[];
  server: string | null;
}

/**
 * Adds many guests at once from pasted lines (`Name, phone, party size, group`). The API adds all
 * or none, so a mistake on one line is shown with its line number and nothing is saved.
 */
@Component({
  selector: 'ev-guest-bulk-form',
  imports: [FormsModule, TranslatePipe, CountKeyPipe, LucideDynamicIcon, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="save()" class="flex flex-col gap-4">
      @if (error(); as err) {
        <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
      }
      <div>
        <label [for]="uid" class="field-label">{{ 'planning.guests.bulk.label' | translate }}</label>
        <textarea
          [id]="uid"
          name="lines"
          class="input min-h-44 font-mono text-sm"
          [ngModel]="text()"
          (ngModelChange)="text.set($event); problems.set([]); error.set(null)"
          [attr.placeholder]="'planning.guests.bulk.placeholder' | translate"
          [attr.aria-describedby]="tooMany() ? uid + '-hint ' + uid + '-error' : uid + '-hint'"
          [attr.aria-invalid]="tooMany()"
        ></textarea>
        <p [id]="uid + '-hint'" class="field-hint">{{ 'planning.guests.bulk.hint' | translate: { max: max } }}</p>
      </div>

      @if (parsed().length > 0) {
        <p class="text-sm font-medium text-ink" aria-live="polite">
          {{ 'planning.guests.bulk.ready' | evCountKey: parsed().length | translate: { count: parsed().length } }}
        </p>
      }
      @if (tooMany()) {
        <p [id]="uid + '-error'" class="field-error">{{ 'planning.guests.bulk.tooMany' | translate: { max: max } }}</p>
      }
      @if (problems().length > 0) {
        <div class="rounded-card border border-danger/30 bg-danger-soft px-4 py-3 text-sm" role="alert">
          <p class="font-medium text-danger">{{ 'planning.guests.bulk.fix' | translate }}</p>
          <ul class="mt-1 list-disc ps-5 text-ink">
            @for (p of problems(); track p.line) {
              <li>
                {{ 'planning.guests.bulk.line' | translate: { line: p.line } }}
                @for (k of p.keys; track k) {
                  {{ k | translate }}
                }
                @if (p.server) {
                  {{ p.server }}
                }
              </li>
            }
          </ul>
        </div>
      }

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving() || parsed().length === 0">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg lucideIcon="users" [size]="18"></svg>
          }
          {{ 'planning.guests.bulk.add' | evCountKey: parsed().length | translate: { count: parsed().length } }}
        </button>
        <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">{{ 'planning.cancel' | translate }}</button>
      </div>
    </form>
  `,
})
export class GuestBulkForm {
  private static nextId = 0;
  private readonly guestsApi = inject(GuestApi);

  readonly eventId = input.required<number>();
  readonly saved = output<GuestList>();
  readonly cancelled = output<void>();

  protected readonly uid = `ev-bulk-${GuestBulkForm.nextId++}`;
  protected readonly max = GUESTS_BULK_MAX;
  protected readonly text = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly problems = signal<LineProblem[]>([]);

  protected readonly parsed = computed(() => parseGuestLines(this.text()));
  protected readonly tooMany = computed(() => this.parsed().length > GUESTS_BULK_MAX);

  protected save(): void {
    const rows = this.parsed();
    if (this.saving() || rows.length === 0) {
      return;
    }
    const local = rows
      .filter((r) => r.problems.length > 0)
      .map((r) => ({ line: r.line, keys: r.problems, server: null }));
    this.problems.set(local);
    if (local.length > 0 || this.tooMany()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.guestsApi
      .addAll(
        this.eventId(),
        rows.map((r) => r.guest),
      )
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (list) => {
          this.text.set('');
          this.saved.emit(list);
        },
        error: (err: unknown) => {
          const e = toApiError(err);
          const byLine = new Map<number, LineProblem>();
          for (const [path, message] of Object.entries(e.fields)) {
            const m = /^guests\[(\d+)\]/.exec(path);
            const row = m ? rows[Number(m[1])] : undefined;
            if (!row) {
              continue;
            }
            const entry = byLine.get(row.line) ?? { line: row.line, keys: [], server: null };
            entry.server = entry.server ? `${entry.server} ${message}` : message;
            byLine.set(row.line, entry);
          }
          if (byLine.size > 0) {
            this.problems.set([...byLine.values()].sort((a, b) => a.line - b.line));
          } else {
            this.error.set(e);
          }
        },
      });
  }
}
