import { LOGIN_START_URL } from '../env';
import { expect, test } from '../fixtures';
import { startInterview, tick, proceed } from '../helpers';
import { answerCivilFreelancer, fillDetails, household } from '../journey';
import { fixClock, snap, volatileText } from './support';

/**
 * Q05: visual baselines of the taxpayer's key screens, phone (375) and desktop (1280): sign-in, Home, one questionnaire
 * step, documents, review and account. Synthetic account made through the API; the clock is fixed; the account's
 * address, session times and the like are masked. Run with `pnpm --filter @taxfiller/e2e visual`.
 */
test.describe('taxpayer', { tag: '@visual' }, () => {
  test('sign-in page', async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      viewport: testInfo.project.use.viewport ?? null,
      locale: 'bg-BG',
    });
    const page = await context.newPage();
    await fixClock(page);
    await page.goto(LOGIN_START_URL);
    await expect(page.locator('input[name="username"]')).toBeVisible();
    await snap(page, 'sign-in');
    await context.close();
  });

  test('Home, a questionnaire step and documents', async ({ page }) => {
    test.setTimeout(90_000);
    await fixClock(page);
    await page.goto('/');
    await expect(page.getByTestId('home-title')).toBeVisible();
    await snap(page, 'home', [volatileText(page)]);

    await startInterview(page);
    await expect(page.getByTestId('option-employed')).toBeVisible();
    await tick(page, 'На трудов договор');
    await snap(page, 'questionnaire-step');
    await proceed(page);

    await page.goto('/documents');
    await expect(page.getByTestId('documents-title')).toBeVisible();
    await expect(page.getByTestId('tile-sb_45_1:0')).toBeVisible();
    await snap(page, 'documents', [volatileText(page)]);
  });

  test('review of a freelancer and the account', async ({ page }) => {
    test.setTimeout(120_000);
    await fixClock(page);
    await startInterview(page);
    await answerCivilFreelancer(page, '20000');
    await fillDetails(page, household(21), 'reload', false);

    await page.goto('/review');
    await expect(page.getByTestId('review-result')).toBeVisible();
    await snap(page, 'review', [volatileText(page)]);

    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Профил и поверителност' })).toBeVisible();
    await expect(page.getByText('✓ Това устройство', { exact: true })).toBeVisible();
    await snap(page, 'account', [volatileText(page)]);
  });
});
