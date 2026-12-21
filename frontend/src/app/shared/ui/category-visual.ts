import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';

const GRADIENTS = [
  'from-blush via-lavender to-peach',
  'from-peach via-blush to-lavender',
  'from-lavender via-brand-100 to-blush',
  'from-peach-strong/70 via-peach to-cream',
  'from-brand-200 via-lavender to-blush',
  'from-blush-strong/70 via-blush to-peach',
];

/**
 * A category photo, or (when there is no image yet, or it fails to load) a soft brand gradient with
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
        class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
        (error)="failed.set(true)"
      />
    } @else {
      <div
        class="grid size-full place-items-center bg-linear-to-br"
        [class]="gradient()"
        [attr.role]="alt() ? 'img' : null"
        [attr.aria-label]="alt() || null"
      >
        <span
          class="grid place-items-center rounded-full border-2 border-edge bg-surface text-brand-700 shadow-pop-sm"
          [class.size-16]="!compact()"
          [class.size-11]="compact()"
        >
          <svg [lucideIcon]="icon() || 'sparkles'" [size]="compact() ? 22 : 30" [strokeWidth]="1.8"></svg>
        </span>
      </div>
    }
  `,
})
export class CategoryVisual {
  readonly imageUrl = input<string | null>(null);
  readonly icon = input<string>('sparkles');
  /** Used to vary the fallback gradient so neighbouring tiles differ. */
  readonly seed = input('');
  readonly alt = input('');
  readonly compact = input(false);
  readonly eager = input(false);

  protected readonly failed = signal(false);
  protected readonly gradient = computed(() => {
    const seed = this.seed();
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    return GRADIENTS[hash % GRADIENTS.length];
  });
}
