import { expect, test } from './fixtures';

/**
 * V15 (ЗЕТ чл. 8-10): before the sign-up button the person can open the terms and the privacy notice, and the text page
 * lets them print or save it. Signed out, Bulgarian, no account is created.
 */
test.describe('sign-up: the texts before the button', () => {
  test('the two links come before the button and open the texts, with print and save on the page', async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: testInfo.project.use.viewport ?? null,
      locale: 'bg-BG',
    });
    const page = await context.newPage();
    await page.goto('/sign-up');
    await expect(page.getByRole('heading', { name: 'Създай профил' })).toBeVisible();

    const terms = page.getByTestId('sign-up-terms-link');
    const privacy = page.getByTestId('sign-up-privacy-link');
    const button = page.getByTestId('submit-sign-up');
    await expect(terms).toBeVisible();
    await expect(privacy).toBeVisible();
    const [termsBox, privacyBox, buttonBox] = await Promise.all([
      terms.boundingBox(),
      privacy.boundingBox(),
      button.boundingBox(),
    ]);
    expect(termsBox && buttonBox && termsBox.y < buttonBox.y).toBe(true);
    expect(privacyBox && buttonBox && privacyBox.y < buttonBox.y).toBe(true);

    await terms.click();
    await expect(page).toHaveURL(/\/legal\/terms$/);
    await expect(page.getByTestId('legal-title')).toBeVisible();
    await expect(page.getByTestId('legal-version')).toBeVisible();
    await expect(page.getByTestId('legal-print')).toBeVisible();
    await expect(page.getByTestId('legal-save')).toBeVisible();

    await page.goto('/sign-up');
    await page.getByTestId('sign-up-privacy-link').click();
    await expect(page).toHaveURL(/\/legal\/privacy$/);
    await expect(page.getByTestId('legal-print')).toBeVisible();
    await context.close();
  });

  test('saving the terms downloads the text as a Markdown file', async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      viewport: testInfo.project.use.viewport ?? null,
      locale: 'bg-BG',
    });
    const page = await context.newPage();
    await page.goto('/legal/terms');
    await expect(page.getByTestId('legal-save')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByTestId('legal-save').click();
    expect((await download).suggestedFilename()).toMatch(/^terms-.+\.bg\.md$/);
    await context.close();
  });
});
