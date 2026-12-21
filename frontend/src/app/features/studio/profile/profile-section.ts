import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';

/** One card of the profile form: an icon, a heading, a short lead and the fields. */
@Component({
  selector: 'ev-profile-section',
  imports: [LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="card p-5 sm:p-6" [attr.aria-labelledby]="headingId()">
      <header class="mb-5 flex items-start gap-3">
        <span
          class="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-to-br text-white shadow-pop-sm"
          [class]="tone()"
          aria-hidden="true"
        >
          <svg [lucideIcon]="icon()" [size]="20"></svg>
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 [id]="headingId()" class="font-display text-xl leading-tight font-semibold text-ink">{{ heading() }}</h3>
            <ng-content select="[sectionBadge]" />
          </div>
          @if (lead()) {
            <p class="mt-1 text-sm text-ink-soft">{{ lead() }}</p>
          }
        </div>
      </header>
      <div class="flex flex-col gap-5">
        <ng-content />
      </div>
    </section>
  `,
})
export class ProfileSection {
  readonly headingId = input.required<string>();
  /** Already translated. */
  readonly heading = input.required<string>();
  readonly lead = input('');
  readonly icon = input('sparkles');
  /** Gradient stops for the icon tile. */
  readonly tone = input('from-brand-600 to-accent-600');
}
