import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * An on/off switch for "customers can book this" (a service or a package). The visible label stays
 * the same whichever way it is set (screen readers hear the state from `aria-checked`); the item's
 * name is added for screen readers so a page with many switches still makes sense.
 * It only asks: the parent saves, then sets `checked` from the server's answer.
 */
@Component({
  selector: 'ev-active-switch',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <button
      type="button"
      role="switch"
      class="group inline-flex min-h-9 items-center gap-2 rounded-full py-1 pr-1 pl-1 text-sm font-semibold text-ink transition-colors hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-70"
      [attr.id]="switchId()"
      [attr.aria-checked]="checked()"
      [attr.aria-busy]="busy()"
      [attr.aria-describedby]="describedBy()"
      [disabled]="busy() || disabled()"
      (click)="toggled.emit(!checked())"
    >
      <span
        class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors duration-200 motion-reduce:transition-none"
        [class]="checked() ? 'border-success-strong bg-success-strong' : 'border-edge/40 bg-line'"
        aria-hidden="true"
      >
        <span
          class="grid size-4.5 place-items-center rounded-full bg-surface shadow-card transition-transform duration-200 motion-reduce:transition-none"
          [class]="checked() ? 'translate-x-5 text-success-strong' : 'translate-x-0.5 text-ink-mute'"
        >
          @if (busy()) {
            <svg lucideIcon="loader-circle" [size]="12" class="animate-spin"></svg>
          } @else if (checked()) {
            <svg lucideIcon="check" [size]="12"></svg>
          }
        </span>
      </span>
      <span>{{ labelKey() | translate }}</span>
      @if (name()) {
        <span class="sr-only">: {{ name() }}</span>
      }
    </button>
  `,
})
export class ActiveSwitch {
  readonly checked = input.required<boolean>();
  /** The service or package this switch is for, read out after the label. */
  readonly name = input('');
  readonly labelKey = input('studioServices.switch.label');
  readonly busy = input(false);
  readonly disabled = input(false);
  readonly switchId = input<string | null>(null);
  readonly describedBy = input<string | null>(null);
  /** The value the user asked for. */
  readonly toggled = output<boolean>();
}
