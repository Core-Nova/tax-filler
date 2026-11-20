import { expect, test } from './fixtures';
import { interview, option, startInterview } from './helpers';

// QX05: on a wide screen a whole block of questions shows on one page. Desktop project only.
test.use({ flags: { 'questionnaire.desktop_block_page': true } });

test('desktop block page: the first block on one page, a multi-choice answer confirmed in place', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the block page is for wide screens');
  await startInterview(page);

  // the block heading, and more than one question of the block on the same page
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ситуация');
  const questions = page.getByRole('heading', { level: 2 });
  expect(await questions.count()).toBeGreaterThan(1);
  await expect(questions.first()).toHaveText('Как изкарваше пари през 2026 г.?');

  // a multi-choice question has its own confirm button; nothing is saved before it is pressed
  await option(page, 'На трудов договор', 'checkbox').click();
  expect((await interview(page)).answers).not.toHaveProperty('S1');
  await page.getByRole('button', { name: 'Потвърди отговора' }).first().click();

  await expect.poll(async () => (await interview(page)).answers.S1).toEqual(['employed']);
  // still the same block page
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ситуация');
});
