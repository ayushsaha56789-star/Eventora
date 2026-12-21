import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { localeOf } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';

export const STAR_COUNT = 5;

/** A rating such as 4.5 in the current language ("4.5"), at most one decimal. */
export function formatRating(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(value);
}

/**
 * A rating shown as five stars, filled up to the value (4.5 fills four and a half). Screen readers
 * hear "4.5 out of 5"; the stars themselves are decoration. Filled stars are solid and the rest
 * are outlines, so the value reads without colour.
 */
@Component({
  selector: 'ev-rating-stars',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex align-middle' },
  template: `
    <span
      role="img"
      class="relative inline-flex"
      [attr.aria-label]="value() === null ? ('reviews.stars.none' | translate) : ('reviews.stars.label' | translate: { value: label() })"
    >
      <span class="flex text-ink-mute/70" aria-hidden="true">
        @for (n of stars; track n) {
          <svg lucideIcon="star" [size]="size()" class="shrink-0"></svg>
        }
      </span>
      <span class="absolute inset-y-0 left-0 flex overflow-hidden text-warning" [style.width.%]="percent()" aria-hidden="true">
        @for (n of stars; track n) {
          <svg lucideIcon="star" [size]="size()" class="shrink-0 fill-current"></svg>
        }
      </span>
    </span>
  `,
})
export class RatingStars {
  private readonly language = inject(LanguageService);

  /** 0–5, or null when there is no rating yet. */
  readonly value = input<number | null>(null);
  readonly size = input(16);

  protected readonly stars = Array.from({ length: STAR_COUNT }, (_, i) => i + 1);
  protected readonly percent = computed(() => {
    const v = this.value();
    return v === null ? 0 : (Math.min(Math.max(v, 0), STAR_COUNT) / STAR_COUNT) * 100;
  });
  protected readonly label = computed(() => {
    const v = this.value();
    return v === null ? '' : formatRating(v, localeOf(this.language.current()));
  });
}
