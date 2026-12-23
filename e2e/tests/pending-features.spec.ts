import type { Page } from '@playwright/test';
import { createEvent } from './support/api';
import {
  DEMO,
  DEMO_PASSWORD,
  expect,
  expectNoHorizontalOverflow,
  isoDateFromToday,
  registerCustomer,
  signIn,
  test,
} from './support/fixtures';
import { t } from './support/i18n';

/**
 * The frontend is ahead of the committed backend: Phases 4 to 8 have pages whose server part
 * is not merged yet. These tests hold those pages to their promise: each one says plainly
 * that it is waiting for the server, sends nothing that would change data, and does not
 * show a made-up result or a misleading error such as "event not found".
 *
 * When a backend phase lands, its pages stop being pending and move to a workflow test.
 */

/** Every request to the API that is not a read. Signing in happens before this starts. */
function watchWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on('request', (request) => {
    const method = request.method();
    if (new URL(request.url()).pathname.startsWith('/api/') && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      writes.push(`${method} ${request.url()}`);
    }
  });
  return writes;
}

/** The shared "Next server update" panel, with the given heading if the page has its own. */
async function expectPendingPanel(page: Page, heading?: string): Promise<void> {
  const panel = page.locator('ev-pending-feature [role="status"]').first();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(t('pending.badge'));
  await expect(panel).toContainText(heading ?? t('pending.title'));
}

/** The "this part isn't on this server yet" state the admin, assistant and complaints pages use. */
async function expectNotOnServer(page: Page, title: string): Promise<void> {
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
}

test.describe('pages waiting for their server part', () => {
  test("a customer's planning pages say they are waiting, and nothing pretends to save", async ({ page }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, { title: 'E2E pending tools', eventDate: isoDateFromToday(90) });
    const writes = watchWrites(page);

    for (const tab of ['budget', 'checklist', 'guests', 'invitation'] as const) {
      await test.step(tab, async () => {
        await page.goto(`/app/events/${event.id}/${tab}`);
        // The event itself loads: its title is in the header, above the tool's own heading...
        await expect(page.locator('ev-planning-header')).toContainText('E2E pending tools');
        await expect(page.getByRole('heading', { level: 1 })).toContainText(
          t(`planning.${tab}.title`),
        );
        // ...and the tool says it is waiting, not that the event is missing.
        await expectPendingPanel(page);
        await expect(page.getByText(t('planning.notFoundTitle'))).toHaveCount(0);
      });
    }

    await test.step('team', async () => {
      await page.goto(`/app/events/${event.id}/team`);
      await expectPendingPanel(page, t('team.pendingTitle'));
    });

    await test.step('assistant', async () => {
      await page.goto('/app/assistant');
      await expectNotOnServer(page, t('assistant.notOnServer.title'));
    });

    await test.step('complaints', async () => {
      await page.goto('/app/complaints');
      await expectNotOnServer(page, t('complaints.notOnServer.title'));
    });

    expect(writes).toEqual([]);
  });

  test("the vendor studio's pending pages say so, and the rest of the studio works", async ({ page }) => {
    await signIn(page, DEMO.vendor, DEMO_PASSWORD);
    const writes = watchWrites(page);

    for (const [path, heading] of [
      ['/vendor/profile', t('studioProfile.pendingTitle')],
      ['/vendor/photos', t('studioPhotos.pendingTitle')],
      ['/vendor/services', t('studioServices.pending.heading')],
      ['/vendor/calendar', t('studioCalendar.pending.heading')],
      ['/vendor/earnings', t('studioEarnings.pendingTitle')],
      ['/vendor/reviews', t('reviews.studio.pendingTitle')],
    ] as const) {
      await test.step(path, async () => {
        await page.goto(path);
        await expectPendingPanel(page, heading);
      });
    }

    await test.step('/vendor/complaints', async () => {
      await page.goto('/vendor/complaints');
      await expectNotOnServer(page, t('complaints.notOnServer.title'));
    });

    // The bookings inbox is live on this server and is not shown as pending.
    await test.step('/vendor/bookings', async () => {
      await page.goto('/vendor/bookings');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('ev-pending-feature')).toHaveCount(0);
    });

    expect(writes).toEqual([]);
  });

  test("the admin's tools say they are not on this server, and change nothing", async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO_PASSWORD);
    const writes = watchWrites(page);

    for (const tool of ['vendors', 'users', 'categories', 'bookings', 'payments', 'reviews', 'complaints', 'reports', 'settings', 'activity']) {
      await test.step(tool, async () => {
        await page.goto(`/admin/${tool}`);
        await expectNotOnServer(page, t('admin.notOnServer.title'));
      });
    }

    // The overview reads what this server has, and says nothing is missing there.
    await test.step('overview', async () => {
      await page.goto('/admin');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText(t('admin.notOnServer.title'))).toHaveCount(0);
    });

    expect(writes).toEqual([]);
  });

  test('a pending page reads well on a phone @mobile-only', async ({ page }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, { title: 'E2E pending on a phone', eventDate: isoDateFromToday(95) });

    await page.goto(`/app/events/${event.id}/budget`);
    await expectPendingPanel(page);
    await expectNoHorizontalOverflow(page);

    await page.goto(`/app/events/${event.id}/team`);
    await expectPendingPanel(page, t('team.pendingTitle'));
    await expectNoHorizontalOverflow(page);
  });
});
