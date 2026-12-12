import { expectAccessible } from './a11y';
import { LOGIN_START_URL } from './env';
import { expect, test } from './fixtures';
import { heading, proceed, startInterview, tick } from './helpers';

/**
 * Q04: axe-core (WCAG 2.2 A and AA, no rule switched off) on the taxpayer's screens, in the phone
 * project (375 wide) and the desktop project (1280 wide). The firm and portal screens are in
 * firm/accessibility-firm.spec.ts, the document check screen in documents-desktop.spec.ts.
 */
test('signed out: welcome, sign-up and the sign-in page', async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    viewport: testInfo.project.use.viewport ?? null,
    locale: 'bg-BG',
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByTestId('welcome-title')).toBeVisible();
  await expectAccessible(page, 'welcome');

  await page.goto('/sign-up');
  await expect(page.getByRole('heading', { name: 'Създай профил' })).toBeVisible();
  await expectAccessible(page, 'sign-up');

  await page.goto(LOGIN_START_URL);
  await expect(page.locator('input[name="username"]')).toBeVisible();
  await expectAccessible(page, 'sign-in (identity-service page)');
  await context.close();
});

test('signed in: home, both kinds of question, documents, review and account', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(page.getByTestId('home-title')).toBeVisible();
  await expectAccessible(page, 'home');

  await startInterview(page);
  await expect(page.getByTestId('option-employed')).toBeVisible();
  await expectAccessible(page, 'question, several answers (multi-choice)');

  await tick(page, 'На трудов договор');
  await expectAccessible(page, 'question, several answers, one ticked');
  await proceed(page);
  await expect(page.getByTestId('option-yes')).toBeVisible();
  await expect(heading(page)).toBeVisible();
  await expectAccessible(page, 'question, one answer (single choice)');

  await page.goto('/documents');
  await expect(page.getByTestId('documents-title')).toBeVisible();
  await expect(page.getByTestId('tile-sb_45_1:0')).toBeVisible();
  await expectAccessible(page, 'documents');

  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'Преглед' })).toBeVisible();
  await expectAccessible(page, 'review');

  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Профил и поверителност' })).toBeVisible();
  await expectAccessible(page, 'account');
});

test.describe('block page', () => {
  test.use({ flags: { 'questionnaire.desktop_block_page': true } });

  test('the desktop block page of questions', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the block page is for wide screens');
    await startInterview(page);
    await expect(page.getByTestId('block-page')).toBeVisible();
    await expectAccessible(page, 'block page');
  });
});
