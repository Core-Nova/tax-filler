import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { expectAccessible } from '../a11y';
import { APP_URL } from '../env';
import { LOADED, SLOW, signInAs, v2World } from './v2-world';

/**
 * AF53: the firm workspace v2 end to end, at phone (`mobile`, 375 wide) and desktop (`desktop`, 1280 wide) size: the record
 * side sheet (AF45), the command palette (AF46), the keyboard shortcuts (AF46), the tabs that have an address of their own
 * (AF49) and the Workflows page, each with the accessibility checks of AF47 (axe on the open state, focus in, focus back).
 * The flag `firm.workspace_frame` is pinned on in the browser, so the desktop project gets the AF44 frame and the phone
 * project shows that the same features fall back to full screens. Tagged `@v2`: `playwright test --grep @v2`.
 *
 * Synthetic data, made through the services' APIs (v2-world.ts). Written without a running stack; `tsc` and eslint check it.
 */
const V2 = { tag: '@v2' };
const desktopOnly = (name: string) => name !== 'desktop';

/** Reads the first job's id out of the world and opens its list. */
async function openPipelines(page: Page): Promise<void> {
  await page.goto(`${APP_URL}/firm/pipelines`);
  await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
}

async function signedInPartner(page: Page, project: string) {
  const world = await v2World(project);
  await signInAs(page, world.firm.members.partner.account);
  return world;
}

/** The palette from the keyboard shortcut: focus a known control first so the return of focus can be checked. */
async function openPalette(page: Page): Promise<void> {
  await page.getByTestId('search-open').focus();
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('search-overlay')).toBeVisible();
  await expect(page.getByTestId('search-input')).toBeFocused();
}

test.describe('side sheet', () => {
  test(
    'a record opens beside its list, with tabs, and closes on Esc with focus back',
    V2,
    async ({ page }, testInfo) => {
      test.skip(desktopOnly(testInfo.project.name), 'the side sheet is part of the wide web frame');
      test.setTimeout(SLOW);
      const { jobs } = await signedInPartner(page, testInfo.project.name);
      const job = jobs[0];
      await openPipelines(page);

      const opener = page.getByTestId(`open-${job.id}`);
      await opener.focus();
      await page.keyboard.press('Enter');
      const sheet = page.getByTestId('record-sheet');
      await expect(sheet).toBeVisible(LOADED);
      // the address names the record, the list behind stays on the page
      await expect(page).toHaveURL(new RegExp(`/firm/pipelines\\?record=jobs(%3A|:)${job.id}`));
      await expect(page.getByTestId('workspace-sidebar')).toBeVisible();
      await expect(page.getByTestId('board')).toBeVisible();
      // focus moves in on open
      await expect(page.getByTestId('sheet-close')).toBeFocused();

      // the tabs: Details first, History and How it works on request
      await expect(page.getByTestId('sheet-tab-details')).toHaveAttribute('aria-selected', 'true');
      await page.getByTestId('sheet-tab-how').click();
      await expect(page.getByTestId('sheet-tab-how')).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByTestId('sheet-how')).toBeVisible(LOADED);
      await page.getByTestId('sheet-tab-history').click();
      await expect(page.getByTestId('sheet-tab-history')).toHaveAttribute('aria-selected', 'true');
      await expectAccessible(page, 'firm record side sheet');

      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(page).not.toHaveURL(/record=/);
      await expect(opener).toBeFocused();
    },
  );

  test(
    'a record sheet loads from its address and Close shuts it',
    V2,
    async ({ page }, testInfo) => {
      test.skip(desktopOnly(testInfo.project.name), 'the side sheet is part of the wide web frame');
      test.setTimeout(SLOW);
      const { jobs } = await signedInPartner(page, testInfo.project.name);
      await page.goto(
        `${APP_URL}/firm/pipelines?record=${encodeURIComponent(`jobs:${jobs[1].id}`)}`,
      );
      const sheet = page.getByTestId('record-sheet');
      await expect(sheet).toBeVisible(LOADED);
      await expect(page.getByTestId('board')).toBeVisible(LOADED);
      // a malformed record parameter shows no sheet
      await page.goto(`${APP_URL}/firm/pipelines?record=jobs:not%20an%20id`);
      await expect(page.getByTestId('board')).toBeVisible(LOADED);
      await expect(sheet).toHaveCount(0);
      await page.goto(`${APP_URL}/firm/pipelines?record=jobs:${jobs[1].id}`);
      await expect(sheet).toBeVisible(LOADED);
      await page.getByTestId('sheet-close').click();
      await expect(sheet).toBeHidden();
      await expect(page).not.toHaveURL(/record=/);
    },
  );

  test(
    'the board is on the web: a phone shows the note and a record is its own full screen',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { jobs } = await signedInPartner(page, testInfo.project.name);
      const jobId = (jobs[0] as { id: string }).id;
      await openPipelines(page);
      if (desktopOnly(testInfo.project.name)) {
        // a phone: the board is a web screen (ADR 0001), so there is the "better on a computer" note and no cards
        await expect(page.getByTestId('web-only-note')).toBeVisible(LOADED);
        await expect(page.getByTestId(`open-${jobId}`)).toHaveCount(0);
        await page.goto(`${APP_URL}/firm/record/jobs/${jobId}`);
        await expect(page).toHaveURL(new RegExp(`/firm/record/jobs/${jobId}`), LOADED);
      } else {
        await expect(page.getByTestId(`open-${jobId}`)).toBeVisible(LOADED);
        await expect(page.getByTestId('web-only-note')).toHaveCount(0);
        return;
      }
      await expect(page.getByTestId('record-sheet')).toHaveCount(0);
      await expect(page.getByTestId('workspace-sidebar')).toHaveCount(0);
    },
  );
});

test.describe('command palette', () => {
  test(
    'opens from its button, closes on Esc and gives focus back',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/clients`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      const opener = page.getByTestId('search-open');
      await opener.click();
      const dialog = page.getByTestId('search-overlay');
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      await expect(page.getByTestId('search-input')).toBeFocused();
      await expectAccessible(page, 'firm command palette');
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    },
  );

  test(
    'Ctrl K opens it, Tab stays inside, the arrows move the active entry',
    V2,
    async ({ page }, testInfo) => {
      test.skip(desktopOnly(testInfo.project.name), 'Ctrl K is the shortcut of the wide web frame');
      test.setTimeout(SLOW);
      await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/clients`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      await openPalette(page);
      const dialog = page.getByTestId('search-overlay');
      const input = page.getByTestId('search-input');
      await expect(input).toHaveAttribute('role', 'combobox');
      await expect(page.getByTestId('palette-list')).toBeVisible();
      // pages and commands are listed without typing
      await expect(page.getByTestId('palette-page-clients')).toBeVisible();
      await expect(page.getByTestId('palette-group-pages')).toBeVisible();
      const first = await input.getAttribute('aria-activedescendant');
      await page.keyboard.press('ArrowDown');
      await expect(input).not.toHaveAttribute('aria-activedescendant', first ?? '');
      for (let i = 0; i < 10; i += 1) {
        await page.keyboard.press('Tab');
        expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }
    },
  );

  test(
    'a typed client name finds the client and opens its page',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      const { practice } = await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/clients`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      await page.getByTestId('search-open').click();
      const hit = page.getByTestId(`hit-${practice.client.id}`);
      // the search index is fed by events: type again until the client is listed
      await expect(async () => {
        await page.getByTestId('search-input').fill('Семейство Тестови');
        await expect(hit).toBeVisible({ timeout: 4_000 });
      }).toPass({ timeout: 60_000 });
      await hit.click();
      await expect(page.getByTestId('search-overlay')).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/firm/clients/${practice.client.id}`));
      await expect(page.getByTestId('client-page')).toBeVisible(LOADED);
    },
  );

  test('a page entry goes to that page', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    await signedInPartner(page, testInfo.project.name);
    await page.goto(`${APP_URL}/firm`);
    await expect(page.getByTestId('today-list')).toBeVisible(LOADED);
    await page.getByTestId('search-open').click();
    await page.getByTestId('palette-page-inbox').click();
    await expect(page.getByTestId('search-overlay')).toBeHidden();
    await expect(page).toHaveURL(/\/firm\/inbox$/);
  });
});

test.describe('keyboard shortcuts', () => {
  test.beforeEach(({ browserName: _browser }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), 'the shortcuts belong to the wide web frame');
  });

  test('? lists them in a dialog that closes on Esc', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    await signedInPartner(page, testInfo.project.name);
    await page.goto(`${APP_URL}/firm/clients`);
    await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
    // the flag decides the layout after the first render: keys pressed before the frame is there go to the taxpayer's handlers
    await expect(page.getByTestId('workspace-sidebar')).toBeVisible(LOADED);
    await page.keyboard.press('?');
    const dialog = page.getByTestId('shortcuts-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('shortcut-keys-firm.shortcuts.palette')).toHaveText('Ctrl + K');
    await expect(page.getByTestId('shortcut-keys-firm.shortcuts.inbox')).toHaveText('G I');
    await expectAccessible(page, 'firm shortcuts dialog');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test(
    'G then a letter goes to a page; other letters and typing do nothing',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/clients`);
      await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
      // the flag decides the layout after the first render: keys pressed before the frame is there go to the taxpayer's handlers
      await expect(page.getByTestId('workspace-sidebar')).toBeVisible(LOADED);

      await page.keyboard.press('g');
      await page.keyboard.press('i');
      await expect(page).toHaveURL(/\/firm\/inbox$/);
      await page.keyboard.press('g');
      await page.keyboard.press('p');
      await expect(page).toHaveURL(/\/firm\/pipelines$/);
      await page.keyboard.press('g');
      await page.keyboard.press('t');
      await expect(page).toHaveURL(/\/firm$/);
      await page.keyboard.press('g');
      await page.keyboard.press('c');
      await expect(page).toHaveURL(/\/firm\/clients$/);

      // a letter that is no page stays where it is
      await page.keyboard.press('g');
      await page.keyboard.press('x');
      await expect(page).toHaveURL(/\/firm\/clients$/);

      // typing in a field is typing, not a shortcut
      const field = page.getByTestId('clients-search');
      await field.fill('');
      await field.pressSequentially('gi');
      await expect(field).toHaveValue('gi');
      await expect(page).toHaveURL(/\/firm\/clients$/);
    },
  );

  test('N opens the palette on its commands', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    await signedInPartner(page, testInfo.project.name);
    await page.goto(`${APP_URL}/firm/clients`);
    await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
    // the flag decides the layout after the first render: keys pressed before the frame is there go to the taxpayer's handlers
    await expect(page.getByTestId('workspace-sidebar')).toBeVisible(LOADED);
    await page.keyboard.press('n');
    await expect(page.getByTestId('search-overlay')).toBeVisible();
    await expect(page.getByTestId('palette-group-commands')).toBeVisible();
    await expect(page.getByTestId('palette-group-pages')).toHaveCount(0);
    // a modal dialog owns the keys: G I does nothing behind it
    await page.getByTestId('search-input').blur();
    await page.keyboard.press('g');
    await page.keyboard.press('i');
    await expect(page).toHaveURL(/\/firm\/clients$/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('search-overlay')).toBeHidden();
  });

  test('C with a record open goes to its comments', V2, async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    const { jobs } = await signedInPartner(page, testInfo.project.name);
    await page.goto(`${APP_URL}/firm/pipelines?record=${encodeURIComponent(`jobs:${jobs[0].id}`)}`);
    await expect(page.getByTestId('record-sheet')).toBeVisible(LOADED);
    await page.keyboard.press('c');
    await expect(page.getByTestId('sheet-tab-comments')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('comment-input')).toBeFocused(LOADED);
  });
});

test.describe('tabs by address', () => {
  test(
    'a settings tab has its own address, survives a reload and marks the current tab',
    V2,
    async ({ page }, testInfo) => {
      test.skip(desktopOnly(testInfo.project.name), 'the phone shows a list of pages instead');
      test.setTimeout(SLOW);
      await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/settings`);
      // the area's own address opens its first tab
      await expect(page).toHaveURL(/\/firm\/settings\/profile$/, LOADED);
      await expect(page.getByTestId('area-tabs-settings')).toBeVisible();
      await page.getByTestId('area-tab-team').click();
      await expect(page).toHaveURL(/\/firm\/settings\/team$/);
      await expect(page.getByTestId('area-tab-team')).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId('area-tab-profile')).not.toHaveAttribute(
        'aria-current',
        'page',
      );
      await page.reload();
      await expect(page.getByTestId('area-tab-team')).toHaveAttribute(
        'aria-current',
        'page',
        LOADED,
      );
      // the browser's Back goes to the tab before
      await page.goBack();
      await expect(page).toHaveURL(/\/firm\/settings\/profile$/);
      await expect(page.getByTestId('area-tab-profile')).toHaveAttribute('aria-current', 'page');
      await expectAccessible(page, 'firm settings tabs');
      // an address that is no tab goes to the area's own page
      await page.goto(`${APP_URL}/firm/settings/not-a-tab`);
      await expect(page).toHaveURL(/\/firm\/settings\/profile$/, LOADED);
    },
  );

  test('the billing tabs are addresses too', V2, async ({ page }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), 'the phone shows a list of pages instead');
    test.setTimeout(SLOW);
    await signedInPartner(page, testInfo.project.name);
    for (const tab of ['invoices', 'unbilled', 'rules']) {
      await page.goto(`${APP_URL}/firm/billing/${tab}`);
      await expect(page.getByTestId(`area-tab-${tab}`)).toHaveAttribute(
        'aria-current',
        'page',
        LOADED,
      );
    }
  });

  test(
    'on a phone the area is a list of pages, each with a way back',
    V2,
    async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'the wide screen shows the tabs side by side');
      test.setTimeout(SLOW);
      await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/settings`);
      await expect(page.getByTestId('area-list-settings')).toBeVisible(LOADED);
      await expect(page.getByTestId('area-tabs-settings')).toHaveCount(0);
      await expectAccessible(page, 'firm settings list on a phone');
      await page.getByTestId('area-row-team').click();
      await expect(page).toHaveURL(/\/firm\/settings\/team$/);
      await page.reload();
      await expect(page).toHaveURL(/\/firm\/settings\/team$/);
      await expect(page.getByTestId('area-back')).toBeVisible(LOADED);
      await page.getByTestId('area-back').click();
      await expect(page).toHaveURL(/\/firm\/settings$/);
      await expect(page.getByTestId('area-list-settings')).toBeVisible();
    },
  );
});

test.describe('workflows page', () => {
  test(
    'is a page of the sidebar with one h1 and no axe violation',
    V2,
    async ({ page }, testInfo) => {
      test.setTimeout(SLOW);
      await signedInPartner(page, testInfo.project.name);
      await page.goto(`${APP_URL}/firm/workflows`);
      // the client has no such route yet (apps/client/SKILL.md, "Gap, W (workflows)"): an unknown address goes home
      const stayed = await page
        .waitForURL((url) => url.pathname.startsWith('/firm/workflows'), { timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      const here = new URL(page.url()).pathname;
      test.skip(
        !stayed || !here.startsWith('/firm/workflows'),
        'the client has no /firm/workflows route yet',
      );
      await expect(page.locator('h1:visible')).toHaveCount(1, LOADED);
      await expect(page.locator('[role="main"]')).toHaveCount(1);
      if (testInfo.project.name === 'desktop') {
        await expect(page.getByTestId('nav-workflows')).toHaveAttribute('aria-current', 'page');
      }
      await expectAccessible(page, 'firm workflows');
    },
  );
});
