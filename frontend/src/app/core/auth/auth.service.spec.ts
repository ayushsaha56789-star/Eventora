import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { ok, testAuthResponse, testUser } from '../../../testing/test-providers';
import { AuthService, REQUIRES_AUTH, SESSION_STORAGE_KEY, Session, homeRouteFor } from './auth.service';

@Component({ template: '' })
class BlankPage {}

function storeSession(minutes: number, changes: Partial<Session> = {}): void {
  const session: Session = {
    token: 'stored.token.value',
    expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    user: testUser(),
    ...changes,
  };
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function storedSession(): Session | null {
  const raw = localStorage.getItem(SESSION_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as Session) : null;
}

describe('AuthService', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: BlankPage },
          { path: 'vendors', component: BlankPage },
          { path: 'login', component: BlankPage },
          { path: 'app', component: BlankPage, data: { [REQUIRES_AUTH]: true } },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('starts signed out when nothing is stored', () => {
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.user()).toBeNull();
    expect(auth.token()).toBeNull();
    expect(auth.homeRoute()).toBe('/');
  });

  it('signs in, exposes the user and remembers the session', async () => {
    const auth = TestBed.inject(AuthService);
    const result = firstValueFrom(auth.login({ email: 'asha@example.com', password: 'secret-pass' }));

    const req = http.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'asha@example.com', password: 'secret-pass' });
    req.flush(ok(testAuthResponse()));

    expect((await result).email).toBe('asha@example.com');
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.role()).toBe('CUSTOMER');
    expect(auth.homeRoute()).toBe('/app');
    expect(auth.token()).toBe('header.payload.signature');
    expect(storedSession()?.token).toBe('header.payload.signature');
    // The password is never written to storage.
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).not.toContain('secret-pass');
  });

  it('restores a valid stored session', () => {
    storeSession(60);
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.token()).toBe('stored.token.value');
  });

  it('ignores an expired stored session and removes it', () => {
    storeSession(-5);
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(false);
    expect(storedSession()).toBeNull();
  });

  it('treats a token as expired 30 seconds early', () => {
    storeSession(0.25);
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
  });

  it('ignores corrupt or incomplete stored data', () => {
    localStorage.setItem(SESSION_STORAGE_KEY, '{not json');
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);

    TestBed.resetTestingModule();
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token: 'x', expiresAt: 'soon' }));
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
  });

  it('stops returning the token once it expires', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    storeSession(10);
    const auth = TestBed.inject(AuthService);
    expect(auth.token()).toBe('stored.token.value');

    vi.setSystemTime(Date.now() + 10 * 60_000);
    expect(auth.token()).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(storedSession()).toBeNull();
  });

  it('updates the cached user', () => {
    storeSession(60);
    const auth = TestBed.inject(AuthService);
    auth.patchUser({ fullName: 'Asha V.', preferredLanguage: 'hi' });
    expect(auth.user()?.fullName).toBe('Asha V.');
    expect(storedSession()?.user.preferredLanguage).toBe('hi');
  });

  it('signs out, clears storage and navigates', async () => {
    storeSession(60);
    const auth = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl');

    auth.logout('/vendors');
    expect(auth.isAuthenticated()).toBe(false);
    expect(storedSession()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/vendors');

    navigate.mockClear();
    auth.logout(null);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends users on a protected page to sign in again when the session ends', async () => {
    storeSession(60);
    const harness = await RouterTestingHarness.create('/app');
    const auth = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);

    auth.endSession();
    await harness.fixture.whenStable();

    expect(auth.isAuthenticated()).toBe(false);
    expect(router.url).toBe('/login?returnUrl=%2Fapp&expired=1');
  });

  it('leaves users on a public page where they are when the session ends', async () => {
    storeSession(60);
    const harness = await RouterTestingHarness.create('/vendors');
    const auth = TestBed.inject(AuthService);

    auth.endSession();
    await harness.fixture.whenStable();

    expect(auth.isAuthenticated()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/vendors');
  });

  it('follows sign-out in another tab', () => {
    storeSession(60);
    const auth = TestBed.inject(AuthService);
    localStorage.removeItem(SESSION_STORAGE_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY }));
    expect(auth.isAuthenticated()).toBe(false);
  });
});

describe('homeRouteFor', () => {
  it('maps each role to its dashboard', () => {
    expect(homeRouteFor('CUSTOMER')).toBe('/app');
    expect(homeRouteFor('VENDOR')).toBe('/vendor');
    expect(homeRouteFor('ADMIN')).toBe('/admin');
    expect(homeRouteFor(null)).toBe('/');
  });
});
