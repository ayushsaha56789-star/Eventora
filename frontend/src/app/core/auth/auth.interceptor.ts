import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AuthService } from './auth.service';

/** Login and register answer 401 for wrong credentials; that must not sign anyone out. */
const CREDENTIAL_ENDPOINTS = ['/auth/login', '/auth/register'];

/**
 * Guest RSVP pages are opened from a private link, often on a shared or family device: the link
 * is the key, so the signed-in person's token is never sent (and can't sign them out there).
 */
const ANONYMOUS_PREFIXES = ['/rsvp/'];

/**
 * Adds `Authorization: Bearer <token>` to requests for our own API (never to other origins).
 * When the API rejects the token (expired, or signed before a server key change) the session is
 * ended, and a GET is retried once without the token so public pages keep working.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const api = inject(ApiClient);
  if (!api.isApiUrl(req.url)) {
    return next(req);
  }
  const path = req.url.slice(api.baseUrl.length);
  if (ANONYMOUS_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return next(req);
  }

  const auth = inject(AuthService);
  const token = auth.token();
  if (!token) {
    return next(req);
  }

  return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    catchError((err: unknown) => {
      const isCredentialCall = CREDENTIAL_ENDPOINTS.some((path) => req.url.endsWith(path));
      if (isCredentialCall || !(err instanceof HttpErrorResponse) || err.status !== 401) {
        return throwError(() => err);
      }
      auth.endSession();
      return req.method === 'GET' ? next(req) : throwError(() => err);
    }),
  );
};
