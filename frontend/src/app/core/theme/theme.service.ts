import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { DEFAULT_THEME, PAGE_COLORS, THEME_NAMES, ThemeName } from './theme-colors';

export type ThemeMode = 'light' | 'dark' | 'system';
export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];

/** Keep in sync with the inline script in src/index.html, which applies the saved choice before
 * Angular starts so the page never flashes the wrong colours. */
export const THEME_STORAGE_KEY = 'ev.theme';
export const MODE_STORAGE_KEY = 'ev.mode';

export function isThemeName(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEME_NAMES as readonly string[]).includes(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (THEME_MODES as readonly string[]).includes(value);
}

/** Where a change was triggered from, so the new colours can grow out of that point. */
export interface RevealOrigin {
  x: number;
  y: number;
}

/**
 * The colour theme (grape, sunset, ocean, matcha) and light/dark mode. "system" follows the
 * device setting and keeps following it. The choice is saved in this browser only.
 * Applies `data-theme` and the `dark` class to <html> and updates <meta name="theme-color">.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;

  private readonly _mode = signal<ThemeMode>(readSaved(MODE_STORAGE_KEY, isThemeMode) ?? 'system');
  private readonly _theme = signal<ThemeName>(readSaved(THEME_STORAGE_KEY, isThemeName) ?? DEFAULT_THEME);
  private readonly systemDark = signal(this.media?.matches ?? false);

  readonly mode = this._mode.asReadonly();
  readonly theme = this._theme.asReadonly();
  /** Whether dark colours are showing right now. */
  readonly dark = computed(() => this._mode() === 'dark' || (this._mode() === 'system' && this.systemDark()));

  constructor() {
    this.media?.addEventListener?.('change', (e) => this.systemDark.set(e.matches));
    effect(() => this.apply(this.dark(), this._theme()));
  }

  setMode(mode: ThemeMode, origin?: RevealOrigin): void {
    if (mode === this._mode()) {
      return;
    }
    writeSaved(MODE_STORAGE_KEY, mode);
    this.transition(origin, () => this._mode.set(mode));
  }

  setTheme(theme: ThemeName, origin?: RevealOrigin): void {
    if (theme === this._theme()) {
      return;
    }
    writeSaved(THEME_STORAGE_KEY, theme);
    this.transition(origin, () => this._theme.set(theme));
  }

  /** Light ↔ dark, leaving "system" behind. */
  toggleDark(origin?: RevealOrigin): void {
    this.setMode(this.dark() ? 'light' : 'dark', origin);
  }

  /**
   * Runs the change inside a view transition so the new colours sweep out from the control
   * (a circle growing from `origin`). Without the API, or with reduced motion, it just switches.
   */
  private transition(origin: RevealOrigin | undefined, change: () => void): void {
    const doc = this.document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
    const reduced = this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
    const update = () => {
      change();
      this.apply(this.dark(), this._theme());
    };
    if (!doc.startViewTransition || reduced) {
      update();
      return;
    }
    const root = this.document.documentElement;
    root.style.setProperty('--reveal-x', origin ? `${origin.x}px` : '50%');
    root.style.setProperty('--reveal-y', origin ? `${origin.y}px` : '0px');
    root.classList.add('theme-switching');
    const done = () => root.classList.remove('theme-switching');
    doc.startViewTransition(update).finished.then(done, done);
  }

  private apply(dark: boolean, theme: ThemeName): void {
    const root = this.document.documentElement;
    root.classList.toggle('dark', dark);
    if (theme === DEFAULT_THEME) {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
    this.document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', PAGE_COLORS[theme][dark ? 'dark' : 'light']);
  }
}

function readSaved<T>(key: string, guard: (v: unknown) => v is T): T | null {
  try {
    const value = globalThis.localStorage?.getItem(key) ?? null;
    return guard(value) ? value : null;
  } catch {
    return null;
  }
}

function writeSaved(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode, quota); the choice simply is not remembered.
  }
}
