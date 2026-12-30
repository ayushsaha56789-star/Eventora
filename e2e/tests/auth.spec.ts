import { DEMO, DEMO_PASSWORD, apiLogin, expect, newAccount, registerCustomer, signIn, test } from './support/fixtures';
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

  test('"keep me signed in" renews the short access token without asking again', async ({ page, request }) => {
    const account = await registerCustomer(request);
    await page.goto('/login');
    await page.getByLabel(t('auth.fields.email')).fill(account.email);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(account.password);
    await page.getByLabel(t('auth.login.remember')).check();
    await page.getByRole('button', { name: exact('auth.login.submit') }).click();
    await expect(page).toHaveURL(/\/app$/);

    // The refresh token is in a cookie page scripts can't read, kept for 30 days.
    const cookie = (await page.context().cookies()).find((c) => c.name === 'ev_refresh');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Strict');
    expect(cookie!.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 24 * 3600);
    expect(await page.evaluate(() => document.cookie)).not.toContain('ev_refresh');

    // The access token lasts 15 minutes: make it run out, then come back.
    await page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem('ev.session')!);
      session.expiresAt = new Date(Date.now() - 60_000).toISOString();
      localStorage.setItem('ev.session', JSON.stringify(session));
    });
    const renewal = page.waitForResponse((r) => r.url().endsWith('/api/auth/refresh'));
    await page.goto('/app/bookings');
    expect((await renewal).status()).toBe(200);
    await expect(page).toHaveURL(/\/app\/bookings$/);
    const renewed = await page.evaluate(() => JSON.parse(localStorage.getItem('ev.session')!));
    expect(Date.parse(renewed.expiresAt)).toBeGreaterThan(Date.now());
  });

  test('without "keep me signed in", closing the browser ends the sign-in', async ({ page, request, browser }) => {
    const account = await registerCustomer(request);
    await page.goto('/login');
    await page.getByLabel(t('auth.fields.email')).fill(account.email);
    await page.getByLabel(t('auth.fields.password'), { exact: true }).fill(account.password);
    await page.getByRole('button', { name: exact('auth.login.submit') }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Closing the browser keeps the stored data but drops the cookies without an expiry.
    const state = await page.context().storageState();
    expect(state.cookies.find((c) => c.name === 'ev_refresh')?.expires).toBe(-1);
    const reopened = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      storageState: { ...state, cookies: state.cookies.filter((c) => c.expires !== -1) },
    });
    try {
      const again = await reopened.newPage();
      await again.goto('/app');
      await expect(again).toHaveURL(/\/login\?returnUrl=%2Fapp/);
      expect(await again.evaluate(() => localStorage.getItem('ev.session'))).toBeNull();
    } finally {
      await reopened.close();
    }
  });

  test('changing the password signs out the other devices and keeps this one signed in', async ({ page, request }) => {
    const account = await registerCustomer(page.request);
    // Another device: its own cookies, signed in with "keep me signed in".
    await request.post('/api/auth/login', { data: { email: account.email, password: account.password, rememberMe: true } });
    const refreshOther = () => request.post('/api/auth/refresh', { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    expect((await refreshOther()).status()).toBe(200);

    await signIn(page, account.email, account.password);
    await page.goto('/account');
    const current = page.getByLabel(t('account.currentPassword'), { exact: true });
    const next = page.getByLabel(t('account.newPassword'), { exact: true });
    const submit = page.getByRole('button', { name: exact('account.changePassword') });

    // A wrong current password is shown on its field, and nothing changes.
    await current.fill('NotMine-123');
    await next.fill('Brand-New-2026');
    await submit.click();
    await expect(page.getByText(t('errors.WRONG_PASSWORD'))).toBeVisible();
    await expect(current).toHaveAttribute('aria-invalid', 'true');
    await expect(current).toBeFocused();

    await current.fill(account.password);
    await submit.click();
    await expect(page.getByText(t('account.passwordChanged'))).toBeVisible();
    await expect(current).toHaveValue('');

    // The other device is signed out; this one stays signed in after a reload.
    const ended = await refreshOther();
    expect(ended.status()).toBe(401);
    expect((await ended.json()).error.code).toBe('SESSION_ENDED');
    await page.reload();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { name: exact('account.securityTitle') })).toBeVisible();

    // Only the new password signs in now.
    const old = await page.request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
    expect(old.status()).toBe(401);
    await apiLogin(page.request, account.email, 'Brand-New-2026');
  });

  test('the API refuses a request with a forged token', async ({ request }) => {
    const forged =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwicm9sZSI6IkFETUlOIiwiZXhwIjo0MTAyNDQ0ODAwfQ.c2lnbmF0dXJlLWlzLW5vdC12YWxpZA';
    const response = await request.get('/api/admin/stats', { headers: { Authorization: `Bearer ${forged}` } });
    expect(response.status()).toBe(401);
    const anonymous = await request.get('/api/admin/stats');
    expect(anonymous.status()).toBe(401);
  });
});
