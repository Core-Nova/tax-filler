import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { acceptancesOf, uiSignIn } from './identity';
import { makeFirm } from './world';

/**
 * V46 in a real browser, at desktop and phone size: the two accountant documents are readable signed out (the address
 * the change e-mail links), and a firm sees in its settings which version was accepted, by whom. A firm without an
 * acceptance cannot be made through the APIs (creation asks for it), so the notice and the boxes are covered by the
 * client's component tests.
 */
const LOADED = { timeout: 30_000 };
const DOCUMENTS = ['accountant-terms', 'data-processing-addendum'] as const;

test('the accountant documents open signed out and the firm sees what it accepted', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const shown = await acceptancesOf(...DOCUMENTS);
  for (const { document, version } of shown) {
    await page.goto(`${APP_URL}/legal/${document}`);
    await expect(page.getByTestId('legal-version')).toContainText(version, LOADED);
    await checkA11y(page, `legal-${document}-${testInfo.project.name}`);
  }

  const firm = await makeFirm();
  await uiSignIn(page, firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await page.goto(`${APP_URL}/firm/settings/profile`);
  for (const { document, version } of shown) {
    const state = page.getByTestId(`firm-terms-state-${document}`);
    await expect(state).toContainText(`Приета версия ${version}`, LOADED);
  }
  await expect(page.getByTestId('firm-terms-notice')).toHaveCount(0);
  await expect(page.getByTestId('terms-boxes')).toHaveCount(0);
  await checkA11y(page, `firm-terms-${testInfo.project.name}`);
  await page.getByTestId('firm-terms-link-data-processing-addendum').click();
  await expect(page).toHaveURL(/\/legal\/data-processing-addendum$/);
});
