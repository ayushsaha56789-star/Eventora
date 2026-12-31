import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { NoticeService } from '../../core/notice/notice.service';

/**
 * Shows the current {@link NoticeService} message. The live region is always in the page so screen
 * readers announce each new message.
 */
@Component({
  selector: 'ev-notice-outlet',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-4' },
  template: `
    <div aria-live="polite" aria-atomic="true" class="w-full max-w-md">
      @if (notices.current(); as n) {
        <div
          class="pointer-events-auto flex items-start gap-3 rounded-control border border-line px-4 py-3 text-sm font-medium shadow-pop"
          [class]="n.tone === 'danger' ? 'bg-danger-soft text-ink' : n.tone === 'success' ? 'bg-success-soft text-ink' : 'bg-surface text-ink'"
        >
          <svg
            class="mt-0.5 shrink-0"
            [class]="n.tone === 'danger' ? 'text-danger' : n.tone === 'success' ? 'text-success' : 'text-brand-700'"
            [lucideIcon]="n.tone === 'danger' ? 'circle-exclamation-point' : n.tone === 'success' ? 'circle-check' : 'info'"
            [size]="18"
          ></svg>
          <p class="min-w-0 flex-1">
            {{ n.key | translate: n.params }}
            @if (n.action; as action) {
              <a
                [routerLink]="action.link"
                [queryParams]="action.queryParams"
                class="ml-1 font-medium text-brand-700 underline underline-offset-2"
                (click)="notices.dismiss(n.id)"
                >{{ action.key | translate }}</a
              >
            }
          </p>
          <button
            type="button"
            class="-m-1 grid size-7 shrink-0 place-items-center rounded-md text-ink-mute hover:bg-ink/10 hover:text-ink"
            [attr.aria-label]="'common.dismiss' | translate"
            (click)="notices.dismiss(n.id)"
          >
            <svg lucideIcon="x" [size]="15"></svg>
          </button>
        </div>
      }
    </div>
  `,
})
export class NoticeOutlet {
  protected readonly notices = inject(NoticeService);
}
