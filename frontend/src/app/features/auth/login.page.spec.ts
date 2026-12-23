import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fail, ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { LoginPage } from './login.page';

@Component({ template: '<p>landed</p>' })
class Landing {}

describe('LoginPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  async function open(url = '/login'): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create(url);
    return harness.routeNativeElement as HTMLElement;
  }

  function type(root: HTMLElement, selector: string, value: string): void {
    const input = root.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  async function submit(root: HTMLElement): Promise<void> {
    (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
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
            { path: 'login', component: LoginPage },
            { path: 'register', component: Landing },
            { path: 'app', component: Landing },
            { path: 'vendors', component: Landing },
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

  it('validates before calling the API', async () => {
    const root = await open();
    await submit(root);

    expect(root.querySelector('#login-email-error')?.textContent).toBeTruthy();
    expect(root.querySelector('#login-password-error')?.textContent).toBeTruthy();
    expect(root.querySelector('#login-email')?.getAttribute('aria-invalid')).toBe('true');
    http.expectNone('/api/auth/login');
  });

  it('shows the translated error for wrong credentials and clears the password', async () => {
    const root = await open();
    type(root, '#login-email', 'asha@example.com');
    type(root, '#login-password', 'wrong-password');
    await submit(root);

    http
      .expectOne('/api/auth/login')
      .flush(fail('INVALID_CREDENTIALS', 'Invalid email or password.'), { status: 401, statusText: 'Unauthorized' });
    await harness.fixture.whenStable();

    expect(root.textContent).toContain("That email and password don't match");
    expect((root.querySelector('#login-password') as HTMLInputElement).value).toBe('');
    expect((root.querySelector('#login-email') as HTMLInputElement).value).toBe('asha@example.com');
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('signs in and goes to the role dashboard', async () => {
    const root = await open();
    type(root, '#login-email', '  asha@example.com ');
    type(root, '#login-password', 'Correct@123');
    await submit(root);

    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ email: 'asha@example.com', password: 'Correct@123', rememberMe: false });
    req.flush(ok(testAuthResponse()));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/app');
  });

  it('asks to stay signed in only when the box is ticked', async () => {
    const root = await open();
    const remember = root.querySelector('#login-remember') as HTMLInputElement;
    expect(remember.checked).toBe(false);
    expect(root.textContent).toContain('Keep me signed in');
    expect(root.querySelector('#login-remember-hint')?.textContent).toContain('shared computer');

    type(root, '#login-email', 'asha@example.com');
    type(root, '#login-password', 'Correct@123');
    remember.click();
    await submit(root);

    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toMatchObject({ rememberMe: true });
    req.flush(ok(testAuthResponse()));
    await harness.fixture.whenStable();
    expect(JSON.parse(localStorage.getItem('ev.session') ?? '{}')).toMatchObject({ remember: true });
  });

  it('returns to a safe returnUrl after signing in', async () => {
    const root = await open('/login?returnUrl=%2Fvendors%3Fcity%3DPune');
    type(root, '#login-email', 'asha@example.com');
    type(root, '#login-password', 'Correct@123');
    await submit(root);

    http.expectOne('/api/auth/login').flush(ok(testAuthResponse()));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/vendors?city=Pune');
  });

  it('ignores an off-site returnUrl', async () => {
    const root = await open('/login?returnUrl=https%3A%2F%2Fevil.example');
    type(root, '#login-email', 'asha@example.com');
    type(root, '#login-password', 'Correct@123');
    await submit(root);

    http.expectOne('/api/auth/login').flush(ok(testAuthResponse()));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/app');
  });

  it('keeps a safe returnUrl on the link to the register page', async () => {
    const root = await open('/login?returnUrl=%2Fjoin%2Fabc');
    const register = root.querySelector<HTMLAnchorElement>('a[href^="/register"]')!;
    expect(new URL(register.href).searchParams.get('returnUrl')).toBe('/join/abc');
  });

  it('drops an unsafe returnUrl from the link to the register page', async () => {
    const root = await open('/login?returnUrl=%2F%2Fevil.example');
    expect(root.querySelector('a[href^="/register"]')?.getAttribute('href')).toBe('/register');
  });

  it('explains why the user was sent here when the session expired', async () => {
    const root = await open('/login?expired=1');
    expect(root.textContent).toContain('Your session has ended. Please sign in again.');
  });

  it('does not mention an expired session on a normal visit', async () => {
    const root = await open('/login');
    expect(root.textContent).not.toContain('Your session has ended');
  });
});
