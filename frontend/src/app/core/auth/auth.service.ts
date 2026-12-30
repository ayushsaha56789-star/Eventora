import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { Observable, firstValueFrom, map, tap } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { ApiError } from '../api/api-error';
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  Role,
  UserSummary,
} from '../api/api.models';

export interface Session {
  /** Short-lived access token (15 minutes). The refresh token is an HttpOnly cookie scripts can't read. */
  token: string;
  /** ISO-8601 instant after which the access token is no longer accepted. */
  expiresAt: string;
  user: UserSummary;
  /**
   * "Keep me signed in" was ticked. False: the sign-in ends when the browser closes. Missing (a
   * session stored before this flag existed) counts as true.
   */
  remember?: boolean;
}

export const SESSION_STORAGE_KEY = 'ev.session';

/** Route `data` flag for areas that need a signed-in user (set alongside the guards). */
export const REQUIRES_AUTH = 'requiresAuth';

/**
 * The refresh and sign-out calls must carry this header. Other sites can't add it to a request
 * (the browser would ask the API first, and the API says no), so they can't use the cookie.
 */
export const APP_HEADERS: Readonly<Record<string, string>> = { 'X-Requested-With': 'XMLHttpRequest' };

/** Treat a token as expired a little early so a request never races the deadline. */
const EXPIRY_SKEW_MS = 30_000;
/** Tabs of this browser renew one at a time under this lock, so they don't race each other. */
const RENEW_LOCK = 'ev.auth.refresh';
/**
 * A cookie without an expiry, set by sign-ins without "keep me signed in". The browser deletes it
 * on closing, together with the refresh cookie; finding it gone means that sign-in is over.
 */
const BROWSER_SESSION_COOKIE = 'ev_alive';

const HOME_BY_ROLE: Record<Role, string> = {
  CUSTOMER: '/app',
  VENDOR: '/vendor',
  ADMIN: '/admin',
};

export function homeRouteFor(role: Role | null | undefined): string {
  return role ? HOME_BY_ROLE[role] : '/';
}

/** How a renewal went: a new access token, the sign-in is over, or the server could not be reached. */
type Renewal = { token: string } | 'ended' | 'offline';

/**
 * Holds the signed-in session (access token + user) in a signal and in localStorage.
 *
 * The access token lasts 15 minutes. When it has expired, the next API call or guard renews it
 * with the refresh cookie ({@link accessToken}); the user notices nothing. The sign-in ends when
 * the server refuses to renew it: after 30 days without using the app ("keep me signed in"),
 * when the browser was closed (otherwise), after signing out, or when the account is suspended.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  private readonly _session = signal<Session | null>(null);
  readonly session = this._session.asReadonly();
  readonly user = computed(() => this._session()?.user ?? null);
  readonly role = computed(() => this.user()?.role ?? null);
  readonly isAuthenticated = computed(() => this._session() !== null);
  readonly homeRoute = computed(() => homeRouteFor(this.role()));

  private renewal: Promise<Renewal> | null = null;

  constructor() {
    let stored = readStoredSession();
    if (stored?.remember === false && browserWasClosed()) {
      // A sign-in without "keep me signed in" from before the browser was closed: it has ended.
      stored = null;
      writeStoredSession(null);
    }
    this._session.set(stored);

    // Keep tabs in sync: signing in, renewing or signing out in one tab applies to the others.
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_STORAGE_KEY) {
        this.setSession(readStoredSession(), false);
      }
    };
    globalThis.addEventListener?.('storage', onStorage);
    inject(DestroyRef).onDestroy(() => globalThis.removeEventListener?.('storage', onStorage));
  }

  /** The access token, or null when signed out or when it has expired (see {@link accessToken}). */
  token(): string | null {
    const session = this._session();
    return session && !isExpired(session) ? session.token : null;
  }

  /**
   * A usable access token: the current one, or a renewed one when it has expired. Null when signed
   * out, when the sign-in has ended (users on a protected page are then sent to sign in), or when
   * the server can't be reached (the user stays signed in and the next call tries again).
   */
  accessToken(): Promise<string | null> {
    const token = this.token();
    if (token || !this._session()) {
      return Promise.resolve(token);
    }
    return this.renew(true);
  }

  /**
   * The API rejected `rejected` although it had not expired (for example after a server key
   * change). Returns a token to retry with, or null.
   */
  renewAfterRejection(rejected: string): Promise<string | null> {
    const current = this.token();
    if (current && current !== rejected) {
      return Promise.resolve(current);
    }
    return this._session() ? this.renew(true) : Promise.resolve(null);
  }

  /** For route guards: whether the user is signed in, renewing an expired token first. Never navigates. */
  ensureSignedIn(): boolean | Promise<boolean> {
    if (!this._session()) {
      return false;
    }
    if (this.token()) {
      return true;
    }
    return this.renew(false).then(() => this._session() !== null);
  }

  login(request: LoginRequest): Observable<UserSummary> {
    const remember = request.rememberMe === true;
    return this.api.post<AuthResponse>('/auth/login', request).pipe(
      tap((res) => this.start(res, remember)),
      map((res) => res.user),
    );
  }

  register(request: RegisterRequest): Observable<UserSummary> {
    const remember = request.rememberMe === true;
    return this.api.post<AuthResponse>('/auth/register', request).pipe(
      tap((res) => this.start(res, remember)),
      map((res) => res.user),
    );
  }

  /**
   * Changes the password. The server ends every sign-in of the account, on every device, and
   * starts a new one for this device, kept as long as the current one ("keep me signed in" or not).
   */
  changePassword(currentPassword: string, newPassword: string): Observable<UserSummary> {
    const remember = this._session()?.remember !== false;
    return this.api
      .put<AuthResponse>('/users/me/password', { currentPassword, newPassword, rememberMe: remember })
      .pipe(
        tap((res) => this.start(res, remember)),
        map((res) => res.user),
      );
  }

  /** Re-reads the signed-in user from the server (for example after a profile change). */
  refreshUser(): Observable<UserSummary> {
    return this.api.get<UserSummary>('/auth/me').pipe(tap((user) => this.patchUser(user)));
  }

  /** Updates the cached user without a round trip. */
  patchUser(changes: Partial<UserSummary>): void {
    const session = this._session();
    if (session) {
      this.setSession({ ...session, user: { ...session.user, ...changes } });
    }
  }

  /**
   * Signs out on this device: forgets the session at once, and asks the server to end the sign-in
   * and remove the refresh cookie (without waiting for the answer).
   */
  logout(redirectTo: string | null = '/'): void {
    this.setSession(null);
    clearBrowserSessionCookie();
    this.api.post<null>('/auth/logout', null, { headers: { ...APP_HEADERS } }).subscribe({ error: () => undefined });
    if (redirectTo !== null) {
      void this.router.navigateByUrl(redirectTo);
    }
  }

  /**
   * Ends the session because the API rejected it. Users on a protected page are sent to /login
   * (and back afterwards); users on a public page simply become signed out.
   */
  endSession(): void {
    if (!this._session()) {
      return;
    }
    this.setSession(null);
    this.redirectIfProtected();
  }

  private start(res: AuthResponse, remember: boolean): void {
    if (!remember) {
      setBrowserSessionCookie();
    }
    this.setSession({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user, remember });
  }

  private setSession(session: Session | null, persist = true): void {
    this._session.set(session);
    if (persist) {
      writeStoredSession(session);
    }
  }

  /** One renewal at a time in this tab; callers that arrive meanwhile share its result. */
  private renew(redirectWhenEnded: boolean): Promise<string | null> {
    this.renewal ??= this.runRenewal().finally(() => (this.renewal = null));
    return this.renewal.then((outcome) => {
      if (outcome === 'ended') {
        if (redirectWhenEnded) {
          this.redirectIfProtected();
        }
        return null;
      }
      return outcome === 'offline' ? null : outcome.token;
    });
  }

  private runRenewal(): Promise<Renewal> {
    const started = this._session();
    if (!started) {
      return Promise.resolve('ended');
    }
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(RENEW_LOCK, () => this.renewOnce(started)) : this.renewOnce(started);
  }

  private async renewOnce(started: Session): Promise<Renewal> {
    // While this tab waited for the lock, another tab may have renewed already: use its token.
    const stored = readStoredSession();
    if (stored && stored.token !== started.token && !isExpired(stored)) {
      this.setSession(stored, false);
      return { token: stored.token };
    }
    try {
      const res = await firstValueFrom(
        this.api.post<AuthResponse>('/auth/refresh', null, { headers: { ...APP_HEADERS } }),
      );
      if (!this._session()) {
        return 'ended'; // signed out while the request was on its way
      }
      this.start(res, started.remember !== false);
      return { token: res.accessToken };
    } catch (err: unknown) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        this.setSession(null);
        return 'ended';
      }
      return 'offline';
    }
  }

  private redirectIfProtected(): void {
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    let isProtected = false;
    while (route) {
      isProtected ||= route.data[REQUIRES_AUTH] === true;
      route = route.firstChild;
    }
    if (isProtected) {
      void this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url, expired: 1 },
      });
    }
  }
}

function isExpired(session: Session): boolean {
  const expiresAt = Date.parse(session.expiresAt);
  return Number.isNaN(expiresAt) || expiresAt - EXPIRY_SKEW_MS <= Date.now();
}

function isSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const s = value as Partial<Session>;
  return (
    typeof s.token === 'string' &&
    typeof s.expiresAt === 'string' &&
    !Number.isNaN(Date.parse(s.expiresAt)) &&
    typeof s.user === 'object' &&
    s.user !== null &&
    typeof s.user.role === 'string' &&
    (s.remember === undefined || typeof s.remember === 'boolean')
  );
}

function readStoredSession(): Session | null {
  try {
    const raw = globalThis.localStorage?.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredSession(session: Session | null): void {
  try {
    if (session) {
      globalThis.localStorage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      globalThis.localStorage?.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Storage unavailable: the session lives only in memory for this tab.
  }
}

function setBrowserSessionCookie(): void {
  try {
    const secure = globalThis.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${BROWSER_SESSION_COOKIE}=1; Path=/; SameSite=Strict${secure}`;
  } catch {
    // No cookies: nothing to mark. The server still ends the sign-in with the browser session.
  }
}

function clearBrowserSessionCookie(): void {
  try {
    document.cookie = `${BROWSER_SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Strict`;
  } catch {
    // No cookies: nothing to clear.
  }
}

/** True when the browser-session cookie is gone although cookies work: the browser was closed since. */
function browserWasClosed(): boolean {
  try {
    if (!globalThis.navigator?.cookieEnabled) {
      return false;
    }
    return !document.cookie.split(';').some((part) => part.trim() === `${BROWSER_SESSION_COOKIE}=1`);
  } catch {
    return false;
  }
}
