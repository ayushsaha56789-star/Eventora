import { EnvironmentProviders, Provider } from '@angular/core';
import { provideLucideIcons } from '@lucide/angular';
import {
  TranslateLoader,
  TranslationObject,
  provideMissingTranslationHandler,
  provideTranslateLoader,
  provideTranslateService,
} from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import en from '../../public/i18n/en.json';
import hi from '../../public/i18n/hi.json';
import { AuthResponse, UserSummary } from '../app/core/api/api.models';
import { FallbackMissingTranslationHandler } from '../app/core/i18n/missing-translation';
import { APP_ICONS } from '../app/core/icons';

/** Serves the real translation files synchronously, so tests can assert on visible text. */
class StaticTranslateLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return of((lang === 'hi' ? hi : en) as TranslationObject);
  }
}

/** Translations (English active) and the app's icon set, as the app config provides them. */
export function provideTestUi(): (Provider | EnvironmentProviders)[] {
  return [
    provideTranslateService({
      fallbackLang: 'en',
      lang: 'en',
      loader: provideTranslateLoader(StaticTranslateLoader),
      missingTranslationHandler: provideMissingTranslationHandler(FallbackMissingTranslationHandler),
    }),
    provideLucideIcons(...APP_ICONS),
  ];
}

export function testUser(changes: Partial<UserSummary> = {}): UserSummary {
  return {
    id: 7,
    email: 'asha@example.com',
    fullName: 'Asha Verma',
    role: 'CUSTOMER',
    preferredLanguage: 'en',
    demo: false,
    ...changes,
  };
}

/** An auth response whose token expires `minutes` from now. */
export function testAuthResponse(changes: Partial<UserSummary> = {}, minutes = 60): AuthResponse {
  return {
    accessToken: 'header.payload.signature',
    tokenType: 'Bearer',
    expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    user: testUser(changes),
  };
}

/** Wraps `data` in the API's success envelope. */
export function ok<T>(data: T) {
  return { success: true, data, message: null, timestamp: new Date().toISOString() };
}

/** The API's error envelope. */
export function fail(code: string, message: string, fields?: Record<string, string>) {
  return {
    success: false,
    error: { code, message, ...(fields ? { fields } : {}) },
    path: '/api/test',
    timestamp: new Date().toISOString(),
  };
}
