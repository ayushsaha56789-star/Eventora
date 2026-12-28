import { createEvent, data } from './support/api';
import { expect, expectNoHorizontalOverflow, expectNoProblems, isoDateFromToday, registerCustomer, signIn, test, trackProblems } from './support/fixtures';
import { t } from './support/i18n';

/**
 * The planning tools (Phase 4) end to end, on the real server: a budget with an expense and its
 * CSV, the checklist, a guest list, and a guest answering their invitation on the public RSVP
 * page. Each step checks what the customer sees, and that it is still there after a reload.
 */

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** The app shows whole rupees with Indian grouping: 200000 → "₹2,00,000". */
const rupees = (amount: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);

interface BudgetCategory {
  id: number | null;
  name: string;
}

interface GuestList {
  guests: { id: number; name: string; rsvpToken: string | null; response: string }[];
}

test.describe('planning tools', () => {
  test('a customer plans the budget, ticks the checklist and a guest replies to the invitation', async ({
    page,
    browser,
    baseURL,
  }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, { title: 'E2E planning tools', eventDate: isoDateFromToday(60) });

    await test.step('budget: the plan and an expense show, and the CSV downloads', async () => {
      const budget = await data<{ categories: BudgetCategory[] }>(
        await page.request.put(`/api/events/${event.id}/budget`, {
          headers: bearer(auth.accessToken),
          data: { totalBudget: 200000, categories: [{ name: 'Decoration', serviceCode: null, allocated: 50000 }] },
        }),
      );
      const decoration = budget.categories.find((c) => c.name === 'Decoration');
      expect(decoration?.id).toBeTruthy();
      await data(
        await page.request.post(`/api/events/${event.id}/expenses`, {
          headers: bearer(auth.accessToken),
          data: { title: 'Balloons', amount: 12500, paidAmount: 5000, dueDate: null, note: null, categoryId: decoration!.id },
        }),
      );

      await page.goto(`/app/events/${event.id}/budget`);
      await expect(page.locator('ev-planning-header')).toContainText('E2E planning tools');
      await expect(page.getByText('Balloons').first()).toBeVisible();
      await expect(page.getByText(rupees(200000)).first()).toBeVisible();
      await expect(page.locator('ev-pending-feature')).toHaveCount(0);

      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: t('planning.budget.export') }).click();
      expect((await download).suggestedFilename()).toMatch(/\.csv$/);
    });

    await test.step('checklist: suggested tasks are added, and a ticked task stays ticked', async () => {
      await page.goto(`/app/events/${event.id}/checklist`);
      await page.getByRole('button', { name: t('planning.checklist.suggest') }).click();
      const boxes = page.locator('input[type="checkbox"][id^="task-"]');
      await expect(boxes.first()).toBeVisible();
      const total = await boxes.count();
      expect(total).toBeGreaterThan(0);

      // click(), not check(): a ticked task moves down the list, so the box may not stay put.
      await boxes.first().click();
      const progress = t('planning.checklist.progress', { done: 1, total });
      await expect(page.getByText(progress)).toBeVisible();

      await page.reload();
      await expect(page.getByText(progress)).toBeVisible();
    });

    let token = '';
    await test.step('guests: the host adds a guest, who gets a private reply link', async () => {
      await page.goto(`/app/events/${event.id}/guests`);
      await page.getByRole('button', { name: t('planning.guests.addGuest') }).first().click();
      const form = page.locator('ev-guest-form form');
      await form.getByLabel(t('planning.guests.fields.name')).fill('Asha Rao');
      await form.getByLabel(t('planning.guests.fields.partySize')).fill('2');
      await form.getByRole('button', { name: t('planning.guests.add') }).click();
      await expect(page.getByRole('heading', { name: 'Asha Rao' })).toBeVisible();
      await expect(page.getByText(t('planning.rsvpStatus.PENDING')).first()).toBeVisible();

      const list = await data<GuestList>(
        await page.request.get(`/api/events/${event.id}/guests`, { headers: bearer(auth.accessToken) }),
      );
      token = list.guests.find((g) => g.name === 'Asha Rao')?.rsvpToken ?? '';
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    await test.step('rsvp: the guest replies without an account, and the host sees it', async () => {
      // A separate browser, with no sign-in, as the guest would open the link.
      const guest = await browser.newContext({ baseURL, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
      try {
        const guestPage = await guest.newPage();
        const problems = trackProblems(guestPage);
        await guestPage.goto(`/rsvp/${token}`);
        await expect(guestPage.getByRole('heading', { name: t('rsvp.replyTitle') })).toBeVisible();
        await guestPage.getByText(t('rsvp.yes'), { exact: true }).click();
        await guestPage.getByRole('button', { name: t('rsvp.send') }).click();
        await expect(guestPage.getByText(t('rsvp.saved.ATTENDING'))).toBeVisible();
        expectNoProblems(problems, 'the RSVP page');
      } finally {
        await guest.close();
      }

      await page.reload();
      await expect(page.getByText(t('planning.guests.comingCount', { count: 2 })).first()).toBeVisible();
    });
  });

  test('the budget and guest pages read well on a phone @mobile-only', async ({ page }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, { title: 'E2E planning on a phone', eventDate: isoDateFromToday(65) });
    await data(
      await page.request.put(`/api/events/${event.id}/budget`, {
        headers: bearer(auth.accessToken),
        data: { totalBudget: 150000, categories: [{ name: 'Catering', serviceCode: null, allocated: 90000 }] },
      }),
    );
    await data(
      await page.request.post(`/api/events/${event.id}/guests`, {
        headers: bearer(auth.accessToken),
        data: { name: 'Ravi Kumar', phone: null, email: null, groupLabel: 'Family', partySize: 3 },
      }),
    );

    await page.goto(`/app/events/${event.id}/budget`);
    await expect(page.getByText(rupees(150000)).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.goto(`/app/events/${event.id}/guests`);
    await expect(page.getByRole('heading', { name: 'Ravi Kumar' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
