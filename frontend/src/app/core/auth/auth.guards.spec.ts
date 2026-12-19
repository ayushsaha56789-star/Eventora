import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  GuardResult,
  MaybeAsync,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { Role } from '../api/api.models';
import { testUser } from '../../../testing/test-providers';
import { authGuard, guestGuard, roleGuard } from './auth.guards';
import { SESSION_STORAGE_KEY } from './auth.service';

function signInAs(role: Role): void {
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      token: 'stored.token.value',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      user: testUser({ role }),
    }),
  );
}

/** Runs a guard for `url` and returns `true` or the redirect as a string. */
function run(guard: CanActivateFn, url: string): true | string {
  const result: MaybeAsync<GuardResult> = TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
  if (result === true) {
    return true;
  }
  if (result instanceof UrlTree) {
    return TestBed.inject(Router).serializeUrl(result);
  }
  throw new Error(`Unexpected guard result: ${String(result)}`);
}

describe('route guards', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
  });

  afterEach(() => localStorage.clear());

  describe('authGuard', () => {
    it('sends signed-out users to sign in and back', () => {
      expect(run(authGuard, '/account')).toBe('/login?returnUrl=%2Faccount');
    });

    it('lets any signed-in user through', () => {
      signInAs('VENDOR');
      expect(run(authGuard, '/account')).toBe(true);
    });
  });

  describe('roleGuard', () => {
    it('sends signed-out users to sign in and back', () => {
      expect(run(roleGuard('ADMIN'), '/admin')).toBe('/login?returnUrl=%2Fadmin');
    });

    it('lets the right role through', () => {
      signInAs('ADMIN');
      expect(run(roleGuard('ADMIN'), '/admin')).toBe(true);
    });

    it('sends other roles to their own dashboard', () => {
      signInAs('CUSTOMER');
      expect(run(roleGuard('ADMIN'), '/admin')).toBe('/app');
      expect(run(roleGuard('VENDOR'), '/vendor')).toBe('/app');
    });

    it('accepts any of several roles', () => {
      signInAs('VENDOR');
      expect(run(roleGuard('ADMIN', 'VENDOR'), '/shared')).toBe(true);
    });
  });

  describe('guestGuard', () => {
    it('lets signed-out users open the sign-in pages', () => {
      expect(run(guestGuard, '/login')).toBe(true);
    });

    it('sends signed-in users to their dashboard', () => {
      signInAs('VENDOR');
      expect(run(guestGuard, '/login')).toBe('/vendor');
    });
  });
});
