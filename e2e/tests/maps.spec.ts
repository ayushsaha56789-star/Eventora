import type { Page, Request } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, test } from './support/fixtures';
import { escape, exact, t } from './support/i18n';

/** Fictional demo vendor from the demo data: based in Pune, also works in Mumbai. */
const DECORATOR = { slug: 'marigold-moments-decor-pune', name: 'Marigold Moments Decor', city: 'Pune', area: 'Mumbai' };

/** A 1×1 transparent PNG, served in place of every map picture. */
const BLANK_TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

/**
 * Map pictures never come from OpenStreetMap's servers during the tests: each one is answered
 * here with a blank picture. Returns the map requests the page has made so far, so a test can
 * check that nothing went out before the visitor chose to show a map.
 */
async function fakeMapTiles(page: Page): Promise<Request[]> {
  const asked: Request[] = [];
  page.on('request', (request) => {
    if (/tile\.openstreetmap\.org|leaflet\.css/.test(request.url())) {
      asked.push(request);
    }
  });
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: BLANK_TILE }),
  );
  return asked;
}

/** A text whose `{{count}}` can be any number, in both its "many" and its "one" form. */
function anyCount(key: string, params: Record<string, string>): RegExp {
  const pattern = (k: string) => escape(t(k, { ...params, count: '§' })).replace('§', '\\d+');
  return new RegExp(`^\\s*(?:${pattern(key)}|${pattern(`${key}One`)})\\s*$`);
}

test.describe('maps', () => {
  test('the results map loads only once asked, pins each city, and a pin filters by its city @mobile', async ({
    page,
  }) => {
    const asked = await fakeMapTiles(page);
    // Decorators only, so the Pune demo vendor is on the first page of results.
    await page.goto('/vendors?category=decorators');
    await expect(page.locator('ev-vendor-card article').first()).toBeVisible();

    await page.getByTestId('view-map').click();
    await expect(page).toHaveURL(/view=map/);
    const consent = page.getByTestId('map-consent');
    await expect(consent).toBeVisible();
    await expect(consent).toContainText(t('map.consent.body'));
    expect(asked, 'nothing is fetched from the map servers before the visitor agrees').toEqual([]);

    await consent.getByRole('button', { name: exact('map.consent.show') }).click();
    const map = page.getByRole('region', { name: exact('map.results.mapLabel') });
    await expect(map).toBeVisible();
    await expect(page.getByText(t('map.loading'))).toBeHidden();
    await expect.poll(() => asked.length, { message: 'map pictures are asked for once the map shows' }).toBeGreaterThan(0);

    // Each city is a pin that works from the keyboard, and the same cities are listed as buttons.
    const punePin = map.getByRole('button', { name: anyCount('map.results.pin', { city: DECORATOR.city }) });
    await expect(punePin).toBeVisible();
    const puneChip = page.getByRole('button', { name: anyCount('map.results.city', { city: DECORATOR.city }) });
    await expect(puneChip).toHaveAttribute('aria-pressed', 'false');

    await punePin.press('Enter');
    await expect(page).toHaveURL(new RegExp(`city=${DECORATOR.city}`));
    await expect(map.getByRole('button', { name: anyCount('map.results.pinActive', { city: DECORATOR.city }) })).toBeVisible();
    await expect(puneChip).toHaveAttribute('aria-pressed', 'true');

    // Picking the city again shows every city.
    await puneChip.click();
    await expect(page).not.toHaveURL(/city=/);
    await expect(puneChip).toHaveAttribute('aria-pressed', 'false');
    await expectNoHorizontalOverflow(page);

    // The choice is remembered on this device, and maps can be turned off again.
    await page.reload();
    await expect(map).toBeVisible();
    await expect(consent).toBeHidden();
    await page.getByTestId('map-turn-off').click();
    await expect(consent).toBeVisible();
  });

  test('a vendor page lists where they work as text, and shows the same places on the map', async ({ page }) => {
    await fakeMapTiles(page);
    await page.goto(`/vendors/${DECORATOR.slug}`);

    const where = page.locator('#where');
    await expect(where.getByRole('heading', { level: 2, name: exact('map.where.title') })).toBeVisible();
    const list = where.getByTestId('where-list');
    await expect(list).toContainText(DECORATOR.city);
    await expect(list).toContainText(t('map.where.base'));
    await expect(list).toContainText(DECORATOR.area);
    await expect(list).toContainText(t('map.where.serves'));
    // Demo vendors have no address on the server, so the page says only roughly where they are.
    await expect(list).not.toContainText(t('map.where.exact'));
    await expect(where).toContainText(t('map.where.privacy'));

    await where.getByRole('button', { name: exact('map.consent.show') }).click();
    const map = where.getByRole('region', { name: exact('map.where.mapLabel', { name: DECORATOR.name }) });
    await expect(map).toBeVisible();
    await expect(map).toContainText(t('map.where.placeBase', { city: DECORATOR.city }));
    await expect(map).toContainText(t('map.where.placeArea', { city: DECORATOR.area }));
    await expect(where).toContainText(t('map.approxNote'));
  });
});
