import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import en from '../../../../public/i18n/en.json';
import hi from '../../../../public/i18n/hi.json';
import { provideTestUi } from '../../../testing/test-providers';
import { CountKeyPipe, countKey } from './count-key';

/** Texts with a number in them that have a singular key next to them. */
const COUNTED_KEYS = [
  'planning.guests.stat.parties',
  'planning.guests.stat.ofParties',
  'planning.guests.stat.partiesWord',
  'planning.guests.bulk.ready',
  'planning.guests.bulk.add',
  'planning.guests.bulk.added',
  'planning.checklist.inDays',
];

function lookup(file: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], file);
}

describe('countKey', () => {
  it('picks the singular key for exactly one', () => {
    expect(countKey('planning.guests.stat.parties', 1)).toBe('planning.guests.stat.partiesOne');
  });

  it('keeps the plural key for every other count', () => {
    for (const count of [0, 2, 12, -1, null, undefined]) {
      expect(countKey('planning.guests.stat.parties', count)).toBe('planning.guests.stat.parties');
    }
  });

  it('works as a template pipe', () => {
    const pipe = new CountKeyPipe();
    expect(pipe.transform('planning.guests.bulk.add', 1)).toBe('planning.guests.bulk.addOne');
    expect(pipe.transform('planning.guests.bulk.add', 3)).toBe('planning.guests.bulk.add');
  });
});

describe('singular texts', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    translate = TestBed.inject(TranslateService);
  });

  it('exist in English and Hindi for every counted text', () => {
    for (const key of COUNTED_KEYS) {
      for (const file of [en, hi]) {
        expect(typeof lookup(file, key), key).toBe('string');
        expect(typeof lookup(file, `${key}One`), `${key}One`).toBe('string');
      }
    }
  });

  it('read "1 party" and "1 guest" in English, not "1 parties"', () => {
    const say = (key: string, count: number) => translate.instant(countKey(key, count), { count });
    expect(say('planning.guests.stat.parties', 1)).toBe('in 1 party');
    expect(say('planning.guests.stat.parties', 2)).toBe('in 2 parties');
    expect(say('planning.guests.stat.ofParties', 1)).toBe('of 1 party');
    expect(say('planning.guests.stat.partiesWord', 1)).toBe('party');
    expect(say('planning.guests.stat.partiesWord', 0)).toBe('parties');
    expect(say('planning.guests.bulk.ready', 1)).toBe('1 guest ready to add.');
    expect(say('planning.guests.bulk.add', 1)).toBe('Add 1 guest');
    expect(say('planning.guests.bulk.add', 4)).toBe('Add 4 guests');
    expect(say('planning.guests.bulk.added', 1)).toBe('Added 1 guest.');
    expect(say('planning.checklist.inDays', 1)).toBe('in 1 day');
    expect(say('planning.checklist.inDays', 5)).toBe('in 5 days');
  });

  it('use the singular verb in Hindi where it changes', () => {
    translate.use('hi');
    expect(translate.instant(countKey('planning.guests.bulk.added', 1), { count: 1 })).toBe('1 मेहमान जोड़ा गया।');
    expect(translate.instant(countKey('planning.guests.bulk.added', 3), { count: 3 })).toBe('3 मेहमान जोड़े गए।');
  });
});
