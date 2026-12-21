import { Pipe, PipeTransform, inject } from '@angular/core';
import { DateStyle, formatDate, formatDateTime, formatRelative, formatTime } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';

/*
 * Impure so they follow a language switch: a pure pipe would keep the old language's text when
 * its inputs don't change. Formatters are cached, so re-running them is cheap.
 */

/** `{{ '2027-01-09' | evDate }}` → "9 Jan 2027"; `{{ d | evDate: 'long' }}` → "Saturday, 9 January 2027". */
@Pipe({ name: 'evDate', pure: false })
export class EvDatePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(date: string | null | undefined, style: DateStyle = 'medium'): string {
    return formatDate(date, this.language.current(), style);
  }
}

/** `{{ '17:00:00' | evTime }}` → "5:00 pm". */
@Pipe({ name: 'evTime', pure: false })
export class EvTimePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(time: string | null | undefined): string {
    return formatTime(time, this.language.current());
  }
}

/** An instant in India time: "19 Dec 2026, 5:04 pm"; with `'relative'`, "2 hours ago". */
@Pipe({ name: 'evDateTime', pure: false })
export class EvDateTimePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(instant: string | null | undefined, mode: 'absolute' | 'relative' = 'absolute'): string {
    const lang = this.language.current();
    return mode === 'relative' ? formatRelative(instant, lang) : formatDateTime(instant, lang);
  }
}
