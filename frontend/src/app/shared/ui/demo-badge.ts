import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Marks fictional sample data so it can never be mistaken for a real business or price. */
@Component({
  selector: 'ev-demo-badge',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <span
      class="badge border border-peach-strong/60 bg-peach text-ink-soft"
      [attr.title]="'demo.tooltip' | translate"
    >
      {{ 'demo.badge' | translate }}
    </span>
  `,
})
export class DemoBadge {}
