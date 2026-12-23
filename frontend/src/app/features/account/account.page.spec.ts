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

  describe("a vendor's UPI ID", () => {
    function vendor(changes: Partial<UserProfile> = {}, upiId?: string): UserProfile {
      return profile({
        role: 'VENDOR',
        customer: undefined,
        vendor: {
          businessName: 'Asha Decor',
          slug: 'asha-decor',
          city: 'Pune',
          verificationStatus: 'APPROVED',
          ...(upiId ? { upiId } : {}),
        },
        ...changes,
      });
    }

    const field = (root: HTMLElement) => root.querySelector('input#acc-upiId') as HTMLInputElement | null;

    function type(root: HTMLElement, value: string): void {
      const input = field(root)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    }

    it('shows the saved UPI ID and sends a new one, without the spaces around it', async () => {
      const root = await open(vendor({}, 'asha@okaxis'));
      expect(field(root)!.value).toBe('asha@okaxis');
      expect(field(root)!.disabled).toBe(false);
      expect(root.querySelector('#acc-upiId-hint')!.textContent).toContain('Customers with a payment due');

      type(root, '  Asha.Decor@OkHdfcBank ');
      const req = await submit(root);
      expect(req.request.body).toEqual({
        fullName: 'Asha Verma',
        phone: '',
        preferredLanguage: 'en',
        emailNotifications: true,
        upiId: 'Asha.Decor@OkHdfcBank',
      });
      req.flush(ok(vendor({}, 'asha.decor@okhdfcbank')));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(field(root)!.value).toBe('asha.decor@okhdfcbank');
    });

    it('sends an empty UPI ID to remove it', async () => {
      const root = await open(vendor({}, 'asha@okaxis'));
      type(root, '');

      const req = await submit(root);
      expect(req.request.body.upiId).toBe('');
      req.flush(ok(vendor()));
    });

    it('says what a UPI ID looks like, and saves nothing until it does', async () => {
      const root = await open(vendor());
      for (const bad of ['asha', 'asha@', '@okaxis', 'asha@ok axis', 'asha@ok.axis']) {
        type(root, bad);
        expect(root.querySelector('#acc-upiId-error')?.textContent, bad).toContain('Enter a UPI ID like name@okaxis');
        expect(field(root)!.getAttribute('aria-invalid')).toBe('true');
      }
      (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      http.expectNone((r) => r.method === 'PATCH');
      expect(document.activeElement).toBe(field(root));
    });

    it("is locked for demo vendors, whose UPI ID could take a stranger's money", async () => {
      const root = await open(vendor({ demo: true }));
      expect(field(root)!.disabled).toBe(true);
      expect(root.querySelector('#acc-upiId-hint')!.textContent).toContain("Demo vendors can't take payments");

      const name = root.querySelector('input#acc-fullName') as HTMLInputElement;
      name.value = 'Asha R';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      const req = await submit(root);
      expect(req.request.body).not.toHaveProperty('upiId');
      req.flush(ok(vendor({ demo: true, fullName: 'Asha R' })));
    });

    it('is not offered to customers', async () => {
      const root = await open(profile());
      expect(field(root)).toBeNull();
    });
  });
});
