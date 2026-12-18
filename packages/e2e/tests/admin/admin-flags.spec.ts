import type { Browser, BrowserContext, Page } from '@playwright/test';

import { BFF, expect, test } from '../fixtures';
import { ADMIN_URL } from '../env';
import { callAdmin, openSection, staffSession } from './staff';

/**
 * X20, journey 1 and Z06: an ADMIN signs in on the admin origin (password and second factor), switches a client flag in
 * the Flags screen and a taxpayer in a second browser context sees the effect. Desktop project only (`@admin`, see
 * playwright.config.ts). Needs the dev stack, the admin app on :8088 (`pnpm --filter @taxfiller/admin dev`) and the
 * dev staff accounts: README section "Admin panel journeys".
 *
 * Flag: `documents.qr_handoff` (client flag, default off): on, the documents page of a taxpayer on a wide screen offers
 * "Continue on your phone". The rule is read before and written back after, also when the test fails or times out.
 */
const KEY = 'documents.qr_handoff';
const PHONE_BUTTON = /Продължи на телефона|Continue on your phone/;

interface Rule {
  everyone: boolean;
  percentage: number | null;
  allowList: string[];
  roles: string[];
  variant: string | null;
}
interface FlagList {
  flags: { flag: { key: string; rule: Rule | null } }[];
}

test.describe('admin flag switch', { tag: '@admin' }, () => {
  test.describe.configure({ mode: 'serial' });

  let admin: { context: BrowserContext; page: Page } | undefined;
  let original: Rule | undefined;

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(180_000); // the second factor may wait for the next 30-second step
    admin = await staffSession(browser, 'ADMIN');
  });

  test.afterAll(async () => {
    if (admin && original) await restore(admin.page, original);
    await admin?.context.close();
  });

  test('ADMIN switches a client flag and the taxpayer app shows the change', async ({
    page: taxpayer,
  }) => {
    test.setTimeout(240_000);
    const adminPage = admin!.page;
    await openSection(adminPage, 'Feature flags');
    await expect(adminPage.getByRole('heading', { level: 1, name: 'Feature flags' })).toBeVisible();
    original = await currentRule(adminPage);

    // before: the flag is off for the taxpayer and the documents page has no hand-off
    expect(await clientValue(taxpayer)).toBe(false);
    await taxpayer.goto('/documents');
    await expect(taxpayer.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(taxpayer.getByText(PHONE_BUTTON)).toHaveCount(0);

    try {
      await switchOnForEveryone(adminPage);
      // the BFF takes the new snapshot from admin-service every FLAGS_REFRESH_SECONDS (30 s)
      await expect
        .poll(() => clientValue(taxpayer), { timeout: 90_000, intervals: [3000] })
        .toBe(true);
      await taxpayer.goto('/documents');
      await expect(taxpayer.getByText(PHONE_BUTTON).first()).toBeVisible();
    } finally {
      await restore(adminPage, original);
    }

    await expect
      .poll(() => clientValue(taxpayer), { timeout: 90_000, intervals: [3000] })
      .toBe(false);
  });
});

async function currentRule(page: Page): Promise<Rule> {
  const list = await callAdmin(page, 'GET', '/api/admin/flags');
  expect(list.status).toBe(200);
  const item = (list.body as FlagList).flags.find((f) => f.flag.key === KEY);
  expect(item, `${KEY} is in the registry`).toBeDefined();
  return (
    item!.flag.rule ?? {
      everyone: false,
      percentage: null,
      allowList: [],
      roles: [],
      variant: null,
    }
  );
}

/** The value the taxpayer's client gets from the BFF (`GET /api/v1/flags`, the signed-in subject). */
async function clientValue(taxpayer: Page): Promise<boolean> {
  const res = await taxpayer.request.get(`${BFF}/api/v1/flags`);
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { flags: Record<string, unknown> };
  return body.flags[KEY] === true;
}

/** The Flags screen like a person: open the flag, tick "Switch on for everyone", Save, confirm the old to new diff. */
async function switchOnForEveryone(page: Page): Promise<void> {
  await page.getByRole('button', { name: KEY, exact: true }).click();
  const drawer = page.getByRole('dialog', { name: `Flag ${KEY}` });
  await drawer.getByRole('checkbox', { name: 'Switch on for everyone' }).check();
  await drawer.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('off → on').first()).toBeVisible();
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect(page.getByRole('row').filter({ hasText: KEY })).toContainText('Everyone');
}

/** Writes the rule that was there before (idempotent; used in `finally` and after all). */
async function restore(page: Page, rule: Rule): Promise<void> {
  const answer = await callAdmin(page, 'PUT', `/api/admin/flags/${KEY}`, rule);
  expect(answer.status, `restoring ${KEY} on ${ADMIN_URL}`).toBeLessThan(300);
}
