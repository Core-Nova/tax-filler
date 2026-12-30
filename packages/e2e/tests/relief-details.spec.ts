import type { Page } from '@playwright/test';
import { BFF, expect, test } from './fixtures';
import { Synthetic } from '../../test-data/src/index';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  heading,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';
import { pdfPagesText } from './pdfText';

// DX20: the spouse (Appendix 10 Part V т. 6) and the address of the repaired home (Part VIII т. 3) are entered on
// "Your details" and printed in the Appendix 10 part of the prepared PDF. Needs the local stack on the code of DX20:
// submission-service reading them at download time (restart it), the web app with the two sections.

const synthetic = new Synthetic(20);
const PERSON = synthetic.person();
const SPOUSE_EGN = synthetic.egn(new Date(Date.UTC(1992, 3, 12)), false);
const EIK = '123456786'; // synthetic company number with a valid check digit
const SPOUSE = { first: 'Мария', last: 'Тестова' };
const HOME = {
  region: 'Тестова област',
  municipality: 'Тестова община',
  settlement: 'Тестоград',
  postcode: '9999',
  street: 'ул. Пробна 7',
};

/** What each question of the reliefs block is answered with; every other question is "No". */
const ANSWERS: [RegExp, string][] = [
  [/ипотека за единственото жилище/, 'Да'], // L7
  [/В брак ли си/, 'Да'], // L7A
  [/друго жилище освен ипотекираното/, 'Не, ипотекираното е единственото'], // L7C
  [/Ще ползва ли съпругът или съпругата/, 'Не'], // L7B: the spouse does not claim it
  [/ремонт на жилището си с издадени документи/, 'Да'], // L9
  [/Кой извърши ремонта/, 'Лице или фирма от България'], // L9E
  [/не е включено в предприятието на търговец/, 'Да'], // L9F
  [/не си свързано лице/, 'Да'], // L9G
];

/** Employee, no children; the young-family relief (spouse does not claim it) and a home repair; up to the done screen. */
async function answerAsEmployeeWithReliefs(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Не'); // S3 (children)
  for (let i = 0; i < 30; i += 1) {
    const title = await heading(page).innerText();
    if (title === 'Готово с този раздел') return;
    const known = ANSWERS.find(([question]) => question.test(title));
    await pick(page, known ? known[1] : 'Не');
  }
  throw new Error('the questionnaire did not end');
}

/** Types a document by hand (the tile's "I don't have it") with the fields given by label. */
async function typeDocument(
  page: Page,
  tile: RegExp,
  values: Record<string, string>,
): Promise<void> {
  await page.goto('/documents');
  await page.getByRole('button', { name: tile }).first().click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

/** The three documents the return needs: the employer certificate, the bank certificate and the repair invoice. */
async function typeDocuments(page: Page): Promise<void> {
  await typeDocument(page, /^Служебна бележка от работодател/, {
    'Работодател (наименование/име)': 'Test Employer',
    'ЕИК/Служебен № от регистъра на НАП на работодателя': EIK,
    'ЕГН/ЛН/ЛНЧ': PERSON.egn,
    Година: '2026',
    'Облагаем доход (колона 5)': '24000',
    'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': '2000',
  });
  await typeDocument(page, /^Удостоверение от банката за лихвите/, {
    Банка: 'Test Bank',
    'Дата на сключване на договора': '2024-05-20',
    'Лихви, платени през годината по първите 51 129,19 € от главницата': '1500',
  });
  await typeDocument(page, /^Документ за платен труд за ремонт/, {
    'Издател на документа (наименование или име)': 'Test Repairs Ltd',
    'ЕИК на издателя (фирма)': EIK,
    'Номер на документа': '0000000042',
    'Дата на издаване': '2026-03-10',
    'Платена сума за труд': '3000',
  });
}

/** Your details of the account holder, with tax residence in Bulgaria. */
async function fillOwnDetails(page: Page): Promise<void> {
  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await page.getByTestId('details-firstName').fill('Тест');
  await page.getByTestId('details-lastName').fill('Тестов');
  await page.getByTestId('details-egn').fill(PERSON.egn);
  await page.getByTestId('details-address').fill('гр. София, ул. Тест 1');
  await page.getByTestId('details-iban').fill(PERSON.iban);
  await page.getByTestId('details-residence-BG').click();
}

/** Reviews, prepares and downloads the PDF of the prepared return; checks it is a PDF. */
async function prepareAndDownload(page: Page): Promise<Buffer> {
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
  return body;
}

test('the spouse and the repaired home address entered on Your details are printed in Appendix 10', async ({
  page,
}) => {
  test.setTimeout(240_000); // the questionnaire, three typed documents, details and the PDF take well over a minute
  await answerAsEmployeeWithReliefs(page);
  await typeDocuments(page);
  await fillOwnDetails(page);

  // both sections are there (L7, L7A and L9 are yes) and ask for their data
  await expect(page.getByTestId('spouse-section')).toBeVisible();
  await expect(page.getByTestId('home-section')).toBeVisible();
  await page.getByTestId('details-save').click();
  await expect(page.getByTestId('details-banner')).toBeVisible();
  await expect(page.getByTestId('spouse-firstName')).toBeVisible();

  await page.getByTestId('spouse-firstName').fill(SPOUSE.first);
  await page.getByTestId('spouse-lastName').fill(SPOUSE.last);
  await page.getByTestId('spouse-personalId').fill(SPOUSE_EGN);
  await page.getByTestId('spouse-loanSignedBy-both').click();
  await page.getByTestId('home-region').fill(HOME.region);
  await page.getByTestId('home-municipality').fill(HOME.municipality);
  await page.getByTestId('home-settlement').fill(HOME.settlement);
  await page.getByTestId('home-postcode').fill(HOME.postcode);
  await page.getByTestId('home-street').fill(HOME.street);
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  // coming back shows the spouse's number masked; saving untouched keeps it
  await page.goto('/details');
  await expect(page.getByTestId('spouse-personalId')).toHaveValue(`******${SPOUSE_EGN.slice(-4)}`);
  await expect(page.getByTestId('home-street')).toHaveValue(HOME.street);
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  // prepared return: Appendix 10 carries the spouse (Part V) and the address (Part VIII), the owner sees the number whole
  const pages = await pdfPagesText(await prepareAndDownload(page));
  const text = pages.join(' \n ');
  const part5 = text.indexOf('Приложение № 10, част V: съпруг или съпруга');
  const part8 = text.indexOf('Приложение № 10, част VIII: адрес на жилището');
  expect(part5, 'Appendix 10 has the spouse block').toBeGreaterThan(-1);
  expect(part8, 'Appendix 10 has the address block').toBeGreaterThan(-1);
  const spouseBlock = text.slice(part5, part8 > part5 ? part8 : undefined);
  expect(spouseBlock).toContain(SPOUSE.first);
  expect(spouseBlock).toContain(SPOUSE.last);
  expect(spouseBlock).toContain(SPOUSE_EGN);
  expect(spouseBlock).toContain('и двамата / both');
  const homeBlock = text.slice(part8);
  for (const value of Object.values(HOME)) expect(homeBlock).toContain(value);
  expect(text).not.toMatch(/\*{4,}/); // no masked number for the owner
});
