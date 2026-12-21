import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/** Eventora wordmark with its confetti mark, in the current theme's gradient. Decorative. */
@Component({
  selector: 'ev-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="group/logo inline-flex items-center gap-2">
      <svg
        viewBox="0 0 40 40"
        [attr.width]="size()"
        [attr.height]="size()"
        aria-hidden="true"
        class="shrink-0 transition-transform duration-500 ease-(--ease-spring) group-hover/logo:-rotate-6"
      >
        <defs>
          <linearGradient [attr.id]="gradientId" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style="stop-color: var(--color-brand-600)" />
            <stop offset="1" style="stop-color: var(--color-accent-600)" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="38" rx="12" [attr.fill]="'url(#' + gradientId + ')'" />
        <path d="M12 27.5 20 11l8 16.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M15.2 21.5h9.6" stroke="#fff" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="30.5" cy="10" r="2.6" style="fill: var(--color-pop-400)" />
        <circle cx="9.5" cy="31" r="2" fill="#fff" opacity="0.85" />
      </svg>
      @if (showWordmark()) {
        <span class="font-display text-[1.45rem] leading-none font-extrabold tracking-[-0.04em] text-ink">Eventora</span>
      }
    </span>
  `,
})
export class Logo {
  readonly size = input(34);
  readonly showWordmark = input(true);
  protected readonly gradientId = `ev-logo-grad-${nextId++}`;
}
