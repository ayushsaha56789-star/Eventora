import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Eventora wordmark with its confetti mark. Purely decorative unless `label` is shown. */
@Component({
  selector: 'ev-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex items-center gap-2">
      <svg
        viewBox="0 0 40 40"
        [attr.width]="size()"
        [attr.height]="size()"
        aria-hidden="true"
        class="shrink-0"
      >
        <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="#6546A5" stroke="#25232B" stroke-width="3" />
        <path d="M12 27.5 20 11l8 16.5" fill="none" stroke="#FFF9F3" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M15.2 21.5h9.6" stroke="#FFF9F3" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="30.5" cy="10" r="2.6" fill="#F8DDE8" />
        <circle cx="9.5" cy="31" r="2" fill="#FFE5D5" />
      </svg>
      @if (showWordmark()) {
        <span
          class="font-display text-[1.375rem] leading-none font-semibold tracking-tight"
          [class.text-ink]="tone() === 'dark'"
          [class.text-cream]="tone() === 'light'"
          >Eventora</span
        >
      }
    </span>
  `,
})
export class Logo {
  readonly size = input(34);
  readonly showWordmark = input(true);
  readonly tone = input<'dark' | 'light'>('dark');
}
