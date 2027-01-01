import { TestBed } from '@angular/core/testing';
import { AUTH_WALL, AuthShell, safeReturnUrl } from './auth-shell';
import { provideTestUi } from '../../../testing/test-providers';

/** A fake `matchMedia`: `wide` answers the large-screen query, `reduce` the reduced-motion one. */
function stubMedia({ wide, reduce }: { wide: boolean; reduce: boolean }): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: query.includes('reduce') ? reduce : query.includes('min-width') ? wide : false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideTestUi()] });
  const fixture = TestBed.createComponent(AuthShell);
  fixture.componentRef.setInput('titleKey', 'auth.login.title');
  fixture.componentRef.setInput('leadKey', 'auth.login.lead');
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('AuthShell', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows a wall of many kinds of celebration, not a single photo', async () => {
    const { el } = await render();
    const wall = el.querySelector('[data-testid="auth-wall"]');
    expect(wall).not.toBeNull();
    const images = Array.from(wall!.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    // Each column is repeated once so it can loop.
    expect(images).toHaveLength(AUTH_WALL.flat().length * 2);
    expect(new Set(images).size).toBe(AUTH_WALL.flat().length);
    expect(new Set(AUTH_WALL.flat().map((tile) => tile.word)).size).toBeGreaterThanOrEqual(10);
    expect(images.every((src) => src?.startsWith('/images/events/thumbs/'))).toBe(true);
    expect(wall!.querySelectorAll('video')).toHaveLength(2);
    expect(wall!.textContent).toContain('Birthday bash');
    // The photos carry no captions of their own: on the wall they would sit under the headline.
    expect(wall!.querySelectorAll('.wall-tile span')).toHaveLength(0);
    expect(wall!.textContent).not.toContain('Garba night');
    expect(wall!.textContent).toContain('Why plan with Eventora?');
    // Screen readers get one plain sentence instead of the moving headline.
    expect(el.querySelector('.sr-only')?.textContent).toContain('plan them all in one place');
  });

  it('keeps everything still and offers no pause button when motion is unavailable', async () => {
    stubMedia({ wide: true, reduce: true });
    const { el } = await render();
    expect(el.querySelector('[data-testid="auth-pause"]')).toBeNull();
    expect(el.textContent).toContain('Birthday bash');
  });

  it('rotates the headline word and lets people pause all motion', async () => {
    stubMedia({ wide: true, reduce: false });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { fixture, el } = await render();
    const word = () => el.querySelector('.word')?.textContent?.trim();
    expect(word()).toBe('Birthday bash');

    vi.advanceTimersByTime(2400);
    await fixture.whenStable();
    expect(word()).toBe('Shaadi');

    const pause = el.querySelector<HTMLButtonElement>('[data-testid="auth-pause"]')!;
    expect(pause.getAttribute('aria-label')).toBe('Pause animations');
    expect(pause.getAttribute('aria-pressed')).toBe('false');
    pause.click();
    await fixture.whenStable();
    expect(pause.getAttribute('aria-label')).toBe('Play animations');
    expect(pause.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-testid="auth-wall"]')?.classList).toContain('motion-paused');

    vi.advanceTimersByTime(4800);
    await fixture.whenStable();
    expect(word()).toBe('Shaadi');
  });

  it('shows a slim photo strip instead of the wall on small screens', async () => {
    stubMedia({ wide: false, reduce: false });
    const { el } = await render();
    expect(el.querySelector('[data-testid="auth-wall"]')).toBeNull();
    const strip = el.querySelector('[data-testid="auth-strip"]');
    expect(strip?.querySelectorAll('img').length).toBeGreaterThan(0);
    expect(strip?.querySelector('video')).toBeNull();
    expect(el.querySelector('button[aria-pressed]')?.getAttribute('aria-label')).toBe(
      'Pause animations',
    );
    expect(el.querySelector('h1')?.textContent).toContain('Welcome back');
  });
});

describe('safeReturnUrl', () => {
  it('accepts in-app paths', () => {
    expect(safeReturnUrl('/app')).toBe('/app');
    expect(safeReturnUrl('/vendors?city=Pune&page=2')).toBe('/vendors?city=Pune&page=2');
  });

  it('rejects anything that could leave the site', () => {
    expect(safeReturnUrl('https://evil.example')).toBeNull();
    expect(safeReturnUrl('//evil.example')).toBeNull();
    expect(safeReturnUrl('/\\evil.example')).toBeNull();
    expect(safeReturnUrl('javascript:alert(1)')).toBeNull();
  });

  it('rejects the auth pages themselves and empty values', () => {
    expect(safeReturnUrl('/login')).toBeNull();
    expect(safeReturnUrl('/register?as=vendor')).toBeNull();
    expect(safeReturnUrl('')).toBeNull();
    expect(safeReturnUrl(null)).toBeNull();
    expect(safeReturnUrl(undefined)).toBeNull();
  });
});
