import { TestBed } from '@angular/core/testing';
import { PAGE_COLORS } from './theme-colors';
import { MODE_STORAGE_KEY, THEME_STORAGE_KEY, ThemeService, isThemeMode, isThemeName } from './theme.service';

type Listener = (event: { matches: boolean }) => void;

/** A fake `matchMedia` whose dark-scheme answer can be flipped like a device setting. */
function fakeMedia(systemDark: boolean) {
  const listeners: Listener[] = [];
  const state = { dark: systemDark };
  const matchMedia = (query: string) => ({
    media: query,
    get matches() {
      // Reduced motion is on, so changes apply at once without a view transition.
      return query.includes('reduce') ? true : query.includes('dark') ? state.dark : false;
    },
    addEventListener: (_type: string, listener: Listener) => listeners.push(listener),
    removeEventListener: () => undefined,
  });
  return {
    matchMedia,
    setSystemDark(dark: boolean) {
      state.dark = dark;
      listeners.forEach((listener) => listener({ matches: dark }));
    },
  };
}

describe('ThemeService', () => {
  const root = document.documentElement;
  let meta: HTMLMetaElement;

  function useMedia(media: ReturnType<typeof fakeMedia>): void {
    vi.stubGlobal('matchMedia', media.matchMedia);
    Object.defineProperty(document.defaultView!, 'matchMedia', { value: media.matchMedia, configurable: true });
  }

  function create(): ThemeService {
    const service = TestBed.inject(ThemeService);
    TestBed.tick();
    return service;
  }

  beforeEach(() => {
    localStorage.clear();
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#000000';
    document.head.append(meta);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (document.defaultView as { matchMedia?: unknown }).matchMedia;
    localStorage.clear();
    meta.remove();
    root.classList.remove('dark', 'theme-switching');
    root.removeAttribute('data-theme');
  });

  it('starts on the default theme and follows the device when nothing is saved', () => {
    useMedia(fakeMedia(true));
    const service = create();

    expect(service.mode()).toBe('system');
    expect(service.theme()).toBe('grape');
    expect(service.dark()).toBe(true);
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(meta.content).toBe(PAGE_COLORS.grape.dark);
  });

  it('keeps following the device while on Auto', () => {
    const media = fakeMedia(false);
    useMedia(media);
    const service = create();
    expect(root.classList.contains('dark')).toBe(false);

    media.setSystemDark(true);
    TestBed.tick();

    expect(service.dark()).toBe(true);
    expect(root.classList.contains('dark')).toBe(true);
  });

  it('restores a saved choice and ignores values it does not recognise', () => {
    useMedia(fakeMedia(false));
    localStorage.setItem(MODE_STORAGE_KEY, 'dark');
    localStorage.setItem(THEME_STORAGE_KEY, 'ocean');
    const service = create();

    expect(service.mode()).toBe('dark');
    expect(service.theme()).toBe('ocean');
    expect(root.getAttribute('data-theme')).toBe('ocean');
    expect(meta.content).toBe(PAGE_COLORS.ocean.dark);

    TestBed.resetTestingModule();
    localStorage.setItem(MODE_STORAGE_KEY, 'neon');
    localStorage.setItem(THEME_STORAGE_KEY, '<script>');
    const fresh = create();
    expect(fresh.mode()).toBe('system');
    expect(fresh.theme()).toBe('grape');
  });

  it('applies and saves a mode the visitor picks, overriding the device', () => {
    const media = fakeMedia(true);
    useMedia(media);
    const service = create();

    service.setMode('light');
    TestBed.tick();

    expect(service.dark()).toBe(false);
    expect(root.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem(MODE_STORAGE_KEY)).toBe('light');
    expect(meta.content).toBe(PAGE_COLORS.grape.light);

    media.setSystemDark(true);
    TestBed.tick();
    expect(root.classList.contains('dark')).toBe(false);
  });

  it('switches the colour theme, and the default theme needs no attribute', () => {
    useMedia(fakeMedia(false));
    const service = create();

    service.setTheme('matcha');
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('matcha');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('matcha');
    expect(meta.content).toBe(PAGE_COLORS.matcha.light);

    service.setTheme('grape');
    TestBed.tick();
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('toggles between light and dark', () => {
    useMedia(fakeMedia(false));
    const service = create();

    service.toggleDark();
    expect(service.mode()).toBe('dark');
    service.toggleDark();
    expect(service.mode()).toBe('light');
  });

  it('still works when storage is unavailable', () => {
    useMedia(fakeMedia(false));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const service = create();

    expect(() => service.setMode('dark')).not.toThrow();
    expect(service.mode()).toBe('dark');
    vi.restoreAllMocks();
  });

  it('recognises only known modes and themes', () => {
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('DARK')).toBe(false);
    expect(isThemeName('sunset')).toBe(true);
    expect(isThemeName(42)).toBe(false);
  });
});
