import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { fail, ok, testAuthResponse, testUser } from '../../../testing/test-providers';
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

function clearCookies(): void {
  document.cookie = 'ev_alive=; Path=/; Max-Age=0';
}

function storedSession(): Session | null {
  const raw = localStorage.getItem(SESSION_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as Session) : null;
}

describe('AuthService', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    clearCookies();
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
    clearCookies();
  });

  function expectRefresh() {
    const req = http.expectOne('/api/auth/refresh');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    expect(req.request.headers.has('Authorization')).toBe(false);
    return req;
  }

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
    // Without "keep me signed in" the sign-in is tied to this browser session.
    expect(storedSession()?.remember).toBe(false);
    expect(document.cookie).toContain('ev_alive=1');
  });

  it('remembers a sign-in with "keep me signed in"', async () => {
    const auth = TestBed.inject(AuthService);
    const result = firstValueFrom(auth.login({ email: 'asha@example.com', password: 'secret-pass', rememberMe: true }));
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toMatchObject({ rememberMe: true });
    req.flush(ok(testAuthResponse()));
    await result;

    expect(storedSession()?.remember).toBe(true);
    expect(document.cookie).not.toContain('ev_alive');
  });

  it('forgets a sign-in without "keep me signed in" once the browser was closed', () => {
    storeSession(60, { remember: false });
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(false);
    expect(storedSession()).toBeNull();
  });

  it('keeps a sign-in without "keep me signed in" while the browser stays open', () => {
    document.cookie = 'ev_alive=1; Path=/';
    storeSession(60, { remember: false });
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(true);
  });

  it('restores a valid stored session', () => {
    storeSession(60);
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.token()).toBe('stored.token.value');
  });

  it('keeps a stored session whose access token expired, to renew it', () => {
    storeSession(-5);
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.token()).toBeNull();
    expect(storedSession()).not.toBeNull();
  });

  it('treats a token as expired 30 seconds early', () => {
    storeSession(0.25);
    expect(TestBed.inject(AuthService).token()).toBeNull();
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
    // Still signed in: the next call renews the token.
    expect(auth.isAuthenticated()).toBe(true);
    expect(storedSession()).not.toBeNull();
  });

  it('renews an expired access token with the refresh cookie', async () => {
    storeSession(-5, { remember: true });
    const auth = TestBed.inject(AuthService);
    const token = auth.accessToken();

    const req = expectRefresh();
    expect(req.request.body).toBeNull();
    req.flush(ok(testAuthResponse({ fullName: 'Asha Renewed' }, 15)));

    expect(await token).toBe('header.payload.signature');
    expect(auth.token()).toBe('header.payload.signature');
    expect(auth.user()?.fullName).toBe('Asha Renewed');
    expect(storedSession()).toMatchObject({ token: 'header.payload.signature', remember: true });
  });

  it('asks the server once when several calls need a new token', async () => {
    storeSession(-5);
    const auth = TestBed.inject(AuthService);
    const tokens = Promise.all([auth.accessToken(), auth.accessToken(), auth.accessToken()]);

    expectRefresh().flush(ok(testAuthResponse()));
    expect(await tokens).toEqual(['header.payload.signature', 'header.payload.signature', 'header.payload.signature']);
  });

  it('uses the token another tab has just renewed instead of asking again', async () => {
    storeSession(-5);
    const auth = TestBed.inject(AuthService);
    storeSession(15, { token: 'renewed.by.other.tab' });

    expect(await auth.accessToken()).toBe('renewed.by.other.tab');
    http.expectNone('/api/auth/refresh');
  });

  it('ends the session when the server refuses to renew it', async () => {
    storeSession(-5);
    const harness = await RouterTestingHarness.create('/app');
    const auth = TestBed.inject(AuthService);
    const token = auth.accessToken();

    expectRefresh().flush(fail('SESSION_ENDED', 'Your session has ended.'), { status: 401, statusText: 'Unauthorized' });
    expect(await token).toBeNull();
    await harness.fixture.whenStable();

    expect(auth.isAuthenticated()).toBe(false);
    expect(storedSession()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fapp&expired=1');
  });

  it('stays signed in when the server cannot be reached', async () => {
    storeSession(-5);
    const auth = TestBed.inject(AuthService);
    const token = auth.accessToken();

    expectRefresh().error(new ProgressEvent('error'));
    expect(await token).toBeNull();
    expect(auth.isAuthenticated()).toBe(true);

    // The next call tries again.
    const retry = auth.accessToken();
    expectRefresh().flush(ok(testAuthResponse()));
    expect(await retry).toBe('header.payload.signature');
  });

  it('renews a token the API rejected even though it had not expired', async () => {
    storeSession(60);
    const auth = TestBed.inject(AuthService);
    const token = auth.renewAfterRejection('stored.token.value');

    expectRefresh().flush(ok(testAuthResponse()));
    expect(await token).toBe('header.payload.signature');

    // A request that was rejected with the old token retries with the new one, without asking again.
    expect(await auth.renewAfterRejection('stored.token.value')).toBe('header.payload.signature');
  });

  it('lets guards wait for the renewal without navigating', async () => {
    storeSession(-5);
    const harness = await RouterTestingHarness.create('/app');
    const auth = TestBed.inject(AuthService);
    const signedIn = auth.ensureSignedIn();
    expect(signedIn).toBeInstanceOf(Promise);

    expectRefresh().flush(fail('SESSION_ENDED', 'Your session has ended.'), { status: 401, statusText: 'Unauthorized' });
    expect(await signedIn).toBe(false);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/app');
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

    // The server ends the sign-in and removes the refresh cookie.
    const req = http.expectOne('/api/auth/logout');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    req.flush(ok(null));

    navigate.mockClear();
    auth.logout(null);
    expect(navigate).not.toHaveBeenCalled();
    // Signing out works even when the server can't be reached.
    http.expectOne('/api/auth/logout').error(new ProgressEvent('error'));
    expect(auth.isAuthenticated()).toBe(false);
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
