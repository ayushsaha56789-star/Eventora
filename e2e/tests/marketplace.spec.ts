import { expect, expectNoHorizontalOverflow, registerCustomer, signIn, test } from './support/fixtures';
import { escape, exact, t } from './support/i18n';

/** Fictional demo vendors from the demo data. */
const CATERER = { slug: 'saffron-table-catering-mumbai', name: 'Saffron Table Catering', city: 'Mumbai' };
const DECORATOR = { slug: 'marigold-moments-decor-pune', name: 'Marigold Moments Decor', city: 'Pune' };

test.describe('finding vendors', () => {
  test('filters by service and city, and the filters live in the address @mobile', async ({ page }) => {
    await page.goto('/vendors');
    const cards = page.locator('ev-vendor-card article');
    await expect(cards.first()).toBeVisible();

    await page.getByLabel(t('vendors.filters.service')).selectOption('caterers');
    await expect(page).toHaveURL(/category=caterers/);
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) {
      // In English the category name is the server's own; hi.json translates it.
      await expect(card).toContainText('Caterers');
    }

    await page.getByLabel(t('vendors.filters.city')).fill(CATERER.city);
    await page.getByRole('button', { name: exact('vendors.filters.apply') }).click();
    await expect(page).toHaveURL(new RegExp(`city=${CATERER.city}`));
    await expect(page.getByRole('article', { name: CATERER.name })).toBeVisible();

    // The same address opens the same results.
    await page.reload();
    await expect(page.getByLabel(t('vendors.filters.service'))).toHaveValue('caterers');
    await expect(page.getByRole('article', { name: CATERER.name })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('a search with no match says so instead of showing anything made up', async ({ page }) => {
    await page.goto('/vendors?q=zzzz-no-vendor-has-this-name');
    await expect(page.locator('ev-vendor-card')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: /0/ })).toBeVisible();
  });

  test('a vendor profile shows the business, its packages and its busy days, all marked as demo data @mobile', async ({
    page,
  }) => {
    await page.goto(`/vendors/${CATERER.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: CATERER.name })).toBeVisible();
    await expect(page.locator('section[aria-labelledby="vendor-name"]')).toContainText(t('demo.badge'));

    const packages = page.locator('#packages');
    await expect(packages.getByRole('heading', { level: 2, name: t('vendor.detail.packagesTitle') })).toBeVisible();
    await expect(packages.getByRole('article').first()).toContainText('₹');
    await expect(packages.getByRole('article').first()).toContainText(t('demo.badge'));
    await expect(page.getByRole('heading', { level: 2, name: t('vendor.detail.availabilityTitle') })).toBeAttached();
    await expectNoHorizontalOverflow(page);
  });

  test('a signed-out visitor who asks to book is sent to sign in and back', async ({ page }) => {
    await page.goto(`/vendors/${CATERER.slug}`);
    await page.locator(`a[href="/vendors/${CATERER.slug}/book"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/login\\?returnUrl=${escape(encodeURIComponent(`/vendors/${CATERER.slug}/book`))}`));
  });
});

test.describe('favourites', () => {
  test('saving a vendor needs an account, and saved vendors are kept in it', async ({ page }) => {
    await page.goto(`/vendors/${DECORATOR.slug}`);
    await page.getByRole('button', { name: exact('favourites.save') }).click();
    await expect(page).toHaveURL(/\/login\?returnUrl=/);

    const account = await registerCustomer(page.request);
    await signIn(page, account.email, account.password);
    await page.goto(`/vendors/${DECORATOR.slug}`);
    await page.getByRole('button', { name: exact('favourites.save') }).click();
    await expect(page.getByRole('button', { name: exact('favourites.savedRemove') })).toBeVisible();

    await page.goto('/app/favourites');
    const saved = page.getByRole('link', { name: DECORATOR.name });
    await expect(saved.first()).toBeVisible();

    // Saved in the account, not only in this browser.
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key !== 'ev.session') localStorage.removeItem(key);
    });
    await page.reload();
    await expect(saved.first()).toBeVisible();

    await page.getByRole('button', { name: t('favourites.removeNamed', { name: DECORATOR.name }) }).click();
    await expect(saved).toHaveCount(0);
  });
});

test.describe('compare', () => {
  test('packages from two vendors are compared side by side, and the picks survive a reload', async ({ page }) => {
    for (const vendor of [CATERER, DECORATOR]) {
      await page.goto(`/vendors/${vendor.slug}`);
      const toggle = page.locator('#packages').getByRole('button', { pressed: false }).filter({ hasText: t('compare.toggle') });
      await toggle.first().click();
      await expect(page.locator('#packages').getByRole('button', { pressed: true }).first()).toBeVisible();
    }

    const tray = page.getByRole('region', { name: t('compare.trayLabel') }).or(page.locator(`[aria-label="${t('compare.trayLabel')}"]`));
    await expect(tray.first()).toBeVisible();
    await tray.first().getByRole('link', { name: exact('compare.openNow') }).click();

    await expect(page).toHaveURL(/\/compare/);
    await expect(page.getByRole('heading', { level: 1, name: t('compare.title') })).toBeVisible();
    const table = page.getByRole('table');
    await expect(table).toContainText(CATERER.name);
    await expect(table).toContainText(DECORATOR.name);

    await page.reload();
    await expect(page.getByRole('table')).toContainText(CATERER.name);
    await expect(page.getByRole('table')).toContainText(DECORATOR.name);
  });
});
