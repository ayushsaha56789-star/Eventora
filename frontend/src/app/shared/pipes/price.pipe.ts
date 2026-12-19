import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { PriceUnit } from '../../core/api/api.models';
import { formatInr, priceUnitKey } from '../../core/format/price';

/**
 * `{{ 150000 | price }}` → "₹1,50,000"; `{{ 650 | price: 'PER_GUEST' }}` → "₹650 / guest".
 * Impure so the unit suffix follows a language switch.
 */
@Pipe({ name: 'price', pure: false })
export class PricePipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(amount: number | null | undefined, unit?: PriceUnit | null): string {
    if (amount === null || amount === undefined || Number.isNaN(amount)) {
      return '';
    }
    const formatted = formatInr(amount);
    const key = priceUnitKey(unit);
    if (!key) {
      return formatted;
    }
    const suffix = this.translate.instant(key);
    return `${formatted} / ${typeof suffix === 'string' && suffix !== key ? suffix : fallbackSuffix(unit)}`;
  }
}

function fallbackSuffix(unit: PriceUnit | null | undefined): string {
  switch (unit) {
    case 'PER_GUEST':
      return 'guest';
    case 'PER_HOUR':
      return 'hour';
    case 'PER_DAY':
      return 'day';
    default:
      return '';
  }
}
