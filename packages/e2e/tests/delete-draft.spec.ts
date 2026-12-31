import { expect, test } from './fixtures';
import { proceed, startInterview, tick } from './helpers';

/**
 * V49 end to end: a new account answers one question, then deletes that draft from Home. The confirmation comes first,
 * the deletion is final and Home has no return to delete afterwards. Needs the stack started with `--e2e` (filing's
 * `privacy.draft_delete` and every client flag).
 */
test('delete a draft return from Home', async ({ page, user }) => {
  expect(user.email).toBeTruthy();
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);

  await page.goto('/');
  const open = page.getByRole('button', { name: /^Изтрий декларацията за \d{4} г\.$/ });
  await expect(open).toBeVisible();

  // cancel first: nothing is deleted
  await open.click();
  const step = page.getByRole('alertdialog');
  await expect(step).toContainText('Нищо не може да се възстанови');
  await step.getByRole('link', { name: 'Отказ' }).click();
  await expect(open).toBeVisible();

  await open.click();
  const [answer] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'DELETE' && /\/api\/v1\/cases\/[^/]+$/.test(r.url()),
    ),
    step.getByRole('button', { name: 'Изтрий завинаги' }).click(),
  ]);
  expect(answer.status()).toBe(204);
  await expect(open).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Започни' })).toBeVisible();
});
