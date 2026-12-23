import { DEMO, DEMO_PASSWORD, expect, newAccount, registerCustomer, test } from './support/fixtures';
import { exact, t } from './support/i18n';

const firstName = (fullName: string) => fullName.split(' ')[0];

test.describe('accounts and signing in', () => {
  test('a new customer registers, signs out and signs in again @mobile', async ({ page }) => {
    const account = newAccount();
    await page.goto('/register');

    await page.getByLabel(t('auth.fields.fullName')).fill(account.fullName);
    await page.getByLabel(t('auth.fields.email')).fill(account.email);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(account.password);
    await page.getByRole('button', { name: exact('auth.register.submit') }).click();

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      t('dash.customer.greeting', { name: firstName(account.fullName) }),
    );

    // Sign out (on a phone the button is in the menu).
    const menu = page.getByRole('button', { name: exact('nav.openMenu') });
    if (await menu.isVisible()) {
      await menu.click();
    }
    await page.getByRole('button', { name: exact('nav.logout') }).click();
    await expect(page.getByRole('link', { name: exact('nav.login') }).first()).toBeAttached();
    expect(await page.evaluate(() => localStorage.getItem('ev.session'))).toBeNull();

    await page.goto('/login');
    await page.getByLabel(t('auth.fields.email')).fill(account.email);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(account.password);
    await page.getByRole('button', { name: exact('auth.login.submit') }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('a wrong password is refused with a clear message, and nothing is stored', async ({ page }) => {
    const account = await registerCustomer(page.request);
    await page.goto('/login');
    await page.getByLabel(t('auth.fields.email')).fill(account.email);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill('NotThePassword1');
    await page.getByRole('button', { name: exact('auth.login.submit') }).click();

    await expect(page.getByText(t('errors.INVALID_CREDENTIALS'))).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => localStorage.getItem('ev.session'))).toBeNull();
  });

  test('registration explains what is missing before anything is sent', async ({ page }) => {
    let sent = false;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/auth/register')) sent = true;
    });
    await page.goto('/register');
    await page.getByRole('button', { name: exact('auth.register.submit') }).click();

    await expect(page.locator('#reg-fullName')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#reg-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#reg-password')).toHaveAttribute('aria-invalid', 'true');
    expect(sent).toBe(false);
  });

  test('an email that is already registered is refused', async ({ page }) => {
    const account = await registerCustomer(page.request);
    await page.goto('/register');
    await page.getByLabel(t('auth.fields.fullName')).fill('Someone Else');
    await page.getByLabel(t('auth.fields.email')).fill(account.email.toUpperCase());
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill('Another123');
    await page.getByRole('button', { name: exact('auth.register.submit') }).click();

    // Said at the top of the form and under the email field, which is marked invalid.
    await expect(page.getByRole('alert')).toContainText(t('errors.EMAIL_TAKEN'));
    await expect(page.locator('#reg-email-error')).toContainText(t('errors.EMAIL_TAKEN'));
    await expect(page.locator('#reg-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/register/);
  });

  test('a private page sends a signed-out visitor to sign in, then back to that page', async ({ page }) => {
    await page.goto('/app/bookings');
    await expect(page).toHaveURL(/\/login\?returnUrl=%2Fapp%2Fbookings/);

    await page.getByLabel(t('auth.fields.email')).fill(DEMO.customer);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: exact('auth.login.submit') }).click();
    await expect(page).toHaveURL(/\/app\/bookings$/);
  });

  test('a returnUrl pointing to another site is ignored after signing in', async ({ page }) => {
    await page.goto('/login?returnUrl=' + encodeURIComponent('https://example.com/steal'));
    await page.getByLabel(t('auth.fields.email')).fill(DEMO.customer);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: exact('auth.login.submit') }).click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/app$/);
  });

  for (const [role, email, home, blocked] of [
    ['customer', DEMO.customer, '/app', '/admin'],
    ['vendor', DEMO.vendor, '/vendor', '/app/events'],
    ['admin', DEMO.admin, '/admin', '/vendor/bookings'],
  ] as const) {
    test(`the ${role} lands on their own dashboard and cannot open another role's pages`, async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel(t('auth.fields.email')).fill(email);
      await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(DEMO_PASSWORD);
      await page.getByRole('button', { name: exact('auth.login.submit') }).click();
      await expect(page).toHaveURL(new RegExp(`${home}$`));

      await page.goto(blocked);
      await expect(page).toHaveURL(new RegExp(`${home}$`));
    });
  }

  test('the API refuses a request with a forged token', async ({ request }) => {
    const forged =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwicm9sZSI6IkFETUlOIiwiZXhwIjo0MTAyNDQ0ODAwfQ.c2lnbmF0dXJlLWlzLW5vdC12YWxpZA';
    const response = await request.get('/api/admin/stats', { headers: { Authorization: `Bearer ${forged}` } });
    expect(response.status()).toBe(401);
    const anonymous = await request.get('/api/admin/stats');
    expect(anonymous.status()).toBe(401);
  });
});
