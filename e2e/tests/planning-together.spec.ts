import { createEvent, data } from './support/api';
import {
  expect,
  expectNoHorizontalOverflow,
  expectNoProblems,
  isoDateFromToday,
  newAccount,
  registerCustomer,
  signIn,
  test,
  trackProblems,
} from './support/fixtures';
import { t } from './support/i18n';

/**
 * Planning together (Phase 8) end to end, on the real server: the organiser makes an invitation
 * link, a friend opens it in their own browser and joins, both vote on the shared shortlist, and
 * the organiser records who paid an expense. Each step checks what people see after a reload too.
 */

const MARIGOLD = 'marigold-moments-decor-pune';
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

interface Team {
  myMemberId: number;
  members: { id: number; name: string | null; status: string }[];
}

test.describe('planning together', () => {
  test('the organiser invites a friend, who joins and votes, and the organiser records who paid', async ({
    page,
    browser,
    baseURL,
  }) => {
    const owner = await registerCustomer(page.request, newAccount('organiser'));
    const ownerAuth = await signIn(page, owner.email, owner.password);
    const friend = await registerCustomer(page.request, newAccount('friend'));
    const event = await createEvent(page.request, ownerAuth.accessToken, {
      title: 'E2E planning together',
      eventDate: isoDateFromToday(70),
    });
    const headers = bearer(ownerAuth.accessToken);
    const marigold = await data<{ businessName: string }>(await page.request.get(`/api/vendors/${MARIGOLD}`));
    // The picker starts with the organiser's saved vendors.
    await data(await page.request.put(`/api/favourites/${MARIGOLD}`, { headers }));
    await data(
      await page.request.post(`/api/events/${event.id}/expenses`, {
        headers,
        data: { title: 'Balloons', amount: 12500, paidAmount: 5000, dueDate: null, note: null, categoryId: null },
      }),
    );

    let link = '';
    await test.step('team: the organiser makes a private invitation link', async () => {
      await page.goto(`/app/events/${event.id}/team`);
      await expect(page.locator('ev-planning-header')).toContainText('E2E planning together');
      await expect(page.getByRole('heading', { name: t('team.members.title') })).toBeVisible();
      await expect(page.locator('ev-pending-feature')).toHaveCount(0);

      await page.getByRole('button', { name: t('team.members.invite') }).click();
      await page.getByLabel(t('team.members.email'), { exact: true }).fill(friend.email);
      await page.getByLabel(t('team.members.role'), { exact: true }).selectOption('EDITOR');
      await page.getByRole('button', { name: t('team.members.sendInvite') }).click();

      const linkBox = page.getByLabel(t('team.members.linkLabel'));
      await expect(linkBox).toBeVisible();
      link = await linkBox.inputValue();
      expect(link).toMatch(/\/join\/[A-Za-z0-9_-]{43}$/);
      await expect(page.getByText(t('team.status.INVITED')).first()).toBeVisible();

      // The link is shown once; after a reload the invitation is still listed, without it.
      await page.reload();
      await expect(page.getByText(friend.email).first()).toBeVisible();
      await expect(page.getByLabel(t('team.members.linkLabel'))).toHaveCount(0);
    });

    const likeOf = (count: number) =>
      t(count === 1 ? 'team.shortlist.likeOne' : 'team.shortlist.like', { count, name: marigold.businessName });

    await test.step('shortlist: the organiser adds a package from a saved vendor and likes it', async () => {
      await page.getByRole('button', { name: t('team.shortlist.add') }).click();
      await page.getByRole('button', { name: t('team.shortlist.picker.chooseNamed', { name: marigold.businessName }) }).click();
      await page.getByRole('radio', { name: /Birthday Balloon Setup/ }).check();
      await page.getByRole('button', { name: t('team.shortlist.picker.add') }).click();

      const like = page.getByRole('button', { name: likeOf(0) });
      await expect(like).toBeVisible();
      await like.click();
      await expect(page.getByRole('button', { name: likeOf(1) })).toHaveAttribute('aria-pressed', 'true');
    });

    await test.step('join: the friend opens the link in their own browser, joins and votes', async () => {
      const context = await browser.newContext({ baseURL, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
      try {
        const friendPage = await context.newPage();
        const problems = trackProblems(friendPage);
        await signIn(friendPage, friend.email, friend.password);

        await friendPage.goto(new URL(link).pathname);
        await expect(friendPage.getByText('E2E planning together').first()).toBeVisible();
        await expect(friendPage.getByText(t('join.eyebrow'))).toBeVisible();
        await friendPage.getByRole('button', { name: t('join.accept') }).click();
        await expect(friendPage).toHaveURL(new RegExp(`/app/events/${event.id}$`));
        await expect(friendPage.getByText(t('join.joined', { title: 'E2E planning together' }))).toBeVisible();

        await friendPage.goto(`/app/events/${event.id}/team`);
        await expect(friendPage.getByText(owner.fullName).first()).toBeVisible();
        await friendPage.getByRole('button', { name: likeOf(1) }).click();
        await expect(friendPage.getByRole('button', { name: likeOf(2) })).toHaveAttribute('aria-pressed', 'true');

        await friendPage.reload();
        await expect(friendPage.getByRole('button', { name: likeOf(2) })).toHaveAttribute('aria-pressed', 'true');
        expectNoProblems(problems, "the friend's pages");
      } finally {
        await context.close();
      }
    });

    await test.step('who paid: the organiser records the friend as the payer', async () => {
      await page.reload();
      await expect(page.getByText(friend.fullName).first()).toBeVisible();
      await expect(page.getByRole('button', { name: likeOf(2) })).toBeVisible();

      const payer = page.getByLabel(t('team.expenses.payerOf', { title: 'Balloons' }));
      await payer.selectOption({ label: friend.fullName });
      await expect
        .poll(async () => {
          const list = await data<{ title: string; paidBy: { name: string } | null }[]>(
            await page.request.get(`/api/events/${event.id}/expenses`, { headers }),
          );
          return list.find((e) => e.title === 'Balloons')?.paidBy?.name ?? null;
        })
        .toBe(friend.fullName);

      await page.reload();
      await expect(page.getByLabel(t('team.expenses.payerOf', { title: 'Balloons' })).locator('option:checked')).toHaveText(
        friend.fullName,
      );
    });

    await test.step('the organiser was told the friend joined', async () => {
      const notes = await data<{ items: { type: string; link: string | null }[] }>(
        await page.request.get('/api/notifications', { headers }),
      );
      expect(notes.items.some((n) => n.type === 'MEMBER_JOINED' && n.link === `/app/events/${event.id}/team`)).toBe(true);
    });
  });

  test('the team page reads well on a phone @mobile-only', async ({ page }) => {
    const owner = await registerCustomer(page.request, newAccount('organiser'));
    const ownerAuth = await signIn(page, owner.email, owner.password);
    const friend = await registerCustomer(page.request, newAccount('friend'));
    const event = await createEvent(page.request, ownerAuth.accessToken, {
      title: 'E2E planning together on a phone',
      eventDate: isoDateFromToday(75),
    });
    const headers = bearer(ownerAuth.accessToken);

    // Set up through the API: the friend joins, and there is one option on the list.
    const invited = await data<{ inviteToken: string }>(
      await page.request.post(`/api/events/${event.id}/members`, { headers, data: { email: friend.email, role: 'VIEWER' } }),
    );
    const friendLogin = await data<{ accessToken: string }>(
      await page.request.post('/api/auth/login', { data: { email: friend.email, password: friend.password } }),
    );
    await data(await page.request.post(`/api/events/invites/${invited.inviteToken}/accept`, { headers: bearer(friendLogin.accessToken) }));
    await data(await page.request.post(`/api/events/${event.id}/shortlist`, { headers, data: { vendorSlug: MARIGOLD, packageId: null, note: null } }));
    const team = await data<Team>(await page.request.get(`/api/events/${event.id}/members`, { headers }));
    expect(team.members.filter((m) => m.status === 'ACCEPTED')).toHaveLength(2);

    await page.goto(`/app/events/${event.id}/team`);
    await expect(page.getByText(friend.fullName).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: t('team.shortlist.title') })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
