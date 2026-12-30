import type { Page } from '@playwright/test';
import { data, errorCode } from './support/api';
import {
  DEMO,
  DEMO_PASSWORD,
  apiLogin,
  expect,
  expectNoHorizontalOverflow,
  expectNoProblems,
  newAccount,
  registerCustomer,
  signIn,
  test,
  trackProblems,
  type Account,
} from './support/fixtures';
import { exact, t } from './support/i18n';

/**
 * The admin tools and complaints (Phase 7) end to end, on the real server: an admin approves a
 * new vendor into the marketplace and later suspends it, suspends and reactivates an account,
 * handles a customer's complaint (the customer then reads the answer), changes a setting, and
 * every admin page shows this server's data instead of "not on this server".
 *
 * Review moderation needs a review, which needs a completed booking with an event day in the
 * past, so the backend tests go through it (ReviewModerationIntegrationTest). Here the reviews
 * page loads from this server.
 *
 * Tests make their own vendors and customers, and put back what they change, because the other
 * browser tests use the same server and its demo data.
 */

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** A new photographer in Pune, waiting for approval. */
async function registerVendor(page: Page, businessName: string): Promise<Account> {
  const account = newAccount('vendor');
  await data(
    await page.request.post('/api/auth/register', {
      data: {
        accountType: 'VENDOR',
        fullName: account.fullName,
        email: account.email,
        password: account.password,
        city: 'Pune',
        businessName,
        vendorCategory: 'photographers',
      },
    }),
  );
  return account;
}

/** The card of one row in an admin list or the complaints list. */
const card = (page: Page, text: string) => page.locator('li').filter({ hasText: text });

/** The page says this tool is not on the server (the state these pages had before Phase 7). */
const notOnServer = (page: Page) => page.getByText(t('admin.notOnServer.title'), { exact: true });

const unique = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

test.describe('admin tools', () => {
  test('an admin approves a new vendor into the marketplace and later suspends it', async ({ page }) => {
    const businessName = `E2E Lens ${unique()}`;
    const vendor = await registerVendor(page, businessName);
    const admin = await signIn(page, DEMO.admin, DEMO_PASSWORD);
    const slug = (
      await data<{ items: { slug: string }[] }>(
        await page.request.get('/api/admin/vendors', { headers: bearer(admin.accessToken), params: { q: vendor.email } }),
      )
    ).items[0].slug;

    await test.step('the new vendor waits in the pending list, out of the marketplace', async () => {
      await page.goto(`/admin/vendors?q=${encodeURIComponent(vendor.email)}`);
      await expect(page.getByRole('heading', { level: 1, name: t('admin.vendors.title') })).toBeVisible();
      await expect(card(page, businessName)).toHaveCount(1);
      expect((await page.request.get(`/api/vendors/${slug}`)).status()).toBe(404);
    });

    await test.step('approving asks first, then lists the vendor', async () => {
      const row = card(page, businessName);
      await row.getByRole('button', { name: exact('admin.vendors.actions.APPROVE') }).click();
      const confirm = row.locator('ev-admin-confirm');
      await expect(confirm).toContainText(t('admin.vendors.confirm.APPROVE', { name: businessName }));
      await confirm.getByRole('button', { name: exact('admin.vendors.actions.APPROVE') }).click();
      await expect(page.getByText(t('admin.vendors.done.APPROVE', { name: businessName }))).toBeVisible();

      await page.goto(`/vendors/${slug}`);
      await expect(page.getByRole('heading', { level: 1, name: businessName })).toBeVisible();
    });

    await test.step('suspending needs a reason and takes the vendor out again', async () => {
      await page.goto(`/admin/vendors?status=APPROVED&q=${encodeURIComponent(vendor.email)}`);
      const row = card(page, businessName);
      await row.getByRole('button', { name: exact('admin.vendors.actions.SUSPEND') }).click();
      await row.getByLabel(t('admin.vendors.reasonLabel')).fill('E2E test: taking the test vendor out again.');
      await row.locator('ev-admin-confirm').getByRole('button', { name: exact('admin.vendors.actions.SUSPEND') }).click();
      await expect(page.getByText(t('admin.vendors.done.SUSPEND', { name: businessName }))).toBeVisible();
      expect((await page.request.get(`/api/vendors/${slug}`)).status()).toBe(404);
    });

    await test.step('the activity log has both moves', async () => {
      await page.goto('/admin/activity?action=VENDOR_APPROVED');
      await expect(page.getByText(businessName).first()).toBeVisible();
      await page.goto('/admin/activity?action=VENDOR_SUSPENDED');
      await expect(page.getByText(businessName).first()).toBeVisible();
    });
  });

  test('a suspended account cannot sign in until an admin reactivates it', async ({ page }) => {
    const account = await registerCustomer(page.request);
    await signIn(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`/admin/users?q=${encodeURIComponent(account.email)}`);
    const row = card(page, account.email);

    await test.step('suspend, with a reason', async () => {
      await row.getByRole('button', { name: exact('admin.users.actions.SUSPENDED') }).click();
      await row.getByLabel(t('admin.users.reasonLabel')).fill('E2E test: checking that suspension works.');
      await row.locator('ev-admin-confirm').getByRole('button', { name: exact('admin.users.actions.SUSPENDED') }).click();
      await expect(page.getByText(t('admin.users.done.SUSPENDED', { name: account.fullName }))).toBeVisible();
      await expect(row.getByText(t('admin.users.status.SUSPENDED'), { exact: true })).toBeVisible();

      const login = await page.request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
      expect(login.status()).toBe(403);
      expect(await errorCode(login)).toBe('ACCOUNT_SUSPENDED');
    });

    await test.step('reactivate, and signing in works again', async () => {
      await row.getByRole('button', { name: exact('admin.users.actions.ACTIVE') }).click();
      await row.locator('ev-admin-confirm').getByRole('button', { name: exact('admin.users.actions.ACTIVE') }).click();
      await expect(page.getByText(t('admin.users.done.ACTIVE', { name: account.fullName }))).toBeVisible();
      await expect(row.getByText(t('admin.users.status.ACTIVE'), { exact: true })).toBeVisible();
      await apiLogin(page.request, account.email, account.password);
    });
  });

  test('a customer reports a problem, an admin resolves it, and the customer reads the answer', async ({ page, browser }) => {
    const account = await registerCustomer(page.request);
    await signIn(page, account.email, account.password);
    const subject = `E2E problem ${unique()}`;
    const resolution = 'We spoke to the vendor and they will call you today.';
    const mine = (p: Page) => card(p, subject);

    await test.step('the customer sends the complaint and sees it waiting', async () => {
      await page.goto('/app/complaints');
      await page.getByRole('button', { name: exact('complaints.raise') }).click();
      await page.getByLabel(t('complaints.form.subject')).fill(subject);
      await page.getByLabel(t('complaints.form.description')).fill('The decorator has not answered my messages for a week.');
      await page.getByRole('button', { name: exact('complaints.form.submit') }).click();
      await expect(page.getByText(t('complaints.raised'))).toBeVisible();
      await expect(mine(page).getByText(t('complaints.status.OPEN'), { exact: true })).toBeVisible();
      await expect(mine(page)).toContainText(t('complaints.waiting'));
    });

    // The admin works in a browser of their own.
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    const adminProblems = trackProblems(adminPage);
    await signIn(adminPage, DEMO.admin, DEMO_PASSWORD);

    await test.step('the admin takes the complaint, then resolves it with a note', async () => {
      await adminPage.goto(`/admin/complaints?status=ALL&q=${encodeURIComponent(subject)}`);
      const row = card(adminPage, subject);
      await expect(row.getByText(t('admin.complaints.status.OPEN'), { exact: true })).toBeVisible();

      await row.getByRole('button', { name: exact('admin.complaints.actions.TAKE') }).click();
      await row.locator('ev-admin-confirm').getByRole('button', { name: exact('admin.complaints.actions.TAKE') }).click();
      await expect(adminPage.getByText(t('admin.complaints.done.TAKE', { subject }))).toBeVisible();
      await expect(row.getByText(t('admin.complaints.status.IN_REVIEW'), { exact: true })).toBeVisible();

      await row.getByRole('button', { name: exact('admin.complaints.actions.RESOLVE') }).click();
      await row.getByLabel(t('admin.complaints.resolutionLabel')).fill(resolution);
      await row.locator('ev-admin-confirm').getByRole('button', { name: exact('admin.complaints.actions.RESOLVE') }).click();
      await expect(adminPage.getByText(t('admin.complaints.done.RESOLVE', { subject }))).toBeVisible();
      await expect(row.getByText(t('admin.complaints.status.RESOLVED'), { exact: true })).toBeVisible();
      await expect(row).toContainText(resolution);
    });

    await expect(async () => expectNoProblems(adminProblems, "the admin's browser")).toPass();
    await adminContext.close();

    await test.step("the customer reads the admin's answer", async () => {
      await page.reload();
      await expect(mine(page).getByText(t('complaints.status.RESOLVED'), { exact: true })).toBeVisible();
      await expect(mine(page)).toContainText(t('complaints.adminReply'));
      await expect(mine(page)).toContainText(resolution);
    });
  });

  test("a setting is saved and put back, and every admin page shows this server's data", async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO_PASSWORD);

    await test.step('settings: a changed limit is saved and shown after a reload', async () => {
      await page.goto('/admin/settings');
      const limit = page.locator('[data-setting="complaints.maxOpen"] input');
      await expect(limit).toHaveValue('5');
      for (const value of ['6', '5']) {
        await limit.fill(value);
        await page.getByRole('button', { name: exact('admin.settings.save') }).click();
        await expect(page.getByText(t('admin.settings.saved', { count: 1 })).first()).toBeVisible();
        await page.reload();
        await expect(limit).toHaveValue(value);
      }
      for (const key of ['registration.customersOpen', 'registration.vendorsOpen', 'ai.dailyLimit']) {
        await expect(page.locator(`[data-setting="${key}"]`)).toBeVisible();
      }
    });

    for (const tool of ['vendors', 'users', 'categories', 'bookings', 'payments', 'reviews', 'complaints', 'reports', 'settings', 'activity']) {
      await test.step(tool, async () => {
        await page.goto(`/admin/${tool}`);
        await expect(page.getByRole('heading', { level: 1, name: t(`admin.${tool}.title`) })).toBeVisible();
        // Loaded: the placeholder is gone, and the page did not find the tool missing on the server.
        await expect(page.locator(`[role="status"][aria-label="${t('admin.loading')}"]`)).toHaveCount(0);
        await expect(notOnServer(page)).toHaveCount(0);
      });
    }
  });

  test('the complaint form fits a phone @mobile-only', async ({ page }) => {
    const account = await registerCustomer(page.request);
    await signIn(page, account.email, account.password);
    await page.goto('/app/complaints');
    await page.getByRole('button', { name: exact('complaints.raise') }).click();
    await expect(page.getByLabel(t('complaints.form.subject'))).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
