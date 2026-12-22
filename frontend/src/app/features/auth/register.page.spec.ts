import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { RegisterPage } from './register.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

describe('RegisterPage return address', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  async function open(url: string): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    http.expectOne('/api/categories/vendors').flush(ok([]));
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  }

  function type(root: HTMLElement, selector: string, value: string): void {
    const input = root.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  async function createAccount(root: HTMLElement): Promise<void> {
    type(root, '#reg-fullName', 'Asha Verma');
    type(root, '#reg-email', 'asha@example.com');
    type(root, '#reg-password', 'Correct123');
    (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const req = http.expectOne('/api/auth/register');
    expect(req.request.body).toMatchObject({ accountType: 'CUSTOMER', email: 'asha@example.com' });
    req.flush(ok(testAuthResponse()));
    await harness.fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            { path: 'register', component: RegisterPage },
            { path: 'login', component: Landing },
            { path: 'app', component: Landing },
            { path: 'join/:token', component: Landing },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('goes back to a safe returnUrl after creating the account, and keeps it on the sign-in link', async () => {
    const root = await open('/register?returnUrl=%2Fjoin%2Fabc');
    const signIn = Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href^="/login"]'));
    expect(signIn.length).toBeGreaterThan(0);
    for (const a of signIn) {
      expect(new URL(a.href).searchParams.get('returnUrl')).toBe('/join/abc');
    }

    await createAccount(root);
    expect(TestBed.inject(Router).url).toBe('/join/abc');
  });

  it('ignores an off-site returnUrl and goes to the dashboard', async () => {
    const root = await open('/register?returnUrl=https%3A%2F%2Fevil.example');
    expect(root.querySelector('a[href^="/login"]')?.getAttribute('href')).toBe('/login');

    await createAccount(root);
    expect(TestBed.inject(Router).url).toBe('/app');
  });
});
