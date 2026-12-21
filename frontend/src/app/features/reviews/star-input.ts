import { ChangeDetectionStrategy, Component, ElementRef, computed, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { STAR_COUNT } from './rating-stars';

/**
 * Picks a rating from 1 to 5 stars. Underneath it is a native radio group, so Tab enters it once,
 * the arrow keys move between the stars and Space picks one, exactly like any other radio group.
 * Each star is named "4 out of 5: Great" for screen readers.
 */
@Component({
  selector: 'ev-star-input',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => StarInput), multi: true }],
  host: { class: 'block' },
  template: `
    <div
      role="radiogroup"
      class="flex flex-wrap items-center gap-x-4 gap-y-2"
      [attr.aria-labelledby]="labelledBy()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-invalid]="invalid()"
      aria-required="true"
    >
      <div class="flex" (mouseleave)="hovered.set(null)">
        @for (n of stars; track n) {
          <label
            class="group grid size-11 cursor-pointer place-items-center rounded-2xl transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-brand-600 has-[:disabled]:cursor-not-allowed"
            (mouseenter)="hovered.set(n)"
          >
            <input
              type="radio"
              class="sr-only"
              [name]="name()"
              [value]="n"
              [checked]="value() === n"
              [disabled]="disabled()"
              (change)="pick(n)"
              (blur)="touched()"
            />
            <svg
              lucideIcon="star"
              [size]="30"
              aria-hidden="true"
              class="transition-transform duration-200 group-hover:scale-110"
              [class]="shown() >= n ? 'fill-current text-warning' : 'text-ink-mute/70'"
            ></svg>
            <span class="sr-only">{{ 'reviews.stars.option' | translate: { n: n, word: ('reviews.stars.word.' + n | translate) } }}</span>
          </label>
        }
      </div>
      <span class="min-h-6 text-sm font-bold text-ink" aria-hidden="true">
        @if (shown() > 0) {
          {{ 'reviews.stars.word.' + shown() | translate }}
        } @else {
          <span class="font-medium text-ink-mute">{{ 'reviews.stars.pick' | translate }}</span>
        }
      </span>
    </div>
  `,
})
export class StarInput implements ControlValueAccessor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The radio group's name; unique on the page. */
  readonly name = input.required<string>();
  readonly labelledBy = input<string | null>(null);
  readonly describedBy = input<string | null>(null);
  readonly invalid = input(false);

  protected readonly stars = Array.from({ length: STAR_COUNT }, (_, i) => i + 1);
  protected readonly value = signal<number | null>(null);
  protected readonly hovered = signal<number | null>(null);
  protected readonly disabled = signal(false);
  /** The hovered star previews; otherwise the picked one shows. */
  protected readonly shown = computed(() => this.hovered() ?? this.value() ?? 0);

  private onChange: (value: number | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: number | null): void {
    this.value.set(typeof value === 'number' ? value : null);
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  /** Focuses the picked star, or the first one. */
  focus(): void {
    const inputs = this.host.nativeElement.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    const checked = Array.from(inputs).find((i) => i.checked);
    (checked ?? inputs[0])?.focus();
  }

  protected pick(n: number): void {
    this.value.set(n);
    this.onChange(n);
  }

  protected touched(): void {
    this.onTouched();
  }
}
