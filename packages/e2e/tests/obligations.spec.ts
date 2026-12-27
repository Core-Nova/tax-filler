import type { Page } from '@playwright/test';
import { expectAccessible } from './a11y';
import { expectNoSideScroll } from './desktop';
import { BFF, PINNED_FLAGS, expect, test } from './fixtures';
import { findProblems, format, visibleTexts } from './i18n';

/**
 * TX20: "My obligations" on the phone (one question at a time) and on the desktop (questions in groups). The person is
 * made up: an employee whose employer settled the tax and who rents out a flat to a private person, so the yearly
 * return is required because of the rent. tax-engine must have `portal.obligations` on (the local dev stack turns it on);
 * without it the questions are 404 and the spec skips itself.
 */
test.use({ flags: { ...PINNED_FLAGS, 'portal.obligations': true } });

/** The day the page takes for today, so that the dates ahead do not depend on when the spec runs. */
const TODAY = new Date('2027-01-11T09:00:00Z');

const NONE = 'none-of-these';
/** The answers by question; every other question is answered No or "None of these". */
const ANSWERS: Record<string, string> = {
  resident: 'yes',
  work: 'employed',
  employer_settled: 'all',
  rent: 'to_people',
  vat: 'no',
};

const isDesktop = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

test.beforeEach(async ({ page }) => {
  const res = await page.request.get(`${BFF}/api/v1/jurisdictions/BG/2026/obligation-questions`);
  test.skip(res.status() === 404, 'portal.obligations is off in tax-engine');
  expect(res.status()).toBe(200);
  await page.clock.setFixedTime(TODAY);
});

async function openFromHome(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('open-obligations').click();
  await expect(page).toHaveURL(/\/obligations$/);
}

/** The answer tiles of one question, by the key in their test ids. */
async function answerId(page: Page, key: string): Promise<string> {
  const wanted = `answer-${key}-${ANSWERS[key] ?? 'no'}`;
  const known = await page.getByTestId(wanted).count();
  return known > 0 ? wanted : `answer-${key}-${NONE}`;
}

/** The key of the question on screen, read from its first answer (`answer-<key>-<value>`; no key holds a hyphen). */
async function questionKey(page: Page): Promise<string> {
  const id = await page.locator('[data-testid^="answer-"]').first().getAttribute('data-testid');
  return id?.split('-')[1] ?? '';
}

/** Phone: answers the question on screen, except `skipped`, which is left for later. */
async function answerOne(page: Page, skipped: string): Promise<void> {
  const question = page.getByTestId('obligation-question');
  const before = await question.innerText();
  const key = await questionKey(page);
  if (key === skipped) {
    await page.getByTestId('obligation-later').click();
  } else {
    const tile = page.getByTestId(await answerId(page, key));
    // a tile of several answers is a check box and waits for Continue; a single choice moves on by itself
    const waits = (await tile.getAttribute('role')) === 'checkbox';
    await tile.click();
    if (waits) await page.getByTestId('obligation-continue').click();
  }
  await expect(
    page.getByTestId('obligation-next').or(question.filter({ hasNotText: before })),
  ).toBeVisible();
}

async function answerOnPhone(page: Page, skipped: string): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    if (await page.getByTestId('obligation-next').isVisible()) return;
    await answerOne(page, skipped);
  }
  throw new Error('the profile did not end after 50 questions');
}

/** Desktop: answers the groups from the top; follow-ups that appear are answered on the way. */
async function answerOnDesktop(page: Page, skipped: string): Promise<void> {
  const prefix = 'obligation-question-';
  const questions = page.locator(`[data-testid^="${prefix}"]`);
  await expect(questions.first()).toBeVisible();
  for (let i = 0; i < (await questions.count()); i += 1) {
    const key = ((await questions.nth(i).getAttribute('data-testid')) ?? '').slice(prefix.length);
    if (key === skipped) continue;
    await page.getByTestId(await answerId(page, key)).click();
    await expect(page.getByTestId(`obligation-clear-${key}`)).toBeVisible();
  }
  await page.getByTestId('obligation-see-result').click();
}

async function answerProfile(page: Page, skipped = ''): Promise<void> {
  if (isDesktop(page)) await answerOnDesktop(page, skipped);
  else await answerOnPhone(page, skipped);
  await expect(page.getByTestId('obligation-next')).toBeVisible();
}

test('a landlord sees what to file and pay, by when and why, and starts the return', async ({
  page,
}) => {
  test.slow(); // more than twenty questions, one screen each on the phone
  await openFromHome(page);
  await expectAccessible(page, 'my obligations, questions');
  await expectNoSideScroll(page, 'my obligations, questions');
  await answerProfile(page);

  await expect(page.getByTestId('obligation-incomplete')).toBeHidden();
  await expect(page.getByTestId('obligation-annual-required')).toBeVisible();
  const card = page.getByTestId('obligation-annual_return');
  if (await page.getByTestId('obligation-more-months').isVisible()) {
    await page.getByTestId('obligation-more-months').click();
  }
  await expect(card.getByTestId('obligation-due')).toContainText('2027');
  await expect(card.getByTestId('obligation-moved')).toBeVisible();
  await expect(card.getByTestId('why-annual_return')).toContainText('наем');
  await expect(card.getByTestId('prepare-annual_return')).toContainText('Договор за наем');
  await expect(page.getByTestId('obligation-part-optional')).toBeVisible();

  await expectAccessible(page, 'my obligations, result');
  await expectNoSideScroll(page, 'my obligations, result');
  const problems = findProblems('my obligations', 'bg', await visibleTexts(page));
  expect(problems, format(problems)).toEqual([]);

  await page.getByTestId('obligation-start-return').click();
  await expect(page).toHaveURL(/\/interview/);
});

test('a question left open is said to be open, and one press away from its answer', async ({
  page,
}) => {
  test.slow(); // more than twenty questions, one screen each on the phone
  await openFromHome(page);
  await answerProfile(page, 'gift');
  await expect(page.getByTestId('obligation-incomplete')).toBeVisible();
  const open = page.locator('[data-testid^="undecided-"][data-testid$="-gift"]').first();
  await open.click();
  await expect(page.getByTestId('obligation-question')).toBeVisible();
  await page.getByTestId('answer-gift-no').click();
  await expect(page.getByTestId('obligation-next')).toBeVisible();
  await expect(page.getByTestId('obligation-incomplete')).toBeHidden();
});

test('the answers are kept while the app is open and gone after a reload', async ({ page }) => {
  await openFromHome(page);
  await page.getByTestId('answer-resident-yes').click();
  if (!isDesktop(page)) await expect(page.getByTestId('answer-work-employed')).toBeVisible();
  await page.getByTestId('obligation-see-result').click();
  await expect(page.getByTestId('obligation-next')).toBeVisible();
  const stored = await page.evaluate(() =>
    JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
  );
  expect(stored).not.toContain('resident');
  await page.reload();
  await expect(page.getByTestId('answer-resident-yes')).toHaveAttribute('aria-pressed', 'false');
});
