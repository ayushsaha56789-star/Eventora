import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  forwardRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { PROFILE_LIMITS } from '../../../core/api/studio.models';
import { FieldMessage } from '../../../shared/forms/validators';
import { AREA_MAX_LENGTH } from './profile-form';

/**
 * Service areas as removable chips with an "Add" field (Enter adds too). A form control holding
 * `string[]`. Refuses blanks, duplicates (any case), the base city and more than 20 areas, and
 * says why next to the field.
 */
@Component({
  selector: 'ev-area-chips',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AreaChips), multi: true }],
  template: `
    <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-2 sm:flex-row">
        <input
          #field
          [id]="inputId()"
          class="input"
          [value]="draft()"
          (input)="onDraft(field.value)"
          (keydown.enter)="add($event)"
          (blur)="onTouched()"
          [attr.list]="listId() || null"
          [attr.maxlength]="areaMax"
          autocomplete="off"
          enterkeyhint="done"
          [disabled]="disabled() || full()"
          [placeholder]="(full() ? 'studioProfile.areas.full' : 'studioProfile.areas.placeholder') | translate: { max: max }"
          [attr.aria-invalid]="invalid() || problem() !== null"
          [attr.aria-describedby]="describedByIds()"
        />
        <button type="button" class="btn btn-secondary shrink-0" (click)="add()" [disabled]="disabled() || full()">
          <svg lucideIcon="plus" [size]="18"></svg>
          {{ 'studioProfile.areas.add' | translate }}
        </button>
      </div>
      @if (problem(); as p) {
        <p [id]="inputId() + '-problem'" class="field-error -mt-1">{{ p.key | translate: p.params }}</p>
      }
      @if (areas().length > 0) {
        <ul class="flex flex-wrap gap-2" [attr.aria-label]="'studioProfile.areas.listLabel' | translate: { count: areas().length, max: max }">
          @for (area of areas(); track area; let i = $index) {
            <li class="chip animate-pop-in py-1 pr-1 pl-3 motion-reduce:animate-none">
              <svg lucideIcon="map-pin" [size]="14" class="text-brand-700"></svg>
              <span class="max-w-48 truncate">{{ area }}</span>
              <button
                type="button"
                class="grid size-7 cursor-pointer place-items-center rounded-full text-ink-soft transition-colors hover:bg-lavender hover:text-ink"
                [attr.aria-label]="'studioProfile.areas.remove' | translate: { area: area }"
                [disabled]="disabled()"
                (click)="remove(i)"
              >
                <svg lucideIcon="x" [size]="14"></svg>
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="flex items-center gap-2 text-sm text-ink-mute">
          <svg lucideIcon="compass" [size]="16"></svg>
          {{ 'studioProfile.areas.none' | translate }}
        </p>
      }
      <p class="sr-only" aria-live="polite">
        @if (announcement(); as a) {
          {{ a.key | translate: a.params }}
        }
      </p>
    </div>
  `,
})
export class AreaChips implements ControlValueAccessor {
  readonly inputId = input.required<string>();
  /** Id of a `<datalist>` with city suggestions. */
  readonly listId = input('');
  /** The base city can't also be a service area. */
  readonly baseCity = input('');
  /** The form control's own error (for example from the server). */
  readonly invalid = input(false);
  /** Hint or error ids from the page, read along with the field. */
  readonly describedBy = input<string | null>(null);

  protected readonly max = PROFILE_LIMITS.serviceAreas;
  protected readonly areaMax = AREA_MAX_LENGTH;
  protected readonly areas = signal<string[]>([]);
  protected readonly draft = signal('');
  protected readonly problem = signal<FieldMessage | null>(null);
  protected readonly announcement = signal<FieldMessage | null>(null);
  protected readonly disabled = signal(false);
  protected readonly full = computed(() => this.areas().length >= this.max);
  protected readonly describedByIds = computed(() => {
    const ids = [this.problem() ? `${this.inputId()}-problem` : null, this.describedBy()].filter((id) => !!id);
    return ids.length > 0 ? ids.join(' ') : null;
  });

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private onChange: (value: string[]) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  writeValue(value: string[] | null): void {
    this.areas.set(value ? [...value] : []);
    this.problem.set(null);
  }

  registerOnChange(fn: (value: string[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected onDraft(value: string): void {
    this.draft.set(value);
    this.problem.set(null);
  }

  protected add(event?: Event): void {
    // Enter adds the area instead of submitting the whole form.
    event?.preventDefault();
    const area = this.draft().trim().replace(/\s+/g, ' ');
    if (area === '') {
      return;
    }
    const lower = area.toLocaleLowerCase();
    if (area.length > AREA_MAX_LENGTH) {
      this.problem.set({ key: 'studioProfile.validation.areaTooLong', params: { max: AREA_MAX_LENGTH } });
    } else if (this.baseCity().trim().toLocaleLowerCase() === lower) {
      this.problem.set({ key: 'studioProfile.validation.areaIsBase', params: { area } });
    } else if (this.areas().some((a) => a.toLocaleLowerCase() === lower)) {
      this.problem.set({ key: 'studioProfile.validation.areaDuplicate', params: { area } });
    } else if (this.full()) {
      this.problem.set({ key: 'studioProfile.validation.areasMax', params: { max: this.max } });
    } else {
      const next = [...this.areas(), area];
      this.commit(next, { key: 'studioProfile.areas.added', params: { area } });
      this.draft.set('');
      this.field().nativeElement.value = '';
    }
  }

  protected remove(index: number): void {
    const area = this.areas()[index];
    this.commit(
      this.areas().filter((_, i) => i !== index),
      { key: 'studioProfile.areas.removed', params: { area } },
    );
    this.problem.set(null);
    // The chip's button is gone; carry on from the field.
    this.field().nativeElement.focus();
  }

  private commit(next: string[], announcement: FieldMessage): void {
    this.areas.set(next);
    this.onChange(next);
    this.onTouched();
    this.announcement.set(announcement);
  }
}
