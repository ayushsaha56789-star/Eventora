import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AuthService } from './auth.service';

/** Login and register answer 401 for wrong credentials; that must not sign anyone out. */
const CREDENTIAL_ENDPOINTS = ['/auth/login', '/auth/register'];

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
