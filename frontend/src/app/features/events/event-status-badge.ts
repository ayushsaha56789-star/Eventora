import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EventStatus } from '../../core/api/api.models';

const TONES: Record<EventStatus, string> = {
  PLANNING: 'bg-lavender text-brand-700',
  CONFIRMED: 'bg-success-soft text-success',
  COMPLETED: 'bg-success-strong text-white',
  CANCELLED: 'bg-danger-soft text-danger',
};

@Component({
  selector: 'ev-event-status',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `<span class="badge" [class]="tone()">{{ 'events.status.' + status() | translate }}</span>`,
})
export class EventStatusBadge {
  readonly status = input.required<EventStatus>();
  protected readonly tone = computed(() => TONES[this.status()] ?? 'bg-cream text-ink');
}
