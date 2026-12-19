import type { Page } from '@playwright/test';

import { expect } from '../base';
import { BFF } from '../fixtures';
import { callAdmin, openSection } from './staff';

/** The flag behind help articles and the support inbox (OP08). A server and client flag, off by default. */
export const HELP_FLAG = 'support.help_center';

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

const EMPTY_RULE: Rule = {
  everyone: false,
  percentage: null,
  allowList: [],
  roles: [],
  variant: null,
};

/** The rule the flag has now (the empty, off rule when it has none), to be written back after the test. */
export async function currentHelpRule(admin: Page): Promise<Rule> {
  const list = await callAdmin(admin, 'GET', '/api/admin/flags');
  expect(list.status).toBe(200);
  const item = (list.body as FlagList).flags.find((f) => f.flag.key === HELP_FLAG);
  expect(item, `${HELP_FLAG} is in the registry`).toBeDefined();
  return item!.flag.rule ?? EMPTY_RULE;
}

/** Writes a rule through the panel's API (what its Flags screen does on Save). */
export async function writeHelpRule(admin: Page, rule: Rule): Promise<void> {
  const answer = await callAdmin(admin, 'PUT', `/api/admin/flags/${HELP_FLAG}`, rule);
  expect(answer.status, `writing ${HELP_FLAG}`).toBeLessThan(300);
}

export const switchHelp = (admin: Page, on: boolean) =>
  writeHelpRule(admin, { ...EMPTY_RULE, everyone: on });

/**
 * Waits until the taxpayer's BFF answers like the flag says: the client value of `GET /api/v1/flags` and both route
 * families of admin-service (articles, requests) answer 200 when on and 404 when off. The BFF and admin-service
 * each refresh their snapshot every 30 s, so this takes up to about a minute.
 */
export async function waitForHelp(taxpayer: Page, on: boolean): Promise<void> {
  await expect
    .poll(() => helpStatuses(taxpayer), { timeout: 120_000, intervals: [3000] })
    .toEqual(on ? [true, 200, 200] : [false, 404, 404]);
}

/** The client value of the flag and the status of the two person routes, as the taxpayer's session gets them. */
async function helpStatuses(taxpayer: Page): Promise<(boolean | number)[]> {
  const flags = await taxpayer.request.get(`${BFF}/api/v1/flags`);
  const body = (await flags.json()) as { flags: Record<string, unknown> };
  const articles = await taxpayer.request.get(`${BFF}/api/v1/help/articles`);
  const requests = await taxpayer.request.get(`${BFF}/api/v1/support/requests`);
  return [body.flags[HELP_FLAG] === true, articles.status(), requests.status()];
}

export interface ArticleText {
  slug: string;
  language: 'Bulgarian' | 'English';
  title: string;
  body: string;
}

/** The "Help articles" page like a person: New article, fill the form, Save as draft, then Publish in its row. */
export async function writeAndPublish(admin: Page, article: ArticleText): Promise<void> {
  await openSection(admin, 'Help articles');
  await admin.getByRole('button', { name: 'New article', exact: true }).click();
  const form = admin.getByRole('region', { name: 'New article' });
  await form.getByLabel('Address').fill(article.slug);
  await form.getByLabel('Language').selectOption({ label: article.language });
  await form.getByLabel('Category').fill('e2e-test');
  await form.getByLabel('Title', { exact: true }).fill(article.title);
  await form.getByLabel(/^Text/).fill(article.body);
  await form.getByRole('button', { name: 'Save as draft' }).click();
  const row = admin.getByTestId('article-row').filter({ hasText: article.title });
  await expect(row).toContainText('Draft');
  await row.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(row).toContainText('Published');
}

/** Takes an article back to a draft so that nothing the test wrote stays visible to people (articles cannot be deleted). */
export async function unpublish(admin: Page, title: string): Promise<void> {
  await openSection(admin, 'Help articles');
  const row = admin.getByTestId('article-row').filter({ hasText: title });
  if ((await row.getByRole('button', { name: 'Unpublish', exact: true }).count()) > 0) {
    await row.getByRole('button', { name: 'Unpublish', exact: true }).click();
    await expect(row).toContainText('Draft');
  }
}

/**
 * The cleanup twin of `unpublish`: takes every published article with a slug back to a draft through the panel's API
 * (no screens, so it also works after a test timed out in the middle of a page).
 */
export async function unpublishSlug(admin: Page, slug: string): Promise<void> {
  const list = await callAdmin(admin, 'GET', '/api/admin/help/articles');
  const articles = (list.body as { articles?: { id: string; slug: string; status: string }[] })
    .articles;
  for (const a of articles ?? []) {
    if (a.slug === slug && a.status === 'published') {
      await callAdmin(admin, 'POST', `/api/admin/help/articles/${a.id}/unpublish`);
    }
  }
}
