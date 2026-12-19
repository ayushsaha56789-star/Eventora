import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { Observable, map, tap } from 'rxjs';
import { ApiClient } from '../api/api-client';
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  Role,
  UserSummary,
} from '../api/api.models';

export interface Session {
  token: string;
  /** ISO-8601 instant after which the token is no longer accepted. */
  expiresAt: string;
  user: UserSummary;
}

export const SESSION_STORAGE_KEY = 'ev.session';

/** Route `data` flag for areas that need a signed-in user (set alongside the guards). */
export const REQUIRES_AUTH = 'requiresAuth';

/** Treat a token as expired a little early so a request never races the deadline. */
const EXPIRY_SKEW_MS = 30_000;
/** setTimeout cannot wait longer than this (about 24.8 days). */
const MAX_TIMER_MS = 2_147_483_647;

const HOME_BY_ROLE: Record<Role, string> = {
  CUSTOMER: '/app',
  VENDOR: '/vendor',
  ADMIN: '/admin',
};

export function homeRouteFor(role: Role | null | undefined): string {
  return role ? HOME_BY_ROLE[role] : '/';
}

/**
 * Holds the signed-in session (JWT + user) in a signal and in localStorage.
 * There is no refresh token: when the access token expires the user signs in again.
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

  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.setSession(readStoredSession());

    // Keep tabs in sync: signing out in one tab signs out the others.
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_STORAGE_KEY) {
        this.setSession(readStoredSession(), false);
      }
    };
    globalThis.addEventListener?.('storage', onStorage);
    inject(DestroyRef).onDestroy(() => {
      globalThis.removeEventListener?.('storage', onStorage);
      this.clearTimer();
    });
  }

  /** The bearer token, or null when signed out or expired. Never returns an expired token. */
  token(): string | null {
    const session = this._session();
    if (!session) {
      return null;
    }
    if (isExpired(session)) {
      this.setSession(null);
      return null;
    }
    return session.token;
  }

  login(request: LoginRequest): Observable<UserSummary> {
    return this.api.post<AuthResponse>('/auth/login', request).pipe(
      tap((res) => this.start(res)),
      map((res) => res.user),
    );
  }

  register(request: RegisterRequest): Observable<UserSummary> {
    return this.api.post<AuthResponse>('/auth/register', request).pipe(
      tap((res) => this.start(res)),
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

  /** Signs out locally. The API is stateless, so there is no server call. */
  logout(redirectTo: string | null = '/'): void {
    this.setSession(null);
    if (redirectTo !== null) {
      void this.router.navigateByUrl(redirectTo);
    }
  }

  /**
   * Ends the session because the token expired or the API rejected it. Users on a protected page
   * are sent to /login (and back afterwards); users on a public page simply become signed out.
   */
  endSession(): void {
    if (!this._session()) {
      return;
    }
    this.setSession(null);
    this.redirectIfProtected();
  }

  private start(res: AuthResponse): void {
    this.setSession({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user });
  }

  private setSession(session: Session | null, persist = true): void {
    const valid = session && !isExpired(session) ? session : null;
    this._session.set(valid);
    if (persist) {
      writeStoredSession(valid);
    }
    this.scheduleExpiry(valid);
  }

  private scheduleExpiry(session: Session | null): void {
    this.clearTimer();
    if (!session) {
      return;
    }
    const delay = Date.parse(session.expiresAt) - EXPIRY_SKEW_MS - Date.now();
    this.expiryTimer = setTimeout(
      () => {
        if (this._session() === session) {
          this.endSession();
        }
      },
      Math.max(0, Math.min(delay, MAX_TIMER_MS)),
    );
  }

  private clearTimer(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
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
    typeof s.user === 'object' &&
    s.user !== null &&
    typeof s.user.role === 'string'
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
