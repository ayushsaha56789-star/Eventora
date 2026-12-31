import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';

/** Quiet paper tints; the seed picks one so neighbouring tiles differ. */
const TINTS = ['bg-peach', 'bg-blush', 'bg-brand-50', 'bg-raised'];

/**
 * A category photo, or (when there is no image yet, or it fails to load) a quiet paper tint with
 * the category icon. Fills its parent, which sets the aspect ratio.
 */
@Component({
  selector: 'ev-category-visual',
  imports: [LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block size-full' },
  template: `
    @if (imageUrl() && !failed()) {
      <img
        [src]="imageUrl()"
        [alt]="alt()"
        width="900"
        height="675"
        [attr.loading]="eager() ? 'eager' : 'lazy'"
        [attr.fetchpriority]="eager() ? 'high' : null"
        decoding="async"
        class="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        (error)="failed.set(true)"
      />
    } @else {
      <div
        class="grid size-full place-items-center"
        [class]="tint()"
        [attr.role]="alt() ? 'img' : null"
        [attr.aria-label]="alt() || null"
      >
        <span
          class="grid place-items-center rounded-full border border-line bg-surface text-ink-soft"
          [class.size-16]="!compact()"
          [class.size-11]="compact()"
        >
          <svg [lucideIcon]="icon() || 'sparkles'" [size]="compact() ? 20 : 26" [strokeWidth]="1.5"></svg>
        </span>
      </div>
    }
  `,
})
export class CategoryVisual {
  readonly imageUrl = input<string | null>(null);
  readonly icon = input<string>('sparkles');
  /** Used to vary the fallback tint so neighbouring tiles differ. */
  readonly seed = input('');
  readonly alt = input('');
  readonly compact = input(false);
  readonly eager = input(false);

  protected readonly failed = signal(false);
  protected readonly tint = computed(() => {
    const seed = this.seed();
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    return TINTS[hash % TINTS.length];
  });
}
