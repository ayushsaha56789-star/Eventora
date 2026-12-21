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
      class="badge border border-edge/80 bg-peach text-ink uppercase"
      [attr.title]="'demo.tooltip' | translate"
    >
      {{ 'demo.badge' | translate }}
    </span>
  `,
})
export class DemoBadge {}
