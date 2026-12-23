import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, switchMap, throwError } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AuthService } from './auth.service';

/**
 * Signing in, renewing and signing out answer for themselves: a 401 there (wrong password, an
 * ended sign-in) must not trigger a renewal, and they never need the access token.
 */
const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

/**
 * Guest RSVP pages are opened from a private link, often on a shared or family device: the link
 * is the key, so the signed-in person's token is never sent (and can't sign them out there).
 */
const ANONYMOUS_PREFIXES = ['/rsvp/'];

/**
 * Adds `Authorization: Bearer <token>` to requests for our own API (never to other origins).
 * An expired access token is renewed first (see AuthService.accessToken). When the API still
 * rejects the token, it is renewed once and the request retried; if that fails the session has
 * ended, and a GET is retried once without the token so public pages keep working.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const api = inject(ApiClient);
  if (!api.isApiUrl(req.url)) {
    return next(req);
  }
  const path = req.url.slice(api.baseUrl.length).split('?')[0];
  if (AUTH_ENDPOINTS.includes(path) || ANONYMOUS_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return next(req);
  }

  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) {
    return next(req);
  }

  const send = (token: string | null) => {
    if (!token) {
      return next(req);
    }
    return next(withToken(req, token)).pipe(
      catchError((err: unknown) => {
        if (!(err instanceof HttpErrorResponse) || err.status !== 401) {
          return throwError(() => err);
        }
        return defer(() => auth.renewAfterRejection(token)).pipe(
          switchMap((renewed) => {
            if (renewed) {
              return next(withToken(req, renewed));
            }
            return req.method === 'GET' ? next(req) : throwError(() => err);
          }),
        );
      }),
    );
  };

  // A valid token goes out at once; only an expired one waits for the renewal.
  const token = auth.token();
  return token ? send(token) : defer(() => auth.accessToken()).pipe(switchMap(send));
};

function withToken<T>(req: HttpRequest<T>, token: string): HttpRequest<T> {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}
