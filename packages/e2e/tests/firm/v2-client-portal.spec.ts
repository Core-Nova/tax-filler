import { expect, test } from '../base';

import { expectAccessible } from '../a11y';
import { APP_URL } from '../env';
import { LOADED, SLOW, signInAs, v2World } from './v2-world';
import { COMPANIES } from './world';

/**
 * AF53: the client page's rail with the company switcher (AF50) and the portal Home with "Do this first" (AF51), at phone
 * (`mobile`, 375 wide: the rail is a summary card above the tabs, the Home one column) and desktop (`desktop`, 1280 wide: the
 * rail beside the page, the Home in two columns), with axe on each state (AF47). The firm and its client group are the ones
 * of v2-world.ts. Tagged `@v2`. Written without a running stack; `tsc` and eslint check it.
 */
const V2 = { tag: '@v2' };

test.describe('client rail', () => {
  test(
    'shows the client at a glance, the next work and the way to switch company',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { firm, practice } = await v2World(testInfo.project.name);
      await signInAs(page, firm.members.partner.account);
      await page.goto(`${APP_URL}/firm/clients/${practice.client.id}`);
      await expect(page.getByTestId('client-page')).toBeVisible(LOADED);

      const wide = testInfo.project.name === 'desktop';
      // beside the page on a wide screen, a card above the tabs on a phone
      await expect(page.getByTestId(wide ? 'rail-side' : 'rail-card')).toBeVisible(LOADED);
      await expect(page.getByTestId(wide ? 'rail-card' : 'rail-side')).toHaveCount(0);
      await expect(page.getByTestId('rail-glance')).toBeVisible();
      await expect(page.getByTestId('rail-next')).toBeVisible();
      // the jobs of the signed proposal are the next work, each opens its record
      await expect(page.locator('[data-testid^="rail-open-"]').first()).toBeVisible(LOADED);

      // the quick actions: always beside the page, behind a button on a phone
      if (!wide) {
        await expect(page.getByTestId('rail-actions')).toHaveCount(0);
        await page.getByTestId('rail-actions-toggle').click();
      }
      await expect(page.getByTestId('rail-actions')).toBeVisible();
      await expectAccessible(page, `client page with rail (${testInfo.project.name})`);
    },
  );

  test(
    'the company switcher names the five companies and the page follows the chosen one',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { firm, practice } = await v2World(testInfo.project.name);
      await signInAs(page, firm.members.partner.account);
      await page.goto(`${APP_URL}/firm/clients/${practice.client.id}`);
      const switcher = page.getByTestId('rail-companies');
      await expect(switcher).toBeVisible(LOADED);
      // "all" is the start; one chip per company of the group
      await expect(page.getByTestId('rail-company-none')).toHaveAttribute('aria-selected', 'true');
      for (const company of practice.companies) {
        await expect(page.getByTestId(`rail-company-${company.id}`)).toBeVisible();
      }
      const chosen = practice.companies[1];
      await page.getByTestId(`rail-company-${chosen.id}`).click();
      await expect(page.getByTestId(`rail-company-${chosen.id}`)).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.getByTestId('rail-company-none')).toHaveAttribute('aria-selected', 'false');
      // a chip is named with the company and what it is
      await expect(page.getByTestId(`rail-company-${chosen.id}`)).toHaveAccessibleName(
        new RegExp(String(COMPANIES[1])),
      );
      // back to all
      await page.getByTestId('rail-company-none').click();
      await expect(page.getByTestId('rail-company-none')).toHaveAttribute('aria-selected', 'true');
      await expectAccessible(page, `client company switcher (${testInfo.project.name})`);
    },
  );

  test('a quick action opens the screen for this client', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    const { firm, practice } = await v2World(testInfo.project.name);
    await signInAs(page, firm.members.partner.account);
    await page.goto(`${APP_URL}/firm/clients/${practice.client.id}`);
    await expect(page.getByTestId('rail-glance')).toBeVisible(LOADED);
    if (testInfo.project.name !== 'desktop') await page.getByTestId('rail-actions-toggle').click();
    await page.getByTestId('rail-action-upload').click();
    await expect(page).toHaveURL(/\/firm\/documents/);
    await expect(page).toHaveURL(new RegExp(practice.client.id));
  });
});

test.describe('portal Home', () => {
  test('leads with one task to do first and one primary button', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    const { practice } = await v2World(testInfo.project.name);
    await signInAs(page, practice.contact.account, false);
    await page.goto(`${APP_URL}/portal`);
    await expect(page).toHaveURL(/\/portal$/, LOADED);

    const first = page.getByTestId('home-first');
    await expect(first).toBeVisible(LOADED);
    await expect(first.getByRole('heading', { level: 2 })).toHaveText(
      /^(Свърши първо това|Do this first)$/,
    );
    // exactly one task and one action in that section; the rest waits below or beside it
    await expect(
      first.locator('[data-testid^="todo-"]:not([data-testid^="todo-action-"])'),
    ).toHaveCount(1);
    await expect(first.locator('[data-testid^="todo-action-"]')).toHaveCount(1);
    const wide = testInfo.project.name === 'desktop';
    await expect(page.getByTestId(wide ? 'home-columns' : 'home-stack')).toBeVisible();
    await expect(page.getByTestId(wide ? 'home-stack' : 'home-columns')).toHaveCount(0);
    await expectAccessible(page, `portal Home with Do this first (${testInfo.project.name})`);
  });

  test('the action of the first task works on its own screen', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    const { practice } = await v2World(testInfo.project.name);
    await signInAs(page, practice.contact.account, false);
    await page.goto(`${APP_URL}/portal`);
    const action = page.getByTestId('home-first').locator('[data-testid^="todo-action-"]');
    await expect(action).toBeVisible(LOADED);
    await action.click();
    // the request asks for documents: the upload screen of the portal
    await expect(page).toHaveURL(/\/portal\/documents/, LOADED);
    // the Home screen stays mounted under the pushed one: look at the visible title
    await expect(page.locator('[data-testid="firm-title"]:visible').last()).toBeVisible(LOADED);
  });
});
