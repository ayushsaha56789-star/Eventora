import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { testFavourite, testVendorDetail } from '../../../testing/fixtures';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Budget } from '../../core/api/planning.models';
import { EventTeam, Shortlist } from '../../core/api/team.models';
import { NoticeService } from '../../core/notice/notice.service';
import { buttonNamed, hasButton, renderFixture, textOf, typeInto } from '../admin/admin-testing';
import { TeamPage } from './team.page';
import {
  TOKEN,
  budgetWith,
  expense,
  item,
  member,
  plannedEvent,
  seedSession,
  shortlistOf,
  teamOf,
} from './team-testing';

const NO_ENDPOINT = fail('NOT_FOUND', 'No endpoint matches this path.');
const NOT_FOUND = { status: 404, statusText: 'Not Found' };

describe('TeamPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<TeamPage>;

  const owner = member(1, {
    role: 'OWNER',
    name: 'Asha Verma',
    email: 'asha@example.com',
    you: true,
    invitedAt: null,
    respondedAt: null,
  });
  const bina = member(2, { name: 'Bina Rao', email: 'bina@example.com' });
  const kabir = member(3, {
    status: 'INVITED',
    name: null,
    email: 'kabir@example.com',
    respondedAt: null,
    inviteToken: TOKEN,
    inviteExpiresAt: '2099-01-01T00:00:00Z',
  });
  const dev = member(4, { status: 'DECLINED', name: null, email: 'dev@example.com', respondedAt: '2026-12-05T10:00:00Z' });

  function create(id = '7'): void {
    fixture = TestBed.createComponent(TeamPage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
  }

  function get(url: string): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === url);
  }

  /** Opens the page and answers the event, team, shortlist and budget requests. */
  async function open(
    team: EventTeam = teamOf([owner, bina, kabir, dev]),
    shortlist: Shortlist = shortlistOf([]),
    budget: Budget = budgetWith([]),
  ): Promise<HTMLElement> {
    create();
    get('/api/events/7').flush(ok(plannedEvent()));
    get('/api/events/7/members').flush(ok(team));
    await renderFixture(fixture);
    get('/api/events/7/shortlist').flush(ok(shortlist));
    get('/api/events/7/budget').flush(ok(budget));
    return renderFixture(fixture);
  }

  const people = (root: HTMLElement) => root.querySelector<HTMLElement>('[aria-labelledby="ev-team-people"]')!;
  const shortlistSection = (root: HTMLElement) => root.querySelector<HTMLElement>('[aria-labelledby="ev-team-shortlist"]')!;
  const paidSection = (root: HTMLElement) => root.querySelector<HTMLElement>('[aria-labelledby="ev-team-paid"]')!;
  const memberRow = (root: HTMLElement, id: number) => root.querySelector<HTMLElement>(`[data-member="${id}"]`)!;
  const itemRow = (root: HTMLElement, id: number) => root.querySelector<HTMLElement>(`[data-item="${id}"]`)!;

  beforeEach(() => {
    seedSession('CUSTOMER');
    TestBed.configureTestingModule({
      imports: [TeamPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('before the server has it', () => {
    it('says planning together is coming and asks for nothing else', async () => {
      create();
      get('/api/events/7').flush(ok(plannedEvent()));
      get('/api/events/7/members').flush(NO_ENDPOINT, NOT_FOUND);
      const root = await renderFixture(fixture);

      expect(textOf(root)).toContain('Planning together goes live with the next server update');
      expect(textOf(root)).toContain('Shortlist vendors and packages and vote on them together');
      expect(people(root)).toBeNull();
    });

    it('shows the shortlist as coming when only that part is missing', async () => {
      create();
      get('/api/events/7').flush(ok(plannedEvent()));
      get('/api/events/7/members').flush(ok(teamOf([owner])));
      await renderFixture(fixture);
      get('/api/events/7/shortlist').flush(NO_ENDPOINT, NOT_FOUND);
      get('/api/events/7/budget').flush(ok(budgetWith([])));
      const root = await renderFixture(fixture);

      expect(textOf(shortlistSection(root))).toContain('Shortlist and votes go live with the next server update');
      expect(textOf(people(root))).toContain('Asha Verma');
    });

    it('says when the server does not record who paid yet', async () => {
      const root = await open(teamOf([owner, bina]), shortlistOf([]), budgetWith([expense(1, 900, undefined)]));
      expect(textOf(paidSection(root))).toContain('Recording who paid goes live with the next server update');
      expect(paidSection(root).querySelector('table')).toBeNull();
    });

    it('treats a malformed event id as not found without asking the server', async () => {
      create('abc');
      const root = await renderFixture(fixture);
      expect(textOf(root)).toContain('Event not found');
    });
  });

  describe('people, as the organiser', () => {
    it('lists the organiser, people who joined, open invitations and declined ones', async () => {
      const root = await open();
      const section = people(root);

      expect(textOf(section)).toContain('3 of 10 places used');
      const ids = Array.from(section.querySelectorAll('[data-member]')).map((li) => li.getAttribute('data-member'));
      expect(ids).toEqual(['1', '2', '3', '4']);

      expect(textOf(memberRow(root, 1))).toContain('Organiser');
      expect(textOf(memberRow(root, 1))).toContain('You');
      expect(memberRow(root, 1).querySelector('select')).toBeNull();

      expect(memberRow(root, 2).querySelector('select')?.value).toBe('EDITOR');
      expect(hasButton(memberRow(root, 2), 'Remove')).toBe(true);

      const invited = memberRow(root, 3);
      expect(textOf(invited)).toContain('Invited');
      expect(hasButton(invited, 'Copy link')).toBe(true);
      expect(hasButton(invited, 'New link')).toBe(true);
      expect(hasButton(invited, 'Cancel invitation')).toBe(true);
      const links = Array.from(invited.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? '');
      const whatsapp = links.find((h) => h.startsWith('https://wa.me/?text='));
      expect(decodeURIComponent(whatsapp ?? '')).toContain(`Join me in planning "Our wedding" on Eventora: `);
      expect(decodeURIComponent(whatsapp ?? '')).toContain(`/join/${TOKEN}`);
      expect(links.some((h) => h.startsWith('mailto:kabir%40example.com?subject='))).toBe(true);

      expect(textOf(memberRow(root, 4))).toContain('Declined');
      expect(hasButton(memberRow(root, 4), 'Invite again')).toBe(true);
    });

    it('marks an invitation whose link ran out', async () => {
      const root = await open(teamOf([owner, { ...kabir, inviteExpiresAt: '2026-01-01T00:00:00Z' }]));
      const row = memberRow(root, 3);
      expect(textOf(row)).toContain('Link expired');
      expect(hasButton(row, 'Copy link')).toBe(false);
      expect(hasButton(row, 'New link')).toBe(true);
    });

    it('catches an address already on the team, then invites a new one and shows its link', async () => {
      let root = await open();
      buttonNamed(people(root), 'Invite someone').click();
      root = await renderFixture(fixture);

      const email = root.querySelector<HTMLInputElement>('#ev-invite-email')!;
      const form = email.closest('form')!;
      typeInto(email, ' KABIR@example.com ');
      form.dispatchEvent(new Event('submit'));
      root = await renderFixture(fixture);
      expect(textOf(form)).toContain('This person is already on the event or invited.');

      typeInto(email, 'meera@example.com');
      typeInto(root.querySelector<HTMLSelectElement>('#ev-invite-role')!, 'VIEWER');
      root = await renderFixture(fixture);
      expect(textOf(form)).toContain("Can see the plans and vote on the shortlist, but can't change anything.");
      form.dispatchEvent(new Event('submit'));

      const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/events/7/members');
      expect(req.request.body).toEqual({ email: 'meera@example.com', role: 'VIEWER' });
      const token = 'm'.repeat(43);
      req.flush(
        ok(
          member(5, {
            role: 'VIEWER',
            status: 'INVITED',
            name: null,
            email: 'meera@example.com',
            respondedAt: null,
            inviteToken: token,
            inviteExpiresAt: '2099-01-01T00:00:00Z',
          }),
        ),
      );
      root = await renderFixture(fixture);

      expect(root.querySelector('#ev-invite-email')).toBeNull();
      expect(textOf(people(root))).toContain('4 of 10 places used');
      const link = memberRow(root, 5).querySelector<HTMLInputElement>('#ev-link-5');
      expect(link?.value).toBe(`${location.origin}/join/${token}`);
      expect(textOf(memberRow(root, 5))).toContain('Send it only to the person invited.');
    });

    it('shows the server reason when an invitation is refused', async () => {
      let root = await open();
      buttonNamed(people(root), 'Invite someone').click();
      root = await renderFixture(fixture);
      const email = root.querySelector<HTMLInputElement>('#ev-invite-email')!;
      typeInto(email, 'meera@example.com');
      email.closest('form')!.dispatchEvent(new Event('submit'));
      http
        .expectOne('/api/events/7/members')
        .flush(fail('MEMBERS_LIMIT', 'Full.'), { status: 409, statusText: 'Conflict' });
      root = await renderFixture(fixture);
      expect(textOf(people(root))).toContain('All places on this event are taken.');
    });

    it('cannot invite when every place is taken', async () => {
      const root = await open(teamOf([owner, bina, kabir], { memberLimit: 3 }));
      expect(buttonNamed(people(root), 'Invite someone').disabled).toBe(true);
      expect(textOf(people(root))).toContain('All places are taken.');
    });

    it('changes a role, and puts the select back when the server says no', async () => {
      const notice = vi.spyOn(TestBed.inject(NoticeService), 'show');
      let root = await open();
      let select = memberRow(root, 2).querySelector('select')!;

      typeInto(select, 'VIEWER');
      let req = http.expectOne('/api/events/7/members/2');
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ role: 'VIEWER' });
      req.flush(ok({ ...bina, role: 'VIEWER' }));
      root = await renderFixture(fixture);
      select = memberRow(root, 2).querySelector('select')!;
      expect(select.value).toBe('VIEWER');
      expect(notice).toHaveBeenCalledWith({
        tone: 'success',
        key: 'team.members.roleChanged',
        params: { name: 'Bina Rao', role: 'View only' },
      });

      typeInto(select, 'EDITOR');
      req = http.expectOne('/api/events/7/members/2');
      req.flush(fail('FORBIDDEN', 'No.'), { status: 403, statusText: 'Forbidden' });
      root = await renderFixture(fixture);
      expect(memberRow(root, 2).querySelector('select')!.value).toBe('VIEWER');
      expect(textOf(memberRow(root, 2))).toContain("You don't have access to this.");
    });

    it('removes someone after confirming', async () => {
      let root = await open();
      buttonNamed(memberRow(root, 2), 'Remove').click();
      root = await renderFixture(fixture);
      expect(textOf(memberRow(root, 2))).toContain('Remove Bina Rao from this event?');

      buttonNamed(memberRow(root, 2), 'Yes, remove').click();
      const req = http.expectOne('/api/events/7/members/2');
      expect(req.request.method).toBe('DELETE');
      req.flush(ok(null));
      root = await renderFixture(fixture);

      expect(memberRow(root, 2)).toBeNull();
      expect(textOf(people(root))).toContain('2 of 10 places used');
    });

    it('makes a new link for an open invitation and shows it', async () => {
      let root = await open();
      buttonNamed(memberRow(root, 3), 'New link').click();
      const req = http.expectOne('/api/events/7/members/3/link');
      expect(req.request.method).toBe('POST');
      const fresh = 'n'.repeat(43);
      req.flush(ok({ ...kabir, inviteToken: fresh }));
      root = await renderFixture(fixture);
      expect(memberRow(root, 3).querySelector<HTMLInputElement>('#ev-link-3')?.value).toBe(`${location.origin}/join/${fresh}`);
    });
  });

  describe('people, as someone invited', () => {
    const ownerSeen = { ...owner, you: false, email: null };
    const me = { ...bina, you: true };

    it('shows their role and lets them leave', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const notice = vi.spyOn(TestBed.inject(NoticeService), 'show');
      let root = await open(teamOf([ownerSeen, me], { myRole: 'EDITOR', myMemberId: 2, canManage: false }));

      expect(textOf(root)).toContain('Your role on this event: Can edit.');
      expect(hasButton(people(root), 'Invite someone')).toBe(false);
      expect(textOf(people(root))).toContain('Only the organiser can invite people or change roles.');
      expect(memberRow(root, 2).querySelector('select')).toBeNull();
      expect(hasButton(memberRow(root, 1), 'Remove')).toBe(false);

      buttonNamed(memberRow(root, 2), 'Leave event').click();
      root = await renderFixture(fixture);
      expect(textOf(memberRow(root, 2))).toContain("Leave this event? You'd need a new invitation to come back.");
      buttonNamed(memberRow(root, 2), 'Yes, leave').click();

      http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/events/7/members/2').flush(ok(null));
      await renderFixture(fixture);
      expect(notice).toHaveBeenCalledWith({ tone: 'success', key: 'team.members.leftNotice', params: { title: 'Our wedding' } });
      expect(navigate).toHaveBeenCalledWith('/app/events');
    });

    it('tells the organiser of a closed event that nothing can change', async () => {
      const root = await open(teamOf([owner, bina], { canManage: false }), shortlistOf([], { canAdd: false, canVote: false }));
      expect(textOf(root)).toContain('This event is cancelled or completed');
      expect(hasButton(people(root), 'Invite someone')).toBe(false);
      expect(textOf(shortlistSection(root))).toContain('Voting is closed for this event.');
    });
  });

  describe('shortlist', () => {
    const liked = item(1, {
      up: 1,
      votes: [{ memberId: 2, name: 'Bina Rao', vote: 'UP', you: false }],
      note: 'Their thali was the best we tried.',
    });

    it('ranks options, marks the top pick and links to compare and book', async () => {
      const root = await open(undefined, shortlistOf([item(2), liked, item(3, { package: null })]));
      const section = shortlistSection(root);

      const order = Array.from(section.querySelectorAll('[data-item]')).map((li) => li.getAttribute('data-item'));
      expect(order).toEqual(['1', '2', '3']);
      expect(textOf(itemRow(root, 1))).toContain('Top pick');
      expect(textOf(itemRow(root, 2))).not.toContain('Top pick');
      expect(textOf(itemRow(root, 1))).toContain('Liked by Bina Rao');
      expect(textOf(itemRow(root, 1))).toContain('“Their thali was the best we tried.”');
      expect(textOf(itemRow(root, 3))).toContain('Any package');

      const compare = Array.from(section.querySelectorAll('a')).find((a) => textOf(a).includes('Compare top picks'));
      expect(compare?.getAttribute('href')).toBe('/compare?ids=101,102');
      const book = Array.from(itemRow(root, 1).querySelectorAll('a')).find((a) => textOf(a).includes('Request booking'));
      expect(book?.getAttribute('href')).toBe('/vendors/vendor-1/book?package=101&event=7');
      expect(Array.from(itemRow(root, 3).querySelectorAll('a')).some((a) => textOf(a).includes('Request booking'))).toBe(false);
    });

    it('votes, shows the saved count, and takes the vote back on a second press', async () => {
      let root = await open(undefined, shortlistOf([liked, item(2)]));
      let like = itemRow(root, 2).querySelector<HTMLButtonElement>('button[aria-pressed]')!;
      expect(like.getAttribute('aria-label')).toBe('Like Vendor 2 (0 likes)');
      expect(like.getAttribute('aria-pressed')).toBe('false');

      like.click();
      let req = http.expectOne('/api/events/7/shortlist/2/vote');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ vote: 'UP' });
      req.flush(
        ok(item(2, { up: 1, myVote: 'UP', votes: [{ memberId: 1, name: 'Asha Verma', vote: 'UP', you: true }] })),
      );
      root = await renderFixture(fixture);

      like = itemRow(root, 2).querySelector<HTMLButtonElement>('button[aria-pressed]')!;
      expect(like.getAttribute('aria-pressed')).toBe('true');
      expect(like.getAttribute('aria-label')).toBe('Like Vendor 2 (1 like)');
      expect(textOf(itemRow(root, 2))).toContain('Liked by Asha Verma');
      expect(textOf(itemRow(root, 2))).toContain('Top pick');

      like.click();
      req = http.expectOne('/api/events/7/shortlist/2/vote');
      expect(req.request.body).toEqual({ vote: null });
      req.flush(ok(item(2)));
      root = await renderFixture(fixture);
      expect(itemRow(root, 2).querySelector('button[aria-pressed]')!.getAttribute('aria-pressed')).toBe('false');
    });

    it('cannot vote on an option no longer offered', async () => {
      const root = await open(undefined, shortlistOf([item(1, { available: false })]));
      expect(textOf(itemRow(root, 1))).toContain('No longer offered');
      for (const b of Array.from(itemRow(root, 1).querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))) {
        expect(b.disabled).toBe(true);
      }
    });

    it('removes an option after confirming', async () => {
      let root = await open(undefined, shortlistOf([liked]));
      buttonNamed(itemRow(root, 1), 'Remove').click();
      root = await renderFixture(fixture);
      expect(textOf(itemRow(root, 1))).toContain('Remove Package 1 from the shortlist? Its votes go too.');
      buttonNamed(itemRow(root, 1), 'Yes, remove').click();
      http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/events/7/shortlist/1').flush(ok(null));
      root = await renderFixture(fixture);
      expect(itemRow(root, 1)).toBeNull();
      expect(textOf(shortlistSection(root))).toContain('Nothing shortlisted yet');
    });

    it('adds a package from a saved vendor, with a note', async () => {
      let root = await open();
      expect(textOf(shortlistSection(root))).toContain('Nothing shortlisted yet');
      buttonNamed(shortlistSection(root), 'Add an option').click();
      await renderFixture(fixture);

      get('/api/favourites').flush(ok([testFavourite('beat-bazaar', '2026-12-01T10:00:00Z')]));
      root = await renderFixture(fixture);
      buttonNamed(shortlistSection(root), 'Choose').click();
      await renderFixture(fixture);

      get('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
      root = await renderFixture(fixture);
      const section = shortlistSection(root);
      expect(textOf(section)).toContain('Choose from Beat Bazaar DJs');
      const radios = Array.from(section.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
      expect(radios.map((r) => r.checked)).toEqual([true, false, false]);
      typeInto(section.querySelector('textarea')!, 'Great reviews');
      root = await renderFixture(fixture);
      expect(textOf(shortlistSection(root))).toContain('13 of 300 characters');

      buttonNamed(shortlistSection(root), 'Add to shortlist').click();
      const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/events/7/shortlist');
      expect(req.request.body).toEqual({ vendorSlug: 'beat-bazaar', packageId: 12, note: 'Great reviews' });
      const added = item(9);
      req.flush(
        ok({
          ...added,
          vendor: { ...added.vendor, slug: 'beat-bazaar', businessName: 'Beat Bazaar DJs' },
          package: { id: 12, name: 'Sangeet Starter', price: 25_000, priceUnit: 'FIXED', demo: true },
          note: 'Great reviews',
        }),
      );
      root = await renderFixture(fixture);

      expect(textOf(itemRow(root, 9))).toContain('Beat Bazaar DJs');
      expect(textOf(itemRow(root, 9))).toContain('Sample price');
      expect(textOf(shortlistSection(root))).not.toContain('Choose from Beat Bazaar DJs');
    });

    it('does not offer a package already on the list', async () => {
      const onList = item(4, { package: { id: 12, name: 'Sangeet Starter', price: 25_000, priceUnit: 'FIXED', demo: true } });
      let root = await open(undefined, shortlistOf([onList]));
      buttonNamed(shortlistSection(root), 'Add an option').click();
      await renderFixture(fixture);
      get('/api/favourites').flush(ok([testFavourite('beat-bazaar', '2026-12-01T10:00:00Z')]));
      root = await renderFixture(fixture);
      buttonNamed(shortlistSection(root), 'Choose').click();
      await renderFixture(fixture);
      get('/api/vendors/beat-bazaar').flush(ok(testVendorDetail()));
      root = await renderFixture(fixture);

      const radios = Array.from(shortlistSection(root).querySelectorAll<HTMLInputElement>('input[type="radio"]'));
      expect(radios.map((r) => r.disabled)).toEqual([true, false, false]);
      expect(radios.map((r) => r.checked)).toEqual([false, true, false]);
      expect(textOf(shortlistSection(root))).toContain('Already on the shortlist');
    });

    it('cannot add more once the list is full', async () => {
      const root = await open(undefined, shortlistOf([item(1), item(2)], { limit: 2 }));
      expect(buttonNamed(shortlistSection(root), 'Add an option').disabled).toBe(true);
      expect(textOf(shortlistSection(root))).toContain('The shortlist is full (2 options).');
    });
  });

  describe('who paid', () => {
    const team = teamOf([owner, bina, kabir]);
    const paidByAsha = { ...expense(1, 900, 1), title: 'Caterer advance', paidBy: { memberId: 1, name: 'Asha Verma' } };
    const paidByBina = { ...expense(2, 300, 2), title: 'Mehendi artist', paidBy: { memberId: 2, name: 'Bina Rao' } };
    const unpaid = { ...expense(3, 0, null), title: 'Flowers' };

    it('splits what was paid between the people who joined and says who pays whom', async () => {
      const root = await open(team, shortlistOf([]), budgetWith([paidByAsha, paidByBina, unpaid]));
      const section = paidSection(root);

      expect(section.querySelectorAll('[data-expense]')).toHaveLength(2);
      expect(textOf(section)).not.toContain('Flowers');
      expect(textOf(section)).toContain("1 expense with nothing paid yet isn't shown.");
      expect(section.querySelector<HTMLSelectElement>('#ev-payer-2')?.value).toBe('2');

      const boxes = Array.from(section.querySelectorAll<HTMLInputElement>('fieldset input[type="checkbox"]'));
      expect(boxes.map((b) => textOf(b.closest('label')))).toEqual(['Asha Verma', 'Bina Rao']);
      expect(boxes.every((b) => b.checked)).toBe(true);

      const rows = Array.from(section.querySelectorAll('tbody tr')).map((tr) => textOf(tr));
      expect(rows).toEqual(['Asha Verma ₹900 ₹600 Gets back ₹300', 'Bina Rao ₹300 ₹600 Owes ₹300']);
      expect(textOf(section.querySelector('tfoot'))).toContain('₹1,200');
      expect(textOf(section)).toContain('Bina Rao pays Asha Verma ₹300');
      expect(textOf(section)).toContain("Eventora doesn't move money between you.");
    });

    it('saves a payer change and re-splits; leaves out what has no payer', async () => {
      const notice = vi.spyOn(TestBed.inject(NoticeService), 'show');
      let root = await open(team, shortlistOf([]), budgetWith([paidByAsha, paidByBina]));

      typeInto(paidSection(root).querySelector<HTMLSelectElement>('#ev-payer-2')!, '');
      const req = http.expectOne('/api/events/7/expenses/2/paid-by');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ memberId: null });
      req.flush(ok({ ...paidByBina, paidBy: null }));
      root = await renderFixture(fixture);

      const section = paidSection(root);
      expect(notice).toHaveBeenCalledWith({
        tone: 'success',
        key: 'team.expenses.payerCleared',
        params: { title: 'Mehendi artist', name: '' },
      });
      expect(Array.from(section.querySelectorAll('tbody tr')).map((tr) => textOf(tr))).toEqual([
        'Asha Verma ₹900 ₹450 Gets back ₹450',
        'Bina Rao ₹0 ₹450 Owes ₹450',
      ]);
      expect(textOf(section)).toContain("₹300 paid without a payer recorded, or by someone not ticked, isn't part of this split.");
    });

    it('puts the payer back when saving fails', async () => {
      let root = await open(team, shortlistOf([]), budgetWith([paidByAsha, paidByBina]));
      typeInto(paidSection(root).querySelector<HTMLSelectElement>('#ev-payer-2')!, '1');
      http
        .expectOne('/api/events/7/expenses/2/paid-by')
        .flush(fail('PAYER_NOT_MEMBER', 'No.'), { status: 400, statusText: 'Bad Request' });
      root = await renderFixture(fixture);
      expect(paidSection(root).querySelector<HTMLSelectElement>('#ev-payer-2')?.value).toBe('2');
      expect(textOf(paidSection(root))).toContain('Only people who joined the event can be recorded as the payer.');
    });

    it('needs two people ticked to split', async () => {
      let root = await open(team, shortlistOf([]), budgetWith([paidByAsha]));
      const boxes = paidSection(root).querySelectorAll<HTMLInputElement>('fieldset input[type="checkbox"]');
      boxes[1].click();
      root = await renderFixture(fixture);
      expect(textOf(paidSection(root))).toContain('Tick at least two people to split the costs.');
      expect(paidSection(root).querySelector('table')).toBeNull();
    });

    it('shows the payer as text to people who cannot edit the budget', async () => {
      const root = await open(
        teamOf([owner, bina], { myRole: 'VIEWER', myMemberId: 2, canManage: false }),
        shortlistOf([]),
        budgetWith([paidByAsha], { canEdit: false }),
      );
      expect(paidSection(root).querySelector('select')).toBeNull();
      expect(textOf(paidSection(root))).toContain('Paid by Asha Verma');
    });

    it('points to the budget when nothing has been paid', async () => {
      const root = await open(team, shortlistOf([]), budgetWith([unpaid]));
      expect(textOf(paidSection(root))).toContain('Nothing paid yet');
      const link = Array.from(paidSection(root).querySelectorAll('a')).find((a) => textOf(a).includes('Open the budget'));
      expect(link?.getAttribute('href')).toBe('/app/events/7/budget');
    });
  });
});
