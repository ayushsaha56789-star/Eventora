import { Injectable } from '@angular/core';
import { MissingTranslationHandler, MissingTranslationHandlerParams } from '@ngx-translate/core';

/**
 * When a key has no translation in the active language or in English, use the `fallback`
 * parameter if the template passed one. Category names use this: the backend's English name is
 * passed as the fallback, so new categories still render before they are translated:
 *
 *   {{ 'cat.event.' + c.code | translate: { fallback: c.name } }}
 */
@Injectable()
export class FallbackMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    const fallback = (params.interpolateParams as { fallback?: unknown } | undefined)?.fallback;
    return typeof fallback === 'string' && fallback !== '' ? fallback : params.key;
  }
}
