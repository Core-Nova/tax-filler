import { expect, test } from './fixtures';
import { heading, interview, pick, proceed, startInterview, tick } from './helpers';

// Needs the whole local stack running, like the other specs in this folder.
test('a student with no other income gets the "no return" stop screen and can change the deciding answer', async ({
  page,
}) => {
  await startInterview(page);

  await tick(page, 'Нито едно от тези'); // S1
  await proceed(page);
  await pick(page, 'Да'); // S2
  await tick(page, 'Уча'); // S5
  await proceed(page);
  await tick(page, 'Нито едно от двете'); // S7
  await proceed(page);

  // the server's outcome (reason noReturn) is drawn as the stop screen
  await expect(heading(page)).toHaveText('Не е нужна декларация');
  await expect(page.getByText('Какво да запазиш')).toBeVisible();
  const iv = await interview(page);
  expect(iv.step.outcome).toMatchObject({ key: 'no_return_student', reason: 'noReturn' });
  expect(iv.step.outcomeQuestion).toBe('S7');

  // "Change my answer" opens the deciding question (S7), not just one step back
  await page.getByRole('button', { name: 'Промени отговора си' }).click();
  await expect(heading(page)).toContainText('Към 31 декември');
});
