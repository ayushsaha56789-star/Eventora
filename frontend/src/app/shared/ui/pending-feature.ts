import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Shown in place of a feature whose server endpoint is not live yet (see `isEndpointPending`).
 * It says so plainly; nothing on the page pretends to save.
 */
@Component({
  selector: 'ev-pending-feature',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      role="status"
      class="flex flex-col items-center gap-3 rounded-card border border-dashed border-edge bg-surface px-6 py-12 text-center"
    >
      <span class="grid size-12 place-items-center rounded-full bg-raised text-ink-soft">
        <svg [lucideIcon]="icon()" [size]="22" [strokeWidth]="1.5"></svg>
      </span>
      <span class="badge bg-brand-50 text-brand-700">{{ 'pending.badge' | translate }}</span>
      <p class="font-display text-xl font-medium text-ink">{{ heading() || ('pending.title' | translate) }}</p>
      <p class="max-w-md text-sm text-ink-soft">{{ 'pending.body' | translate }}</p>
      <ng-content />
    </div>
  `,
})
export class PendingFeature {
  readonly icon = input('hourglass');
  /** Already translated; defaults to the generic heading. */
  readonly heading = input('');
}
