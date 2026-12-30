import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expectAccessible } from './a11y';
import { expectNoSideScroll, focusedId, tabTo } from './desktop';
import { expect, test } from './fixtures';
import {
  answerNothingAbroad,
  heading,
  option,
  pick,
  proceed,
  startInterview,
  tick,
  typeAnswer,
} from './helpers';

/**
 * Z01: the questionnaire frame. With 1168 pixels beside the app's sidebar (232, DM08: a window of 1400) three columns
 * (stage list 240 | question up to 640 | side panel 280), from 600 one centred column with the stage list as a drawer,
 * under 600 the phone layout. Desktop project only: the test sets the window sizes itself. With the environment
 * variable SHOTS_DIR set, a screenshot of each size is saved there.
 */
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the sizes are set by the test itself');
});

const TALL = 900;

async function resize(page: Page, width: number, height = TALL): Promise<void> {
  await page.setViewportSize({ width, height });
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
}

async function box(page: Page, testId: string) {
  const b = await page.getByTestId(testId).boundingBox();
  expect(b, `${testId} is not on the page`).not.toBeNull();
  return b!;
}

/** Answers the employee path until a finished stage can be opened from the stage list. */
async function reachDoneStage(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  const steps = ['Да', '1', 'Да', 'Не', 'Не', 'Да', 'Не, аз ще го ползвам', 'Не', 'Не', 'Не'];
  for (const label of steps) {
    if ((await page.locator('[data-testid^="stage-open-"] >> visible=true').count()) > 0) return;
    await pick(page, label);
    if (label === steps[0] && (await option(page, 'Нито едно от двете', 'checkbox').count()) > 0)
      await answerNothingAbroad(page); // S7
  }
  await expect(page.locator('[data-testid^="stage-open-"] >> visible=true').first()).toBeVisible();
}

/** Puts the keyboard at the top of the page, as after a fresh load (a click would move the start). */
async function focusStartOfPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.body.setAttribute('tabindex', '-1');
    document.body.focus();
    document.body.removeAttribute('tabindex');
    window.scrollTo(0, 0);
  });
}

/** Tab through the page until the Help link of the strip, noting where each stop is. */
async function tabRegions(page: Page): Promise<string[]> {
  const regions: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const region = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return 'none';
      const id = el.getAttribute('data-testid') ?? '';
      if (id === 'skip-link') return 'skip';
      if (id === 'skip-to-main' || /^taxpayer-/.test(id)) return 'app';
      if (el.closest('[data-testid="question-column"]')) return 'question';
      if (el.closest('[data-testid="stage-list"]')) return 'stages';
      if (el.closest('[data-testid="side-panel"]')) return 'panel';
      if (el.closest('[data-testid="reassurance-strip"]')) return 'strip';
      return `other:${id || el.tagName}`;
    });
    if (regions[regions.length - 1] !== region) regions.push(region);
    if (region === 'strip') return regions;
  }
  throw new Error(`Tab never reached the strip: ${regions.join(' > ')}`);
}

for (const width of [1400, 1920]) {
  test(`${width} px: stage list 240, question column up to 640, side panel 280`, async ({
    page,
  }) => {
    await resize(page, width, 1400);
    await startInterview(page);
    await expect(page.getByTestId('option-employed')).toBeVisible();

    const stages = await box(page, 'frame-stages');
    const column = await box(page, 'question-column');
    const panel = await box(page, 'frame-panel');
    expect(stages.width).toBeCloseTo(240, 0);
    expect(panel.width).toBeCloseTo(280, 0);
    expect(column.width).toBeLessThanOrEqual(640.5);
    if (width === 1920) expect(column.width).toBeCloseTo(640, 0);
    expect(stages.x + stages.width).toBeLessThanOrEqual(column.x);
    expect(column.x + column.width).toBeLessThanOrEqual(panel.x);
    // the columns keep the page padding on both edges
    expect(stages.x).toBeGreaterThanOrEqual(20);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width - 20);
    await expectNoSideScroll(page, `question frame at ${width}`);

    // the stage list says the state in words; the panel has the running amount first, then help
    await expect(page.getByTestId('stage-list')).toContainText('в момента');
    const panelBox = page.getByTestId('side-panel');
    const children = panelBox.locator('> *');
    await expect(children.first()).toContainText(/сума/i);
    await expect(page.getByTestId('panel-help-text')).not.toBeEmpty();
    await expect(panelBox.locator('[aria-live]')).toHaveCount(0);

    // the primary button is under the content, left aligned with the column
    const button = await box(page, 'continue');
    const lastOption = await page.locator('[data-testid^="option-"]').last().boundingBox();
    expect(button.y).toBeGreaterThan(lastOption!.y);
    expect(button.x).toBeCloseTo(column.x, 0);
    await shot(page, `question-${width}`);
    await expectAccessible(page, `question frame at ${width}`);
  });
}

test('1440 px: focus runs the app frame, skip link, question column, stage list, side panel; a done stage opens', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await resize(page, 1440);
  await reachDoneStage(page);
  await focusStartOfPage(page);

  const regions = await tabRegions(page);
  expect(regions).toEqual(['app', 'skip', 'question', 'stages', 'strip']);

  // the skip link moves focus into the question column
  await focusStartOfPage(page);
  await tabTo(page, 'skip-link');
  // earlier question screens stay in the page (hidden), so look at the visible one
  const skip = page.locator('[data-testid="skip-link"] >> visible=true');
  await expect(skip).toBeVisible();
  await expect(skip).toHaveText('Към въпроса');
  await page.keyboard.press('Enter');
  await expect.poll(() => focusedId(page)).toBe('question-column');

  // a done stage is a button with its state in words, and opens its first question
  const open = page.locator('[data-testid^="stage-open-"] >> visible=true').first();
  await expect(open).toHaveAccessibleName(/готово/);
  await open.click();
  await expect(heading(page)).toHaveText('Как изкарваше пари през 2026 г.?');
  await expectAccessible(page, 'question frame with a done stage');
});

test('800 px: one centred column, the stage list is a drawer that traps focus and gives it back', async ({
  page,
}) => {
  await resize(page, 800);
  await startInterview(page);
  await expect(page.getByTestId('option-employed')).toBeVisible();
  await expect(page.getByTestId('frame-stages')).toHaveCount(0);
  await expect(page.getByTestId('frame-panel')).toHaveCount(0);

  const column = await box(page, 'question-column');
  expect(column.width).toBeLessThanOrEqual(560.5);
  expect(column.x + column.width / 2).toBeCloseTo(400, 0);
  const button = await box(page, 'continue');
  expect(button.width).toBeCloseTo(320, 0);
  expect(button.x + button.width / 2).toBeCloseTo(400, 0);
  await expectNoSideScroll(page, 'question at 800');
  await shot(page, 'question-800');
  await expectAccessible(page, 'question at 800');

  const opener = page.getByTestId('stage-name');
  await opener.click();
  const drawer = page.getByTestId('stage-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('в момента');
  await shot(page, 'drawer-800');
  await expectAccessible(page, 'stage drawer at 800');

  // Tab stays inside the drawer
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(
      () => document.activeElement?.closest('[data-testid="stage-drawer"]') !== null,
    );
    expect(inside, `Tab ${i + 1} left the drawer`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect.poll(() => focusedId(page)).toBe('stage-name');

  // the Close button does the same
  await opener.click();
  await page.getByTestId('stage-drawer-close').click();
  await expect(drawer).toBeHidden();
  await expect.poll(() => focusedId(page)).toBe('stage-name');

  // help stays a sheet from the bottom, 560 wide
  await page.getByTestId('help-link').click();
  const sheet = await box(page, 'help-sheet');
  expect(sheet.width).toBeCloseTo(560, 0);
  await expect
    .poll(async () => {
      const b = await box(page, 'help-sheet');
      return b.y + b.height;
    })
    .toBeCloseTo(TALL, 0);
});

test('resizing keeps the question and what was typed', async ({ page }) => {
  test.setTimeout(120_000);
  await resize(page, 1280);
  await startInterview(page);
  await tick(page, 'Свободна практика или граждански договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await tick(page, 'Граждански договори'); // F1
  await proceed(page);
  await tick(page, 'Български фирми'); // F2
  await proceed(page);
  await pick(page, 'Да'); // F3
  await pick(page, 'Пенсия и здраве'); // F3A
  await pick(page, 'Да, плащах го сам'); // F4
  await pick(page, 'Не, върху друга сума'); // F6A
  const question = await heading(page).innerText();

  const field = page.getByRole('textbox').first();
  await field.fill('12 345,50');
  for (const width of [800, 390, 1920, 1024]) {
    await resize(page, width);
    await expect(heading(page)).toHaveText(question);
    await expect(page.getByRole('textbox').first()).toHaveValue('12 345,50');
    await shot(page, `typed-${width}`);
  }
  await resize(page, 1440);
  await shot(page, 'typed-1440');
  await typeAnswer(page, '12 345,50');
  await expect(heading(page)).not.toHaveText(question);
});

test.describe('block page', () => {
  test.use({ flags: { 'questionnaire.desktop_block_page': true } });

  test('the frame around a whole block: help of the question in focus is in the panel', async ({
    page,
  }) => {
    await resize(page, 1440);
    await startInterview(page);
    await expect(page.getByTestId('block-title')).toBeVisible();
    await expect(page.getByTestId('frame-stages')).toBeVisible();
    const panel = await box(page, 'frame-panel');
    const column = await box(page, 'block-page');
    expect(panel.x).toBeGreaterThanOrEqual(column.x + column.width);
    await expect(page.getByTestId('help-link-S1')).toHaveCount(0);
    await option(page, 'На трудов договор', 'checkbox').focus();
    await expect(page.getByTestId('panel-help-text')).not.toBeEmpty();
    const next = await box(page, 'next');
    expect(next.x).toBeCloseTo(column.x, 0);
    await expectNoSideScroll(page, 'block page at 1440');
    await shot(page, 'block-1440');
    await expectAccessible(page, 'block page frame at 1440');
  });
});

test('390 px: the phone layout has no frame', async ({ page }) => {
  await resize(page, 390);
  await startInterview(page);
  await expect(page.getByTestId('option-employed')).toBeVisible();
  await expect(page.getByTestId('skip-link')).toHaveCount(0);
  await expect(page.getByTestId('frame-stages')).toHaveCount(0);
  await expect(page.getByTestId('stage-name')).toHaveAttribute('data-testid', 'stage-name');
  await expect(page.getByTestId('stage-name')).not.toHaveAttribute('role', 'button');
  await expectNoSideScroll(page, 'question at 390');
  await shot(page, 'question-390');
});
