import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AppStatusService } from './app-status.service';

/**
 * Banners at the bottom of every page for the installed app: offline, a new version ready, or a
 * broken cached copy. The live region is always in the page so screen readers announce changes.
 */
@Component({
  selector: 'ev-app-status',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4' },
  template: `
    <div role="status" aria-live="polite" class="grid w-full max-w-md gap-2">
      @if (status.broken()) {
        <div
          data-testid="app-broken"
          class="pointer-events-auto flex items-start gap-3 rounded-control border border-line bg-danger-soft px-4 py-3 text-sm text-ink shadow-pop-sm"
        >
          <svg lucideIcon="circle-exclamation-point" [size]="18" class="mt-0.5 shrink-0 text-danger"></svg>
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ 'pwa.broken.title' | translate }}</p>
            <p class="text-ink-soft">{{ 'pwa.broken.body' | translate }}</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm shrink-0" (click)="status.reload()">
            {{ 'pwa.reload' | translate }}
          </button>
        </div>
      } @else if (status.updateReady()) {
        <div
          data-testid="app-update"
          class="pointer-events-auto flex items-start gap-3 rounded-control border border-line bg-surface px-4 py-3 text-sm text-ink shadow-pop-sm"
        >
          <svg lucideIcon="refresh-cw" [size]="18" class="mt-0.5 shrink-0 text-ink-mute"></svg>
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ 'pwa.update.title' | translate }}</p>
            <p class="text-ink-soft">{{ 'pwa.update.body' | translate }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button type="button" class="btn btn-primary btn-sm" (click)="status.reload()">
                {{ 'pwa.reload' | translate }}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" (click)="status.dismissUpdate()">
                {{ 'pwa.update.later' | translate }}
              </button>
            </div>
          </div>
        </div>
      }
      @if (!status.online()) {
        <div
          data-testid="app-offline"
          class="pointer-events-auto flex items-start gap-3 rounded-control border border-line bg-surface px-4 py-3 text-sm text-ink shadow-pop-sm"
        >
          <svg lucideIcon="wifi-off" [size]="18" class="mt-0.5 shrink-0 text-ink-soft"></svg>
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ 'pwa.offline.title' | translate }}</p>
            <p class="text-ink-soft">{{ 'pwa.offline.body' | translate }}</p>
          </div>
        </div>
      }
    </div>
  `,
})
export class AppStatus {
  protected readonly status = inject(AppStatusService);
}
