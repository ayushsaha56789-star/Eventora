import type { Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { expect, isoDateFromToday, newAccount, signIn, test } from './support/fixtures';
import { data } from './support/api';
import { t } from './support/i18n';

/**
 * The vendor studio (Phase 5) end to end, on the real server: a new vendor fills in their profile,
 * adds a service with a package, uploads a photo, blocks a day off, and opens earnings and reviews.
 * Each step checks what the vendor sees after a reload too, so nothing only looks saved.
 *
 * Reviews need a completed booking, which needs an event day in the past; the backend tests
 * (ReviewIntegrationTest) cover writing one and replying to it.
 */

/** A small, real PNG (a warm gradient), made here so the test needs no image file. */
function png(width = 48, height = 32): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(typed));
    return Buffer.concat([head, typed, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      rows.set([230, 120 + Math.round((x / width) * 100), 60 + Math.round((y / height) * 120)], row + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The 15th of next month as yyyy-mm-dd, in India time like the app. */
function fifteenthOfNextMonth(): string {
  const [year, month] = isoDateFromToday(0).split('-').map(Number);
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return `${next.year}-${String(next.month).padStart(2, '0')}-15`;
}

async function expectNotPending(page: Page): Promise<void> {
  await expect(page.locator('ev-pending-feature')).toHaveCount(0);
}

test.describe('vendor studio', () => {
  test('a new vendor sets up their profile, services, photos and calendar, and it all stays after a reload', async ({
    page,
  }) => {
    const vendor = newAccount('vendor');
    await data(
      await page.request.post('/api/auth/register', {
        data: {
          accountType: 'VENDOR',
          fullName: vendor.fullName,
          email: vendor.email,
          password: vendor.password,
          city: 'Pune',
          businessName: `E2E Studio ${vendor.fullName.slice(-4)}`,
          vendorCategory: 'caterers',
        },
      }),
    );
    await signIn(page, vendor.email, vendor.password);

    await test.step('profile: a new tagline is saved', async () => {
      await page.goto('/vendor/profile');
      const tagline = page.locator('#sp-tagline');
      await expect(tagline).toBeEditable();
      await expectNotPending(page);
      await tagline.fill('Home-style feasts for every sangeet');
      await page.getByRole('button', { name: t('studioProfile.saveBar.save') }).click();
      await expect(page.getByText(t('studioProfile.savedNotice'))).toBeVisible();

      await page.reload();
      await expect(page.locator('#sp-tagline')).toHaveValue('Home-style feasts for every sangeet');
    });

    await test.step('services: a service with a package sets the starting price', async () => {
      await page.goto('/vendor/services');
      await expectNotPending(page);
      await page.locator('#svc-add').click();
      await page.getByLabel(t('studioServices.serviceForm.title'), { exact: true }).fill('Wedding buffet');
      await page.getByRole('button', { name: t('studioServices.serviceForm.create'), exact: true }).click();
      await expect(page.getByText(t('studioServices.notice.serviceAdded', { title: 'Wedding buffet' }))).toBeVisible();

      // The button's name also says which service it is for.
      await page.getByRole('button', { name: `${t('studioServices.packages.add')} : Wedding buffet` }).click();
      await page.getByLabel(t('studioServices.packageForm.name'), { exact: true }).fill('Evening buffet for 100');
      await page.getByLabel(t('studioServices.packageForm.price'), { exact: true }).fill('45000');
      await page.getByRole('button', { name: t('studioServices.packageForm.create'), exact: true }).click();
      await expect(page.getByText(t('studioServices.notice.packageAdded', { name: 'Evening buffet for 100' }))).toBeVisible();
      await expect(page.getByText('₹45,000').first()).toBeVisible();

      await page.reload();
      await expect(page.getByText('Evening buffet for 100').first()).toBeVisible();
      await expect(page.getByText('₹45,000').first()).toBeVisible();
    });

    await test.step('photos: an uploaded photo becomes the cover and is served back', async () => {
      await page.goto('/vendor/photos');
      await expectNotPending(page);
      // A new business is waiting for approval: a few photos until an admin approves it.
      await expect(page.getByTestId('waiting-limit')).toContainText(t('studioPhotos.waitingLimit', { max: 3, total: 24 }));
      await page.locator('#ph-file').setInputFiles({ name: 'buffet.png', mimeType: 'image/png', buffer: png() });

      const gallery = page.locator('[data-testid="gallery"] > li');
      await expect(gallery).toHaveCount(1);
      await expect(page.getByText(t('studioPhotos.gallery.count', { count: 1, max: 3 }), { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: t('studioPhotos.card.titleCover', { n: 1 }) })).toBeAttached();
      const image = page.getByRole('img', { name: t('studioPhotos.card.alt', { n: 1 }) });
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await expect(page.getByText(t('studioPhotos.card.broken'))).toHaveCount(0);

      await page.reload();
      await expect(page.locator('[data-testid="gallery"] > li')).toHaveCount(1);
    });

    await test.step('calendar: a blocked day stays blocked', async () => {
      const day = fifteenthOfNextMonth();
      await page.goto('/vendor/calendar');
      await expectNotPending(page);
      await page.getByRole('button', { name: t('studioCalendar.next') }).click();
      await page.locator(`button[data-date="${day}"]`).click();
      await page.getByLabel(t('studioCalendar.panel.noteLabel')).fill('Family function');
      await page.getByRole('button', { name: t('studioCalendar.panel.block') }).click();
      await expect(page.getByText(t('studioCalendar.panel.blockedText'))).toBeVisible();
      await expect(page.locator(`button[data-date="${day}"]`)).toContainText(t('studioCalendar.cell.blockedShort'));

      await page.reload();
      await page.getByRole('button', { name: t('studioCalendar.next') }).click();
      await expect(page.locator(`button[data-date="${day}"]`)).toContainText(t('studioCalendar.cell.blockedShort'));
    });

    await test.step('earnings and reviews: live pages with nothing made up', async () => {
      await page.goto('/vendor/earnings');
      await expect(page.getByText(t('studioEarnings.kpi.booked')).first()).toBeVisible();
      await expectNotPending(page);

      await page.goto('/vendor/reviews');
      await expect(page.getByText(t('reviews.studio.emptyTitle')).first()).toBeVisible();
      await expectNotPending(page);
    });
  });
});
