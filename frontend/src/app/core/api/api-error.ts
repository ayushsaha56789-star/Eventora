import { HttpErrorResponse } from '@angular/common/http';

/** The backend's field message for text with control or hidden formatting characters (`@PlainText`). */
export const HIDDEN_CHARACTERS_MESSAGE = 'Remove the control or hidden formatting characters from this text.';

/**
 * A failed API call in a single, predictable shape.
 * `code` is the backend's stable error code (for example `EMAIL_TAKEN`), or `NETWORK` when the
 * server could not be reached, or `UNKNOWN` when the response was not an Eventora error body.
 * Pages translate `code` with the `errors.<code>` i18n key; `message` is the server's English text.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Readonly<Record<string, string>> = {},
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /**
   * i18n key for this error, e.g. `errors.INVALID_CREDENTIALS`. When every field was refused only
   * for control or hidden formatting characters, it is `errors.HIDDEN_CHARACTERS`, which says what
   * to do; such characters can't be seen, and many forms have no highlighted field to look at.
   */
  get i18nKey(): string {
    const messages = Object.values(this.fields);
    if (
      this.code === 'VALIDATION_FAILED' &&
      messages.length > 0 &&
      messages.every((message) => message === HIDDEN_CHARACTERS_MESSAGE)
    ) {
      return 'errors.HIDDEN_CHARACTERS';
    }
    return `errors.${this.code}`;
  }
}

interface ErrorBodyLike {
  success?: boolean;
  error?: { code?: unknown; message?: unknown; fields?: unknown };
}

function isErrorBody(value: unknown): value is ErrorBodyLike {
  return typeof value === 'object' && value !== null && 'error' in value;
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) {
    return err;
  }
  if (err instanceof HttpErrorResponse) {
    const requestId = err.headers?.get('X-Request-Id') ?? null;
    if (err.status === 0) {
      return new ApiError(0, 'NETWORK', 'The server could not be reached.', {}, requestId);
    }
    const body: unknown = err.error;
    if (isErrorBody(body) && body.error && typeof body.error.code === 'string') {
      const fields =
        typeof body.error.fields === 'object' && body.error.fields !== null
          ? (body.error.fields as Record<string, string>)
          : {};
      const message = typeof body.error.message === 'string' ? body.error.message : err.message;
      return new ApiError(err.status, body.error.code, message, fields, requestId);
    }
    // A proxy error page or a response that is not an Eventora error body.
    const code = err.status === 502 || err.status === 503 || err.status === 504 ? 'NETWORK' : 'UNKNOWN';
    return new ApiError(err.status, code, err.message, {}, requestId);
  }
  const message = err instanceof Error ? err.message : 'Something went wrong.';
  return new ApiError(-1, 'UNKNOWN', message);
}

/**
 * True when the backend has no endpoint for this request yet: an unmapped path
 * (`404 NOT_FOUND`, "No endpoint matches this path.") or an unsupported method (`405`).
 * The frontend was built before parts of the backend (Phase 5), so those pages show
 * "goes live with the next server update" instead of an error. Any other 404, such as
 * "Booking was not found.", is a real error.
 */
export function isEndpointPending(err: unknown): boolean {
  if (!(err instanceof ApiError)) {
    return false;
  }
  if (err.status === 405 || err.code === 'METHOD_NOT_ALLOWED') {
    return true;
  }
  return err.status === 404 && err.code === 'NOT_FOUND' && err.message === 'No endpoint matches this path.';
}
