import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { testFavourite } from '../../../testing/fixtures';
import { fail, ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { FavouritesPage } from './favourites.page';

describe('FavouritesPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<FavouritesPage>;

  function render(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    localStorage.clear();
    const res = testAuthResponse({ role: 'CUSTOMER' });
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
    );
    TestBed.configureTestingModule({
      imports: [FavouritesPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FavouritesPage);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('loads the list once and shows each saved vendor with its date', () => {
    expect(render().querySelector('[role="status"]')).not.toBeNull();
    http
      .expectOne('/api/favourites')
      .flush(
        ok([
          testFavourite('lumen-lights', '2026-12-02T09:00:00Z', { businessName: 'Lumen Lights' }),
          testFavourite('beat-bazaar', '2026-11-20T09:00:00Z'),
        ]),
      );
    const root = render();

    expect(root.textContent).toContain('Saved: 2');
    const names = Array.from(root.querySelectorAll('li h3')).map((h) => h.textContent?.trim());
    expect(names).toEqual(['Lumen Lights', 'Beat Bazaar DJs']);
    expect(root.textContent).toContain('2 Dec 2026');
  });

  it('removes a vendor', () => {
    http.expectOne('/api/favourites').flush(ok([testFavourite('beat-bazaar', '2026-11-20T09:00:00Z')]));
    let root = render();

    (root.querySelector('button[aria-label="Remove Beat Bazaar DJs from saved vendors"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/favourites/beat-bazaar');
    expect(req.request.method).toBe('DELETE');
    req.flush(ok({ slug: 'beat-bazaar', favourite: false }));
    root = render();

    expect(root.textContent).toContain('No saved vendors yet');
  });

  it('shows an empty state', () => {
    http.expectOne('/api/favourites').flush(ok([]));
    expect(render().textContent).toContain('No saved vendors yet');
  });

  it('shows an error with a retry', () => {
    http
      .expectOne('/api/favourites')
      .flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
    const alert = render().querySelector('[role="alert"]') as HTMLElement;
    expect(alert).not.toBeNull();

    (Array.from(alert.querySelectorAll('button')).at(-1) as HTMLButtonElement).click();
    http.expectOne('/api/favourites').flush(ok([]));
    expect(render().textContent).toContain('No saved vendors yet');
  });
});
