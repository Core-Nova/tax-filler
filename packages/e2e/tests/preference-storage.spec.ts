import type { Page } from '@playwright/test';

import { PINNED_FLAGS, expect, test } from './fixtures';

/**
 * V18 (legal review CK4, WP194 §3.6): the two preferences the web app keeps in local storage are written only when the
 * person acts, and the control says that the choice is remembered on this device.
 *
 * NOT RUN YET: written in a session that could not start the stack. It type-checks and lints; run it later with
 * `pnpm --filter @taxfiller/e2e exec playwright test tests/preference-storage.spec.ts`. The portal entity chooser
 * (`tf.portal.entity`) needs a contact with several entities behind the flag `portal.entity_switcher`; it is covered
 * by the client test `apps/client/test/preferenceStorageNote.test.tsx`, not here.
 *
 * Signed in as the taxpayer of the default `page` fixture. The axe watch of base.ts is off: it is not what is tested.
 */
test.use({ flags: { ...PINNED_FLAGS }, a11yAuto: false });

const THEME_KEY = 'tf.theme.mode';
const REMEMBERED_NOTE_BG = 'Изборът се помни на това устройство.';

/** Waits until the page and its requests are quiet, which is when a write on load would have happened. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

/** The keys of local storage of the app origin, sorted. */
async function localKeys(page: Page): Promise<string[]> {
  const keys = await page.evaluate(() => Object.keys(window.localStorage));
  return keys.sort((x, y) => x.localeCompare(y));
}

test('nothing is written on load; the theme switch writes only its key and says it is remembered', async ({
  page,
}) => {
  await page.goto('/');
  await settle(page);
  expect(await localKeys(page), 'local storage after loading and signing in').toEqual([]);

  await page.goto('/account');
  await settle(page);
  const section = page.getByTestId('theme-section');
  await expect(section).toBeVisible();
  const note = page.getByTestId('theme-remembered');
  await expect(note).toHaveText(REMEMBERED_NOTE_BG);
  await expect(section.getByRole('radiogroup')).toHaveAttribute(
    'aria-describedby',
    'theme-remembered',
  );
  expect(await localKeys(page), 'local storage after opening the settings').toEqual([]);

  await page.getByTestId('theme-dark').click();
  await expect.poll(() => localKeys(page)).toEqual([THEME_KEY]);
  expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_KEY)).toBe('dark');
  expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
});
