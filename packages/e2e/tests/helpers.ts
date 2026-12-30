import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { BFF } from './fixtures';

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The question heading (there is one level-1 heading per question screen). */
export const heading = (page: Page): Locator => page.getByRole('heading', { level: 1 });

/** The answer option whose accessible name is "<label>, <n> от <total>". */
export function option(page: Page, label: string, role: 'button' | 'checkbox'): Locator {
  return page.getByRole(role, { name: new RegExp(`^${escapeRegExp(label)}, \\d+ от \\d+$`) });
}

/** Opens the questionnaire from Home. */
export async function startInterview(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /^(Започни|Продължи)$/ }).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
}

/** Heading of the screen between two blocks (J12): "Готово с „<block>“". */
const SECTION_BREAK = /^Готово с „/;

/**
 * Waits until the heading is no longer `before`. When the new screen is the section break between
 * two blocks, continues past it to the first question of the next block.
 */
async function nextScreen(page: Page, before: string): Promise<void> {
  await expect(heading(page)).not.toHaveText(before);
  const now = await heading(page).innerText();
  if (!SECTION_BREAK.test(now)) return;
  await page.getByRole('button', { name: 'Продължи' }).click();
  await expect(heading(page)).not.toHaveText(now);
}

/**
 * After a reload the section break can show again (which breaks were seen is kept in memory only):
 * continues past it when it is there, else does nothing.
 */
export async function passSectionBreak(page: Page): Promise<void> {
  await expect(heading(page)).toBeVisible();
  const now = await heading(page).innerText();
  if (!SECTION_BREAK.test(now)) return;
  await page.getByRole('button', { name: 'Продължи' }).click();
  await expect(heading(page)).not.toHaveText(now);
}

/** Taps a single-choice answer and waits until the question changed. */
export async function pick(page: Page, label: string): Promise<void> {
  const before = await heading(page).innerText();
  await option(page, label, 'button').click();
  await nextScreen(page, before);
}

/** Ticks a multi-choice answer (does not continue). */
export async function tick(page: Page, label: string): Promise<void> {
  await option(page, label, 'checkbox').click();
}

/** Answers S7 (shares or property abroad, large loans), which follows S2 for everyone, with "Neither of these". */
export async function answerNothingAbroad(page: Page): Promise<void> {
  await tick(page, 'Нито едно от двете');
  await proceed(page);
}

/**
 * Answers the two employer questions that follow E1: E4 (a main employer on 31 December) and E5
 * (reliefs applied by an employer).
 */
export async function answerEmployerQuestions(
  page: Page,
  answers: { mainEmployer: 'Да' | 'Не'; employerReliefs: 'Да' | 'Не' } = {
    mainEmployer: 'Да',
    employerReliefs: 'Не',
  },
): Promise<void> {
  await pick(page, answers.mainEmployer); // E4
  await pick(page, answers.employerReliefs); // E5
}

export async function proceed(page: Page): Promise<void> {
  const before = await heading(page).innerText();
  await page.getByRole('button', { name: 'Продължи' }).click();
  await nextScreen(page, before);
}

/** Types into the single input of a MONEY/NUMBER question and continues. */
export async function typeAnswer(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox').first().fill(text);
  await proceed(page);
}

/** Reads a BFF endpoint from inside the page, so the session cookie is used like in the app. */
export async function bff<T>(page: Page, path: string): Promise<T> {
  return page.evaluate(
    async ({ base, path }) => {
      const res = await fetch(`${base}${path}`, { credentials: 'include' });
      if (!res.ok) throw new Error(`${path} -> ${res.status}`);
      return res.json();
    },
    { base: BFF, path },
  ) as Promise<T>;
}

export interface Interview {
  case: { id: string };
  step: {
    done: boolean;
    previous: string | null;
    question: { key: string } | null;
    /** Set when the interview ends in a rule-pack outcome (J20). */
    outcome?: { key: string; reason: string } | null;
    /** The question that decided the outcome. */
    outcomeQuestion?: string | null;
    progress: { answered: number; total: number };
  };
  currentValue: unknown;
  answers: Record<string, unknown>;
}

/** The interview of the user's only case. */
export async function interview(page: Page): Promise<Interview> {
  const cases = await bff<
    { id: string }[] | { items?: { id: string }[]; cases?: { id: string }[] }
  >(page, '/api/v1/cases');
  const list = Array.isArray(cases) ? cases : (cases.items ?? cases.cases ?? []);
  expect(list.length).toBeGreaterThan(0);
  return bff<Interview>(page, `/api/v1/cases/${list[0]!.id}/interview`);
}

const LOADED = { timeout: 30_000 };

/**
 * The health-data consent step on screen (V13, V34). The interview keeps the screens behind the current one mounted and
 * hidden, so after the first step a second `health-consent` exists in the page; only the visible one counts.
 */
export const healthConsentStep = (page: Page): Locator =>
  page.getByTestId('health-consent').locator('visible=true');

/**
 * An employee with children who claims the relief herself, up to the consent step before the question about a child with
 * a disability (L2). The screen after L1 is the step, which has no level-1 heading: not `pick`, which waits for one.
 * Needs the client flag `consent.health_data` pinned on in the browser.
 */
export async function toHealthConsentStep(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3 (children)
  await option(page, 'Не, аз ще го ползвам', 'button').click(); // L1
}

/** Gives the consent on the step ("Agree"), as a person does, and waits until the question behind it is shown. */
export async function giveHealthConsentOnStep(page: Page): Promise<void> {
  const step = healthConsentStep(page);
  await expect(step).toBeVisible(LOADED);
  await step.getByTestId('health-agree').click();
  await expect(step).toHaveCount(0, LOADED);
  await expect(heading(page)).toBeVisible(LOADED);
}
