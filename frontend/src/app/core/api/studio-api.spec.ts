import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, toArray } from 'rxjs';
import { testMedia } from '../../../testing/studio-fixtures';
import { fail, ok } from '../../../testing/test-providers';
import { ApiError } from './api-error';
import { OfferingApi, ReviewApi, StudioApi } from './studio-api';
import { UploadEvent } from './studio.models';

describe('StudioApi', () => {
  let studio: StudioApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    studio = TestBed.inject(StudioApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uploads a photo as multipart form data and reports progress, then the saved photo', async () => {
    const file = new File([new Uint8Array(200)], 'stage.jpg', { type: 'image/jpeg' });
    const events = firstValueFrom(studio.upload(file, 'Sangeet stage').pipe(toArray()));

    const req = http.expectOne('/api/vendors/me/media');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect((body.get('file') as File).name).toBe('stage.jpg');
    expect(body.get('caption')).toBe('Sangeet stage');
    expect(req.request.reportProgress).toBe(true);

    req.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 200 });
    req.flush(ok(testMedia(5)));

    expect(await events).toEqual<UploadEvent[]>([
      { kind: 'progress', percent: 25 },
      { kind: 'done', media: testMedia(5) },
    ]);
  });

  it('leaves out an empty caption', () => {
    studio.upload(new File(['x'], 'a.png', { type: 'image/png' }), null).subscribe();
    const req = http.expectOne('/api/vendors/me/media');
    expect((req.request.body as FormData).has('caption')).toBe(false);
    req.flush(ok(testMedia(1)));
  });

  it('turns a refused upload into an ApiError', async () => {
    const result = firstValueFrom(studio.upload(new File(['x'], 'big.jpg', { type: 'image/jpeg' }), null));
    http
      .expectOne('/api/vendors/me/media')
      .flush(fail('FILE_TOO_LARGE', 'Photos can be up to 5 MB.'), { status: 413, statusText: 'Payload Too Large' });
    const err = await result.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('FILE_TOO_LARGE');
  });

  it('blocks and unblocks a day by date', () => {
    studio.blockDay('2027-02-14', 'Family wedding').subscribe();
    const put = http.expectOne('/api/vendors/me/availability/2027-02-14');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ note: 'Family wedding' });
    put.flush(ok({ date: '2027-02-14', blocked: true, booked: [], note: 'Family wedding' }));

    studio.unblockDay('2027-02-14').subscribe();
    const del = http.expectOne('/api/vendors/me/availability/2027-02-14');
    expect(del.request.method).toBe('DELETE');
    del.flush(ok(null));
  });

  it('asks for a month of availability and a year of stats', () => {
    studio.availability('2027-02-01', '2027-02-28').subscribe();
    const avail = http.expectOne((r) => r.url === '/api/vendors/me/availability');
    expect(avail.request.params.get('from')).toBe('2027-02-01');
    expect(avail.request.params.get('to')).toBe('2027-02-28');
    avail.flush(ok({ from: '2027-02-01', to: '2027-02-28', days: [] }));

    studio.stats(2026).subscribe();
    const stats = http.expectOne((r) => r.url === '/api/vendors/me/stats');
    expect(stats.request.params.get('year')).toBe('2026');
    stats.flush(ok({}));
  });

  it('replies to a review with PUT', () => {
    studio.reply(9, 'Thank you!').subscribe();
    const req = http.expectOne('/api/reviews/9/reply');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ body: 'Thank you!' });
    req.flush(ok({}));
  });
});

describe('OfferingApi and ReviewApi', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the service and package paths', () => {
    const offerings = TestBed.inject(OfferingApi);
    offerings.list().subscribe();
    http.expectOne('/api/vendors/me/services').flush(ok([]));

    offerings.deletePackage(4).subscribe();
    const del = http.expectOne('/api/packages/4');
    expect(del.request.method).toBe('DELETE');
    del.flush(ok(null));

    offerings
      .updateService(3, { title: 'DJ nights', description: null, categoryCode: 'djs', active: false })
      .subscribe();
    const put = http.expectOne('/api/services/3');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toMatchObject({ active: false });
    put.flush(ok({}));
  });

  it('pages a vendor’s public reviews by slug', () => {
    TestBed.inject(ReviewApi).forVendor('beat bazaar', 1).subscribe();
    const req = http.expectOne((r) => r.url === '/api/vendors/beat%20bazaar/reviews');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('size')).toBe('5');
    req.flush(ok({}));
  });
});
