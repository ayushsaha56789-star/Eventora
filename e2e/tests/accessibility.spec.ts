import AxeBuilder from '@axe-core/playwright';
import { DEMO, expect, signIn, test } from './support/fixtures';
import type { Page } from '@playwright/test';

/**
 * Automated accessibility checks with axe, against WCAG 2.1 A and AA. A serious or critical
 * finding fails the test; smaller ones are left to the manual checks in docs/TESTING.md.
 * axe finds only part of what matters (contrast, names, labels, structure). It doesn't replace
 * trying the pages with a keyboard and a screen reader.
 */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** A fictional demo vendor from the demo data. */
const VENDOR_SLUG = 'saffron-table-catering-mumbai';

const PUBLIC_PAGES = [
  { name: 'home', path: '/' },
  { name: 'vendor list', path: '/vendors' },
  { name: 'vendor profile', path: `/vendors/${VENDOR_SLUG}` },
  { name: 'sign in', path: '/login' },
  { name: 'register', path: '/register' },
  { name: 'compare', path: '/compare' },
  { name: 'page not found', path: '/no-such-page' },
];

async function expectNoSeriousViolations(page: Page, where: string): Promise<void> {
  // Wait for the page's data, so the check sees the page people see, not its loading state.
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main, [role="main"]').first()).toBeVisible();

  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG)
    // The moving tape of event names on the home page is decorative and hidden from screen readers.
    // Most of it is outside the screen at any moment, and axe then compares its white text with
    // the page instead of the tape. Its real colours (white on brand-600 and accent-600) are
    // checked for every theme by frontend/scripts/gen-themes.mjs.
    .exclude('.animate-marquee')
    .analyze();
  const serious = violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      impact: violation.impact,
      help: violation.help,
      elements: violation.nodes.slice(0, 5).map((node) => node.target.join(' ')),
    }));
  expect(serious, `serious accessibility problems on ${where}`).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${colorScheme} mode`, () => {
    test.use({ colorScheme, reducedMotion: 'reduce' });

    for (const { name, path } of PUBLIC_PAGES) {
      test(`the ${name} page has no serious problems`, async ({ page }) => {
        await page.goto(path);
        await expectNoSeriousViolations(page, `${path} (${colorScheme})`);
      });
    }

    test('the customer dashboard has no serious problems', async ({ page }) => {
      await signIn(page, DEMO.customer);
      await page.goto('/app');
      await expectNoSeriousViolations(page, `/app (${colorScheme})`);
    });
  });
}
