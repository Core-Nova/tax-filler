import { LOGIN_START_URL } from './env';
import { expectNoSideScroll } from './desktop';
import { expect, test } from './fixtures';
import { startInterview } from './helpers';

/**
 * Z04: the key screens at 1920 and 1024 pixels wide never scroll sideways. Desktop project only
 * (it sets its own sizes; the phone widths are covered by the other specs and month-end.spec.ts).
 */
const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1024, height: 768 },
];

test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sizes are set by the test itself');
});

for (const { width, height } of SIZES) {
  test(`signed out at ${width} px: welcome and sign-in fit the window`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, locale: 'bg-BG' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByTestId('welcome-title')).toBeVisible();
    await expectNoSideScroll(page, `welcome at ${width}`);

    await page.goto(LOGIN_START_URL);
    await expect(page.locator('input[name="username"]')).toBeVisible();
    await expectNoSideScroll(page, `sign-in at ${width}`);
    await context.close();
  });

  test(`signed in at ${width} px: home, a question, documents, review and account fit the window`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByTestId('home-title')).toBeVisible();
    await expectNoSideScroll(page, `home at ${width}`);

    await startInterview(page);
    await expect(page.getByTestId('option-employed')).toBeVisible();
    await expectNoSideScroll(page, `question at ${width}`);

    await page.goto('/documents');
    await expect(page.getByTestId('documents-title')).toBeVisible();
    await expect(page.getByTestId('tile-nra_income_statement:0')).toBeVisible();
    await expectNoSideScroll(page, `documents at ${width}`);

    await page.goto('/review');
    await expect(page.getByTestId('review-title')).toBeVisible();
    await expectNoSideScroll(page, `review at ${width}`);

    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Профил и поверителност' })).toBeVisible();
    await expectNoSideScroll(page, `account at ${width}`);
  });
}

// with the desktop block page on (QX05) a whole block of questions is one page: the widest question screen; it needs
// 1024 pixels beside the app's sidebar (232), so the narrow size here is 1280
const BLOCK_SIZES = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 800 },
];

test.describe('block page', () => {
  test.use({ flags: { 'questionnaire.desktop_block_page': true } });

  for (const { width, height } of BLOCK_SIZES) {
    test(`the block page at ${width} px fits the window`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await startInterview(page);
      await expect(page.getByTestId('block-page')).toBeVisible();
      await expectNoSideScroll(page, `block page at ${width}`);
    });
  }
});
