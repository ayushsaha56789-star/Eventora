import { HttpClient, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { languageInterceptor } from './language.interceptor';
import { LanguageService } from './language.service';

describe('languageInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let language: LanguageService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(withInterceptors([languageInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    language = TestBed.inject(LanguageService);
  });

  afterEach(() => {
    backend.verify();
    localStorage.clear();
  });

  it("sends the page's language to the API and follows a switch", async () => {
    http.get('/api/notifications').subscribe();
    expect(backend.expectOne('/api/notifications').request.headers.get('Accept-Language')).toBe('en');

    await firstValueFrom(language.use('hi'));
    http.post('/api/bookings', {}).subscribe();
    expect(backend.expectOne('/api/bookings').request.headers.get('Accept-Language')).toBe('hi');
  });

  it('leaves other origins and a header set by the caller alone', async () => {
    await firstValueFrom(language.use('hi'));
    http.get('https://tile.openstreetmap.org/1/0/0.png').subscribe();
    expect(backend.expectOne('https://tile.openstreetmap.org/1/0/0.png').request.headers.has('Accept-Language')).toBe(
      false,
    );
    http.get('/apis').subscribe();
    expect(backend.expectOne('/apis').request.headers.has('Accept-Language')).toBe(false);

    http.get('/api/vendors', { headers: new HttpHeaders({ 'Accept-Language': 'en' }) }).subscribe();
    expect(backend.expectOne('/api/vendors').request.headers.get('Accept-Language')).toBe('en');
  });
});
