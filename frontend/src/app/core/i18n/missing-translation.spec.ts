import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { provideTestUi } from '../../../testing/test-providers';

describe('FallbackMissingTranslationHandler', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    translate = TestBed.inject(TranslateService);
  });

  it('uses the fallback parameter for keys that have no translation', () => {
    expect(translate.instant('cat.event.brand-new', { fallback: 'Brand New' })).toBe('Brand New');
  });

  it('returns the key when there is no fallback', () => {
    expect(translate.instant('cat.event.brand-new')).toBe('cat.event.brand-new');
  });

  it('prefers a real translation over the fallback', () => {
    translate.use('hi');
    expect(translate.instant('cat.event.mehendi', { fallback: 'Mehendi' })).toBe('मेहंदी');
  });

  it('shows the server message through validation.server', () => {
    expect(translate.instant('validation.server', { fallback: 'must not be blank' })).toBe('must not be blank');
  });
});
