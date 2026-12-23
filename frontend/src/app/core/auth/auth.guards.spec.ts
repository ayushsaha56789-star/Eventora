import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
import { fail, ok, testAuthResponse, testUser } from '../../../testing/test-providers';
import { authGuard, guestGuard, roleGuard } from './auth.guards';
import { SESSION_STORAGE_KEY } from './auth.service';

function signInAs(role: Role, minutes = 60): void {
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      token: 'stored.token.value',
      expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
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

/** Runs a guard that has to wait for a token renewal; `answer` replies to the renewal request. */
async function runRenewing(guard: CanActivateFn, url: string, answer: 'renewed' | 'ended'): Promise<true | string> {
  const result = TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
  expect(result).toBeInstanceOf(Promise);
  const refresh = TestBed.inject(HttpTestingController).expectOne('/api/auth/refresh');
  if (answer === 'renewed') {
    refresh.flush(ok(testAuthResponse({ role: 'VENDOR' })));
  } else {
    refresh.flush(fail('SESSION_ENDED', 'Ended.'), { status: 401, statusText: 'Unauthorized' });
  }
  const settled = await (result as Promise<GuardResult>);
  return settled instanceof UrlTree ? TestBed.inject(Router).serializeUrl(settled) : (settled as true);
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

    it('renews an expired token and lets the user through', async () => {
      signInAs('VENDOR', -5);
      expect(await runRenewing(authGuard, '/account', 'renewed')).toBe(true);
    });

    it('sends the user to sign in again when the sign-in has ended', async () => {
      signInAs('VENDOR', -5);
      expect(await runRenewing(authGuard, '/account', 'ended')).toBe('/login?returnUrl=%2Faccount&expired=1');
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

    it('checks the role after renewing an expired token', async () => {
      signInAs('VENDOR', -5);
      expect(await runRenewing(roleGuard('VENDOR'), '/vendor', 'renewed')).toBe(true);
      signInAs('ADMIN', -5);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
      expect(await runRenewing(roleGuard('ADMIN'), '/admin', 'ended')).toBe('/login?returnUrl=%2Fadmin&expired=1');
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

    it('opens the sign-in page when an expired sign-in cannot be renewed', async () => {
      signInAs('VENDOR', -5);
      expect(await runRenewing(guestGuard, '/login', 'ended')).toBe(true);
    });
  });
});
