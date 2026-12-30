import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { fail, ok, testAuthResponse, testUser } from '../../../testing/test-providers';
import { authInterceptor } from './auth.interceptor';
import { AuthService, SESSION_STORAGE_KEY } from './auth.service';

const TOKEN = 'stored.token.value';
const RENEWED = 'header.payload.signature';

/** Lets promise callbacks (the token renewal) run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: AuthService;

  function signIn(minutes = 60): void {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: TOKEN, expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(), user: testUser() }),
    );
  }

  const sessionEnded = { status: 401, statusText: 'Unauthorized' };

  function setUp(): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  }

  beforeEach(() => localStorage.clear());

  afterEach(() => {
    backend.verify();
    localStorage.clear();
  });

  it('sends no Authorization header when signed out', () => {
    setUp();
    http.get('/api/home').subscribe();
    const req = backend.expectOne('/api/home');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush(ok({}));
  });

  it('adds the bearer token to API requests only', () => {
    signIn();
    setUp();

    http.get('/api/auth/me').subscribe();
    http.get('/i18n/en.json').subscribe();
    http.get('https://example.com/api/home').subscribe();

    const api = backend.expectOne('/api/auth/me');
    expect(api.request.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    api.flush(ok(testUser()));

    for (const url of ['/i18n/en.json', 'https://example.com/api/home']) {
      const other = backend.expectOne(url);
      expect(other.request.headers.has('Authorization')).toBe(false);
      other.flush({});
    }
  });

  it('never sends the token with a guest RSVP request', () => {
    signIn();
    setUp();

    http.get('/api/rsvp/abc123').subscribe();
    http.post('/api/rsvp/abc123', {}).subscribe();
    http.get('/api/events/7/guests').subscribe();

    for (const req of backend.match('/api/rsvp/abc123')) {
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush(ok({}));
    }
    const host = backend.expectOne('/api/events/7/guests');
    expect(host.request.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    host.flush(ok({}));
  });

  it('renews an expired token before sending the request', async () => {
    signIn(-5);
    setUp();
    const result = firstValueFrom(http.get('/api/home'));

    backend.expectNone('/api/home');
    backend.expectOne('/api/auth/refresh').flush(ok(testAuthResponse()));
    await settle();

    const req = backend.expectOne('/api/home');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${RENEWED}`);
    req.flush(ok({ fine: true }));
    expect(await result).toMatchObject({ data: { fine: true } });
  });

  it('renews once and retries when the API rejects a token', async () => {
    signIn();
    setUp();
    const result = firstValueFrom(http.patch('/api/users/me', {}));

    backend.expectOne('/api/users/me').flush(fail('TOKEN_INVALID', 'Sign in again.'), sessionEnded);
    backend.expectOne('/api/auth/refresh').flush(ok(testAuthResponse()));
    await settle();

    const retry = backend.expectOne('/api/users/me');
    expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${RENEWED}`);
    retry.flush(ok({ saved: true }));
    expect(await result).toMatchObject({ data: { saved: true } });
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('never adds the token to the sign-in, renewal and sign-out calls', () => {
    signIn();
    setUp();
    for (const path of ['/api/auth/login', '/api/auth/register', '/api/auth/refresh', '/api/auth/logout']) {
      http.post(path, null).subscribe({ error: () => undefined });
      const req = backend.expectOne(path);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush(fail('SESSION_ENDED', 'Ended.'), sessionEnded);
    }
    // A 401 from these calls never starts a renewal.
    backend.expectNone('/api/auth/refresh');
  });

  it('ends the session when renewal fails and retries a GET once without the token', async () => {
    signIn();
    setUp();
    const result = firstValueFrom(http.get('/api/home'));

    const first = backend.expectOne('/api/home');
    expect(first.request.headers.has('Authorization')).toBe(true);
    first.flush(fail('UNAUTHORIZED', 'Sign in again.'), { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/auth/refresh').flush(fail('SESSION_ENDED', 'Ended.'), sessionEnded);
    await settle();

    const retry = backend.expectOne('/api/home');
    expect(retry.request.headers.has('Authorization')).toBe(false);
    retry.flush(ok({ fine: true }));

    expect(await result).toMatchObject({ success: true, data: { fine: true } });
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('ends the session when renewal fails, without retrying other methods', async () => {
    signIn();
    setUp();
    const result = firstValueFrom(http.patch('/api/users/me', {})).catch((e: unknown) => e);

    backend
      .expectOne('/api/users/me')
      .flush(fail('UNAUTHORIZED', 'Sign in again.'), { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/auth/refresh').flush(fail('SESSION_ENDED', 'Ended.'), sessionEnded);

    expect((await result) as { status: number }).toMatchObject({ status: 401 });
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('keeps the session when login itself answers 401', async () => {
    signIn();
    setUp();
    const result = firstValueFrom(http.post('/api/auth/login', {})).catch((e: unknown) => e);

    backend
      .expectOne('/api/auth/login')
      .flush(fail('INVALID_CREDENTIALS', 'Wrong email or password.'), { status: 401, statusText: 'Unauthorized' });

    expect((await result) as { status: number }).toMatchObject({ status: 401 });
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('ends the session when the account was suspended, as for a rejected token', async () => {
    signIn();
    setUp();
    const result = firstValueFrom(http.get('/api/events')).catch((e: unknown) => e);

    backend
      .expectOne('/api/events')
      .flush(fail('ACCOUNT_SUSPENDED', 'This account is suspended.'), { status: 403, statusText: 'Forbidden' });
    backend
      .expectOne('/api/auth/refresh')
      .flush(fail('ACCOUNT_SUSPENDED', 'This account is suspended.'), { status: 403, statusText: 'Forbidden' });
    await settle();

    // Signed out now: the GET is tried once more as a guest, which a protected endpoint refuses.
    const retry = backend.expectOne('/api/events');
    expect(retry.request.headers.has('Authorization')).toBe(false);
    retry.flush(fail('UNAUTHENTICATED', 'Sign in.'), sessionEnded);

    expect((await result) as { status: number }).toMatchObject({ status: 401 });
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('keeps the session for other errors, such as a 403 for a page the role cannot open', async () => {
    signIn();
    setUp();
    const result = firstValueFrom(http.get('/api/admin/stats')).catch((e: unknown) => e);

    backend
      .expectOne('/api/admin/stats')
      .flush(fail('FORBIDDEN', 'Not allowed.'), { status: 403, statusText: 'Forbidden' });

    expect((await result) as { status: number }).toMatchObject({ status: 403 });
    expect(auth.isAuthenticated()).toBe(true);
  });
});
