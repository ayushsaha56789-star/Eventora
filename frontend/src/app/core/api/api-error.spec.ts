import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ApiError, HIDDEN_CHARACTERS_MESSAGE, toApiError, isEndpointPending } from './api-error';

function httpError(status: number, error: unknown, requestId?: string): HttpErrorResponse {
  const headers = requestId ? new HttpHeaders({ 'X-Request-Id': requestId }) : new HttpHeaders();
  return new HttpErrorResponse({ status, error, headers, url: '/api/test' });
}

describe('toApiError', () => {
  it('reads code, message, field errors and request id from an Eventora error body', () => {
    const err = toApiError(
      httpError(
        400,
        {
          success: false,
          error: { code: 'VALIDATION_FAILED', message: 'Check the form.', fields: { email: 'must be valid' } },
        },
        'req-123',
      ),
    );

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_FAILED');
    expect(err.message).toBe('Check the form.');
    expect(err.fields).toEqual({ email: 'must be valid' });
    expect(err.requestId).toBe('req-123');
    expect(err.i18nKey).toBe('errors.VALIDATION_FAILED');
  });

  it('says what to do when every field was refused only for hidden characters', () => {
    const hidden = (fields: Record<string, string>) =>
      toApiError(httpError(400, { error: { code: 'VALIDATION_FAILED', message: 'Some fields are invalid.', fields } }));

    expect(hidden({ businessName: HIDDEN_CHARACTERS_MESSAGE, 'guests[1].name': HIDDEN_CHARACTERS_MESSAGE }).i18nKey).toBe(
      'errors.HIDDEN_CHARACTERS',
    );
    // Any other problem keeps the general message, which points at the highlighted fields.
    expect(hidden({ businessName: HIDDEN_CHARACTERS_MESSAGE, phone: 'Enter a valid phone number.' }).i18nKey).toBe(
      'errors.VALIDATION_FAILED',
    );
    expect(hidden({}).i18nKey).toBe('errors.VALIDATION_FAILED');
    expect(new ApiError(409, 'CONFLICT', 'x', { note: HIDDEN_CHARACTERS_MESSAGE }).i18nKey).toBe('errors.CONFLICT');
  });

  it('treats status 0 as a network failure', () => {
    const err = toApiError(httpError(0, new ProgressEvent('error')));
    expect(err.code).toBe('NETWORK');
    expect(err.status).toBe(0);
  });

  it('treats gateway errors without an Eventora body as a network failure', () => {
    expect(toApiError(httpError(502, '<html>Bad gateway</html>')).code).toBe('NETWORK');
    expect(toApiError(httpError(504, null)).code).toBe('NETWORK');
  });

  it('falls back to UNKNOWN for other responses that are not Eventora errors', () => {
    const err = toApiError(httpError(500, '<html>oops</html>'));
    expect(err.code).toBe('UNKNOWN');
    expect(err.fields).toEqual({});
  });

  it('ignores a malformed fields value', () => {
    const err = toApiError(httpError(400, { error: { code: 'VALIDATION_FAILED', message: 'x', fields: 'nope' } }));
    expect(err.fields).toEqual({});
  });

  it('returns an existing ApiError unchanged', () => {
    const original = new ApiError(409, 'EMAIL_TAKEN', 'Taken');
    expect(toApiError(original)).toBe(original);
  });

  it('wraps non-HTTP errors as UNKNOWN', () => {
    const err = toApiError(new TypeError('boom'));
    expect(err.code).toBe('UNKNOWN');
    expect(err.status).toBe(-1);
    expect(err.message).toBe('boom');
    expect(toApiError('weird').message).toBe('Something went wrong.');
  });
});

describe('isEndpointPending', () => {
  it('is true for an unmapped path and an unsupported method', () => {
    expect(isEndpointPending(new ApiError(404, 'NOT_FOUND', 'No endpoint matches this path.'))).toBe(true);
    expect(isEndpointPending(new ApiError(405, 'METHOD_NOT_ALLOWED', 'Request method not supported.'))).toBe(true);
  });

  it('is false for a missing record, other errors and non-API errors', () => {
    expect(isEndpointPending(new ApiError(404, 'NOT_FOUND', 'Booking was not found.'))).toBe(false);
    expect(isEndpointPending(new ApiError(0, 'NETWORK', 'The server could not be reached.'))).toBe(false);
    expect(isEndpointPending(new Error('boom'))).toBe(false);
    expect(isEndpointPending(null)).toBe(false);
  });
});
