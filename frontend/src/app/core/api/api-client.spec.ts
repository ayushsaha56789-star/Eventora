import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { ApiClient } from './api-client';
import { ApiError } from './api-error';

describe('ApiClient', () => {
  let api: ApiClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('unwraps the success envelope', async () => {
    const result = firstValueFrom(api.get<{ n: number }>('/home'));
    http.expectOne('/api/home').flush(ok({ n: 1 }));
    expect(await result).toEqual({ n: 1 });
  });

  it('drops empty query parameters', () => {
    api.get('/vendors', { q: '', city: 'Pune', category: null, eventType: undefined, page: 0 }).subscribe();
    const req = http.expectOne((r) => r.url === '/api/vendors');
    expect(req.request.params.keys().sort()).toEqual(['city', 'page']);
    expect(req.request.params.get('page')).toBe('0');
    req.flush(ok({}));
  });

  it('sends PUT and DELETE and unwraps their envelopes', async () => {
    const saved = firstValueFrom(api.put<{ favourite: boolean }>('/favourites/a'));
    const put = http.expectOne('/api/favourites/a');
    expect(put.request.method).toBe('PUT');
    put.flush(ok({ favourite: true }));
    expect(await saved).toEqual({ favourite: true });

    const removed = firstValueFrom(api.delete<{ favourite: boolean }>('/favourites/a'));
    const del = http.expectOne('/api/favourites/a');
    expect(del.request.method).toBe('DELETE');
    del.flush(ok({ favourite: false }));
    expect(await removed).toEqual({ favourite: false });
  });

  it('turns error responses into ApiError', async () => {
    const result = firstValueFrom(api.post('/auth/login', {}));
    http
      .expectOne('/api/auth/login')
      .flush(fail('INVALID_CREDENTIALS', 'Wrong email or password.'), { status: 401, statusText: 'Unauthorized' });

    const err = await result.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('INVALID_CREDENTIALS');
  });

  it("keeps the server's field messages on English pages and without translations", async () => {
    const result = firstValueFrom(api.post('/events', {}));
    http
      .expectOne('/api/events')
      .flush(fail('VALIDATION_FAILED', 'Some fields are invalid.', { title: 'Give your event a name.' }), {
        status: 400,
        statusText: 'Bad Request',
      });
    expect(((await result.catch((e: unknown) => e)) as ApiError).fields).toEqual({ title: 'Give your event a name.' });
  });

  it('recognises its own URLs only', () => {
    expect(api.isApiUrl('/api')).toBe(true);
    expect(api.isApiUrl('/api/home')).toBe(true);
    expect(api.isApiUrl('/apiary')).toBe(false);
    expect(api.isApiUrl('https://example.com/api/home')).toBe(false);
    expect(api.isApiUrl('/i18n/en.json')).toBe(false);
  });
});

describe('ApiClient on a page in another language', () => {
  let api: ApiClient;
  let http: HttpTestingController;
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
    translate = TestBed.inject(TranslateService);
  });

  afterEach(() => http.verify());

  async function fieldsOf(fields: Record<string, string>): Promise<ApiError> {
    const result = firstValueFrom(api.post('/events', {}));
    http.expectOne('/api/events').flush(fail('VALIDATION_FAILED', 'Some fields are invalid.', fields), {
      status: 400,
      statusText: 'Bad Request',
    });
    return (await result.catch((e: unknown) => e)) as ApiError;
  }

  it("shows the page's own wording instead of the server's English field messages", async () => {
    await firstValueFrom(translate.use('hi'));
    const err = await fieldsOf({ title: 'Give your event a name.', 'guests[2].phone': 'Enter a valid phone number.' });

    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('VALIDATION_FAILED');
    expect(err.fields).toEqual({ title: 'यह वैल्यू जाँचें।', 'guests[2].phone': 'यह वैल्यू जाँचें।' });
  });

  it('keeps them in English', async () => {
    expect((await fieldsOf({ title: 'Give your event a name.' })).fields).toEqual({ title: 'Give your event a name.' });
  });
});
