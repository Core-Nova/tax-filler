import type { Browser, BrowserContext, Page } from '@playwright/test';

import { expect, test } from '../base';
import { ADMIN_URL } from '../env';
import { callAdmin, sectionsNav, staffSession } from './staff';

/**
 * X20, journeys 2 and 3 and Z06: what SUPPORT and ANALYST do not get. Desktop project only (`@admin`). The panel only hides
 * sections; the BFF and the services refuse the calls, so each hidden section is also asked for by address and by API.
 */
async function openAs(browser: Browser, role: 'SUPPORT' | 'ANALYST') {
  return staffSession(browser, role);
}

const refused = (status: number) => expect([401, 403]).toContain(status);

test.describe('SUPPORT cannot see the flags', { tag: '@admin' }, () => {
  test.describe.configure({ mode: 'serial' });
  let session: { context: BrowserContext; page: Page } | undefined;

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(180_000);
    session = await openAs(browser, 'SUPPORT');
  });
  test.afterAll(async () => {
    await session?.context.close();
  });

  test('the Flags section is not in the navigation', async () => {
    const page = session!.page;
    await expect(page.getByTestId('role-chip').filter({ hasText: 'SUPPORT' })).toHaveCount(1);
    const nav = sectionsNav(page);
    await expect(nav.getByRole('link', { name: 'Users', exact: true })).toBeVisible();
    for (const label of ['Feature flags', 'Email templates', 'Audit', 'System', 'Rule packs']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    }
  });

  test('its address shows "Not available" and the flags API is refused', async () => {
    const page = session!.page;
    await page.goto(`${ADMIN_URL}/flags`);
    await expect(page.getByRole('heading', { level: 1, name: 'Not available' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Feature flags' })).toHaveCount(0);
    refused((await callAdmin(page, 'GET', '/api/admin/flags')).status);
  });
});

test.describe('ANALYST sees no user', { tag: '@admin' }, () => {
  test.describe.configure({ mode: 'serial' });
  let session: { context: BrowserContext; page: Page } | undefined;

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(180_000);
    session = await openAs(browser, 'ANALYST');
  });
  test.afterAll(async () => {
    await session?.context.close();
  });

  test('Users is hidden, its address is refused and the users API answers no', async () => {
    const page = session!.page;
    await expect(page.getByTestId('role-chip').filter({ hasText: 'ANALYST' })).toHaveCount(1);
    const nav = sectionsNav(page);
    await expect(nav.getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Usage', exact: true })).toBeVisible();

    await page.goto(`${ADMIN_URL}/users`);
    await expect(page.getByRole('heading', { level: 1, name: 'Not available' })).toBeVisible();
    // an exact-address lookup of the staff account's own kind of address, asked for on the API directly
    refused((await callAdmin(page, 'GET', '/api/admin/users?email=nobody%40example.test')).status);
    refused((await callAdmin(page, 'GET', '/api/admin/flags')).status);
  });

  test('Reports shows aggregates only: a metric and a total per row, no addresses', async () => {
    const page = session!.page;
    await page.goto(`${ADMIN_URL}/reports`);
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
    await expect(page.getByText('Nothing here identifies a person.')).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/@/);
    const headers = page.getByRole('columnheader');
    if ((await headers.count()) > 0) await expect(headers).toHaveText(['Metric', 'Total']);

    await page.goto(`${ADMIN_URL}/usage`);
    await expect(page.getByRole('heading', { level: 1, name: 'Usage' })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/@/);
  });
});
