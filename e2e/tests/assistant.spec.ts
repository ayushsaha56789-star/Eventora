import type { Page } from '@playwright/test';
import { createEvent } from './support/api';
import { expect, expectNoHorizontalOverflow, isoDateFromToday, registerCustomer, signIn, test } from './support/fixtures';
import { escape, t } from './support/i18n';

/**
 * The AI assistant (Phase 6) on the real server, with the model off: playwright.config.ts starts
 * the backend with EVENTORA_AI_DAILY_LIMIT=0, so no request ever goes to Google, even when a
 * Gemini key is set on this machine. The quick tools then answer from Eventora's own data, free
 * chat is off and says so, and a checklist answer can be added to the event once.
 *
 * Answers from the model itself are covered by the backend tests, against a stub Gemini server.
 */

function toolButton(page: Page, key: string) {
  return page
    .locator('section[aria-labelledby="assistant-tools-title"]')
    .getByRole('button', { name: new RegExp(escape(t(`assistant.actions.${key}.title`))) });
}

/** "Add to my checklist (12)", whatever the number. */
const applyName = new RegExp(`^\\s*${escape(t('assistant.result.apply', { count: 0 })).replace('0', '(\\d+)')}\\s*$`);

test.describe('AI assistant', () => {
  test('with AI off, a quick tool answers from Eventora, its checklist is added once, and the chat can be deleted', async ({
    page,
  }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    const event = await createEvent(page.request, auth.accessToken, { title: 'E2E assistant party', eventDate: isoDateFromToday(60) });
    const toolLabel = t('assistant.actions.createChecklist.title');

    await test.step('the page says AI is off, and which tools still work', async () => {
      await page.goto('/app/assistant');
      await expect(page.getByText(t('assistant.state.NOT_CONFIGURED'))).toBeVisible();
      await expect(page.getByText(t('assistant.notOnServer.title'))).toHaveCount(0);
      await expect(page.getByText(t('assistant.tools.worksOffline'), { exact: true })).toHaveCount(6);
      await expect(page.locator('#assistant-message')).toBeDisabled();
      await expect(page.getByRole('button', { name: t('assistant.composer.send') })).toBeDisabled();
      await expect(page.locator('#assistant-event')).toContainText('E2E assistant party');
    });

    let count = 0;
    await test.step('"Make a checklist" gives a built-in answer with tasks', async () => {
      await toolButton(page, 'createChecklist').click();
      await expect(page.getByText(t('assistant.source.FALLBACK'))).toBeVisible();
      const apply = page.getByRole('button', { name: applyName });
      await expect(apply).toBeVisible();
      count = Number(applyName.exec((await apply.textContent()) ?? '')?.[1]);
      expect(count).toBeGreaterThan(0);
    });

    await test.step('the tasks go on the event checklist, once', async () => {
      await page.getByRole('button', { name: applyName }).click();
      await expect(page.getByText(t('assistant.result.addedNotice', { count }))).toBeVisible();
      await expect(page.getByText(t('assistant.result.applied'))).toBeVisible();
      await expect(page.getByRole('button', { name: applyName })).toHaveCount(0);

      await page.getByRole('link', { name: t('assistant.result.openChecklist') }).click();
      await expect(page).toHaveURL(new RegExp(`/app/events/${event.id}/checklist$`));
      await expect(page.locator('input[type="checkbox"][id^="task-"]')).toHaveCount(count);
    });

    await test.step('the chat is kept, still added, after a reload', async () => {
      await page.goto('/app/assistant');
      const history = page.locator('aside[aria-labelledby="assistant-history-title"]');
      await history.getByRole('button', { name: new RegExp(`^\\s*${escape(toolLabel)}`) }).click();
      await expect(page.getByText(t('assistant.event.about', { title: 'E2E assistant party' }))).toBeVisible();
      await expect(page.getByText(t('assistant.result.applied'))).toBeVisible();
      await expect(page.getByRole('button', { name: applyName })).toHaveCount(0);
    });

    await test.step('deleting the chat removes it for good, and keeps the tasks', async () => {
      await page.getByRole('button', { name: t('assistant.history.delete', { title: toolLabel }) }).click();
      await page.getByRole('button', { name: t('assistant.history.confirmDelete'), exact: true }).click();
      await expect(page.getByText(t('assistant.history.empty'))).toBeVisible();
      await page.reload();
      await expect(page.getByText(t('assistant.history.empty'))).toBeVisible();

      await page.goto(`/app/events/${event.id}/checklist`);
      await expect(page.locator('input[type="checkbox"][id^="task-"]')).toHaveCount(count);
    });
  });

  test('the assistant and its answers read well on a phone @mobile-only', async ({ page }) => {
    const account = await registerCustomer(page.request);
    const auth = await signIn(page, account.email, account.password);
    await createEvent(page.request, auth.accessToken, { title: 'E2E assistant phone', eventDate: isoDateFromToday(45) });

    await page.goto('/app/assistant');
    await toolButton(page, 'suggestThemes').click();
    await expect(page.getByText(t('assistant.source.FALLBACK'))).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
