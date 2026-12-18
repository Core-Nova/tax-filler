import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { expectAccessible } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Account, uiSignIn } from './identity';
import { type Firm, type Practice, makeFirm, makePractice } from './world';

/**
 * Q04 for the firm: axe-core (WCAG 2.2 A and AA, no rule switched off) on Today, Inbox and Clients
 * of a firm member and on the portal home of a client's contact, at phone and desktop size. The
 * firm and its client group are made through the services' APIs (world.ts), synthetic data only.
 */
const SLOW = 600_000;
const LOADED = { timeout: 30_000 };

interface World {
  firm: Firm;
  practice: Practice;
}
const worlds = new Map<string, Promise<World>>();

/** One firm per project, made once (the phone and the desktop run use their own). */
function worldOf(project: string): Promise<World> {
  let made = worlds.get(project);
  if (!made) {
    made = makeFirm().then(async (firm) => ({ firm, practice: await makePractice(firm) }));
    worlds.set(project, made);
  }
  return made;
}

const signInMember = (page: Page, account: Account) =>
  uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);

test('Today, Inbox and Clients of a partner', async ({ page }, testInfo) => {
  test.setTimeout(SLOW);
  const { firm } = await worldOf(testInfo.project.name);
  await signInMember(page, firm.members.partner.account);

  await page.goto(`${APP_URL}/firm`);
  await expect(page.getByTestId('today-list')).toBeVisible(LOADED);
  await expectAccessible(page, 'firm Today');

  await page.goto(`${APP_URL}/firm/inbox`);
  await expect(page.getByTestId('inbox-items')).toBeVisible(LOADED);
  await expectAccessible(page, 'firm Inbox');

  await page.goto(`${APP_URL}/firm/clients`);
  await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
  await expect(page.locator('[data-testid^="row-"]').first()).toBeVisible(LOADED);
  await expectAccessible(page, 'firm Clients');
});

test('the portal home of a contact of the client', async ({ page }, testInfo) => {
  test.setTimeout(SLOW);
  const { practice } = await worldOf(testInfo.project.name);
  await signInMember(page, practice.contact.account);
  await page.goto(APP_URL);
  await expect(page).toHaveURL(/\/portal$/, LOADED);
  await expect(page.getByTestId('home-list')).toBeVisible(LOADED);
  await expectAccessible(page, 'portal home');
});
