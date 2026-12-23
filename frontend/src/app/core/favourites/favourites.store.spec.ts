import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fail, ok, testAuthResponse } from '../../../testing/test-providers';
import { testFavourite, testVendorCard } from '../../../testing/fixtures';
import { Role } from '../api/api.models';
import { AuthService } from '../auth/auth.service';
import { NoticeService } from '../notice/notice.service';
import { FavouritesStore } from './favourites.store';

@Component({ template: '' })
class Blank {}

function signIn(role: Role = 'CUSTOMER', id = 7): void {
  const res = testAuthResponse({ role, id });
  localStorage.setItem('ev.session', JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }));
}

describe('FavouritesStore', () => {
  let http: HttpTestingController;

  function setup(): FavouritesStore {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: Blank },
          { path: 'vendors', component: Blank },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const store = TestBed.inject(FavouritesStore);
    TestBed.tick();
    return store;
  }

  beforeEach(() => localStorage.clear());

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('loads a signed-in customer’s favourites, newest first', () => {
    signIn();
    const store = setup();
    expect(store.status()).toBe('loading');

    http
      .expectOne('/api/favourites')
      .flush(ok([testFavourite('old', '2026-01-01T10:00:00Z'), testFavourite('new', '2026-06-01T10:00:00Z')]));

    expect(store.status()).toBe('ready');
    expect(store.items().map((f) => f.vendor.slug)).toEqual(['new', 'old']);
    expect(store.isFavourite('old')).toBe(true);
    expect(store.available()).toBe(true);
  });

  it('does nothing for vendors and admins and hides the hearts', () => {
    signIn('VENDOR');
    const store = setup();
    http.expectNone('/api/favourites');
    expect(store.available()).toBe(false);

    store.toggle(testVendorCard('x'));
    http.expectNone('/api/favourites/x');
    expect(store.count()).toBe(0);
  });

  it('sends a signed-out visitor to sign in and back', async () => {
    const store = setup();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/vendors?city=Delhi');
    expect(store.available()).toBe(true);

    const navigate = vi.spyOn(router, 'navigate');
    store.toggle(testVendorCard('beat-bazaar'));

    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/vendors?city=Delhi' } });
    expect(store.count()).toBe(0);
    http.expectNone(() => true);
  });

  it('saves straight away and confirms with a notice', () => {
    signIn();
    const store = setup();
    http.expectOne('/api/favourites').flush(ok([]));

    store.toggle(testVendorCard('beat-bazaar'));
    expect(store.isFavourite('beat-bazaar')).toBe(true);
    expect(store.isPending('beat-bazaar')).toBe(true);

    const req = http.expectOne('/api/favourites/beat-bazaar');
    expect(req.request.method).toBe('PUT');
    req.flush(ok({ slug: 'beat-bazaar', favourite: true }));

    expect(store.isPending('beat-bazaar')).toBe(false);
    expect(TestBed.inject(NoticeService).current()).toMatchObject({
      tone: 'success',
      key: 'favourites.saved',
      params: { name: 'Beat Bazaar DJs' },
      action: { link: '/app/favourites' },
    });
  });

  it('undoes a save the API refuses and explains the limit', () => {
    signIn();
    const store = setup();
    http.expectOne('/api/favourites').flush(ok([]));

    store.toggle(testVendorCard('one-too-many'));
    http
      .expectOne('/api/favourites/one-too-many')
      .flush(fail('FAVOURITES_LIMIT', 'You can save up to 200 vendors.'), { status: 409, statusText: 'Conflict' });

    expect(store.isFavourite('one-too-many')).toBe(false);
    expect(store.count()).toBe(0);
    expect(TestBed.inject(NoticeService).current()).toMatchObject({ tone: 'danger', key: 'errors.FAVOURITES_LIMIT' });
  });

  it('puts a removed vendor back in place when removing fails', () => {
    signIn();
    const store = setup();
    http
      .expectOne('/api/favourites')
      .flush(ok([testFavourite('b', '2026-05-01T00:00:00Z'), testFavourite('a', '2026-04-01T00:00:00Z')]));

    store.toggle(testVendorCard('b'));
    expect(store.isFavourite('b')).toBe(false);
    const req = http.expectOne('/api/favourites/b');
    expect(req.request.method).toBe('DELETE');
    req.flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });

    expect(store.items().map((f) => f.vendor.slug)).toEqual(['b', 'a']);
    expect(TestBed.inject(NoticeService).current()?.key).toBe('favourites.removeFailed');
  });

  it('ignores a second press while the first is still saving', () => {
    signIn();
    const store = setup();
    http.expectOne('/api/favourites').flush(ok([]));

    store.toggle(testVendorCard('beat-bazaar'));
    store.toggle(testVendorCard('beat-bazaar'));
    http.expectOne('/api/favourites/beat-bazaar').flush(ok({ slug: 'beat-bazaar', favourite: true }));
    expect(store.isFavourite('beat-bazaar')).toBe(true);
  });

  it('clears the list on sign-out and ignores late replies', () => {
    signIn();
    const store = setup();
    http.expectOne('/api/favourites').flush(ok([testFavourite('a', '2026-01-01T00:00:00Z')]));
    store.toggle(testVendorCard('b'));
    const save = http.expectOne('/api/favourites/b');

    TestBed.inject(AuthService).logout(null);
    http.expectOne('/api/auth/logout').flush(ok(null));
    TestBed.tick();
    expect(store.status()).toBe('idle');
    expect(store.count()).toBe(0);

    save.flush(ok({ slug: 'b', favourite: true }));
    expect(store.count()).toBe(0);
    expect(store.isPending('b')).toBe(false);
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it('stops loading the previous list when the account changes', () => {
    signIn();
    setup();
    const load = http.expectOne('/api/favourites');
    TestBed.inject(AuthService).logout(null);
    http.expectOne('/api/auth/logout').flush(ok(null));
    TestBed.tick();
    expect(load.cancelled).toBe(true);
  });

  it('shows the load error and can retry', () => {
    signIn();
    const store = setup();
    http.expectOne('/api/favourites').flush(fail('INTERNAL_ERROR', 'Broken.'), { status: 500, statusText: 'Server Error' });
    expect(store.status()).toBe('error');
    expect(store.error()?.code).toBe('INTERNAL_ERROR');

    store.reload();
    http.expectOne('/api/favourites').flush(ok([]));
    expect(store.status()).toBe('ready');
    expect(store.error()).toBeNull();
  });
});
