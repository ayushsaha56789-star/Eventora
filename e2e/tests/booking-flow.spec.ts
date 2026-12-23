import type { Page } from '@playwright/test';
import { bookingAction, bookingId, createEvent, errorCode, getBooking, requestBooking } from './support/api';
import {
  DEMO,
  DEMO_PASSWORD,
  apiLogin,
  expect,
  expectNoHorizontalOverflow,
  expectNoProblems,
  isoDateFromToday,
  registerCustomer,
  signIn,
  test,
  trackProblems,
} from './support/fixtures';
import { escape, exact, t } from './support/i18n';

/** The demo decorator the vendor demo account owns, and its "Birthday Balloon Setup" package. */
const VENDOR = { slug: 'marigold-moments-decor-pune', name: 'Marigold Moments Decor', packageId: 1 };

/**
 * A day far enough ahead to be free in the demo data, picked at random so runs against a
 * backend that is kept running don't collide. The two tests use different hours as well.
 */
const freeDay = () => isoDateFromToday(60 + Math.floor(Math.random() * 640));

const status = (page: Page) => page.locator('ev-booking-status').first();
const paymentStatus = (page: Page) => page.locator('ev-payment-status').first();
const unreadBell = new RegExp(`^${escape(t('notifications.bellUnread', { count: '§' })).replace('§', '\\d+')}$`);

test.describe('booking a vendor', () => {
  test('a customer and the vendor take a booking from request to confirmed, with the advance paid', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const customer = await registerCustomer(page.request);
    await signIn(page, customer.email, customer.password);
    const title = `E2E birthday ${Date.now().toString(36)}`;
    const date = freeDay();

    await test.step('the customer plans an event', async () => {
      await page.goto('/app/events/new');
      await page.locator('#ev-title').fill(title);
      await page.locator('#ev-type').selectOption('birthday');
      await page.locator('#ev-date').fill(date);
      await page.locator('#ev-start').fill('10:00');
      await page.locator('#ev-end').fill('13:00');
      await page.locator('#ev-city').fill('Pune');
      await page.locator('#ev-guests').fill('40');
      await page.getByRole('button', { name: exact('events.form.create') }).click();
      await expect(page).toHaveURL(/\/app\/events\/\d+$/);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
    });

    let bookingPath = '';
    await test.step('and asks the vendor for a quotation', async () => {
      await page.goto(`/vendors/${VENDOR.slug}/book`);
      const option = page.locator('#ev-req-event option').filter({ hasText: title });
      await page.locator('#ev-req-event').selectOption({ label: (await option.textContent())!.trim() });
      await expect(page.locator('#ev-req-package')).toHaveValue(/null|^$/);
      await page.locator('#ev-req-note').fill('A garden birthday for 40. Pastel balloons, please.');
      await page.getByRole('button', { name: exact('bookings.request.submitQuote') }).click();

      await expect(page).toHaveURL(/\/app\/bookings\/\d+$/);
      bookingPath = new URL(page.url()).pathname;
      await expect(status(page)).toHaveText(t('bookings.status.REQUESTED'));
      await expect(page.getByRole('button', { name: unreadBell })).toHaveCount(0);
    });
    const id = bookingPath.split('/').pop()!;

    // The vendor works in a browser of their own.
    const vendorContext = await browser.newContext();
    const vendor = await vendorContext.newPage();
    const vendorProblems = trackProblems(vendor);
    await signIn(vendor, DEMO.vendor, DEMO_PASSWORD);

    await test.step('the vendor finds the request in their inbox and sends a quotation', async () => {
      await vendor.goto('/vendor/bookings?status=REQUESTED');
      await vendor.getByRole('link', { name: new RegExp(escape(customer.fullName)) }).click();
      await expect(vendor).toHaveURL(new RegExp(`/vendor/bookings/${id}$`));
      await expect(status(vendor)).toHaveText(t('bookings.status.REQUESTED'));

      // A new request opens the quotation form straight away.
      await expect(vendor.getByRole('heading', { level: 3, name: t('bookings.quotation.formTitle') })).toBeVisible();
      const form = vendor.locator('form').filter({ has: vendor.getByRole('button', { name: exact('bookings.quotation.send') }) });
      await form.getByLabel(t('bookings.quotation.amount')).fill('25000');
      await form.getByLabel(t('bookings.quotation.advance')).fill('5000');
      await expect(form.getByLabel(t('bookings.quotation.validUntil'))).not.toHaveValue('');
      await form.getByRole('button', { name: exact('bookings.quotation.send') }).click();
      await expect(status(vendor)).toHaveText(t('bookings.status.QUOTATION_SENT'));
    });

    await test.step('the customer is told, and accepts the quotation', async () => {
      await page.reload();
      await expect(status(page)).toHaveText(t('bookings.status.QUOTATION_SENT'));
      await expect(page.getByRole('button', { name: unreadBell }).first()).toBeVisible();

      await page.getByRole('button', { name: /^Accept ₹\s?25,000/ }).click();
      await page.getByRole('button', { name: exact('bookings.quotation.acceptYes') }).click();
      await expect(status(page)).toHaveText(t('bookings.status.ACCEPTED'));
    });

    await test.step('the vendor confirms the booking', async () => {
      await vendor.reload();
      await expect(status(vendor)).toHaveText(t('bookings.status.ACCEPTED'));
      await vendor.getByRole('button', { name: exact('bookings.actions.confirm') }).click();
      await expect(status(vendor)).toHaveText(t('bookings.status.CONFIRMED'));
      await expect(paymentStatus(vendor)).toHaveText(t('bookings.paymentStatus.PENDING'));
    });

    await test.step('the customer records the advance (simulated: no money moves)', async () => {
      await page.reload();
      await expect(status(page)).toHaveText(t('bookings.status.CONFIRMED'));
      await page.getByRole('button', { name: exact('bookings.payments.record') }).click();
      const form = page.locator('form').filter({ has: page.getByRole('button', { name: exact('bookings.payments.recordSubmit') }) });
      await form.getByLabel(t('bookings.payments.amount')).fill('5000');
      await form.getByLabel(t('bookings.payments.kindLabel')).selectOption('ADVANCE');
      await form.getByLabel(t('bookings.payments.methodLabel')).selectOption('SIMULATED');
      await form.getByRole('button', { name: exact('bookings.payments.recordSubmit') }).click();
      await expect(page.getByText(exact('bookings.payments.status.RECORDED'))).toBeVisible();
      // Not counted as paid until the vendor says it arrived.
      await expect(paymentStatus(page)).toHaveText(t('bookings.paymentStatus.PENDING'));
    });

    await test.step('the vendor confirms the advance arrived', async () => {
      await vendor.reload();
      await vendor.getByRole('button', { name: exact('bookings.payments.confirm') }).click();
      await expect(paymentStatus(vendor)).toHaveText(t('bookings.paymentStatus.ADVANCE_PAID'));
      await page.reload();
      await expect(paymentStatus(page)).toHaveText(t('bookings.paymentStatus.ADVANCE_PAID'));
    });

    await test.step('they message each other on the booking', async () => {
      const text = `Could the arch be lilac? (${id})`;
      const messages = page.locator('section[aria-labelledby="ev-messages-title"]');
      await messages.locator('#ev-message-body').fill(text);
      await messages.getByRole('button', { name: exact('bookings.messages.send') }).click();
      await expect(messages.getByRole('list', { name: t('bookings.messages.thread') })).toContainText(text);

      await vendor.reload();
      await expect(
        vendor.locator('section[aria-labelledby="ev-messages-title"]').getByRole('list', { name: t('bookings.messages.thread') }),
      ).toContainText(text);
    });

    await test.step("the booking shows in the customer's list as confirmed and part paid", async () => {
      await page.goto('/app/bookings');
      const card = page.getByRole('link').filter({ hasText: VENDOR.name }).filter({ hasText: t('bookings.status.CONFIRMED') });
      await expect(card.first()).toBeVisible();
      await expect(card.first()).toContainText(t('bookings.paymentStatus.ADVANCE_PAID'));
    });

    expectNoProblems(vendorProblems, "the vendor's page");
    await vendorContext.close();
  });

  test('two requests for the same time: only one can be confirmed, and the slot then shows as taken @mobile', async ({
    page,
    request,
  }) => {
    const date = freeDay();
    const vendorToken = (await apiLogin(request, DEMO.vendor, DEMO_PASSWORD)).accessToken;

    // Two customers want the vendor for the same evening.
    const accepted: number[] = [];
    for (const label of ['first', 'second']) {
      const account = await registerCustomer(request);
      const token = (await apiLogin(request, account.email, account.password)).accessToken;
      const event = await createEvent(request, token, { title: `E2E ${label} ${date}`, eventDate: date, startTime: '18:00', endTime: '22:00' });
      const id = await bookingId(await requestBooking(request, token, { eventId: event.id, vendorSlug: VENDOR.slug, packageId: VENDOR.packageId }));
      expect((await bookingAction(request, vendorToken, id, 'accept')).status()).toBe(200);
      accepted.push(id);
    }

    // The vendor confirms both at the same moment: the server lets exactly one through.
    const answers = await Promise.all(accepted.map((id) => bookingAction(request, vendorToken, id, 'confirm')));
    const statuses = answers.map((answer) => answer.status()).sort();
    expect(statuses).toEqual([200, 409]);
    expect(await errorCode(answers.find((answer) => answer.status() === 409)!)).toBe('BOOKING_CONFLICT');

    // A third customer with an all-day event that day sees the clash before sending anything.
    const third = await registerCustomer(page.request);
    const auth = await signIn(page, third.email, third.password);
    const event = await createEvent(page.request, auth.accessToken, { title: `E2E third ${date}`, eventDate: date });
    await page.goto(`/vendors/${VENDOR.slug}/book?event=${event.id}`);
    await expect(page.locator('#ev-req-event')).not.toHaveValue(/null/);
    await expect(page.getByText(t('bookings.request.dayOverlap'))).toBeVisible();
    await expect(page.getByRole('button', { name: exact('bookings.request.submitQuote') })).toBeDisabled();
    await expectNoHorizontalOverflow(page);

    // And the server refuses it too, if asked directly.
    const direct = await requestBooking(page.request, auth.accessToken, { eventId: event.id, vendorSlug: VENDOR.slug });
    expect(direct.status()).toBe(409);
    expect(await errorCode(direct)).toBe('BOOKING_CONFLICT');
  });

  test("a customer cannot open another customer's booking", async ({ page, request }) => {
    const owner = await registerCustomer(request);
    const ownerToken = (await apiLogin(request, owner.email, owner.password)).accessToken;
    const event = await createEvent(request, ownerToken, { title: 'E2E private booking', eventDate: freeDay() });
    const id = await bookingId(await requestBooking(request, ownerToken, { eventId: event.id, vendorSlug: VENDOR.slug }));

    const stranger = await registerCustomer(page.request);
    const auth = await signIn(page, stranger.email, stranger.password);
    // The server answers as if the booking didn't exist, so ids can't be probed.
    expect((await getBooking(page.request, auth.accessToken, id)).status()).toBe(404);

    await page.goto(`/app/bookings/${id}`);
    await expect(page.getByText(t('bookings.detail.notFoundTitle'))).toBeVisible();
    await expect(page.getByText('E2E private booking')).toHaveCount(0);
  });
});
