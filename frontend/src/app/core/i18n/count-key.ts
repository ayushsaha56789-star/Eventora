import { Pipe, PipeTransform } from '@angular/core';

/**
 * Picks the translation key for a sentence with a number in it. English says "1 party" but
 * "2 parties", so such a text has two keys: `<key>One` for exactly one and `<key>` for every other
 * count, 0 included. Hindi gives both keys the same words where nothing changes.
 */
export function countKey(key: string, count: number | null | undefined): string {
  return count === 1 ? `${key}One` : key;
}

/** `{{ 'planning.guests.bulk.add' | evCountKey: n | translate: { count: n } }}` */
@Pipe({ name: 'evCountKey' })
export class CountKeyPipe implements PipeTransform {
  transform(key: string, count: number | null | undefined): string {
    return countKey(key, count);
  }
}
