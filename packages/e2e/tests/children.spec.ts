import type { Page } from '@playwright/test';
import { BFF, expect, test } from './fixtures';
import { Synthetic } from '../../test-data/src/index';
import { interview, pick, proceed, startInterview, tick } from './helpers';

// DX12a: the children of forms 2005 and 2006 are entered on "Your details" and the prepared return
// can be downloaded. Needs the local stack on the code of DX10 (filing-service with `children`,
// submission-service filling the 2005 sheet) and the web app with the children section.

const synthetic = new Synthetic(12);
const PERSON = synthetic.person();
const EIK = '123456786'; // synthetic company number with a valid check digit
const CHILD_EGNS = [
  synthetic.egn(new Date(Date.UTC(2017, 2, 9)), true),
  synthetic.egn(new Date(Date.UTC(2021, 10, 21)), false),
];

/** Employee with children (S3 yes, the relief is claimed by this parent, no disability), up to the done screen. */
async function answerAsEmployeeWithChildren(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await pick(page, '1'); // E1
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3 (children)
  await pick(page, 'Не, аз ще го ползвам'); // L1
  await pick(page, 'Не'); // L2 (no child with a disability)
  for (let i = 3; i <= 9; i += 1) await pick(page, 'Не'); // L3 .. L9
  await page.getByRole('button', { name: /^Не, \d+ от \d+$/ }).click();
  await expect(page.getByRole('heading', { name: 'Готово с този раздел' })).toBeVisible();
}

/** Types the employer certificate by hand (the tile's "I don't have it"), as repeaters.spec does. */
async function typeEmployerCertificate(page: Page): Promise<void> {
  await page.goto('/documents');
  await page
    .getByRole('button', { name: /^Служебна бележка от работодател/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  const values: Record<string, string> = {
    'Работодател (наименование/име)': 'Test Employer',
    'ЕИК/Служебен № от регистъра на НАП на работодателя': EIK,
    'ЕГН/ЛН/ЛНЧ': PERSON.egn,
    Година: '2026',
    'Облагаем доход (колона 5)': '24000',
    'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': '2000',
  };
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

const childField = (page: Page, index: number, name: string) =>
  page.getByTestId(`child-${index}-${name}`);

/** Fills the open card of the child at `index`; `birthDate` only where the number is not an ЕГН. */
async function fillChild(page: Page, index: number, first: string, egn: string): Promise<void> {
  await childField(page, index, 'firstName').fill(first);
  await childField(page, index, 'lastName').fill('Тестов');
  await childField(page, index, 'personalId').fill(egn);
  await childField(page, index, 'residence-BG').click();
  await childField(page, index, 'role-parent').click();
  await childField(page, index, 'notInStateCare').click();
}

test('an employee enters two children on Your details and the prepared return downloads', async ({
  page,
}) => {
  await answerAsEmployeeWithChildren(page);
  await typeEmployerCertificate(page);

  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await page.getByTestId('details-firstName').fill('Тест');
  await page.getByTestId('details-lastName').fill('Тестов');
  await page.getByTestId('details-egn').fill(PERSON.egn);
  await page.getByTestId('details-address').fill('гр. София, ул. Тест 1');
  await page.getByTestId('details-iban').fill(PERSON.iban);
  await page.getByTestId('details-residence-BG').click();

  // the questionnaire says there are children: the section is there and asks for at least one
  await expect(page.getByRole('heading', { name: 'Деца' })).toBeVisible();
  await page.getByTestId('details-save').click();
  await expect(page.getByTestId('children-error')).toContainText('Добави поне едно дете');

  await page.getByTestId('children-add').click();
  await fillChild(page, 0, 'Мила', CHILD_EGNS[0]!);
  await page.getByTestId('children-add').click();
  await fillChild(page, 1, 'Иво', CHILD_EGNS[1]!);
  await expect(page.getByTestId('child-1-remove')).toHaveAccessibleName(
    'Премахни Дете 2: Иво Тестов',
  );

  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  // stored: two children, numbers masked on the way back
  const id = (await interview(page)).case.id;
  const stored = await page.evaluate(
    async ({ base, caseId }) => {
      const res = await fetch(`${base}/api/v1/cases/${caseId}/details`, { credentials: 'include' });
      return res.json();
    },
    { base: BFF, caseId: id },
  );
  expect(stored.stored.taxResidence).toBe('BG');
  expect(stored.stored.children).toHaveLength(2);
  expect(stored.stored.children[0].personalId).toBe(`******${CHILD_EGNS[0]!.slice(-4)}`);
  expect(stored.stored.details['children.count']).toBe('2');

  // coming back shows the masked number; saving untouched keeps the stored one
  await page.goto('/details');
  await page.getByTestId('child-1-toggle').click();
  await expect(page.getByTestId('child-1-personalId')).toHaveValue(
    `******${CHILD_EGNS[1]!.slice(-4)}`,
  );
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  // review, prepare, download: the return for a parent claiming the children relief carries form 2005
  await page.goto('/review');
  await expect(page.getByTestId('review-title')).toBeVisible();
  const acks = page.getByTestId(/^ack-/);
  for (let i = 0, n = await acks.count(); i < n; i += 1) await acks.nth(i).click();
  await page.getByTestId('review-prepare').click();
  await expect(page).toHaveURL(/\/prepared\?/);
  const url = new URL(page.url());
  const pdf = await page.request.get(
    `${BFF}/api/v1/cases/${url.searchParams.get('case')}/preparations/${url.searchParams.get('preparation')}/form.pdf`,
  );
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  const body = await pdf.body();
  expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(body.length).toBeGreaterThan(2000);
});
