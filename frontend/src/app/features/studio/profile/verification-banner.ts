import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VerificationStatus } from '../../../core/api/api.models';

/** Same colours and icons as the vendor dashboard's status card. */
const STATUS: Record<VerificationStatus, { icon: string; classes: string }> = {
  PENDING: { icon: 'hourglass', classes: 'border-warning/40 bg-warning-soft text-warning' },
  APPROVED: { icon: 'badge-check', classes: 'border-success/40 bg-success-soft text-success' },
  REJECTED: { icon: 'circle-x', classes: 'border-danger/40 bg-danger-soft text-danger' },
  SUSPENDED: { icon: 'shield', classes: 'border-danger/40 bg-danger-soft text-danger' },
};

/**
 * Where the business stands with the Eventora team: waiting for review, live (with a link to the
 * public page), or held back (contact support).
 */
@Component({
  selector: 'ev-verification-banner',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = style();
    <div class="flex flex-col gap-3 rounded-card border p-5 sm:flex-row sm:items-center" [class]="s.classes">
      <span class="grid size-11 shrink-0 place-items-center rounded-control bg-surface shadow-card">
        <svg [lucideIcon]="s.icon" [size]="18"></svg>
      </span>
      <div class="min-w-0 flex-1">
        <p class="font-medium">{{ 'studioProfile.status.' + status() + '.title' | translate }}</p>
        <p class="mt-1 text-sm text-ink-soft">{{ 'studioProfile.status.' + status() + '.body' | translate }}</p>
      </div>
      @if (status() === 'APPROVED') {
        <a [routerLink]="['/vendors', slug()]" target="_blank" rel="noopener" class="btn btn-secondary btn-sm shrink-0 self-start sm:self-center">
          <svg lucideIcon="eye" [size]="16"></svg>
          {{ 'studioProfile.status.viewPublic' | translate }}
          <svg lucideIcon="external-link" [size]="16" class="text-ink-mute"></svg>
          <span class="sr-only">{{ 'common.newTab' | translate }}</span>
        </a>
      }
    </div>
  `,
})
export class VerificationBanner {
  readonly status = input.required<VerificationStatus>();
  readonly slug = input.required<string>();

  protected readonly style = computed(() => STATUS[this.status()]);
}
