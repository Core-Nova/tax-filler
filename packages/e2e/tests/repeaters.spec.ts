import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { Synthetic } from '../../test-data/src/index';
import { bff, interview, pick, proceed, startInterview, tick } from './helpers';

// J08: several employers and several donations on the documents page. Needs tax-engine, filing-service
// and the BFF started from the code of J08 (documents rule pack with `repeatable`, `donation`, `choice`).

const EMPLOYER = 'Служебна бележка от работодател';
const EIK = '123456786'; // synthetic company number with a valid check digit
const EGN = new Synthetic(8).egn(new Date(Date.UTC(1985, 4, 17)), true); // synthetic, valid check digit

/** Answers the questionnaire as an employee with two employers who made donations, up to the done screen. */
async function answerAsEmployeeWithDonations(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  for (let i = 0; i < 30; i += 1) {
    const heading = await page.getByRole('heading', { level: 1 }).innerText();
    if (heading === 'Готово с този раздел') return;
    if (/колко работодатели/i.test(heading)) await pick(page, '2');
    else if (/дарения/i.test(heading)) await pick(page, 'Да');
    else await pick(page, i === 0 ? 'Да' : 'Не');
  }
  throw new Error('the questionnaire did not end');
}

/** Opens the typing form of the tile named `tile` ("I don't have it") and fills the fields given by label. */
async function typeDocument(
  page: Page,
  tile: string | RegExp,
  values: Record<string, string>,
  choice?: RegExp,
): Promise<void> {
  await page.getByRole('button', { name: tile }).first().click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  if (choice) await page.getByRole('button', { name: choice }).click();
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

// labels are the official wording of the employer certificate (DX05); keep them in step with documents.yaml
const employerFields = (name: string, income: string) => ({
  'Работодател (наименование/име)': name,
  'ЕИК/Служебен № от регистъра на НАП на работодателя': EIK,
  'ЕГН/ЛН/ЛНЧ': EGN,
  Година: '2026',
  'Облагаем доход (колона 5)': income,
  'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': '100',
});

test('two employers are added, one is removed, two donations of two classes are added', async ({
  page,
}) => {
  await answerAsEmployeeWithDonations(page);
  await page.goto('/documents');

  // E1 = 2: two employer tiles, no "add another" while a slot is empty
  await expect(
    page.getByRole('button', { name: new RegExp(`^${EMPLOYER} \\(1/2\\)`) }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Добави още: Служебна бележка/ })).toBeHidden();

  await typeDocument(
    page,
    new RegExp(`^${EMPLOYER} \\(1/2\\)`),
    employerFields('Test Employer A', '12000'),
  );
  await typeDocument(
    page,
    new RegExp(`^${EMPLOYER} \\(2/2\\)`),
    employerFields('Test Employer B', '8000'),
  );
  // both employers are stored (the tiles are not named until the BFF passes `label` on: see the test below)
  await expect(page.getByRole('link', { name: /^Премахни: Служебна бележка/ })).toHaveCount(2);

  // both slots are full: a third employer is added with "add another"
  await page.getByRole('button', { name: /Добави още: Служебна бележка/ }).click();
  await expect(page.getByRole('button', { name: 'Нямам го' })).toBeVisible();
  await page.getByRole('link', { name: 'Затвори' }).click();

  // remove the first employer: asked in place
  await page
    .getByRole('link', { name: new RegExp(`^Премахни: ${EMPLOYER}`) })
    .first()
    .click();
  await expect(page.getByText(/Да премахнем ли/)).toBeVisible();
  await page.getByRole('button', { name: 'Да, премахни' }).click();
  await expect(page.getByRole('link', { name: /^Премахни: Служебна бележка/ })).toHaveCount(1);

  // the stored list: one employer left, named
  const id = (await interview(page)).case.id;
  // the tile goes at once; the delete reaches the service a moment later (slower on a phone-size page), so wait for it
  await expect
    .poll(async () => {
      const stored = await bff<{ documents: { docType: string }[] }>(
        page,
        `/api/v1/cases/${id}/documents`,
      );
      return stored.documents.filter((d) => d.docType === 'sb_45_1').length;
    })
    .toBe(1);

  // donations: one entry each, two classes
  const donation = { 'Получател на дарението': 'Test Charity A', 'Сума на дарението': '200' };
  await typeDocument(page, /^Дарение, нужен/, donation, /до 5%/);
  await page.getByRole('button', { name: /Добави още: Дарение/ }).click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  await page.getByLabel('Получател на дарението', { exact: true }).fill('Test Charity B');
  await page.getByLabel('Сума на дарението', { exact: true }).fill('2500');
  await page.getByRole('button', { name: /до 50%/ }).click();
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('link', { name: /^Премахни: Дарение/ })).toHaveCount(2);

  const after = await bff<{ documents: { docType: string; label?: string }[] }>(
    page,
    `/api/v1/cases/${id}/documents`,
  );
  expect(after.documents.filter((d) => d.docType === 'donation')).toHaveLength(2);
});

// The tile takes the document's short label (filing-service -> BFF -> client): "<type> 1: <name>".
test('a typed employer is named on its tile', async ({ page }) => {
  await answerAsEmployeeWithDonations(page);
  await page.goto('/documents');
  await typeDocument(
    page,
    new RegExp(`^${EMPLOYER} \\(1/2\\)`),
    employerFields('Test Employer A', '12000'),
  );
  await expect(
    page.getByRole('button', { name: new RegExp(`^${EMPLOYER} 1: Test Employer A`) }),
  ).toBeVisible();
});
