import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError } from '../../core/api/api-error';

/** Friendly error panel for a failed request, with an optional retry button. */
@Component({
  selector: 'ev-error-state',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      role="alert"
      class="flex flex-col items-center gap-3 rounded-card border border-danger/25 bg-danger-soft/60 px-6 py-8 text-center"
    >
      <span class="grid size-11 place-items-center rounded-full border border-danger/20 bg-surface text-danger">
        <svg lucideIcon="circle-x" [size]="20"></svg>
      </span>
      <p class="font-medium text-ink">{{ titleKey() | translate }}</p>
      <p class="max-w-md text-sm text-ink-soft">{{ messageKey() | translate }}</p>
      @if (error()?.requestId; as requestId) {
        <p class="text-xs text-ink-mute">{{ 'errors.reference' | translate: { id: requestId } }}</p>
      }
      @if (retryable()) {
        <button type="button" class="btn btn-secondary btn-sm mt-1" (click)="retry.emit()">
          <svg lucideIcon="refresh-cw" [size]="16"></svg>
          {{ 'common.retry' | translate }}
        </button>
      }
    </div>
  `,
})
export class ErrorState {
  readonly error = input<ApiError | null>(null);
  readonly titleKey = input('errors.loadTitle');
  readonly retryable = input(true);
  readonly retry = output<void>();

  protected readonly messageKey = computed(() => {
    const code = this.error()?.code;
    return code === 'NETWORK' ? 'errors.NETWORK' : 'errors.loadBody';
  });
}

/** Shown when a list has no items. */
@Component({
  selector: 'ev-empty-state',
  imports: [LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-col items-center gap-3 rounded-card border border-dashed border-edge bg-surface px-6 py-12 text-center"
    >
      <span class="grid size-12 place-items-center rounded-full bg-raised text-ink-soft">
        <svg [lucideIcon]="icon()" [size]="22" [strokeWidth]="1.5"></svg>
      </span>
      <p class="font-display text-xl font-medium text-ink">{{ heading() }}</p>
      @if (body()) {
        <p class="max-w-md text-sm text-ink-soft">{{ body() }}</p>
      }
      <ng-content />
    </div>
  `,
})
export class EmptyState {
  readonly heading = input.required<string>();
  readonly body = input('');
  readonly icon = input('search');
}

/** A form-level alert (for example a failed sign-in). */
@Component({
  selector: 'ev-form-alert',
  imports: [LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      role="alert"
      class="flex items-start gap-3 rounded-control border px-4 py-3 text-sm"
      [class]="
        tone() === 'danger'
          ? 'border-danger/30 bg-danger-soft text-danger'
          : tone() === 'success'
            ? 'border-success/30 bg-success-soft text-success'
            : 'border-brand-200 bg-brand-50 text-brand-800'
      "
    >
      <svg
        class="mt-0.5 shrink-0"
        [lucideIcon]="tone() === 'danger' ? 'circle-exclamation-point' : tone() === 'success' ? 'circle-check' : 'info'"
        [size]="18"
      ></svg>
      <div class="min-w-0"><ng-content /></div>
    </div>
  `,
})
export class FormAlert {
  readonly tone = input<'danger' | 'success' | 'info'>('danger');
}
