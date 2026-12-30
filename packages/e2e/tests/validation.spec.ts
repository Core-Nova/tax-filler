import { expect, test } from './fixtures';
import {
  answerNothingAbroad,
  heading,
  interview,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

test('amount field refuses text and negative numbers, saves nothing', async ({ page }) => {
  await startInterview(page);
  await tick(page, 'Свободна практика или граждански договор');
  await tick(page, 'Продадох имот, акции или крипто');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await tick(page, 'Граждански договори'); // F1 (multi-choice)
  await proceed(page);
  await tick(page, 'Частни лица'); // F2
  await proceed(page);
  await pick(page, 'Да'); // F3
  await pick(page, 'Пенсия и здраве'); // F3A
  await pick(page, 'Да, плащах го сам'); // F4

  const question = await heading(page).innerText();
  const field = page.getByRole('textbox').first();
  for (const bad of ['abc', '-5']) {
    await field.fill(bad);
    await page.getByRole('button', { name: 'Продължи' }).click();
    await expect(page.getByRole('alert')).toContainText('Въведи число');
    await expect(heading(page)).toHaveText(question);
  }
  await field.fill('');
  await page.getByRole('button', { name: 'Продължи' }).click();
  await expect(page.getByRole('alert')).toContainText('Напиши отговор');

  const iv = await interview(page);
  expect(iv.answers).not.toHaveProperty('F5');
  expect(iv.step.question?.key).toBe('F5');
});

test('date field refuses an impossible date', async ({ page }) => {
  await startInterview(page);
  await tick(page, 'Продадох имот, акции или крипто');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await tick(page, 'Жилище или друг имот'); // P1
  await proceed(page);
  await pick(page, 'Под 3 години'); // P2
  await pick(page, 'Не'); // P3
  await expect(heading(page)).toHaveText('Кога придоби имота?');

  await page.getByRole('textbox', { name: 'Ден' }).fill('30');
  await page.getByRole('textbox', { name: 'Месец' }).fill('02');
  await page.getByRole('textbox', { name: 'Година' }).fill('2021');
  await page.getByRole('button', { name: 'Продължи' }).click();
  await expect(page.getByRole('alert')).toContainText('Въведи истинска дата');
  await expect(heading(page)).toHaveText('Кога придоби имота?');

  const iv = await interview(page);
  expect(iv.answers).not.toHaveProperty('P4');
});
