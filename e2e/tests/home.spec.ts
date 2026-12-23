import { expect, expectNoHorizontalOverflow, test } from './support/fixtures';
import { exact, t } from './support/i18n';

test.describe('homepage', () => {
  test('shows every section, with the fictional vendors marked as demo data @mobile', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toContainText(t('home.hero.line1'));
    for (const key of [
      'home.vibes.title',
      'home.events.title',
      'home.services.title',
      'home.featured.title',
      'home.packages.title',
      'home.budget.title',
      'home.how.title',
      'home.ai.title',
      'home.tools.title',
      'home.faq.title',
    ]) {
      await expect(page.getByRole('heading', { level: 2, name: t(key) }), key).toBeAttached();
    }

    // Featured vendors come from the API when they scroll into view, and are labelled as demo data.
    await page.getByRole('heading', { level: 2, name: t('home.featured.title') }).scrollIntoViewIfNeeded();
    const firstVendor = page.locator('ev-vendor-card article').first();
    await expect(firstVendor).toBeVisible();
    await expect(firstVendor).toContainText(t('demo.badge'));

    await expectNoHorizontalOverflow(page);
  });

  test('searches for vendors from the hero form', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('search', { name: t('home.search.label') }).getByRole('button').last().click();
    await expect(page).toHaveURL(/\/vendors/);
    await expect(page.locator('ev-vendor-card').first()).toBeVisible();
  });

  test('switches to Hindi and keeps the choice after a reload', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('group', { name: t('lang.label') }).first().getByRole('button', { name: 'हिं' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(t('home.hero.line1', {}, 'hi'));

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(t('home.hero.line1', {}, 'hi'));
  });

  test('switches to dark mode and keeps it after a reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);

    await page.getByRole('button', { name: exact('theme.open') }).first().click();
    await page.getByText(exact('theme.mode.dark')).first().click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    await page.reload();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  });

  test('shows a helpful page for an address that does not exist @mobile', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1, name: t('notFound.title') })).toBeVisible();
    await page.getByRole('link', { name: t('notFound.home') }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
