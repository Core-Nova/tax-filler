import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { uiSignIn } from './identity';
import { makeFirm } from './world';

/**
 * V48 in a real browser, at desktop and phone size: a partner asks for the deletion of the firm and cancels it. The firm
 * is made for this run and the request is never confirmed, so nothing is ever deleted. Needs `firm.data_erasure` in
 * identity-service (dev-stack `--e2e`).
 */
const LOADED = { timeout: 30_000 };

test('a partner asks for the deletion of the firm and cancels it', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const firm = await makeFirm();
  await uiSignIn(page, firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await page.goto(`${APP_URL}/firm/settings/profile`);
  await page.getByTestId('settings-erasure-open').click(LOADED);
  await expect(page).toHaveURL(/\/firm\/erasure$/);

  const ask = page.getByTestId('erasure-ask-go');
  await expect(ask).toBeDisabled(LOADED);
  for (const value of ['received', 'declined']) {
    await expect(page.getByTestId(`erasure-handover-${value}`)).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  }
  await page.getByTestId('erasure-handover-declined').click();
  await page.getByTestId('erasure-name').fill(firm.firmName);
  await page.getByTestId('erasure-name').press('Enter');
  await expect(page.getByTestId('erasure-status-line')).toHaveCount(0);
  await checkA11y(page, `firm-erasure-ask-${testInfo.project.name}`);

  await ask.click();
  await expect(page.getByTestId('erasure-status-line')).toContainText('второ потвърждение', LOADED);
  await checkA11y(page, `firm-erasure-requested-${testInfo.project.name}`);

  await page.getByTestId('erasure-cancel').click();
  await expect(page.getByTestId('erasure-status-line')).toContainText('отменена', LOADED);
  await expect(page.getByTestId('erasure-cancel')).toHaveCount(0);
});
