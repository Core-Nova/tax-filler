import { expect, test } from './fixtures';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  interview,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

test('employee journey from start to the done screen', { tag: '@smoke' }, async ({ page }) => {
  await startInterview(page);

  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3 (children, asked in reliefs)
  await pick(page, 'Не, аз ще го ползвам'); // L1
  await pick(page, 'Не'); // L2
  for (let i = 3; i <= 9; i += 1) {
    await pick(page, 'Не'); // L3 .. L9
  }
  // L10 is the last question; answering it ends the interview
  await page.getByRole('button', { name: /^Не, \d+ от \d+$/ }).click();
  await expect(page.getByRole('heading', { name: 'Готово с този раздел' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAccessibleName(
    /^Отговорени въпроси: (\d+) от \1$/,
  );

  const iv = await interview(page);
  expect(iv.step.done).toBe(true);
  expect(iv.answers).toMatchObject({
    S1: ['employed'],
    S2: 'yes',
    S7: ['none'],
    E1: '1',
    E4: 'yes',
    E5: 'no',
    S4: 'no',
    S3: 'yes',
    L2: 'no',
    L10: 'no',
  });
});
