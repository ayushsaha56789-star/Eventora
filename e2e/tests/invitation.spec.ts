import type { APIRequestContext, Page } from '@playwright/test';
import { createEvent, data } from './support/api';
import {
  expect,
  expectNoHorizontalOverflow,
  expectNoProblems,
  isoDateFromToday,
  registerCustomer,
  signIn,
  test,
  trackProblems,
} from './support/fixtures';
import { t } from './support/i18n';

/**
 * The invitation designer (Phase 4) end to end, on the real server: the organiser picks a style
 * and writes the card, saves it, and still sees it after a reload; a guest opening their private
 * link sees the same card. Each test uses its own new customer and event, never the demo event.
 */

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

interface GuestList {
  guests: { name: string; rsvpToken: string | null }[];
}

/** Adds a guest through the API and returns their private reply code. */
async function addGuest(request: APIRequestContext, token: string, eventId: number, name: string, partySize: number) {
  await data(
    await request.post(`/api/events/${eventId}/guests`, {
      headers: bearer(token),
      data: { name, phone: null, email: null, groupLabel: 'Friends', partySize },
    }),
  );
  const list = await data<GuestList>(await request.get(`/api/events/${eventId}/guests`, { headers: bearer(token) }));
  const code = list.guests.find((g) => g.name === name)?.rsvpToken ?? '';
  expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
  return code;
}

const card = {
  title: 'Meera turns 30!',
  hosts: 'Ravi and Priya',
  message: 'Join us for dinner, music and a lot of cake.',
  venue: 'Sunset Lawns, Koregaon Park',
  dressCode: 'Something blue',
};

test.describe('invitation', () => {
  test('the organiser designs and saves the invitation, and a guest sees the same card', async ({
    page,
    browser,
    baseURL,
  }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, {
      title: 'E2E invitation',
      eventDate: isoDateFromToday(70),
      startTime: '18:30',
      endTime: '22:00',
    });
    const token = await addGuest(page.request, auth.accessToken, event.id, 'Kabir Shah', 1);
    const festive = t('planning.invitation.templates.festive');
    const dietary = page.getByRole('checkbox', { name: t('planning.invitation.fields.collectDietary') });

    await test.step('design: a style and the wording, shown in the preview as they are typed', async () => {
      await page.goto(`/app/events/${event.id}/invitation`);
      await expect(page.locator('#inv-title')).toBeEditable();
      await expect(page.locator('ev-pending-feature')).toHaveCount(0);
      await expect(page.getByText(t('planning.invitation.notSaved'))).toBeVisible();

      // The radios are visually hidden inside their labels, so the label is what a user clicks.
      await page.locator('fieldset label', { hasText: festive }).click();
      await expect(page.getByRole('radio', { name: festive })).toBeChecked();
      await page.locator('#inv-title').fill(card.title);
      await page.locator('#inv-hosts').fill(card.hosts);
      await page.locator('#inv-message').fill(card.message);
      await page.locator('#inv-venue').fill(card.venue);
      await page.locator('#inv-dress').fill(card.dressCode);
      await expect(dietary).toBeChecked();
      await dietary.uncheck();

      await expect(page.getByRole('heading', { level: 2, name: card.title })).toBeVisible();
      await expect(page.getByText(t('planning.card.invites', { hosts: card.hosts }))).toBeVisible();
    });

    await test.step('save: it is saved on the server and still there after a reload', async () => {
      await page.getByRole('button', { name: t('planning.invitation.save') }).click();
      await expect(page.getByText(t('planning.invitation.saved'))).toBeVisible();

      await page.reload();
      await expect(page.locator('#inv-title')).toHaveValue(card.title);
      await expect(page.locator('#inv-hosts')).toHaveValue(card.hosts);
      await expect(page.locator('#inv-message')).toHaveValue(card.message);
      await expect(page.locator('#inv-venue')).toHaveValue(card.venue);
      await expect(page.locator('#inv-dress')).toHaveValue(card.dressCode);
      await expect(page.getByRole('radio', { name: festive })).toBeChecked();
      await expect(dietary).not.toBeChecked();
      await expect(page.getByText(t('planning.invitation.notSaved'))).toHaveCount(0);
    });

    await test.step("guest: their private link shows the organiser's card, without the food question", async () => {
      const guest = await browser.newContext({ baseURL, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
      try {
        const guestPage = await guest.newPage();
        const problems = trackProblems(guestPage);
        await guestPage.goto(`/rsvp/${token}`);
        await expect(guestPage.getByRole('heading', { level: 1, name: card.title })).toBeVisible();
        await expect(guestPage.getByText(t('planning.card.dear', { name: 'Kabir Shah' }))).toBeVisible();
        await expect(guestPage.getByText(t('planning.card.invites', { hosts: card.hosts }))).toBeVisible();
        await expect(guestPage.getByText(card.message)).toBeVisible();
        await expect(guestPage.getByText(card.venue)).toBeVisible();
        await expect(guestPage.getByText(card.dressCode)).toBeVisible();

        await guestPage.getByText(t('rsvp.yes'), { exact: true }).click();
        // A party of one with the food question turned off: neither a count nor a food choice.
        await expect(guestPage.locator('#rsvp-count')).toHaveCount(0);
        await expect(guestPage.locator('#rsvp-diet')).toHaveCount(0);
        await guestPage.getByRole('button', { name: t('rsvp.send') }).click();
        await expect(guestPage.getByText(t('rsvp.saved.ATTENDING'))).toBeVisible();
        expectNoProblems(problems, 'the RSVP page');
      } finally {
        await guest.close();
      }
    });
  });

  test('the invitation and the guest card read well on a phone @mobile-only', async ({ page, browser, baseURL }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, {
      title: 'E2E invitation on a phone',
      eventDate: isoDateFromToday(75),
      startTime: '19:00',
    });
    await data(
      await page.request.put(`/api/events/${event.id}/invitation`, {
        headers: bearer(auth.accessToken),
        data: {
          title: card.title,
          templateCode: 'floral',
          hostNames: card.hosts,
          message: card.message,
          venueText: card.venue,
          dressCode: card.dressCode,
          rsvpDeadline: isoDateFromToday(60),
          collectDietary: true,
        },
      }),
    );
    const token = await addGuest(page.request, auth.accessToken, event.id, 'Kabir Shah', 3);

    await page.goto(`/app/events/${event.id}/invitation`);
    await expect(page.locator('#inv-title')).toHaveValue(card.title);
    await expectNoHorizontalOverflow(page);

    const guest = await browser.newContext({ ...devicesFrom(page), baseURL, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
    try {
      const guestPage = await guest.newPage();
      await guestPage.goto(`/rsvp/${token}`);
      await expect(guestPage.getByRole('heading', { level: 1, name: card.title })).toBeVisible();
      await guestPage.getByText(t('rsvp.yes'), { exact: true }).click();
      // A party of three, with the food question on: both are asked.
      await expect(guestPage.locator('#rsvp-count')).toBeVisible();
      await expect(guestPage.locator('#rsvp-diet')).toBeVisible();
      await expectNoHorizontalOverflow(guestPage);
    } finally {
      await guest.close();
    }
  });
});

/** The phone's screen size and touch, so the guest's browser is the same phone as the host's. */
function devicesFrom(page: Page) {
  const size = page.viewportSize() ?? { width: 412, height: 915 };
  return { viewport: size, isMobile: true, hasTouch: true };
}
