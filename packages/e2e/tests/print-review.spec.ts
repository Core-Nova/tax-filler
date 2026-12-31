import { expect, test } from './fixtures';
import { startInterview } from './helpers';
import { answerCivilFreelancer, fillDetails, household } from './journey';

/**
 * R06: the review as a page and as paper. The print styles live in the page's head (apps/client/public/index.html), which
 * unit tests cannot prove the build really serves: without them the paper header shows on screen and buttons are printed.
 */
test('the review hides the paper header on screen and the controls on paper', async ({ page }) => {
  test.setTimeout(120_000);
  await startInterview(page);
  await answerCivilFreelancer(page, '20000');
  await fillDetails(page, household(21), 'reload', false);
  await page.goto('/review');
  await expect(page.getByTestId('review-result')).toBeVisible();

  const header = page.getByTestId('review-print-header');
  const printButton = page.getByTestId('review-print');
  await expect(page.locator('html')).toHaveAttribute('lang', 'bg');
  await expect(header).toBeHidden();
  await expect(printButton).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  await expect(header).toBeVisible();
  await expect(page.getByTestId('review-print-draft')).toBeVisible();
  await expect(page.getByTestId('review-result')).toBeVisible();
  await expect(printButton).toBeHidden();
  await expect(page.getByRole('button')).toHaveCount(0);
  if (process.env.SHOTS_DIR) {
    await page.pdf({ path: `${process.env.SHOTS_DIR}/review-${test.info().project.name}.pdf` });
  }
});
