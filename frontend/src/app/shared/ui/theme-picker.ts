import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { THEME_NAMES, THEME_SWATCHES, ThemeName } from '../../core/theme/theme-colors';
import { RevealOrigin, THEME_MODES, ThemeMode, ThemeService } from '../../core/theme/theme.service';

const MODE_ICONS: Record<ThemeMode, string> = { light: 'sun', dark: 'moon', system: 'monitor' };

let nextId = 0;

/**
 * Light / dark / auto plus the colour theme. In the header it is a button that opens a small
 * panel; `inline` renders the panel's controls directly (mobile menu, settings).
 * Both groups are native radio buttons, so arrow keys and screen readers work as expected.
 */
@Component({
  selector: 'ev-theme-picker',
  imports: [NgTemplateOutlet, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative block',
    '(document:keydown.escape)': 'close(true)',
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    <ng-template #controls>
      <fieldset>
        <legend class="mb-2 text-xs font-extrabold tracking-wider text-ink-mute uppercase">
          {{ 'theme.modeLabel' | translate }}
        </legend>
        <div class="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-cream p-1">
          @for (m of modes; track m) {
            <label
              class="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-bold text-ink-soft transition-colors hover:text-ink has-checked:bg-surface has-checked:text-ink has-checked:shadow-card has-focus-visible:ring-2 has-focus-visible:ring-brand-500"
            >
              <input
                type="radio"
                class="sr-only"
                [name]="id + '-mode'"
                [value]="m"
                [checked]="themes.mode() === m"
                (change)="setMode(m, $event)"
              />
              <svg [lucideIcon]="modeIcons[m]" [size]="16" aria-hidden="true"></svg>
              {{ 'theme.mode.' + m | translate }}
            </label>
          }
        </div>
      </fieldset>

      <fieldset class="mt-4">
        <legend class="mb-2 text-xs font-extrabold tracking-wider text-ink-mute uppercase">
          {{ 'theme.colourLabel' | translate }}
        </legend>
        <div class="grid grid-cols-2 gap-2">
          @for (t of names; track t) {
            <label
              class="flex cursor-pointer items-center gap-2.5 rounded-2xl border-[1.5px] border-line bg-surface p-2 text-sm font-bold text-ink transition hover:border-brand-400 has-checked:border-brand-500 has-checked:bg-brand-50 has-focus-visible:ring-2 has-focus-visible:ring-brand-500"
            >
              <input
                type="radio"
                class="sr-only"
                [name]="id + '-theme'"
                [value]="t"
                [checked]="themes.theme() === t"
                (change)="setTheme(t, $event)"
              />
              <span
                class="grid size-8 shrink-0 place-items-center rounded-full text-white shadow-pop-sm"
                [style.background]="swatch(t)"
                aria-hidden="true"
              >
                @if (themes.theme() === t) {
                  <svg lucideIcon="check" [size]="16" [strokeWidth]="3"></svg>
                }
              </span>
              {{ 'theme.name.' + t | translate }}
            </label>
          }
        </div>
      </fieldset>
    </ng-template>

    @if (inline()) {
      <div role="group" [attr.aria-label]="'theme.title' | translate">
        <ng-container [ngTemplateOutlet]="controls" />
      </div>
    } @else {
      <button
        #trigger
        type="button"
        class="btn btn-icon btn-secondary"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="id"
        [attr.aria-label]="'theme.open' | translate"
        [attr.title]="'theme.open' | translate"
        (click)="toggle()"
      >
        <svg [lucideIcon]="themes.dark() ? 'moon' : 'sun'" [size]="18"></svg>
      </button>
      @if (open()) {
        <div
          [id]="id"
          role="group"
          [attr.aria-label]="'theme.title' | translate"
          class="absolute top-full right-0 z-50 bg-surface mt-3 w-[19rem] animate-pop-in rounded-3xl border border-edge p-4 shadow-pop"
        >
          <p class="mb-3 flex items-center gap-2 font-display text-lg font-extrabold text-ink">
            <svg lucideIcon="palette" [size]="18" class="text-brand-700"></svg>
            {{ 'theme.title' | translate }}
          </p>
          <ng-container [ngTemplateOutlet]="controls" />
          <p class="mt-3 text-xs text-ink-mute">{{ 'theme.savedHint' | translate }}</p>
        </div>
      }
    }
  `,
})
export class ThemePicker {
  protected readonly themes = inject(ThemeService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');

  /** Show the controls directly instead of behind a button. */
  readonly inline = input(false);

  protected readonly id = `ev-theme-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly modes = THEME_MODES;
  protected readonly modeIcons = MODE_ICONS;
  protected readonly names = THEME_NAMES;

  protected swatch(theme: ThemeName): string {
    const [a, b, c] = THEME_SWATCHES[theme];
    return `linear-gradient(135deg, ${a}, ${b} 60%, ${c})`;
  }

  protected toggle(): void {
    this.open.update((v) => !v);
  }

  protected close(returnFocus = false): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (returnFocus) {
      this.trigger()?.nativeElement.focus();
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  protected setMode(mode: ThemeMode, event: Event): void {
    this.themes.setMode(mode, originOf(event));
  }

  protected setTheme(theme: ThemeName, event: Event): void {
    this.themes.setTheme(theme, originOf(event));
  }
}

/** Centre of the control that changed, so the new colours grow out of it. */
function originOf(event: Event): RevealOrigin | undefined {
  const el = (event.target as HTMLElement | null)?.closest('label') ?? (event.target as HTMLElement | null);
  const rect = el?.getBoundingClientRect();
  return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined;
}
