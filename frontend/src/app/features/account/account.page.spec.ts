import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import { UserProfile } from '../../core/api/api.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { AccountPage } from './account.page';

/** The account page's email switch: what it shows, and what saving sends. */
describe('AccountPage email notifications', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AccountPage>;

  function profile(changes: Partial<UserProfile> = {}): UserProfile {
    return {
      id: 7,
      email: 'asha@example.com',
      fullName: 'Asha Verma',
      role: 'CUSTOMER',
      preferredLanguage: 'en',
      demo: false,
      customer: { city: 'Pune' },
      emailNotifications: true,
      emailAvailable: true,
      ...changes,
    };
  }

  async function open(p: UserProfile): Promise<HTMLElement> {
    fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === '/api/users/me').flush(ok(p));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function checkbox(root: HTMLElement): HTMLInputElement {
    return root.querySelector('input#acc-email-notify') as HTMLInputElement;
  }

  function hint(root: HTMLElement): string {
    return root.querySelector('#acc-email-notify-hint')?.textContent?.trim() ?? '';
  }

  async function submit(root: HTMLElement): Promise<TestRequest> {
    (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    return http.expectOne((r) => r.method === 'PATCH' && r.url === '/api/users/me');
  }

  beforeEach(() => {
    localStorage.clear();
    const res = testAuthResponse();
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
    );
    TestBed.configureTestingModule({
      imports: [AccountPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('shows the choice that was saved, and says what it does', async () => {
    const root = await open(profile());

    const box = checkbox(root);
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(false);
    expect(box.getAttribute('aria-describedby')).toBe('acc-email-notify-hint');
    expect(root.textContent).toContain('Email me my notifications');
    expect(hint(root)).toContain("We'll email you what appears in your notifications");

    const off = await open(profile({ emailNotifications: false }));
    expect(checkbox(off).checked).toBe(false);
  });

  it('says so when this server sends no emails yet, and still keeps the choice', async () => {
    const root = await open(profile({ emailAvailable: false }));

    expect(hint(root)).toContain("This server isn't set up to send emails yet");
    expect(checkbox(root).disabled).toBe(false);
  });

  it('sends the new choice when saved', async () => {
    const root = await open(profile());
    const box = checkbox(root);
    box.click();
    fixture.detectChanges();

    const req = await submit(root);
    expect(req.request.body).toEqual({
      fullName: 'Asha Verma',
      phone: '',
      preferredLanguage: 'en',
      city: 'Pune',
      emailNotifications: false,
    });
    req.flush(ok(profile({ emailNotifications: false })));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(checkbox(root).checked).toBe(false);
    expect(root.textContent).toContain('Your changes are saved.');
  });

  it('offers no choice to demo accounts, and sends none', async () => {
    const root = await open(profile({ demo: true }));
    const box = checkbox(root);

    expect(box.disabled).toBe(true);
    expect(hint(root)).toContain('Demo accounts never get emails');

    const name = root.querySelector('input#acc-fullName') as HTMLInputElement;
    name.value = 'Asha V';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const req = await submit(root);
    expect(req.request.body).not.toHaveProperty('emailNotifications');
    expect(req.request.body.fullName).toBe('Asha V');
    req.flush(ok(profile({ demo: true, fullName: 'Asha V' })));
  });
});
