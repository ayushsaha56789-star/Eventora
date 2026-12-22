import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, finalize } from 'rxjs';
import { AdminToolsApi } from '../../core/api/admin-api';
import {
  AdminEventCategory,
  AdminVendorCategory,
  CATEGORY_CODE_MAX,
  CATEGORY_CODE_PATTERN,
  CATEGORY_DESCRIPTION_MAX,
  CATEGORY_NAME_MAX,
  CATEGORY_SORT_MAX,
  CategoryKind,
} from '../../core/api/admin.models';
import { EVENT_GROUPS, EventGroup } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { FieldMessage, applyServerErrors, describeErrors, notBlank, wholeNumber } from '../../shared/forms/validators';
import { AdminActionError } from './admin-ui';

/** An event type or a vendor service, as the admin category lists return them. */
export type AdminCategory = AdminEventCategory | AdminVendorCategory;

/** Codes are at least two characters (the server's rule); the pattern alone allows one. */
export const CATEGORY_CODE_MIN = 2;

/**
 * Icons an admin can pick for a category: the category icons registered in `core/icons.ts`
 * (the ones the seed data uses). A category whose icon isn't listed keeps it as the first choice.
 */
export const CATEGORY_ICON_CHOICES: readonly string[] = [
  'party-popper',
  'cake',
  'cake-slice',
  'gift',
  'heart',
  'heart-handshake',
  'gem',
  'flower',
  'flower-2',
  'sparkles',
  'wand-sparkles',
  'baby',
  'graduation-cap',
  'school',
  'book-open',
  'trophy',
  'award',
  'briefcase',
  'presentation',
  'rocket',
  'building',
  'building-complex',
  'landmark',
  'house',
  'tent',
  'flame',
  'lamp',
  'moon',
  'sun',
  'sunset',
  'hand',
  'hand-heart',
  'users',
  'drama',
  'eighth-notes',
  'speaker',
  'camera',
  'video',
  'utensils-crossed',
  'wine',
  'brush',
  'scissors',
  'armchair',
  'car',
  'mail',
  'clipboard-list',
  'shapes',
];

/** A code suggestion from a name: "Baby Shower!" → "baby-shower". Empty when nothing usable is left. */
export function suggestCategoryCode(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CATEGORY_CODE_MAX)
    .replace(/-+$/, '');
}

function codeCheck(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value;
  if (!value) {
    return null;
  }
  return value.length >= CATEGORY_CODE_MIN && value.length <= CATEGORY_CODE_MAX && CATEGORY_CODE_PATTERN.test(value)
    ? null
    : { code: true };
}

type Field = 'name' | 'code' | 'description' | 'icon' | 'sortOrder';

/**
 * Adds an event type or vendor service, or edits one (`category` set). The code is suggested from
 * the name while adding and can't be changed afterwards; an edit sends the existing code back.
 * Emits what the server saved.
 */
@Component({
  selector: 'ev-admin-category-form',
  imports: [ReactiveFormsModule, TranslatePipe, LucideDynamicIcon, AdminActionError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-4" [attr.aria-labelledby]="uid + '-title'">
      <h3 [id]="uid + '-title'" class="text-lg font-bold text-ink">
        @if (category(); as c) {
          {{ 'admin.categories.formTitle.edit' | translate: { name: c.name } }}
        } @else {
          {{ 'admin.categories.formTitle.new.' + kind() | translate }}
        }
      </h3>

      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label [for]="uid + '-name'" class="field-label">{{ 'admin.categories.fields.name' | translate }}</label>
          <input
            [id]="uid + '-name'"
            class="input"
            formControlName="name"
            [attr.maxlength]="nameMax"
            autocomplete="off"
            [attr.aria-invalid]="showError('name')"
            [attr.aria-describedby]="showError('name') ? uid + '-name-error' : null"
          />
          @if (showError('name') && message('name'); as msg) {
            <p [id]="uid + '-name-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
        <div>
          <label [for]="uid + '-code'" class="field-label">{{ 'admin.categories.fields.code' | translate }}</label>
          <input
            [id]="uid + '-code'"
            class="input font-mono"
            formControlName="code"
            [attr.maxlength]="codeMax"
            autocomplete="off"
            spellcheck="false"
            [attr.aria-invalid]="showError('code')"
            [attr.aria-describedby]="uid + '-code-hint' + (showError('code') ? ' ' + uid + '-code-error' : '')"
          />
          <p [id]="uid + '-code-hint'" class="field-hint">
            {{ (category() ? 'admin.categories.fields.codeLocked' : 'admin.categories.fields.codeHint') | translate }}
          </p>
          @if (showError('code') && message('code'); as msg) {
            <p [id]="uid + '-code-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
      </div>

      <div>
        <label [for]="uid + '-description'" class="field-label">
          {{ 'admin.categories.fields.description' | translate }}
          <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
        </label>
        <textarea
          [id]="uid + '-description'"
          class="input min-h-20"
          formControlName="description"
          [attr.maxlength]="descriptionMax"
          [attr.aria-invalid]="showError('description')"
          [attr.aria-describedby]="showError('description') ? uid + '-description-error' : null"
        ></textarea>
        @if (showError('description') && message('description'); as msg) {
          <p [id]="uid + '-description-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
        }
      </div>

      <fieldset [attr.aria-describedby]="showError('icon') ? uid + '-icon-error' : null">
        <legend class="field-label">{{ 'admin.categories.fields.icon' | translate }}</legend>
        <div class="flex flex-wrap gap-2">
          @for (name of icons(); track name) {
            <label
              class="grid size-11 cursor-pointer place-items-center rounded-xl border border-line bg-surface text-ink-soft hover:bg-lavender has-[:checked]:border-brand-700 has-[:checked]:bg-lavender has-[:checked]:text-brand-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-700"
              [title]="name"
            >
              <input type="radio" class="sr-only" formControlName="icon" [value]="name" [attr.aria-label]="name" />
              <svg [lucideIcon]="name" [size]="20" aria-hidden="true"></svg>
            </label>
          }
        </div>
        @if (showError('icon') && message('icon'); as msg) {
          <p [id]="uid + '-icon-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
        }
      </fieldset>

      <div class="grid gap-4 sm:grid-cols-2">
        @if (kind() === 'events') {
          <div>
            <label [for]="uid + '-group'" class="field-label">{{ 'admin.categories.fields.group' | translate }}</label>
            <select [id]="uid + '-group'" class="input" formControlName="groupCode">
              @for (g of groups; track g) {
                <option [value]="g">{{ 'groups.' + g | translate }}</option>
              }
            </select>
          </div>
        }
        <div>
          <label [for]="uid + '-order'" class="field-label">{{ 'admin.categories.fields.sortOrder' | translate }}</label>
          <input
            [id]="uid + '-order'"
            class="input"
            type="number"
            inputmode="numeric"
            min="0"
            [attr.max]="sortMax"
            step="1"
            formControlName="sortOrder"
            [attr.aria-invalid]="showError('sortOrder')"
            [attr.aria-describedby]="uid + '-order-hint' + (showError('sortOrder') ? ' ' + uid + '-order-error' : '')"
          />
          <p [id]="uid + '-order-hint'" class="field-hint">{{ 'admin.categories.fields.sortOrderHint' | translate }}</p>
          @if (showError('sortOrder') && message('sortOrder'); as msg) {
            <p [id]="uid + '-order-error'" class="field-error">{{ msg.key | translate: msg.params }}</p>
          }
        </div>
      </div>

      <div class="flex flex-col gap-3">
        @if (kind() === 'events') {
          <label class="flex items-start gap-3">
            <input type="checkbox" class="mt-1 size-4 accent-brand-700" formControlName="trending" [attr.aria-describedby]="uid + '-trending-hint'" />
            <span>
              <span class="block text-sm font-semibold text-ink">{{ 'admin.categories.fields.trending' | translate }}</span>
              <span [id]="uid + '-trending-hint'" class="block text-sm text-ink-soft">{{ 'admin.categories.fields.trendingHint' | translate }}</span>
            </span>
          </label>
        }
        <label class="flex items-start gap-3">
          <input type="checkbox" class="mt-1 size-4 accent-brand-700" formControlName="active" [attr.aria-describedby]="uid + '-active-hint'" />
          <span>
            <span class="block text-sm font-semibold text-ink">{{ 'admin.categories.fields.active' | translate }}</span>
            <span [id]="uid + '-active-hint'" class="block text-sm text-ink-soft">{{ 'admin.categories.fields.activeHint' | translate }}</span>
          </span>
        </label>
      </div>

      @if (error(); as err) {
        <ev-admin-action-error [error]="err" (refresh)="refresh.emit()" />
      }

      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideIcon="loader-circle" [size]="18" class="animate-spin"></svg>
          } @else {
            <svg [lucideIcon]="category() ? 'save' : 'plus'" [size]="18"></svg>
          }
          {{ (category() ? 'admin.categories.save' : 'admin.categories.create') | translate }}
        </button>
        <button type="button" class="btn btn-ghost" [disabled]="saving()" (click)="cancelled.emit()">
          {{ 'common.cancel' | translate }}
        </button>
      </div>
    </form>
  `,
})
export class AdminCategoryForm implements OnInit {
  private static nextId = 0;
  private readonly api = inject(AdminToolsApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly kind = input.required<CategoryKind>();
  /** The category being edited; null adds a new one. */
  readonly category = input<AdminCategory | null>(null);
  /** Starting "order in lists" for a new category, so it lands at the end. */
  readonly nextSortOrder = input(0);
  readonly saved = output<AdminCategory>();
  readonly cancelled = output<void>();
  /** The list is out of date (for example someone else deleted this category). */
  readonly refresh = output<void>();

  protected readonly uid = `ev-admin-category-${AdminCategoryForm.nextId++}`;
  protected readonly groups = EVENT_GROUPS;
  protected readonly nameMax = CATEGORY_NAME_MAX;
  protected readonly codeMax = CATEGORY_CODE_MAX;
  protected readonly descriptionMax = CATEGORY_DESCRIPTION_MAX;
  protected readonly sortMax = CATEGORY_SORT_MAX;
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  /** The icon choices, with a category's own unlisted icon first so editing never drops it. */
  protected readonly icons = computed(() => {
    const current = this.category()?.icon;
    return current && !CATEGORY_ICON_CHOICES.includes(current) ? [current, ...CATEGORY_ICON_CHOICES] : CATEGORY_ICON_CHOICES;
  });

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, notBlank, Validators.maxLength(CATEGORY_NAME_MAX)]],
    code: ['', [Validators.required, codeCheck]],
    description: ['', Validators.maxLength(CATEGORY_DESCRIPTION_MAX)],
    icon: ['', Validators.required],
    groupCode: this.fb.control<EventGroup>('PERSONAL'),
    trending: [false],
    sortOrder: this.fb.control<number | null>(0, [
      Validators.required,
      Validators.min(0),
      Validators.max(CATEGORY_SORT_MAX),
      wholeNumber,
    ]),
    active: [true],
  });

  ngOnInit(): void {
    const c = this.category();
    if (c) {
      this.form.reset({
        name: c.name,
        code: c.code,
        description: c.description ?? '',
        icon: c.icon,
        groupCode: 'groupCode' in c ? c.groupCode : 'PERSONAL',
        trending: 'trending' in c ? c.trending : false,
        sortOrder: c.sortOrder,
        active: c.active,
      });
      // The code is the category's stable key: shown, but not editable.
      this.form.controls.code.disable();
    } else {
      this.form.controls.sortOrder.setValue(Math.min(Math.max(this.nextSortOrder(), 0), CATEGORY_SORT_MAX));
      // Suggest a code from the name until the admin types one of their own.
      this.form.controls.name.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((name) => {
        const code = this.form.controls.code;
        if (!code.dirty) {
          code.setValue(suggestCategoryCode(name));
        }
      });
    }
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus());
  }

  protected showError(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected message(name: Field): FieldMessage | null {
    const errors = this.form.controls[name].errors;
    switch (name) {
      case 'name':
        return describeErrors(errors, 'admin.categories.fields.nameRequired');
      case 'code':
        return describeErrors(errors, 'admin.categories.fields.codeRequired', {
          code: { key: 'admin.categories.fields.codePattern' },
          taken: { key: 'errors.CATEGORY_CODE_TAKEN' },
        });
      case 'icon':
        return describeErrors(errors, 'admin.categories.fields.iconRequired');
      case 'sortOrder': {
        const range: FieldMessage = { key: 'admin.categories.fields.sortOrderRequired', params: { max: CATEGORY_SORT_MAX } };
        return describeErrors(errors, range.key, { required: range, min: range, max: range, integer: range });
      }
      default:
        return describeErrors(errors, 'validation.invalid');
    }
  }

  protected save(): void {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('.ng-invalid:not(form):not(fieldset)')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const existing = this.category();
    const kind = this.kind();
    const common = {
      // An edit always sends the code the category already has: it can't change.
      code: existing ? existing.code : v.code,
      name: v.name.trim(),
      description: v.description.trim() || null,
      icon: v.icon,
      sortOrder: v.sortOrder ?? 0,
      active: v.active,
    };
    const call: Observable<AdminCategory> =
      kind === 'events'
        ? existing
          ? this.api.updateEventCategory(existing.id, { ...common, groupCode: v.groupCode, trending: v.trending })
          : this.api.createEventCategory({ ...common, groupCode: v.groupCode, trending: v.trending })
        : existing
          ? this.api.updateVendorCategory(existing.id, common)
          : this.api.createVendorCategory(common);
    this.saving.set(true);
    this.error.set(null);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (saved) => this.saved.emit(saved),
      error: (err: unknown) => {
        const e = toApiError(err);
        const code = this.form.controls.code;
        if (e.code === 'CATEGORY_CODE_TAKEN' && code.enabled) {
          code.setErrors({ taken: true });
          code.markAsTouched();
          this.host.nativeElement.querySelector<HTMLInputElement>(`#${this.uid}-code`)?.focus();
          return;
        }
        if (!applyServerErrors(this.form, e.fields)) {
          this.error.set(e);
        }
      },
    });
  }
}
