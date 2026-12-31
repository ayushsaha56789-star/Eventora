import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { isIsoDate, localeOf } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';

const SIZES = {
  sm: { box: 'w-11', month: 'text-[0.6875rem]', day: 'text-lg' },
  md: { box: 'w-14', month: 'text-xs', day: 'text-2xl' },
  lg: { box: 'w-[4.5rem]', month: 'text-sm', day: 'text-[2rem]' },
} as const;

export type DateTileSize = keyof typeof SIZES;

/**
 * Eventora's signature: an event date drawn as a calendar leaf (a brand binding strip, the month,
 * and the day in the display face). Use it wherever an event's own date leads a row or card; plain
 * dates in text stay as text. The full date is in `datetime` and read out in words.
 */
@Component({
  selector: 'ev-date-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block shrink-0' },
  template: `
    @if (parts(); as p) {
      <time
        [attr.datetime]="date()"
        class="flex flex-col overflow-hidden rounded-control border border-line bg-surface text-center shadow-card"
        [class]="size().box"
      >
        <span class="block h-1 bg-brand-600" aria-hidden="true"></span>
        <span class="pt-1 leading-tight font-medium text-brand-700" [class]="size().month" aria-hidden="true">{{
          p.month
        }}</span>
        <span class="pb-1.5 font-display leading-none font-medium text-ink tabular-nums" [class]="size().day" aria-hidden="true">{{
          p.day
        }}</span>
        <span class="sr-only">{{ p.label }}</span>
      </time>
    }
  `,
})
export class DateTile {
  private readonly language = inject(LanguageService);

  /** A calendar date as `YYYY-MM-DD` (India local, as the API sends it). */
  readonly date = input.required<string>();
  readonly tileSize = input<DateTileSize>('md', { alias: 'size' });

  protected readonly size = computed(() => SIZES[this.tileSize()]);

  protected readonly parts = computed(() => {
    const iso = this.date();
    if (!isIsoDate(iso)) {
      return null;
    }
    const [y, m, d] = iso.split('-').map(Number);
    const at = new Date(Date.UTC(y, m - 1, d));
    const locale = localeOf(this.language.current());
    const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...o }).format(at);
    return {
      month: fmt({ month: 'short' }),
      day: fmt({ day: 'numeric' }),
      label: fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    };
  });
}
