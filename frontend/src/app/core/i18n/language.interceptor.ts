import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { ApiClient } from '../api/api-client';
import { LanguageService } from './language.service';

/**
 * Tells our API the page's language (`Accept-Language: hi` or `en`), so the text the server
 * writes itself, such as notifications, comes back in the language the reader chose here rather
 * than the browser's. Requests to other origins, and ones that set the header already, are left
 * as they are.
 */
export const languageInterceptor: HttpInterceptorFn = (req, next) => {
  if (!inject(ApiClient).isApiUrl(req.url) || req.headers.has('Accept-Language')) {
    return next(req);
  }
  return next(req.clone({ setHeaders: { 'Accept-Language': inject(LanguageService).current() } }));
};
