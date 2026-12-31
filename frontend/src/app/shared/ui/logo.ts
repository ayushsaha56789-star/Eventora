import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Eventora wordmark with its mark: a tent-shaped "A" on a solid tile in the theme's brand colour,
 * with one marigold dot. Decorative.
 */
@Component({
  selector: 'ev-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 40 40" [attr.width]="size()" [attr.height]="size()" aria-hidden="true" class="shrink-0">
        <rect width="40" height="40" rx="10" style="fill: var(--color-brand-600)" />
        <path
          d="M12 28 20 11.5 28 28"
          fill="none"
          stroke="#fff"
          stroke-width="3"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path d="M15.4 22.2h9.2" stroke="#fff" stroke-width="3" stroke-linecap="round" />
        <circle cx="30.5" cy="10" r="2.75" style="fill: var(--color-pop-400)" />
      </svg>
      @if (showWordmark()) {
        <span class="font-display text-[1.375rem] leading-none font-semibold tracking-[-0.01em] text-ink">Eventora</span>
      }
    </span>
  `,
})
export class Logo {
  readonly size = input(32);
  readonly showWordmark = input(true);
}
