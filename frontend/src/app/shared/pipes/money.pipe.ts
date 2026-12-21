import { Pipe, PipeTransform } from '@angular/core';
import { formatMoney } from '../../core/format/money';

/** `{{ 13500 | money }}` → "₹13,500"; `{{ 1250.5 | money }}` → "₹1,250.50". */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(amount: number | null | undefined): string {
    return formatMoney(amount);
  }
}
