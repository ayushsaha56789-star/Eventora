import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { LanguageService } from '../../core/i18n/language.service';
import { EvDatePipe, EvDateTimePipe, EvTimePipe } from './date-time.pipes';

@Component({
  imports: [EvDatePipe, EvTimePipe, EvDateTimePipe],
  template: `
    <p id="date">{{ date() | evDate }}</p>
    <p id="long">{{ date() | evDate: 'long' }}</p>
    <p id="time">{{ time() | evTime }}</p>
    <p id="instant">{{ instant() | evDateTime }}</p>
    <p id="relative">{{ instant() | evDateTime: 'relative' }}</p>
  `,
})
class Host {
  readonly date = signal<string | null>('2027-01-09');
  readonly time = signal<string | null>('17:00:00');
  readonly instant = signal<string | null>('2026-12-19T11:34:00Z');
}

describe('date and time pipes', () => {
  let language: LanguageService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTestUi(), EvDatePipe, EvTimePipe, EvDateTimePipe] });
    language = TestBed.inject(LanguageService);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  describe('EvDatePipe', () => {
    it('formats a calendar date, medium by default', () => {
      const pipe = TestBed.inject(EvDatePipe);
      expect(pipe.transform('2027-01-09')).toBe('9 Jan 2027');
      expect(pipe.transform('2027-01-09', 'long')).toBe('Saturday, 9 January 2027');
      expect(pipe.transform('2027-01-09', 'short')).toBe('9 Jan');
    });

    it('renders nothing for a missing or invalid date', () => {
      const pipe = TestBed.inject(EvDatePipe);
      expect(pipe.transform(null)).toBe('');
      expect(pipe.transform(undefined)).toBe('');
      expect(pipe.transform('2027-02-30')).toBe('');
    });
  });

  describe('EvTimePipe', () => {
    it('formats a time of day', () => {
      const pipe = TestBed.inject(EvTimePipe);
      expect(pipe.transform('17:00:00')).toBe('5:00 pm');
      expect(pipe.transform('09:05')).toBe('9:05 am');
      expect(pipe.transform(null)).toBe('');
      expect(pipe.transform('later')).toBe('');
    });
  });

  describe('EvDateTimePipe', () => {
    it('shows an instant in India time', () => {
      const pipe = TestBed.inject(EvDateTimePipe);
      expect(pipe.transform('2026-12-19T11:34:00Z')).toBe('19 Dec 2026, 5:04 pm');
      expect(pipe.transform('2026-12-19T11:34:00Z', 'absolute')).toBe('19 Dec 2026, 5:04 pm');
      expect(pipe.transform(null)).toBe('');
      expect(pipe.transform('garbage')).toBe('');
    });

    it('shows a recent instant relative to now', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-19T13:34:00Z'));
      const pipe = TestBed.inject(EvDateTimePipe);
      expect(pipe.transform('2026-12-19T11:34:00Z', 'relative')).toBe('2 hours ago');
      expect(pipe.transform('2026-12-18T13:34:00Z', 'relative')).toBe('yesterday');
      expect(pipe.transform('2026-12-01T11:34:00Z', 'relative')).toBe('1 Dec 2026, 5:04 pm');
      expect(pipe.transform(undefined, 'relative')).toBe('');
    });
  });

  it('re-renders in the new language after a switch, without the inputs changing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T13:34:00Z'));
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const text = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`#${id}`)?.textContent?.trim();

    expect(text('date')).toBe('9 Jan 2027');
    expect(text('long')).toBe('Saturday, 9 January 2027');
    expect(text('time')).toBe('5:00 pm');
    expect(text('instant')).toBe('19 Dec 2026, 5:04 pm');
    expect(text('relative')).toBe('2 hours ago');

    await firstValueFrom(language.use('hi'));
    fixture.detectChanges();

    expect(text('date')).toBe('9 जन॰ 2027');
    expect(text('long')).toContain('जनवरी 2027');
    expect(text('instant')).toContain('दिस॰ 2026');
    expect(text('relative')).toBe('2 घंटे पहले');
  });

  it('renders nothing for missing values in a template', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.date.set(null);
    fixture.componentInstance.time.set(null);
    fixture.componentInstance.instant.set(null);
    fixture.detectChanges();
    for (const p of (fixture.nativeElement as HTMLElement).querySelectorAll('p')) {
      expect(p.textContent?.trim()).toBe('');
    }
  });
});
