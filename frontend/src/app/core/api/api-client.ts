import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { ApiResponse } from './api.models';
import { toApiError } from './api-error';

/**
 * Base URL of the REST API. In development `ng serve` proxies `/api` to the Spring Boot backend
 * (see proxy.conf.json); in production the API is served from the same origin.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '/api',
});

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

/** Extra request headers, for the few calls that need them. */
export interface RequestOptions {
  headers?: Record<string, string>;
}

/** Thin wrapper around HttpClient that unwraps the `{ success, data }` envelope. */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  readonly baseUrl = inject(API_BASE_URL);

  get<T>(path: string, query?: QueryParams): Observable<T> {
    return this.unwrap(this.http.get<ApiResponse<T>>(this.url(path), { params: toParams(query) }));
  }

  post<T>(path: string, body: unknown, options: RequestOptions = {}): Observable<T> {
    return this.unwrap(this.http.post<ApiResponse<T>>(this.url(path), body, { headers: options.headers }));
  }

  patch<T>(path: string, body: unknown): Observable<T> {
    return this.unwrap(this.http.patch<ApiResponse<T>>(this.url(path), body));
  }

  put<T>(path: string, body: unknown = null): Observable<T> {
    return this.unwrap(this.http.put<ApiResponse<T>>(this.url(path), body));
  }

  delete<T>(path: string): Observable<T> {
    return this.unwrap(this.http.delete<ApiResponse<T>>(this.url(path)));
  }

  /** True when `url` points at this API (used by the auth interceptor). */
  isApiUrl(url: string): boolean {
    return url === this.baseUrl || url.startsWith(`${this.baseUrl}/`);
  }

  private url(path: string): string {
    return `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private unwrap<T>(request: Observable<ApiResponse<T>>): Observable<T> {
    return request.pipe(
      map((res) => res.data),
      catchError((err: unknown) => throwError(() => toApiError(err))),
    );
  }
}

function toParams(query?: QueryParams): HttpParams {
  let params = new HttpParams();
  if (!query) {
    return params;
  }
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') {
      continue;
    }
    params = params.set(key, String(value));
  }
  return params;
}
