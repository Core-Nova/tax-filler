import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  heading,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

/** Fails when the page scrolls sideways (the document is wider than the window). */
export async function expectNoSideScroll(page: Page, screen: string): Promise<void> {
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(overflow.document, `${screen}: the page scrolls sideways`).toBeLessThanOrEqual(1);
  expect(overflow.body, `${screen}: the body is wider than the window`).toBeLessThanOrEqual(1);
}

/** Answers the employee interview with the same answers as employee.spec.ts, ending on "Готово с този раздел". */
export async function answerAsEmployee(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page);
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3
  await pick(page, 'Не, аз ще го ползвам'); // L1
  await pick(page, 'Не'); // L2
  for (let i = 3; i <= 9; i += 1) await pick(page, 'Не'); // L3 .. L9
  await page.getByRole('button', { name: /^Не, \d+ от \d+$/ }).click(); // L10, the last question
  await expect(page.getByRole('heading', { name: 'Готово с този раздел' })).toBeVisible();
}

/** The `data-testid` of the element that has keyboard focus ('' for none, 'body' when nothing is focused). */
export function focusedId(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return 'body';
    return el.getAttribute('data-testid') ?? el.tagName.toLowerCase();
  });
}

/**
 * Presses Tab until the element with this test id has focus and returns the ids focused on the way
 * (the last one is the target). Fails after `limit` presses.
 */
export async function tabTo(page: Page, testId: string, limit = 25): Promise<string[]> {
  const visited: string[] = [];
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    const id = await focusedId(page);
    visited.push(id);
    if (id === testId) return visited;
  }
  throw new Error(
    `Tab did not reach "${testId}" in ${limit} presses; it visited ${visited.join(' > ')}`,
  );
}

/** The number in "<answer>, <n> от <total>": the key that picks this answer. */
export async function keyOfOption(page: Page, label: string): Promise<string> {
  const tiles = page.getByRole('button', { name: /, \d+ от \d+$/ });
  const names = await tiles.evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label') ?? ''),
  );
  const found = names.find((n) => n.startsWith(`${label}, `) && / \d+ от \d+$/.test(n));
  expect(found, `no answer "${label}" among ${names.join(' | ')}`).toBeTruthy();
  return /, (\d+) от \d+$/.exec(found!)![1]!;
}

/** Text of the question heading, to wait for the next question. */
export const questionText = (page: Page): Promise<string> => heading(page).innerText();
