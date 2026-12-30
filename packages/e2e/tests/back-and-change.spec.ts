import { expect, test } from './fixtures';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  heading,
  interview,
  option,
  passSectionBreak,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

test('back after a reload, then change an early answer', async ({ page }) => {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  const employedTotal = await page.getByRole('progressbar').getAttribute('aria-label');
  expect(employedTotal).toMatch(/^Отговорени въпроси: 6 от \d+$/);

  // Back is server-driven, so it survives a reload: the interview resumes at S4 (reliefs)
  await page.reload();
  await passSectionBreak(page);
  await expect(heading(page)).toContainText('неплатени задължения');
  const back = page.getByRole('link', { name: 'Назад' });
  await back.click();
  await expect(heading(page)).toContainText('облекчение чрез работодател'); // E5
  await expect(option(page, 'Не', 'button')).toHaveAttribute('aria-pressed', 'true');
  await back.click();
  await expect(heading(page)).toContainText('основен трудов договор'); // E4
  await expect(option(page, 'Да', 'button')).toHaveAttribute('aria-pressed', 'true');
  await back.click();
  await expect(heading(page)).toHaveText('При колко работодатели работи през 2026 г.?');
  await expect(option(page, '1', 'button')).toHaveAttribute('aria-pressed', 'true');
  await expect(option(page, '2', 'button')).toHaveAttribute('aria-pressed', 'false');

  // all the way back to S1, which has no Back link
  // each question has its own address now, so wait for each screen before tapping again
  await back.click();
  await expect(heading(page)).toContainText('големи заеми'); // S7
  await back.click();
  await expect(heading(page)).toContainText('Живя ли в България');
  await back.click();
  await expect(heading(page)).toHaveText('Как изкарваше пари през 2026 г.?');
  await expect(back).toHaveCount(0);
  await expect(option(page, 'На трудов договор', 'checkbox')).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // change S1 to rent only
  await tick(page, 'На трудов договор');
  await tick(page, 'Давах имот под наем');
  await expect(option(page, 'На трудов договор', 'checkbox')).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await proceed(page);

  // the next unanswered question is the first of the rent block
  await expect(heading(page)).toHaveText('Колко имота даваше под наем?');
  const rentProgress = await page.getByRole('progressbar').getAttribute('aria-label');
  expect(rentProgress).not.toBe(employedTotal);

  const iv = await interview(page);
  expect(iv.answers.S1).toEqual(['rent']);
  expect(iv.answers).not.toHaveProperty('E1');
  expect(iv.answers).toMatchObject({ S2: 'yes' });
  expect(iv.step.question?.key).toBe('R1');
});
