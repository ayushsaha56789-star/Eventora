import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AuthService } from '../../core/auth/auth.service';
import { NoticeService } from '../../core/notice/notice.service';
import { buttonNamed, hasButton, renderFixture, textOf } from '../admin/admin-testing';
import { TOKEN, invitePreview, seedSession } from '../team/team-testing';
import { JoinPage } from './join.page';

describe('JoinPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<JoinPage>;

  function create(token = TOKEN): void {
    fixture = TestBed.createComponent(JoinPage);
    fixture.componentRef.setInput('token', token);
    fixture.detectChanges();
  }

  function expectPreview(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === `/api/events/invites/${TOKEN}`);
  }

  async function load(changes = {}): Promise<HTMLElement> {
    expectPreview().flush(ok(invitePreview(changes)));
    return renderFixture(fixture);
  }

  function linkTo(root: HTMLElement, label: string): HTMLAnchorElement {
    const a = Array.from(root.querySelectorAll('a')).find((el) => textOf(el).includes(label));
    if (!a) {
      throw new Error(`No link "${label}"`);
    }
    return a;
  }

  function setUp(): void {
    TestBed.configureTestingModule({
      imports: [JoinPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('signed out', () => {
    beforeEach(() => {
      localStorage.clear();
      setUp();
    });

    it('shows the event, who invited them and the role, and asks them to sign in', async () => {
      create();
      const root = await load();

      expect(textOf(root.querySelector('h1'))).toBe('Our wedding');
      expect(textOf(root)).toContain('Wedding');
      expect(textOf(root)).toContain('Pune');
      expect(textOf(root)).toContain('Zoya Khan invited you to help plan this event. Your role: Can edit.');
      expect(textOf(root)).toContain('Can change the budget, checklist and guests');
      expect(textOf(root)).toContain('Use the account for as***@example.com.');

      for (const [label, path] of [
        ['Sign in', '/login'],
        ['Create an account', '/register'],
      ]) {
        const url = new URL(linkTo(root, label).href);
        expect(url.pathname).toBe(path);
        expect(url.searchParams.get('returnUrl')).toBe(`/join/${TOKEN}`);
      }
      expect(hasButton(root, 'Join the planning')).toBe(false);
      expect(textOf(root)).toContain("Don't share it");
    });

    it('keeps the private link out of search engines and referrers while open', async () => {
      create();
      await load();
      expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
      expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer');

      fixture.destroy();
      expect(document.querySelector('meta[name="robots"]')).toBeNull();
      expect(document.querySelector('meta[name="referrer"]')).toBeNull();
    });

    it('says the link does not work without asking the server about a malformed code', async () => {
      create('not-a-real-code');
      const root = await renderFixture(fixture);
      expect(textOf(root)).toContain("This link doesn't work");
    });

    it('says so when the server answers that the invitation does not exist', async () => {
      create();
      expectPreview().flush(fail('NOT_FOUND', 'Invitation not found.'), { status: 404, statusText: 'Not Found' });
      const root = await renderFixture(fixture);
      expect(textOf(root)).toContain("This link doesn't work");
    });

    it('is honest when the server does not have invitations yet', async () => {
      create();
      expectPreview().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
      const root = await renderFixture(fixture);
      expect(textOf(root)).toContain('Invitations go live with the next server update');
      expect(hasButton(root, 'Decline the invitation')).toBe(false);
    });

    it('can decline without an account and shows the saved answer', async () => {
      create();
      let root = await load();

      buttonNamed(root, 'Decline the invitation').click();
      root = await renderFixture(fixture);
      expect(textOf(root)).toContain('The organiser will see that you said no.');
      buttonNamed(root, 'Yes, decline').click();

      const req = http.expectOne(`/api/events/invites/${TOKEN}/decline`);
      expect(req.request.method).toBe('POST');
      req.flush(ok(invitePreview({ status: 'DECLINED', open: false, closedReason: 'DECLINED' })));
      root = await renderFixture(fixture);

      expect(textOf(root)).toContain('You declined the invitation. The organiser can see this.');
      expect(hasButton(root, 'Decline the invitation')).toBe(false);
      expect(textOf(root)).not.toContain('Sign in or create an account to join.');
    });

    it('explains a link that has run out and offers nothing to press', async () => {
      create();
      const root = await load({ open: false, closedReason: 'EXPIRED', expiresAt: '2026-12-01T10:00:00Z' });
      expect(textOf(root)).toContain('This link has expired. Ask the organiser for a new one.');
      expect(hasButton(root, 'Decline the invitation')).toBe(false);
      expect(root.querySelector('a[href^="/login"]')).toBeNull();
    });
  });

  describe('signed in as a customer', () => {
    beforeEach(() => {
      seedSession('CUSTOMER');
      setUp();
    });

    it('joins and opens the event', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const notice = vi.spyOn(TestBed.inject(NoticeService), 'show');
      create();
      let root = await load();
      expect(textOf(root)).toContain('Signed in as Asha Verma (asha@example.com).');

      buttonNamed(root, 'Join the planning').click();
      root = await renderFixture(fixture);
      expect(buttonNamed(root, 'Join the planning').disabled).toBe(true);

      const req = http.expectOne(`/api/events/invites/${TOKEN}/accept`);
      expect(req.request.method).toBe('POST');
      req.flush(ok({ eventId: 7, role: 'EDITOR' }));
      await renderFixture(fixture);

      expect(notice).toHaveBeenCalledWith({ tone: 'success', key: 'join.joined', params: { title: 'Our wedding' } });
      expect(navigate).toHaveBeenCalledWith(['/app/events', 7]);
    });

    it('explains a different account and lets them switch, coming back to the link', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      create();
      let root = await load();

      buttonNamed(root, 'Join the planning').click();
      http
        .expectOne(`/api/events/invites/${TOKEN}/accept`)
        .flush(fail('INVITE_EMAIL_MISMATCH', 'Wrong account.'), { status: 403, statusText: 'Forbidden' });
      root = await renderFixture(fixture);

      expect(textOf(root)).toContain(
        "This invitation is for as***@example.com, and you're signed in with a different email address.",
      );
      buttonNamed(root, 'Sign out and use another account').click();
      http.expectOne('/api/auth/logout').flush(ok(null));

      expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: `/join/${TOKEN}` } });
    });

    it('reloads the invitation when someone answered it meanwhile', async () => {
      create();
      let root = await load();

      buttonNamed(root, 'Join the planning').click();
      http
        .expectOne(`/api/events/invites/${TOKEN}/accept`)
        .flush(fail('INVITE_CLOSED', 'Closed.'), { status: 409, statusText: 'Conflict' });
      await renderFixture(fixture);

      expectPreview().flush(ok(invitePreview({ status: 'ACCEPTED', open: false, closedReason: 'ACCEPTED' })));
      root = await renderFixture(fixture);

      expect(textOf(root)).toContain('This invitation is no longer open.');
      expect(textOf(root)).toContain('This invitation has already been accepted.');
      expect(hasButton(root, 'Join the planning')).toBe(false);
      expect(linkTo(root, 'Go to your events').getAttribute('href')).toBe('/app/events');
    });
  });

  describe('signed in with another kind of account', () => {
    beforeEach(() => {
      seedSession('VENDOR', { fullName: 'Studio Owner', email: 'studio@example.com' });
      setUp();
    });

    it('says only customer accounts can join', async () => {
      create();
      const root = await load();
      expect(textOf(root)).toContain('Only customer accounts can plan events.');
      expect(hasButton(root, 'Join the planning')).toBe(false);
      expect(hasButton(root, 'Sign out and use another account')).toBe(true);
    });
  });
});
