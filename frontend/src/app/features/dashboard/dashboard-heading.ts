import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { DemoBadge } from '../../shared/ui/demo-badge';

export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? '').trim().split(/\s+/)[0] ?? '';
}

/** Page title block used at the top of every dashboard page. */
@Component({
  selector: 'ev-dashboard-heading',
  imports: [TranslatePipe, DemoBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
          {{ title() }}
        </h1>
        @if (lead()) {
          <p class="mt-2 max-w-2xl text-ink-soft">{{ lead() }}</p>
        }
      </div>
      <ng-content />
    </div>
    @if (auth.user()?.demo) {
      <p class="mt-5 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed border-edge/30 bg-peach/60 px-4 py-3 text-sm text-ink-soft">
        <ev-demo-badge />
        {{ 'dash.demoAccount' | translate }}
      </p>
    }
  `,
})
export class DashboardHeading {
  protected readonly auth = inject(AuthService);
  readonly title = input.required<string>();
  readonly lead = input('');
}
