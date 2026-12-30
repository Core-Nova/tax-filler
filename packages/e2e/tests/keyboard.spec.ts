import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { focusedId, keyOfOption, questionText, tabTo } from './desktop';
import { heading } from './helpers';

/**
 * Z02: the interview on a desktop with the keyboard only (no mouse click after the page loaded):
 * Tab order, Space on a multi-choice answer, number keys 1 to 9 on a single choice, Enter on a
 * focused answer. Desktop project only: a phone has no keyboard.
 */
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'keyboard journey is for desktop');
});

const SECTION_BREAK = /^Готово с „/;

/** After a key press: waits for the next question; passes a section break with the keyboard too. */
async function awaitNextQuestion(page: Page, before: string): Promise<void> {
  await expect(heading(page)).not.toHaveText(before);
  const now = await questionText(page);
  if (!SECTION_BREAK.test(now)) return;
  await tabTo(page, 'break-continue');
  await page.keyboard.press('Enter');
  await expect(heading(page)).not.toHaveText(now);
}

/** Presses the number key of the answer with this label and waits for the next question. */
async function keyAnswer(page: Page, label: string): Promise<void> {
  const before = await questionText(page);
  await page.keyboard.press(await keyOfOption(page, label));
  await awaitNextQuestion(page, before);
}

/** Tabs to the answer with this label (checks its name on every step). */
async function tabToAnswer(page: Page, label: string): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    const name = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') ?? '',
    );
    if (name.startsWith(`${label}, `)) return;
  }
  throw new Error(`Tab did not reach the answer "${label}"`);
}

/** Opens the questions from Home with Enter on the focused Start button. */
async function startWithKeyboard(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('start-interview')).toBeVisible();
  await tabTo(page, 'start-interview');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('option-employed')).toBeVisible();
}

test('the home screen: skip link, menu, language switch, then Start; Enter opens the questions', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('start-interview')).toBeVisible();
  const visited = await tabTo(page, 'start-interview');
  // with more than one open year, Home offers a start button per year (CY17); the frame's menu and top bar come first
  const yearStarts = visited.filter((id) => /^start-[A-Z]{2}-\d{4}$/.test(id));
  const menu = visited.filter((id) => id.startsWith('taxpayer-nav-'));
  expect(menu[0]).toBe('taxpayer-nav-home');
  expect(visited).toEqual([
    'skip-to-main',
    ...menu,
    'taxpayer-sign-out',
    'taxpayer-lang-switch',
    ...yearStarts,
    'start-interview',
  ]);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('progressbar')).toBeVisible();
});

test('a multi-choice question: focus runs from the skip link down to the answers, Continue last; Space ticks', async ({
  page,
}) => {
  await startWithKeyboard(page);

  const order = await page
    .locator('[data-testid^="option-"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''));
  expect(order.length).toBeGreaterThan(2);
  const toFirst = await tabTo(page, order[0]!);
  // Z01: the skip link comes first, then the page from top to bottom: the list of steps, "Why do we ask?", the answers
  expect(toFirst).toEqual(['skip-link', 'stage-name', 'help-link', order[0]]);

  // Space ticks the focused answer; only then is Continue a stop on the way
  await page.keyboard.press('Space');
  await expect(page.getByTestId(order[0]!)).toHaveAttribute('aria-checked', 'true');
  const toContinue = await tabTo(page, 'continue');
  expect(toContinue).toEqual([...order.slice(1), 'continue']);

  const before = await questionText(page);
  await page.keyboard.press('Enter');
  await expect(heading(page)).not.toHaveText(before);
});

test('single choices: number keys pick, a focused answer is confirmed with Enter, to the end of the section', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startWithKeyboard(page);
  await tabTo(page, 'option-employed');
  await page.keyboard.press('Space');
  await tabTo(page, 'continue');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('keys-hint')).toBeVisible({ timeout: 15_000 });

  await keyAnswer(page, 'Да'); // S2
  // S7 is multi-choice: tick "Neither of these" and continue, by keyboard
  const s7 = await questionText(page);
  await tabTo(page, 'option-none');
  await page.keyboard.press('Space');
  await tabTo(page, 'continue');
  await page.keyboard.press('Enter');
  await awaitNextQuestion(page, s7);
  await keyAnswer(page, '1'); // E1
  await keyAnswer(page, 'Да'); // E4
  await keyAnswer(page, 'Не'); // E5

  // S4: Tab to the answer and confirm it with Enter
  const s4 = await questionText(page);
  await tabToAnswer(page, 'Не');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^Не, \d+ от \d+$/);
  await page.keyboard.press('Enter');
  await awaitNextQuestion(page, s4);

  await keyAnswer(page, 'Да'); // S3
  await keyAnswer(page, 'Не, аз ще го ползвам'); // L1
  for (let i = 2; i <= 9; i += 1) await keyAnswer(page, 'Не'); // L2 .. L9

  // L10 is the last question; its answer ends the section
  await page.keyboard.press(await keyOfOption(page, 'Не'));
  await expect(page.getByRole('heading', { name: 'Готово с този раздел' })).toBeVisible();

  // on the closing screen Continue is reachable with Tab
  await tabTo(page, 'done-continue');
  expect(await focusedId(page)).toBe('done-continue');
});
