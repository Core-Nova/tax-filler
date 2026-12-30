import { expect, test } from './fixtures';
import {
  answerNothingAbroad,
  interview,
  option,
  pick,
  proceed,
  startInterview,
  tick,
  typeAnswer,
} from './helpers';

test('freelancer with rent: quick taps, money formats, rent block', async ({ page }) => {
  await startInterview(page);

  // two quick consecutive taps must both count
  const freelance = option(page, 'Свободна практика или граждански договор', 'checkbox');
  const rent = option(page, 'Давах имот под наем', 'checkbox');
  await freelance.click();
  await rent.click();
  await expect(freelance).toHaveAttribute('aria-checked', 'true');
  await expect(rent).toHaveAttribute('aria-checked', 'true');
  await proceed(page);

  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await tick(page, 'Граждански договори'); // F1 (multi-choice)
  await proceed(page);
  await tick(page, 'Български фирми'); // F2
  await tick(page, 'Частни лица');
  await proceed(page);
  await pick(page, 'Да'); // F3
  await pick(page, 'Пенсия и здраве'); // F3A
  await pick(page, 'Да, плащах го сам'); // F4
  await typeAnswer(page, '12 345,50'); // F5
  await pick(page, 'Не, върху друга сума'); // F6A
  await typeAnswer(page, '620,20'); // F6
  await typeAnswer(page, '12'); // F7

  await pick(page, '1'); // R1
  await pick(page, 'Частно лице'); // R2
  await typeAnswer(page, '6000'); // R3
  await pick(page, 'Не'); // R4
  await pick(page, 'Не'); // R5

  const iv = await interview(page);
  expect(iv.answers).toMatchObject({
    S1: expect.arrayContaining(['freelance', 'rent']),
    F1: ['civil'],
    F2: expect.arrayContaining(['companies', 'individuals']),
    F3: 'yes',
    F3A: 'pension_health',
    F6A: 'amount',
    F4: 'self',
    F5: '12345.50',
    F6: '620.20',
    F7: 12,
    R1: '1',
    R2: 'individual',
    R3: '6000.00',
    R4: 'none',
    R5: 'no',
  });
});
