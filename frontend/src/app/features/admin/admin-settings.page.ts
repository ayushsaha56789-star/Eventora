import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { PlatformSetting } from '../../core/api/admin.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { EmptyState } from '../../shared/ui/status-blocks';
import { ActionRunner } from '../bookings/booking-action';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { AdminActionError, AdminLoadError } from './admin-ui';

/** A message for a value the page won't send: an i18n key and its parameters. */
export interface SettingProblem {
  key: string;
  params?: Record<string, unknown>;
}

const WHOLE_NUMBER = /^-?\d+$/;

/**
 * Checks a value against the setting's type and limits, as the server will. BOOLEAN values come
 * from a switch, so only `true` and `false` occur.
 */
export function settingProblem(setting: PlatformSetting, value: string): SettingProblem | null {
  if (setting.type === 'NUMBER') {
    const text = value.trim();
    if (!WHOLE_NUMBER.test(text)) {
      return { key: 'admin.settings.errors.whole' };
    }
    const n = Number(text);
    const { min, max } = setting;
    if ((min !== null && n < min) || (max !== null && n > max)) {
      if (min !== null && max !== null) {
        return { key: 'admin.settings.errors.range', params: { min, max } };
      }
      return min !== null
        ? { key: 'admin.settings.errors.atLeast', params: { min } }
        : { key: 'admin.settings.errors.atMost', params: { max } };
    }
    return null;
  }
  if (setting.type === 'TEXT' && setting.maxLength !== null && value.length > setting.maxLength) {
    return { key: 'admin.settings.errors.tooLong', params: { max: setting.maxLength } };
  }
  if (setting.type === 'BOOLEAN' && value !== 'true' && value !== 'false') {
    return { key: 'admin.settings.errors.onOff' };
  }
  return null;
}

/** `SETTING_INVALID` names each refused key in `fields`, possibly as `values.<key>`. */
export function settingFieldErrors(error: ApiError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, message] of Object.entries(error.fields ?? {})) {
    out[field.startsWith('values.') ? field.slice('values.'.length) : field] = message;
  }
  return out;
}

/**
 * Platform settings (`/admin/settings`). The server decides which settings exist; each gets an
 * editor for its type: a switch (BOOLEAN), a whole-number field with its limits (NUMBER) or a text
 * field with its length limit (TEXT). Save sends only the settings that changed and is off while
 * nothing has changed or a value is invalid; Reset puts the saved values back.
 */
@Component({
  selector: 'ev-admin-settings-page',
  imports: [
    LucideDynamicIcon,
    TranslatePipe,
    EvDateTimePipe,
    EmptyState,
    DashboardHeading,
    AdminActionError,
    AdminLoadError,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.settings.title' | translate" [lead]="'admin.settings.lead' | translate" />

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="settings.reload()" /></div>
    } @else if (settings.hasValue()) {
      @let list = settings.value();
      @if (list.length === 0) {
        <div class="mt-6">
          <ev-empty-state icon="sliders-horizontal" [heading]="'admin.settings.empty' | translate" [body]="'admin.settings.emptyBody' | translate" />
        </div>
      } @else {
        <form class="mt-6" novalidate (submit)="save($event)">
          <ul class="flex flex-col gap-4" [class.opacity-60]="settings.isLoading()">
            @for (s of list; track s.key; let i = $index) {
              @let id = 'setting-' + i;
              @let value = valueOf(s);
              @let problem = problems()[s.key];
              @let serverError = serverErrors()[s.key];
              @let invalid = !!problem || serverError !== undefined;
              <li
                class="rounded-3xl border bg-surface p-5"
                [class.border-line]="!invalid"
                [class.border-danger]="invalid"
                [attr.data-setting]="s.key"
              >
                <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div class="min-w-0 flex-1">
                    <label [id]="id + '-label'" [for]="id" class="font-bold text-ink">
                      {{ 'admin.settings.descriptions.' + s.key | translate: { fallback: s.description || s.key } }}
                    </label>
                    <p class="mt-1 font-mono text-xs break-all text-ink-mute">{{ s.key }}</p>
                    <p [id]="id + '-meta'" class="mt-2 flex items-center gap-1.5 text-xs text-ink-mute">
                      <svg lucideIcon="history" [size]="13" class="shrink-0"></svg>
                      @if (s.updatedAt && s.updatedBy) {
                        {{ 'admin.settings.lastChangedBy' | translate: { when: (s.updatedAt | evDateTime), who: s.updatedBy } }}
                      } @else if (s.updatedAt) {
                        {{ 'admin.settings.lastChanged' | translate: { when: (s.updatedAt | evDateTime) } }}
                      } @else {
                        {{ 'admin.settings.neverChanged' | translate }}
                      }
                    </p>
                  </div>

                  <div class="shrink-0 sm:w-64">
                    @switch (s.type) {
                      @case ('BOOLEAN') {
                        <label class="inline-flex cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            role="switch"
                            class="peer sr-only"
                            [id]="id"
                            [checked]="value === 'true'"
                            [disabled]="locked()"
                            [attr.aria-describedby]="id + '-meta'"
                            (change)="setValue(s, $any($event.target).checked ? 'true' : 'false')"
                          />
                          <span
                            aria-hidden="true"
                            class="relative h-6 w-11 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-brand-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600 peer-disabled:opacity-60 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-surface after:shadow-soft after:transition-transform peer-checked:after:translate-x-5"
                          ></span>
                          <span class="text-sm font-semibold text-ink" aria-hidden="true">
                            {{ (value === 'true' ? 'admin.settings.on' : 'admin.settings.off') | translate }}
                          </span>
                        </label>
                      }
                      @case ('NUMBER') {
                        <!-- Text with a numeric keyboard: a number field reports "" for "-" or "2.", which would wipe the entry. -->
                        <input
                          type="text"
                          inputmode="numeric"
                          autocomplete="off"
                          class="input tabular-nums"
                          [id]="id"
                          [value]="value"
                          [disabled]="locked()"
                          [attr.aria-invalid]="invalid"
                          [attr.aria-describedby]="id + '-hint ' + id + '-error ' + id + '-meta'"
                          (input)="setValue(s, $any($event.target).value)"
                        />
                        @if (s.min !== null || s.max !== null) {
                          <p [id]="id + '-hint'" class="field-hint">
                            @if (s.min !== null && s.max !== null) {
                              {{ 'admin.settings.rangeHint' | translate: { min: s.min, max: s.max } }}
                            } @else if (s.min !== null) {
                              {{ 'admin.settings.minHint' | translate: { min: s.min } }}
                            } @else {
                              {{ 'admin.settings.maxHint' | translate: { max: s.max } }}
                            }
                          </p>
                        }
                      }
                      @default {
                        <input
                          type="text"
                          class="input"
                          [id]="id"
                          [value]="value"
                          [attr.maxlength]="s.maxLength"
                          [disabled]="locked()"
                          [attr.aria-invalid]="invalid"
                          [attr.aria-describedby]="id + '-hint ' + id + '-error ' + id + '-meta'"
                          (input)="setValue(s, $any($event.target).value)"
                        />
                        @if (s.maxLength !== null) {
                          <p [id]="id + '-hint'" class="field-hint tabular-nums">
                            {{ 'admin.settings.length' | translate: { count: value.length, max: s.maxLength } }}
                          </p>
                        }
                      }
                    }

                    <div [id]="id + '-error'">
                      @if (problem) {
                        <p class="field-error">{{ problem.key | translate: problem.params }}</p>
                      } @else if (serverError !== undefined) {
                        <p class="field-error">{{ 'admin.settings.errors.refused' | translate }}</p>
                        @if (serverError) {
                          <p class="field-hint">{{ serverError }}</p>
                        }
                      }
                    </div>
                    @if (changed(s)) {
                      @let saved =
                        s.type === 'BOOLEAN'
                          ? ((s.value === 'true' ? 'admin.settings.on' : 'admin.settings.off') | translate)
                          : s.value === ''
                            ? '—'
                            : s.value;
                      <p class="mt-2 text-xs font-semibold text-brand-700" data-changed>
                        {{ 'admin.settings.was' | translate: { value: saved } }}
                      </p>
                    }
                  </div>
                </div>
              </li>
            }
          </ul>

          @if (runner.error(); as err) {
            <div class="mt-4"><ev-admin-action-error [error]="err" (refresh)="refresh()" /></div>
          }

          <div
            class="sticky bottom-4 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-surface px-5 py-4 shadow-soft"
          >
            <p class="text-sm text-ink-soft" aria-live="polite">
              @if (changeCount() === 0) {
                {{ 'admin.settings.noChanges' | translate }}
              } @else if (hasProblems()) {
                {{ 'admin.settings.fixFirst' | translate }}
              } @else {
                {{ 'admin.settings.changes' | translate: { count: changeCount() } }}
              }
            </p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn btn-ghost btn-sm" [disabled]="changeCount() === 0 || locked()" (click)="reset()">
                <svg lucideIcon="undo-2" [size]="16"></svg>
                {{ 'admin.settings.reset' | translate }}
              </button>
              <button type="submit" class="btn btn-primary btn-sm" [disabled]="!canSave()">
                <svg lucideIcon="save" [size]="16"></svg>
                {{ (runner.busy() ? 'admin.settings.saving' : 'admin.settings.save') | translate }}
              </button>
            </div>
          </div>
        </form>
      }
    } @else {
      <div class="mt-6 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.loading' | translate">
        <div class="skeleton h-28"></div>
        <div class="skeleton h-28"></div>
        <div class="skeleton h-28"></div>
      </div>
    }
  `,
})
export class AdminSettingsPage {
  private readonly api = inject(AdminToolsApi);
  private readonly notices = inject(NoticeService);

  protected readonly runner = new ActionRunner();

  protected readonly settings = rxResource({ stream: () => this.api.settings() });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.settings.error();
    return err ? toApiError(err) : null;
  });

  /** Only the settings whose value differs from the saved one. */
  protected readonly edits = signal<Record<string, string>>({});
  /** Messages per key from a `SETTING_INVALID` answer; cleared as the value is edited. */
  protected readonly serverErrors = signal<Record<string, string>>({});

  protected readonly changeCount = computed(() => Object.keys(this.edits()).length);

  protected readonly problems = computed<Record<string, SettingProblem>>(() => {
    const edits = this.edits();
    const out: Record<string, SettingProblem> = {};
    for (const s of this.settings.hasValue() ? this.settings.value() : []) {
      if (s.key in edits) {
        const problem = settingProblem(s, edits[s.key]);
        if (problem) {
          out[s.key] = problem;
        }
      }
    }
    return out;
  });
  protected readonly hasProblems = computed(() => Object.keys(this.problems()).length > 0);

  /** Editors are read-only while saving or reloading. */
  protected readonly locked = computed(() => this.runner.busy() !== null || this.settings.isLoading());
  protected readonly canSave = computed(() => this.changeCount() > 0 && !this.hasProblems() && !this.locked());

  protected valueOf(s: PlatformSetting): string {
    return this.edits()[s.key] ?? s.value;
  }

  protected changed(s: PlatformSetting): boolean {
    return s.key in this.edits();
  }

  protected setValue(s: PlatformSetting, value: string): void {
    this.edits.update((edits) => {
      const next = { ...edits };
      if (value === s.value) {
        delete next[s.key];
      } else {
        next[s.key] = value;
      }
      return next;
    });
    if (s.key in this.serverErrors()) {
      this.serverErrors.update((errors) => {
        const next = { ...errors };
        delete next[s.key];
        return next;
      });
    }
  }

  protected reset(): void {
    this.edits.set({});
    this.serverErrors.set({});
    this.runner.clear();
  }

  /** After `SETTING_UNKNOWN` or another stale answer: drop the edits and load the settings again. */
  protected refresh(): void {
    this.reset();
    this.settings.reload();
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) {
      return;
    }
    const values = { ...this.edits() };
    const count = Object.keys(values).length;
    this.serverErrors.set({});
    this.runner.run(
      'save',
      this.api.updateSettings({ values }),
      (updated) => {
        this.notices.show({ tone: 'success', key: 'admin.settings.saved', params: { count } });
        this.edits.set({});
        this.settings.set(updated);
        this.settings.reload();
      },
      (error) => {
        if (error.code === 'SETTING_INVALID') {
          this.serverErrors.set(settingFieldErrors(error));
        }
      },
    );
  }
}
