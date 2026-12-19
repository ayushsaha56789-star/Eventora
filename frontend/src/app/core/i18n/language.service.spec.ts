import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { LanguageService, isLanguage } from './language.service';

describe('LanguageService', () => {
  let service: LanguageService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    service = TestBed.inject(LanguageService);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('switches the language, the page lang attribute and the saved choice', async () => {
    expect(await firstValueFrom(service.use('hi'))).toBe('hi');
    expect(service.current()).toBe('hi');
    expect(TestBed.inject(DOCUMENT).documentElement.lang).toBe('hi');
    expect(localStorage.getItem('ev.lang')).toBe('hi');
    expect(TestBed.inject(TranslateService).instant('nav.vendors')).not.toBe('Vendors');
  });

  it('toggles between English and Hindi', async () => {
    await firstValueFrom(service.toggle());
    expect(service.current()).toBe('hi');
    await firstValueFrom(service.toggle());
    expect(service.current()).toBe('en');
  });

  it('starts with the saved choice', () => {
    localStorage.setItem('ev.lang', 'hi');
    expect(service.initialLanguage()).toBe('hi');
  });

  it('ignores an unsupported saved value and uses the browser language', () => {
    localStorage.setItem('ev.lang', 'fr');
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('hi-IN');
    expect(service.initialLanguage()).toBe('hi');
  });

  it('defaults to English', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
    expect(service.initialLanguage()).toBe('en');
  });
});

describe('isLanguage', () => {
  it('accepts only supported languages', () => {
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('hi')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});
