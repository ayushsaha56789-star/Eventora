import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, catchError, map, of } from 'rxjs';
import { Language } from '../api/api.models';

export const SUPPORTED_LANGUAGES: readonly Language[] = ['en', 'hi'];
const STORAGE_KEY = 'ev.lang';

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** Owns the active UI language: ngx-translate, `<html lang>` and the saved choice. */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);

  private readonly _current = signal<Language>('en');
  readonly current = this._current.asReadonly();

  /** Language to start with: the saved choice, else the browser's, else English. */
  initialLanguage(): Language {
    const saved = readStorage(STORAGE_KEY);
    if (isLanguage(saved)) {
      return saved;
    }
    const browser = this.document.defaultView?.navigator?.language?.toLowerCase() ?? '';
    return browser.startsWith('hi') ? 'hi' : 'en';
  }

  /** Switches the UI language. Completes once the translation file has loaded (or failed). */
  use(lang: Language): Observable<Language> {
    this._current.set(lang);
    this.document.documentElement.lang = lang;
    writeStorage(STORAGE_KEY, lang);
    return this.translate.use(lang).pipe(
      map(() => lang),
      // A missing or broken translation file must not break the app; keys fall back to English.
      catchError(() => of(lang)),
    );
  }

  toggle(): Observable<Language> {
    return this.use(this._current() === 'en' ? 'hi' : 'en');
  }
}

function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode, quota); the choice simply is not remembered.
  }
}
