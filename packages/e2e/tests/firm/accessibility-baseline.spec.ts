import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { expectAccessible } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Account, uiSignIn } from './identity';
import { type Firm, type Practice, makeFirm, makePractice } from './world';
import { v2World, signInAs } from './v2-world';

/**
 * AF47, the accessibility baseline of the firm and the portal: axe-core (WCAG 2.2 A and AA, no rule switched off, through
 * `expectAccessible`) on every main screen of a firm member and of a client's contact, at phone (`mobile`, 375 wide) and
 * desktop (`desktop`, 1280 wide) size, plus the structure the baseline promises: the page language, one h1, a skip link
 * that is the first Tab stop and lands on the main content, and the palette that closes on Esc and gives focus back.
 *
 * Tagged `@a11y`, so it runs alone: `pnpm --filter @taxfiller/e2e exec playwright test --grep @a11y`. The firm and its
 * client group are made through the services' APIs (world.ts), synthetic data only. Not run in the session that wrote it
 * (no stack was started); `tsc` and eslint check it.
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };
const A11Y = { tag: '@a11y' };

/** Firm screens a partner reaches from the sidebar (desktop) or the More list (phone), by address. */
const FIRM_SCREENS: [string, string][] = [
  ['/firm', 'Today'],
  ['/firm/inbox', 'Inbox'],
  ['/firm/clients', 'Clients'],
  ['/firm/calendar', 'Calendar'],
  ['/firm/more', 'More'],
  ['/firm/pipelines', 'Pipelines'],
  ['/firm/documents', 'Documents'],
  ['/firm/billing', 'Billing'],
  ['/firm/time', 'Time'],
  ['/firm/reports', 'Reports'],
  ['/firm/team', 'Team'],
];

/** The tabs of the portal. */
const PORTAL_SCREENS: [string, string][] = [
  ['/portal', 'Home'],
  ['/portal/documents', 'Documents'],
  ['/portal/messages', 'Messages'],
  ['/portal/invoices', 'Invoices'],
  ['/portal/proposals', 'Proposals'],
  ['/portal/account', 'Account'],
];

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

const signIn = (page: Page, account: Account) =>
  uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);

/** What every page of the baseline has: a language, exactly one visible h1, a main landmark, and no axe violation. */
async function expectBaseline(page: Page, screen: string): Promise<void> {
  await expect(page.locator('h1:visible')).toHaveCount(1, LOADED);
  await expect(page.locator('html')).toHaveAttribute('lang', /^(bg|en)$/);
  await expect(page.locator('[role="main"]')).toHaveCount(1);
  await expectAccessible(page, screen);
}

/** Tab once from the top of the page: the skip link has focus, and Enter moves focus into the main content. */
async function expectSkipLink(page: Page): Promise<void> {
  // a click at the corner would focus the link or button that sits there; a fresh load starts the Tab order at the top
  await page.reload();
  const skip = page.getByTestId('skip-to-main');
  await expect(skip).toBeAttached(LOADED);
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
}

test.describe('firm member', () => {
  test(
    'axe, one h1, language and main landmark on every main firm screen',
    A11Y,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { firm } = await worldOf(testInfo.project.name);
      await signIn(page, firm.members.partner.account);
      for (const [path, name] of FIRM_SCREENS) {
        await page.goto(`${APP_URL}${path}`);
        // the Today screen shows both its title and its list, so the title alone is the "loaded" signal
        await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
        await expectBaseline(page, `firm ${name}`);
      }
    },
  );

  test(
    'the skip link is the first Tab stop and lands on the main content',
    A11Y,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { firm } = await worldOf(testInfo.project.name);
      await signIn(page, firm.members.partner.account);
      await page.goto(`${APP_URL}/firm/clients`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      await expectSkipLink(page);
    },
  );

  test(
    'the palette traps Tab, closes on Esc and gives focus back to its button',
    A11Y,
    async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'desktop',
        'Ctrl K is a keyboard shortcut of the wide web frame',
      );
      test.setTimeout(SLOW);
      const { firm } = await worldOf(testInfo.project.name);
      await signIn(page, firm.members.partner.account);
      await page.goto(`${APP_URL}/firm/clients`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      await page.getByTestId('search-open').focus();
      await page.keyboard.press('Control+k');
      const dialog = page.getByTestId('search-overlay');
      await expect(dialog).toBeVisible();
      await expectAccessible(page, 'firm palette (modal dialog)');
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press('Tab');
        expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId('search-open')).toBeFocused();
    },
  );

  test(
    'a record sheet closes on Esc and gives focus back to the card (desktop frame)',
    A11Y,
    async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'desktop',
        'the side sheet is part of the wide web frame',
      );
      test.setTimeout(SLOW);
      // the sheet opens from a pipeline card (not from a client row) and needs the pinned flag firm.workspace_frame
      const { firm, jobs } = await v2World(testInfo.project.name);
      await signInAs(page, firm.members.partner.account);
      await page.goto(`${APP_URL}/firm/pipelines`);
      const opener = page.getByTestId(`open-${(jobs[0] as { id: string }).id}`);
      await expect(opener).toBeVisible(LOADED);
      await opener.focus();
      await page.keyboard.press('Enter');
      const sheet = page.getByTestId('record-sheet');
      await expect(sheet).toBeVisible(LOADED);
      await expectAccessible(page, 'firm record sheet');
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
    },
  );
});

test.describe('portal contact', () => {
  test(
    'axe, one h1, language and main landmark on every portal tab',
    A11Y,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { practice } = await worldOf(testInfo.project.name);
      await signIn(page, practice.contact.account);
      await page.goto(APP_URL);
      await expect(page).toHaveURL(/\/portal$/, LOADED);
      for (const [path, name] of PORTAL_SCREENS) {
        await page.goto(`${APP_URL}${path}`);
        await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
        await expectBaseline(page, `portal ${name}`);
      }
    },
  );

  test(
    'the skip link is the first Tab stop and lands on the main content',
    A11Y,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { practice } = await worldOf(testInfo.project.name);
      await signIn(page, practice.contact.account);
      await page.goto(`${APP_URL}/portal`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      await expectSkipLink(page);
    },
  );
});
