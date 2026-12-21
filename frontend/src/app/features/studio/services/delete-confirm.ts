import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, isEndpointPending } from '../../../core/api/api-error';
import { ActionErrorAlert } from '../../bookings/booking-action';
import { IN_USE_CODES } from './services-helpers';

/**
 * The inline "Are you sure?" row for deleting a service or a package. When the server refuses
 * because a booking uses it, the same box explains why and offers "Pause instead".
 */
@Component({
  selector: 'ev-delete-confirm',
  imports: [LucideDynamicIcon, TranslatePipe, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-col gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-3 motion-safe:animate-pop-in" (keydown.escape)="cancel()">
      <p [id]="questionId()" tabindex="-1" class="flex items-start gap-2 text-sm font-semibold text-danger outline-none">
        <svg lucideIcon="trash-2" [size]="16" class="mt-0.5 shrink-0" aria-hidden="true"></svg>
        <span class="min-w-0">{{ question() }}</span>
      </p>

      @if (error(); as err) {
        @if (pending()) {
          <p role="alert" class="flex items-start gap-2 rounded-xl bg-surface px-3 py-2 text-sm text-ink-soft">
            <svg lucideIcon="hourglass" [size]="16" class="mt-0.5 shrink-0 text-brand-700" aria-hidden="true"></svg>
            <span><span class="font-bold text-ink">{{ 'studioServices.form.notDeleted' | translate }}</span> {{ 'pending.body' | translate }}</span>
          </p>
        } @else if (inUse()) {
          <div role="alert" class="flex flex-col gap-3 rounded-xl bg-surface p-3 text-sm">
            <p class="flex items-start gap-2 font-medium text-ink">
              <svg lucideIcon="circle-exclamation-point" [size]="16" class="mt-0.5 shrink-0 text-danger" aria-hidden="true"></svg>
              {{ err.i18nKey | translate: { fallback: err.message } }}
            </p>
            @if (active()) {
              <button type="button" class="btn btn-secondary btn-sm self-start" [disabled]="locked()" (click)="pauseInstead.emit()">
                @if (pausing()) {
                  <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                } @else {
                  <svg lucideIcon="circle-pause" [size]="16"></svg>
                }
                {{ 'studioServices.delete.pauseInstead' | translate }}
              </button>
            } @else {
              <p class="text-ink-soft">{{ 'studioServices.delete.alreadyPaused' | translate }}</p>
            }
          </div>
        } @else {
          <ev-action-error [error]="err" />
        }
      }

      <div class="flex flex-wrap gap-2">
        @if (!inUse()) {
          <button type="button" class="btn btn-sm bg-danger-strong text-white" [disabled]="locked()" (click)="confirmed.emit()">
            @if (deleting()) {
              <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
              {{ 'studioServices.delete.deleting' | translate }}
            } @else {
              {{ 'studioServices.delete.yes' | translate }}
            }
          </button>
        }
        <button type="button" class="btn btn-ghost btn-sm" [disabled]="locked()" (click)="cancel()">
          {{ (inUse() ? 'studioServices.delete.close' : 'studioServices.delete.keep') | translate }}
        </button>
      </div>
    </div>
  `,
})
export class DeleteConfirm {
  /** Already translated, e.g. "Delete the package “Full Night”? This can't be undone." */
  readonly question = input.required<string>();
  readonly questionId = input.required<string>();
  readonly error = input<ApiError | null>(null);
  /** Whether the item is live now (so "Pause instead" makes sense). */
  readonly active = input(true);
  readonly deleting = input(false);
  readonly pausing = input(false);
  /** Any call running on the page: the buttons wait for it. */
  readonly locked = input(false);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
  readonly pauseInstead = output<void>();

  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly inUse = computed(() => IN_USE_CODES.has(this.error()?.code ?? ''));

  protected cancel(): void {
    if (!this.locked()) {
      this.cancelled.emit();
    }
  }
}
