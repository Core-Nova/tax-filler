import type { Browser, BrowserContext, Page } from '@playwright/test';

import { expect, test } from '../base';
import { openSection, sectionsNav, staffSession } from './staff';

/**
 * X20, journey 4 and Z06: the screens X18 added render for an ADMIN, in the desktop project only (`@admin`).
 * Email templates needs `admin.email_templates` on for notification-service (`NOTIFICATION_FLAGS_ENABLED`, README).
 * Synthetic data only: the template previews use sample values, the audit list shows opaque ids and codes.
 */
let admin: { context: BrowserContext; page: Page } | undefined;

test.describe('admin screens', { tag: '@admin' }, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(180_000);
    admin = await staffSession(browser, 'ADMIN');
  });

  test.afterAll(async () => {
    await admin?.context.close();
  });

  test('the navigation offers every section to ADMIN', async () => {
    const nav = sectionsNav(admin!.page);
    for (const label of [
      'Feature flags',
      'Users',
      'Email templates',
      'Audit',
      'System',
      'Reports',
    ]) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await expect(admin!.page.getByTestId('role-chip').filter({ hasText: 'ADMIN' })).toHaveCount(1);
  });

  test('Email templates: the list and a preview with a subject and sample values', async () => {
    await openSection(admin!.page, 'Email templates');
    await expect(
      admin!.page.getByRole('heading', { level: 1, name: 'Email templates' }),
    ).toBeVisible();
    const rows = admin!.page.getByTestId('template-row');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(0);

    await rows.first().getByRole('button', { name: 'Preview' }).click();
    const preview = admin!.page.getByTestId('preview');
    await expect(preview.getByTestId('subject')).not.toBeEmpty();
    await expect(preview.locator('iframe[title^="Preview of"]')).toBeVisible();
    await expect(preview.getByText('Sample values only')).toBeVisible();
    await preview.getByRole('button', { name: 'Show plain text' }).click();
    await expect(preview.getByTestId('plain')).toBeVisible();
  });

  test('Audit: staff actions, newest first', async () => {
    await openSection(admin!.page, 'Audit');
    await expect(admin!.page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible();
    const table = admin!.page.getByRole('table', { name: 'Staff actions, newest first' });
    await expect(table).toBeVisible();
    expect(await table.getByRole('row').count()).toBeGreaterThan(1); // header and at least one action
  });

  test('System: versions per service and the flags summary', async () => {
    await openSection(admin!.page, 'System');
    await expect(admin!.page.getByRole('heading', { level: 1, name: 'System' })).toBeVisible();
    await expect(admin!.page.getByTestId('environment')).not.toBeEmpty();
    const versions = admin!.page.getByRole('table', { name: 'Versions per service' });
    await expect(versions).toBeVisible();
    expect(await versions.getByRole('row').count()).toBeGreaterThan(1);
    await expect(admin!.page.getByTestId('flags-summary')).toContainText(
      /\d+ flags: \d+ on, \d+ off/,
    );
  });
});
