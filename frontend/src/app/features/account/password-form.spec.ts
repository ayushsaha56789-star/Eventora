import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { PasswordForm } from './password-form';

/** Changing the password on the account page. */
describe('PasswordForm', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PasswordForm>;
  let root: HTMLElement;

  function signIn(remember: boolean): void {
    const res = testAuthResponse();
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user, remember }),
    );
    if (!remember) {
      document.cookie = 'ev_alive=1; Path=/; SameSite=Strict';
    }
  }

  async function open(demo = false): Promise<void> {
    TestBed.configureTestingModule({
      imports: [PasswordForm],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PasswordForm);
    fixture.componentRef.setInput('demo', demo);
    fixture.detectChanges();
    await fixture.whenStable();
    root = fixture.nativeElement as HTMLElement;
  }

  function type(id: string, value: string): void {
    const input = root.querySelector(`#${id}`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  function submit(): void {
    (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function expectChange(): TestRequest {
    return http.expectOne((r) => r.method === 'PUT' && r.url === '/api/users/me/password');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function errorOf(id: string): string {
    return root.querySelector(`#${id}-error`)?.textContent?.trim() ?? '';
  }

  afterEach(() => {
    http.verify();
    localStorage.clear();
    document.cookie = 'ev_alive=; Path=/; Max-Age=0';
  });

  it('sends both passwords, keeps this device signed in with the new sign-in, and clears the form', async () => {
    signIn(true);
    await open();
    expect(root.textContent).toContain('Changing it signs you out on your other devices.');

    type('pw-currentPassword', 'Passw0rd!');
    type('pw-newPassword', 'Fresh-Start-42');
    submit();

    const req = expectChange();
    expect(req.request.body).toEqual({ currentPassword: 'Passw0rd!', newPassword: 'Fresh-Start-42', rememberMe: true });
    req.flush(ok({ ...testAuthResponse(), accessToken: 'new.token.value' }));
    await settle();

    expect(root.textContent).toContain('Your password was changed. You were signed out on your other devices.');
    expect((root.querySelector('#pw-currentPassword') as HTMLInputElement).value).toBe('');
    expect((root.querySelector('#pw-newPassword') as HTMLInputElement).value).toBe('');
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}').token).toBe('new.token.value');
  });

  it('keeps a sign-in without "keep me signed in" that way', async () => {
    signIn(false);
    await open();

    type('pw-currentPassword', 'Passw0rd!');
    type('pw-newPassword', 'Fresh-Start-42');
    submit();

    const req = expectChange();
    expect(req.request.body.rememberMe).toBe(false);
    req.flush(ok(testAuthResponse()));
    await settle();
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}').remember).toBe(false);
  });

  it('checks both fields before sending anything', async () => {
    signIn(true);
    await open();

    submit();
    expect(errorOf('pw-currentPassword')).toBe('Enter your current password.');
    expect(errorOf('pw-newPassword')).toBe('Enter a new password.');
    expect(document.activeElement?.id).toBe('pw-currentPassword');

    type('pw-currentPassword', 'Passw0rd!');
    type('pw-newPassword', 'short1');
    fixture.detectChanges();
    expect(errorOf('pw-newPassword')).toBe('Use 8 to 72 characters.');

    type('pw-newPassword', 'onlyletters');
    fixture.detectChanges();
    expect(errorOf('pw-newPassword')).toBe('Use at least one letter and one number.');

    type('pw-newPassword', 'Passw0rd!');
    fixture.detectChanges();
    expect(errorOf('pw-newPassword')).toBe('Choose a password different from your current one.');
    submit();
    // http.verify() in afterEach: nothing was sent.
  });

  it('shows a wrong current password on its field, and moves there', async () => {
    signIn(true);
    await open();

    type('pw-currentPassword', 'Wrong-123');
    type('pw-newPassword', 'Fresh-Start-42');
    submit();
    expectChange().flush(fail('WRONG_PASSWORD', 'Your current password is not correct.', {
      currentPassword: 'This is not your current password.',
    }), { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(errorOf('pw-currentPassword')).toBe("That isn't your current password.");
    expect(root.querySelector('#pw-currentPassword')?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement?.id).toBe('pw-currentPassword');
    expect(root.querySelector('ev-form-alert')).toBeNull();
  });

  it('shows a rule only the server checks on its field', async () => {
    signIn(true);
    await open();

    type('pw-currentPassword', 'Passw0rd!');
    type('pw-newPassword', 'Abc1पासवर्डपासवर्डपासवर्डपासवर्ड');
    submit();
    expectChange().flush(fail('VALIDATION_FAILED', 'Some fields are not valid.', {
      newPassword: 'Use a shorter password: at most 72 bytes.',
    }), { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(errorOf('pw-newPassword')).toBe('Use a shorter password: at most 72 bytes.');
    expect(document.activeElement?.id).toBe('pw-newPassword');
    expect(root.querySelector('ev-form-alert')).toBeNull();
  });

  it('says when there were too many wrong passwords', async () => {
    signIn(true);
    await open();

    type('pw-currentPassword', 'Wrong-123');
    type('pw-newPassword', 'Fresh-Start-42');
    submit();
    expectChange().flush(fail('TOO_MANY_ATTEMPTS', 'Too many failed login attempts.'), {
      status: 429,
      statusText: 'Too Many Requests',
    });
    await settle();

    expect(root.querySelector('ev-form-alert')?.textContent).toContain('Too many wrong passwords.');
  });

  it('explains that demo accounts keep their password, with no form', async () => {
    signIn(true);
    await open(true);

    expect(root.textContent).toContain("Demo accounts can't change their password");
    expect(root.querySelector('form')).toBeNull();
  });
});
