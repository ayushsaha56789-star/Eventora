import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Language } from '../../core/api/api.models';
import { LanguageService } from '../../core/i18n/language.service';

/** EN / हिं segmented toggle. Changes the interface language only (saved in this browser). */
@Component({
  selector: 'ev-language-switcher',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      role="group"
      [attr.aria-label]="'lang.label' | translate"
      class="inline-flex items-center rounded-control border border-edge bg-surface p-0.5 text-sm font-medium"
    >
      @for (option of options; track option.code) {
        <button
          type="button"
          class="min-h-9 min-w-11 cursor-pointer rounded-md px-3 text-ink-soft transition-colors hover:bg-raised hover:text-ink aria-pressed:bg-raised aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-edge)]"
          [attr.aria-pressed]="language.current() === option.code"
          [attr.lang]="option.code"
          [attr.title]="option.name"
          (click)="select(option.code)"
        >
          {{ option.short }}
        </button>
      }
    </div>
  `,
})
export class LanguageSwitcher {
  protected readonly language = inject(LanguageService);
  protected readonly options: { code: Language; short: string; name: string }[] = [
    { code: 'en', short: 'EN', name: 'English' },
    { code: 'hi', short: 'हिं', name: 'हिन्दी' },
  ];

  protected select(code: Language): void {
    if (code !== this.language.current()) {
      this.language.use(code).subscribe();
    }
  }
}
